# Muutosloki (Changelog)

Kaikki **Pocket Transport Tycoon (`PocketTTD`)** -pelin merkittävät muutokset kirjataan tähän tiedostoon.
Versiointi noudattaa [Semantic Versioning](https://semver.org/) -mallia (`PÄÄ.OMINAISUUS.KORJAUS`).

## [0.7.1] - 2027-01-02

### Korjattu ja parannettu
- **Mobiilin yläpalkki ja vihreä toast (`style.css`, `HudView.ts`):** Tiivistetty yläpalkin kassa- ja päivämääräasettelu yhdelle riville kapeilla näytöillä ja siirretty `Cargo delivered` -ilmoitus yläpalkin alle niin, ettei se peitä painikkeita.
- **Reittipisteiden poiminta kartalta mobiilissa (`HudView.ts`, `HudController.ts`):** Junien, autojen ja laivojen ajoneuvoikkuna kutistuu nyt matalaksi poimintapalkiksi `Pick on map` -tilan ajaksi, jolloin koko kartta on vapaana napauttelulle.
- **Talousikkunan `Borrow` / `Repay` (`FinanceModal.ts`, `HudController.ts`):** Lainapainikkeet kiinnitetty ikkunan kiinteään alaosaan ja modaali-ikkunoiden vierityskohta säilytetään päivitysten yli.
- **Kaupungin kassanäkymä (`EntityInfoModal.ts`):** Korvattu ylärajalta näyttänyt Treasury-palkki selkeällä kassan saldolla sekä seuraavaan investointiin puuttuvalla summalla.
- **Kaupunkien vähimmäisetäisyys ja vihervyöhyke (`TownSystem.ts`):** Estetty kahden kaupungin syntyminen ja laajeneminen liian lähekkäin niin, etteivät kadut ja korttelit pääse sulautumaan toisiinsa.
- **Kaupunkien kassalaskenta (`TownCouncil.ts`, `TownTreasurySystem.ts`):** Tuotantokate maksetaan vain aktiivisista jalostamoista, ja käyttämättömien tehtaiden ylläpitokulut syövät nyt myös kaupungin veropohjaa ilman ulkopuolista kuljetustuloa.

## [0.7.0] - 2027-01-02

### Lisätty
- **Vesiliikenne, satamat, telakat ja poijut (`WaterStructureGrid.ts`, `ShipPathfinder.ts`, `WaterStructureMesh.ts`):** Uusi `⚓ Vesistö` -alavalikko mahdollistaa ranta+vesi-satamien, 4-suuntaisten kelluvien telakoiden sekä reittipoijujen rakentamisen. Satamat yhdistyvät automaattisesti viereisiin juna-asemiin ja pysäkkeihin multimodaaleiksi vaihtokeskuksiksi (`TerminalRegistry` + `StationCargoSystem`), ja laivat reitittyvät 8-suuntaisella A*-vesireitittimellä vapaasti siltojen alitse.
- **Aluskatalogi, paino/teho-fysiikka ja ikkunat (`ships.ts`, `ShipSystem.ts`, `ShipMesh.ts`, `ShipDepotModal.ts`, `ShipModal.ts`):** Lisätty 8 alusta eri rooleihin (Höyrylautta, Puutavara- ja Hiiliproomu, Rannikkorahtilaiva, Rannikkotroolari, 1935 Höyryvalaanpyytäjä, 1938 Avomeritroolari sekä 1950 Öljytankkeri). Raskaasti lastattu alitehoinen alus hidastuu portaattomasti ja maksaa korotettua käyttökulua (`ECONOMY.shipOperation`). Tulot kirjautuvat talousnäkymän `🚢 Laivat` -riville ja alukset näkyvät `FleetModal`-laivastolistassa.
- **Meridepositit, kalastus/valaanpyynti ja 1950+ öljyketju (`cargos.ts`, `deposits.ts`, `primaryIndustries.ts`, `processingIndustries.ts`, `IndustryMesh.ts`):** Kartan vesistöihin syntyy suoraan vedestä lastattavia rannikkokala- (`0.8 t`), tonnikala- (`2.2 t`) ja valasapajia (`5.5 t`, rajallinen ja uusiutuva kanta), joiden saalista kaupungit ostavat satamissa. Vuonna 1950 merestä paljastuu merenalaisia öljykenttiä ja kartalle avautuu merellinen **Öljynporauslautta** sekä maalla toimiva **Öljynjalostamo** (`raakaöljy` → `tavarat`).

### Korjattu ja parannettu
- **Vedenpinnan kosketustarkkuus (`TouchController.ts`):** Vesialueen klikkaukset leikkaavat nyt vedenpinnan tason merenpohjan sijaan, jolloin liikkuvat laivat, kelluvat telakat, poijut ja merikohteet osuvat napautukseen tarkasti isometrisessä kuvakulmassa.
- **Tilavammat vesistöt (`MapGen.ts`) ja aluepurku (`AreaDemolish.ts`):** Levennetty jokiuomia ja rannikkovesiä laivojen ja merikohteiden tarpeisiin sekä lisätty satamien, telakoiden ja poijujen tuki alueelliseen purkutyökaluun.

## [0.6.1] - 2027-01-01

### Lisätty
- **Piilotettu kaupunginhallitus (`TownCouncil.ts`) ja kaupunkien omistajuus (`ownerTownId`):** Kaupungit omistavat paikalliset laitokset ja ansaitsevat tuotantokatteen niiden tuotannosta. Tyhjät jalostamot kuluttavat omistajakaupungin kassaa (`$0`-lattia): vauraat kaupungit tukevat tehdasta kassastaan arkkityypin kärsivällisyysrajaan asti (voimalaitos aina ykkösprioriteettina), kun taas kassakriisissä olevan kaupungin tehtaat sulkeutuvat `2×` nopeammin. Pelaajan lahjoitus kaupungille laukaisee välittömän kriisiarvion.
- **Tehtaan suoja-aika kuljetusrakennuksesta:** Aseman, pysäkin tai varikon rakentaminen jalostamon läheisyyteen nollaa ja tauottaa tehtaan sulkemislaskurin.
- **Alueellinen purkutyökalu (`AreaDemolish.ts`):** Purkutyökalu tukee nyt kahden napautuksen suorakaidevalintaa yhteishinnalla sekä suojattujen ja varattujen kohteiden turvallista ohitusta.
- **Yläpalkin ilmoitusloki (`NotificationLog.ts`, `NotificationModal.ts`):** Uusi `🔔`-painike lukemattomien laskurilla kerää kolarit, ehtyvät kaivokset, sulkeutuvat tehtaat ja kaupunginhallituksen päätökset selattavaan lokiin.
- **Kaksitasoiset nimipalkit kartalle (`MapLabelsOverlay.ts`) ja kelluvat kustannustekstit (`FloatingTextOverlay.ts`):** Kaupungit ja teollisuuslaitokset saivat zoomiin mukautuvat, klikattavat nimipalkit tilamerkkeineen, asemat ja pysäkit pienemmän oman nimipalkkinsa (`🏷️`-kytkin yläpalkissa), ja kaikki rahaa kuluttavat toiminnot näyttävät punaisen `-$summa`-tekstin tapahtumakohdassa.

### Korjattu ja parannettu
- **Työkalujen nollaus ja `X`-peruutus:** Alavalikon vaihtaminen nollaa toisen valikon aktiivisen työkalun, ja `X`-peruutus toimii johdonmukaisesti myös voimalinjan, raiteen ja tien ensimmäisen pisteen jälkeen.
- **Purun siivoukset ja turvarajat:** Moniruutuisen juna-aseman tai varikon purkaminen siivoaa nyt kaikki sen alla olleet kiskot, ja autovarikon purkaminen estetään varoituksella, jos sisällä on pysäköityjä ajoneuvoja.
- **Junarata tien päälle -esto:** Kiskoja ei voi enää vetää samansuuntaisesti olemassa olevan tien päälle; vain kohtisuorat tasoristeykset tasamaalla ovat sallittuja.
- **Välitön maanmuokkaus (`Raise` / `Lower`):** Kulman nosto ja lasku tapahtuvat nyt välittömästi yhdellä napautuksella.
- **Voimalinjojen pientarekaista:** Radan ja tien kanssa samassa ruudussa olevat sähköpylväät siirtyvät pientareelle (`±0.34`), ja reititin välttää tarpeetonta rinnakkaiskulkua.
- **HUD- ja varikkoviimeistely:** `Cargo Delivered` -ilmoitus siirretty ylös keskelle, `FinanceModal` erittelee `Power & Utilities` -pääotsikon alle `⚡ Power` -rivin samalla logiikalla kuin `Cargo Income`, ja `RoadDepotModal` on yhtenäistetty junavarikon työnkulkuun (välilehdet, suora reitti-ikkunan avaus ja myyntihyvitys).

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
