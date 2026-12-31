# Muutosloki (Changelog)

Kaikki **Pocket Transport Tycoon (`PocketTTD`)** -pelin merkittävät muutokset kirjataan tähän tiedostoon.
Versiointi noudattaa [Semantic Versioning](https://semver.org/) -mallia (`PÄÄ.OMINAISUUS.KORJAUS`).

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
