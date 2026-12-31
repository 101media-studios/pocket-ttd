# Pocket TTD

**Pocket TTD** on TypeScriptillä ja Vitellä toteutettu isometrinen kuljetussimulaatiopeli (Transport Tycoon / OpenTTD -henkinen), joka on suunniteltu toimimaan suoraan selaimessa myös kosketusnäytöillä (PWA-tuki).

## Keskeiset ominaisuudet

- **Maailma ja infrastruktuuri:** Proseduraalinen kartan generointi (`MapGen`), maasto, puut, sillat, tunnelit ja purkutyökalu.
- **Rautatiet:** Rautatieverkoston suunnittelu, reitinhaku (`Pathfinder`), opastimet (`SignalGrid`), asemat sekä junajärjestelmä.
- **Tieliikenne:** Tieverkoston rakentaminen, varikot, pysäkit ja maantieajoneuvot.
- **Talous ja kaupungit:** Kaupunkien kasvu eri aikakausina, alkutuotanto- ja jalostusteollisuus, asemien rahtijärjestelmä ja talouden hallinta.
- **Käyttöliittymä ja ohjaus:** Isometrinen kamera, HUD, ajoneuvo- ja talousmodaalit sekä tuki kosketusohjaukselle (`TouchController`, `MapTapHandler`).
- **Kielituki:** Suomi (`fi`), englanti (`en`) ja persia (`fa`, oikealta vasemmalle RTL-tuki).

## Teknologiat

- **Kieli:** TypeScript (`tsconfig.json`)
- **Build-työkalu:** Vite (`vite.config.ts`)
- **PWA:** `public/manifest.json`
- **CI/CD:** GitHub Actions (`.github/workflows/deploy.yml`)

## Käyttöönotto

> *Huom: Tarkista tarkat skriptinimet ja mahdolliset lisäriippuvuudet `package.json`-tiedostosta.*

```bash
# Asenna riippuvuudet
npm install

# Käynnistä kehityspalvelin
npm run dev

# Rakenna tuotantoversio
npm run build
```

## Projektin nykytila ja seuraavat tavoitteet

*Pidä tämä osio ajan tasalla, jotta seuraavissa kehityssessioissa päästään heti kiinni nykytilaan.*

- [x] Perusrunko: maailma, tiet, raiteet, ajoneuvot, talous, renderöinti ja UI
- [x] Lokalisointi (EN / FI / FA) ja GitHub Actions -julkaisuputki
- [ ] *(Lisää tähän seuraavat ominaisuudet tai bugikorjaukset)*

Katso tarkempi tekninen rakenne tiedostosta [`ARCHITECTURE.md`](./ARCHITECTURE.md).