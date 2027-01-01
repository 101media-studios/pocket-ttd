# Muutosloki (Changelog)

Kaikki **Pocket Transport Tycoon (`PocketTTD`)** -pelin merkittävät muutokset kirjataan tähän tiedostoon.
Versiointi noudattaa [Semantic Versioning](https://semver.org/) -mallia (`PÄÄ.OMINAISUUS.KORJAUS`).

## [0.6.0] - 2027-01-01

### Lisätty
- **Sähköverkko, muuntamot ja voimalinjat (`PowerGrid.ts`, `PowerPlanner.ts`, `PowerSimulation.ts`, `PowerMesh.ts`):** Rakenna muuntamo voimalaitoksen viereen ja toinen kaupunkiin tai jalostamon viereen ja vedä niiden välille rinteet, tiet ja kiskot ylittävä voimalinja.
- **Polttoaineriippuvainen sähköntuotanto ja kuukausitulot:** Voimalaitos tuottaa sähköä vain sinne toimitetusta hiilestä/polttoaineesta. Sähköistetyt kaupungit maksavat kuukausittaista sähkölaskua (`⚡ Sähkö & verkot` talousnäkymässä) ja kasvavat nopeammin, ja sähköistetyt tehtaat saavat +25 % tuotantobonuksen.

### Pilkottu pienempiin moduuleihin
- `HudController.ts` jaettu kahteen osaan (`HudController.ts` ja `HudToolbarWiring.ts`).

## [0.5.0] - 2027-01-01

### Lisätty
- **Aikakausittain paljastuvat luonnonvaraesiintymät (`discoveryYear`):** Osa kartan malmi- ja öljyesiintymistä pysyy maan alla piilossa ja paljastuu vasta historiallisen vuosiluvun koittaessa (esim. hopea 1942, öljy 1950, kulta 1960, litium 1985) geologisen löytöilmoituksen kera.
- **Esiintymien Inspect-näkymä:** Kartalla olevan esiintymämerkin napauttaminen avaa infoikkunan, joka näyttää esiintymän nimen, kartoitusvuoden, arvioidun varantokoon sekä tiedon hyödyntävästä tuotantolaitoksesta ja sen avautumisvuodesta.

### Pilkottu pienempiin moduuleihin
- `HudView.ts` (807 riviä) jaettu kolmeen selkeään moduuliin: `HudView.ts`, `HudBadgeBuilder.ts` ja `HudToolbarBuilder.ts`.

## [0.4.1] - 2027-01-01

### Korjattu ja tasapainotettu
- **Tehtaiden ja luonnonvaraesiintymien suojaetäisyydet (`INDUSTRY_SPACING`):** Keskitetty euklidiset minimietäisyydet `src/data/deposits.ts`-moduuliin. Esiintymät eivät enää synny toisten esiintymien, valmiiden kaivosten tai kaupunkien asuintalojen kylkeen.
- **Kaupunkien laitosinvestointien sijoittelu:** Kaupunkien rahoittamat uudet laitokset noudattavat nyt samoja minimietäisyyksiä kuin kartan alkulaitokset, väistävät vapaita malmiesiintymiä ja sijoittuvat väljemmälle vyöhykkeelle kaupungin ulkopuolelle.

## [0.4.0] - 2027-01-01

### Lisätty
- **Kaivosten rajalliset varannot ja ehtyminen (`IndustryLifecycle.ts`):** Kaivoksilla on nyt keskitetysti säädettävä perusvaranto (`ECONOMY.industryLifecycle.baseMineReserveUnits`) ja esiintymäkohtaiset kertoimet (`depositMultipliers`). Varantojen huvetessa kaivos varoittaa, hiipuu ja lopulta sulkeutuu vapauttaen tontin.
- **Toimettomien tehtaiden varoitukset, subventio ja sulkeminen:** Käyttämättömät jalostamot varoittavat sulkemisesta säädettävän kuukausirajan jälkeen ja sulkeutuvat ilman kuljetuksia tai pelaajan maksamaa ylläpitotukea.
- **Maaperän luonnonvaraesiintymät (`deposits.ts`, `ResourceDepositSystem.ts`, `DepositMesh.ts`):** Kartalle generoidaan maastoon mukautuvia malmi- ja öljyesiintymiä (hiili, rauta, öljy, hopea, kulta) low-poly-karttamerkeillä.
- **Kaupunkien kassa, lahjoitukset ja omat laitosinvestoinnit (`TownTreasurySystem.ts`):** Kaupungit kerryttävät vaurautta ja ottavat vastaan pelaajan lahjoituksia. Kassan ylittäessä rajan kaupunki perustaa lähiesiintymään uuden kaivoksen tai rakentaa uuden jalostamon.

### Pilkottu pienempiin moduuleihin
- `GameSession.ts` jaettu kolmeen osaan (`GameSession.ts`, `SessionNaming.ts`, `MonthlyTickRunner.ts`).
- `ModalWiring.ts` jaettu kahteen osaan (`ModalWiring.ts`, `VehicleModalWiring.ts`).

## [0.3.1] - 2027-01-01

### Korjattu ja parannettu
- **Kartan dioraama-poikkileikkausreunus (`TerrainSkirtBuilder.ts`):** Lisätty kartan kaikille neljälle ulkosivulle pystysuora maakerros- ja kallioreunus sekä läpikuultavat vesipäädyt jokien ja meren kohdalle, jotta kartan reuna ei leiju ohuena ilmassa.
- **Rajattu vesipinta:** Vesitaso generoidaan nyt vain todellisiin vesi- ja rantaruutuihin koko kartan alaisen levyn sijaan, joten sininen vesi ei enää paista kuivan maan reunojen alta.
- **Modulaarisuus:** Reunus- ja vesigeometrian rakennus eriytetty omaan `src/render/TerrainSkirtBuilder.ts`-moduuliinsa, ja molemmat päivittyvät dynaamisesti maansiirron (`Raise` / `Lower`) yhteydessä.

## [0.3.0] - 2026-12-31

### Lisätty
- **5 rakenteellisesti ja visuaalisesti erilaista kaupunkityyppiä (`src/data/towns/archetypes.ts`):**
  - ⚓ **Rantakaupunki (`coastal`):** Pitkänomainen rantaa myötäilevä katuverkko, majakka (`harbor_lighthouse`) ja värikkäät ranta-aitat (`boathouse_row`).
  - ⛰️ **Vuorikaupunki (`mountain`):** Maaston ylängöille (`h = 4..7`) rakentuva orgaaninen harjannekatu sivupistoineen, alppimajat (`alpine_chalet`) ja kalliokappeli (`mountain_chapel`).
  - 🏭 **Teollisuuskaupunki (`industrial`):** Tiivis punatiilinen kortteliruudukko, vesitorni (`water_tower`) ja sahakattoinen tehdasrakennus (`brick_mill`).
  - 🏛️ **Kauppakaupunki (`market`):** Leveät keskusbulevardit ristimuodossa, kauppahallit, sisäpihakorttelit ja torimaamerkit.
  - 🌲 **Metsäkylä (`woodland`):** Väljä haarautuva kylätieverkko vihreine taskuineen ja runsaasti puutaloja sekä huviloita.
- **Laajennettu 180 kaupunginnimen lista (`src/data/towns/townNames.ts`):** 36 teemaan sopivaa nimeä jokaiselle viidelle kaupunkityypille (ei enää tuplanimiä edes tulevilla laajoilla `512×512`-kartoilla).
- **Kaupunkityyppi näkyviin tietokorttiin:** Kaupunkia napauttaessa näkyy sen tyyppikuvake ja nimi kaikilla kielillä (`en`, `fi`, `fa`).

## [0.2.0] - 2026-12-31

### Lisätty
- **Persian kieli (`fa` / فارسی) ja RTL-tuki:** Lisätty kattava ja selkeä persiankielinen käännös (`src/i18n/locales/fa.ts`) koko käyttöliittymään, valikoihin, ilmoituksiin ja asemien nimeämiseen.
- **Kielenvaihto ja automaattitunnistus:** Yläpalkin kielinappi kiertää nyt `EN` → `FI` → `فا`, valinta tallentuu selaimeen ja ensikäynnistyksellä kieli tunnistetaan selaimen asetuksista.
- **Oikealta vasemmalle (RTL) -asettelu ja typografia:** Automaattinen `dir="rtl"`-tila persialla, loogiset CSS-tasaukset talous- ja kalustonäkymissä, persialaiset numerot ja gregoriaanisen kalenterin kuukaudet persiaksi (`Vazirmatn`-fontti).

## [0.1.1] - 2026-12-31

### Korjattu
- **Puiden leviäminen rakennusten päälle:** Kuukausittainen puiden leviäminen (`TreeSystem.tickMonthlyGrowth`) tarkistaa nyt `isBlockedForWorldGrowth`-estot, eivätkä puut enää kasva tai leviä teollisuuslaitosten, kaupunkirakennusten, teiden, raiteiden, siltojen, tunnelien, asemien tai varikoiden päälle (eivätkä jyrkille kalliorinteille).

## [0.1.0] - 2026-12-31

### Lisätty
- **Perusrunko ja pelimaailma:** Isometrinen Three.js-pelimoottori, proseduraalinen maasto, puut, sillat, tunnelit ja yleinen purkutyökalu.
- **Rautatiet ja tieliikenne:** 6-bit raiteet, opastinblokit, asemat ja varikot, junat ja vaunut, tieverkosto, tasoristeysvalot, bussipysäkit, rahtilaiturit sekä bussit ja kuorma-autot.
- **Talous ja multimodaali rahti:** Keskitetty `src/data/economy.ts`, modulaariset rekisterit, `TerminalRegistry` ja `Transfer`-syöttöketjut.
- **Kaupungit:** Muuttuvakokoiset `1×2`–`3×3` korttelit, BFS-tieyhteystarkistus, tiehen suuntautuvat aikakausirakennukset sekä pelaajan rakentamat puistot, elokuvateatterit ja hotellit.
- **Teollisuuden 3D-mallit (`.glb`):** Talousmetsä, Hiilikaivos, Saha (`2×3`) ja Hiilivoimala (`3×3`) yhteisen `ModelCache`-lataajan kautta.
- **Kielituki, versiointi ja julkaisuputki:** Suomi (`fi`) ja englanti (`en`), mobiiliystävällinen HUD, versionäyttö pelin yläkulmassa (`v0.1.0`) sekä automaattinen GitHub Pages -julkaisu ja GitHub Releases -versiointi.
