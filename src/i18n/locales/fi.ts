import type { TranslationDict } from './en';

export const fi: TranslationDict = {
  app: {
    title: 'Pocket Transport Tycoon'
  },
  hud: {
    pause: 'Tauko',
    speed1x: '1x',
    speed2x: '2x',
    speed4x: '4x',
    rotate: 'Kierrä',
    grid: 'Ruudukko',
    newMap: 'Uusi kartta',
    build: 'Rakenna',
    demolish: 'Pura',
    cancel: 'Peruuta',
    raise: 'Nosta',
    lower: 'Laske',
    notEnoughCash: 'Ei tarpeeksi rahaa',
    selectEndTile: 'Napauta radan loppuruutu',
    blockedSlope: 'Liian jyrkkä rinne',
    blockedWater: 'Vettä ei voi ylittää tästä',
    blockedBridge: 'Silta tiellä',
    blockedFlat: 'Vaatii tasaisen vapaan maan',
    blockedOutsideTown: 'Rakennettava kaupungin lähelle',
    blockedTownLimit: 'Kaupungin enimmäismäärä täynnä',
    nothingToDemolish: 'Ei purettavaa',
    protectedStructure: 'Teollisuutta ei voi purkaa',
    tileInfo: 'Ruutu ({x}, {y}) · Korkeus {h}',
    blockedBuilding: 'Rakennus tiellä',
    tileInfo: 'Ruutu ({x}, {y}) · Korkeus {h}',
    blockedBuilding: 'Rakennus tiellä',
    blockedTrack: 'Kisko tai silta tiellä'
  },
  tools: {
    inspect: 'Tutki',
    rail: 'Kisko',
    town: 'Palvelut',
    station: 'Asema',
    depot: 'Varikko',
    demolish: 'Pura',
    terraform: 'Maansiirto',
    signal: 'Opastin',
    finance: 'Talous',
    track: 'Rata'
  },
  terrain: {
    water: 'Vesi',
    flat: 'Tasainen',
    slope: 'Rinne'
  },
  trees: {
    spruce: 'Kuusi',
    pine: 'Mänty',
    birch: 'Koivu'
  },
  cargos: {
    timber: 'Puutavara',
    coal: 'Hiili',
    passengers: 'Matkustajat',
    mail: 'Posti',
    goods: 'Tavara'
  },
  vehicles: {
    steamPioneer: 'K3 Höyryveturi',
    steamHeavy: 'Hr1 Raskas höyryveturi',
    timberWagon: 'Puutavaravaunu',
    coalWagon: 'Hiilivaunu',
    passengerCoach: 'Matkustajavaunu',
    mailVan: 'Postivaunu',
    goodsBoxcar: 'Umpitavaravaunu',
    loggingTruck1935: '1935 Tukki-auto'
  },
  industries: {
    forest: 'Talousmetsä',
    sawmill: 'Saha',
    coalMine: 'Hiilikaivos',
    powerPlant: 'Voimalaitos',
    accepts: 'Vastaanottaa',
    production: 'Tuotanto & varasto',
    none: 'Ei mitään',
    monthlyOutput: '{n} / kk',
    powerSinkHint: 'Kuluttaa toimitettua hiiltä alueen sähköistykseen.'
  },
  stations: {
    waiting: 'Odottava rahti',
    noWaiting: 'Ei odottavaa rahtia vielä. Rahtia saapuu kuukausittain läheisistä kaupungeista ja tehtaista.'
  },
  towns: {
    park: 'Kaupunginpuisto',
    cinema: 'Elokuvateatteri',
    hotel: 'Hotelli',
    pop: '{n} as.',
    mo: 'kk',
    builtServices: 'Rakennetut palvelut & viihde',
    buildNewService: 'Rakenna viihde- tai palvelurakennus',
    noStructuresYet: 'Ei vielä omia rakennuksia. Lisää alta kasvattaaksesi matkustajia ja kaupunkia.'
  },
  depot: {
    title: 'Veturivarikko',
    empty: 'Varikossa ei ole junia. Osta alta veturi ja liitä siihen vaunuja.',
    noWagonsYet: 'Valitse alta Vaunut liittääksesi vaunuja (napauta vaunua myydäksesi)',
    tapToRemoveWagon: 'Napauta irrottaaksesi ja myydäksesi vaunun',
    launch: 'Lähetä',
    recall: 'Varikolle',
    editOrders: 'Reitti',
    onLine: 'Radalla olevat tämän varikon junat',
    enginesTab: 'Veturit',
    wagonsTab: 'Vaunut',
    buyEngineFirst: 'Osta tai kutsu ensin veturi varikolle liittääksesi vaunuja.'
  },
  orders: {
    fleetBtn: 'Junat',
    windowTitle: 'Juna {name}',
    noTrains: 'Ei vielä junia. Osta veturi napauttamalla varikkoa.',
    statusInDepot: 'Varikossa #{id}',
    statusStopped: 'Pysäytetty',
    statusHeadingDepot: 'Varikolle #{id} · {speed} km/h',
    statusLoading: 'Lastaa asemalla {station}',
    statusRunningTo: 'Kohde {station} · {speed} km/h',
    statusFreeRoam: 'Vapaa ajo · {speed} km/h',
    run: 'Aja',
    stop: 'Pysäytä',
    reverse: 'Käännä',
    goToDepot: 'Varikolle',
    cancelDepot: 'Peru varikko',
    openDepot: 'Avaa varikko',
    ordersTitle: 'Reittikäskyt',
    noOrders: 'Ei reittikäskyjä (pysähtyy kaikilla asemilla). Lisää pysäkkejä alta:',
    pickOnMap: 'Valitse kartalta',
    pickingHint: 'Napauta mitä tahansa asemaa kartalla lisätäksesi pysäkin',
    donePicking: 'Valmis',
    noStationsBuilt: 'Rakenna ensin asemia antaaksesi reittikäskyjä.',
    actionNormal: 'Lastaa & pura',
    actionFullLoad: 'Täysi kuorma',
    actionUnload: 'Vain purku',
    skipOrder: 'Ohita',
    noDepotFound: 'Tällä radalla ei ole saavutettavaa varikkoa'
  },
  naming: {
    fallbackTown: 'Laakso',
    compassCentral: 'Keskusta',
    compassNorth: 'Pohjoinen',
    compassEast: 'Itä',
    compassSouth: 'Etelä',
    compassWest: 'Länsi',
    industryPattern: '{town} {industry}',
    stationIndustryPattern: '{town} {industry} asema',
    stationCompassPattern: '{town} {compass} asema',
    shortForest: 'Metsä',
    shortSawmill: 'Saha',
    shortCoalMine: 'Kaivos',
    shortPowerPlant: 'Voimala'
  }
};
