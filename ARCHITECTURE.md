# Pocket TTD – Arkkitehtuuri

Tämä dokumentti kuvaa `pocket-ttd`-projektin koodirakenteen ja moduulijaon. Se toimii karttana jatkokehityksessä ja auttaa paikantamaan oikeat tiedostot nopeasti.

## Yleisrakenne

Projektissa on selkeä kerrosarkkitehtuuri, joka erottaa pelilogiikan (`core`), staattisen datan (`data`), 3D/isometrisen renderöinnin (`render`) ja käyttöliittymän (`ui`) toisistaan.

```text
pocket-ttd-main/
├── .github/workflows/deploy.yml   # Julkaisuputki (GitHub Actions)
├── public/manifest.json           # PWA-asetukset
├── index.html                     # Sovelluksen juurisivu
├── package.json                   # Riippuvuudet ja skriptit
├── tsconfig.json                  # TypeScript-asetukset
├── vite.config.ts                 # Vite-konfiguraatio
└── src/
    ├── main.ts                    # Sovelluksen käynnistyspiste
    ├── style.css                  # Tyylitiedosto
    ├── app/                       # Pelisessio ja rakennuskontrolleri
    ├── core/                      # Varsinainen pelilogiikka ja simulaatio
    ├── data/                      # Staattiset pelimäärittelyt (rahti, ajoneuvot ym.)
    ├── i18n/                      # Kielituki (fi, en)
    ├── render/                    # Isometrinen kamera ja visuaaliset meshit
    └── ui/                        # HUD, modaalit ja kosketus-/klikkausohjaus
```

---

## Moduulien vastuualueet

### 1. Sovelluskerros (`src/app/` ja `src/main.ts`)
Sitooko yhteen simulaation, renderöinnin ja käyttöliittymän.
- `main.ts` – Sovelluksen alustus.
- `GameSession.ts` (~19 KB) – Pelisession elinkaari ja päätila.
- `BuildController.ts` (~19 KB) – Rakennustoimintojen koordinointi.

### 2. Pelilogiikka (`src/core/`)
Sisältää varsinaisen simulaation ilman suoraa riippuvuutta käyttöliittymään:
- **`economy/`** – Talousjärjestelmä:
  - `FinanceSystem.ts`, `IndustrySystem.ts`, `TownSystem.ts`, `StationCargoSystem.ts`, `NamingSystem.ts`
- **`rail/`** – Rautatieverkosto:
  - `RailGrid.ts`, `RailPlanner.ts` (~33 KB), `Pathfinder.ts` (~16 KB), `SignalGrid.ts` (~17 KB), `StationGrid.ts`
- **`road/`** – Tieverkosto:
  - `RoadGrid.ts`, `RoadPlanner.ts` (~19 KB), `RoadDepotGrid.ts`, `RoadStopGrid.ts`
- **`vehicles/`** – Ajoneuvojen liike ja käskyt:
  - `TrainSystem.ts` (~53 KB – projektin laajin tiedosto), `RoadVehicleSystem.ts` (~19 KB), `Orders.ts`
- **`world/`** – Kartta ja ympäristö:
  - `MapGen.ts`, `TerrainGrid.ts`, `TreeSystem.ts`, `BridgeGrid.ts`, `TunnelGrid.ts`, `DemolishSystem.ts`

### 3. Pelidata (`src/data/`)
Staattiset konfiguraatiot ja tyyppimäärittelyt:
- `cargos.ts`, `economy.ts`, `trees.ts`, `worldGen.ts`
- `industries/` – Alkutuotanto (`primaryIndustries.ts`) ja jalostus (`processingIndustries.ts`)
- `towns/` – Asuinrakennusten aikakaudet (`housingEras.ts`), pelaajan rakennukset (`playerStructures.ts`)
- `vehicles/` – Veturit (`railLocomotives.ts`), vaunut (`railWagons.ts`), maantieajoneuvot (`roadVehicles.ts`)

### 4. Renderöinti (`src/render/`)
Vastaa pelimaailman piirtämisestä ruudulle:
- `IsoCamera.ts` – Isometrinen kamera.
- `*Mesh.ts` – Erilliset mesh-luokat kullekin elementille: `TerrainMesh`, `RailMesh`, `RoadMesh`, `RoadStopMesh`, `StationMesh`, `SignalMesh`, `TunnelMesh`, `TrainMesh`, `RoadVehicleMesh`, `IndustryMesh`, `TownMesh`, `TreeMesh`, `CrashMesh`.

### 5. Käyttöliittymä ja syötteet (`src/ui/`)
- **HUD ja kytkennät:** `HudView.ts` (~32 KB), `HudController.ts` (~22 KB), `ModalWiring.ts` (~16 KB)
- **Modaalit:** `TrainModal.ts`, `RoadVehicleModal.ts`, `DepotModal.ts`, `RoadDepotModal.ts`, `FleetModal.ts`, `FinanceModal.ts`, `EntityInfoModal.ts`
- **Syötteet:** `MapTapHandler.ts`, `TouchController.ts`

### 6. Lokalisointi (`src/i18n/`)
- `index.ts` sekä kielitiedostot `locales/fi.ts` ja `locales/en.ts`.

---

## Kehitysmuistiinpanot

- **Suurimmat ja kriittisimmät tiedostot:** `TrainSystem.ts` (52.7 KB), `RailPlanner.ts` (32.6 KB), `HudView.ts` (31.7 KB) ja `HudController.ts` (22.2 KB). Näihin tehtäviä muutoksia kannattaa suunnitella huolella.
- **Uusien ominaisuuksien lisääminen:** Jos lisäät uuden pelielementin, se jakautuu tyypillisesti neljään paikkaan: `src/data/` (määrittely), `src/core/` (logiikka), `src/render/` (mesh) ja `src/ui/` (ohjaus/modaali).