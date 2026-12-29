export const en = {
  app: {
    title: 'Pocket Transport Tycoon'
  },
  hud: {
    pause: 'Pause',
    speed1x: '1x',
    speed2x: '2x',
    speed4x: '4x',
    rotate: 'Rotate',
    grid: 'Grid',
    newMap: 'New Map',
    build: 'Build',
    demolish: 'Demolish',
    cancel: 'Cancel',
    raise: 'Raise',
    lower: 'Lower',
    notEnoughCash: 'Not enough cash',
    selectEndTile: 'Tap end tile for track',
    blockedSlope: 'Slope too steep',
    blockedWater: 'Cannot cross water here',
    blockedBridge: 'Blocked by bridge',
    blockedTunnel: 'Tunnel underneath',
    blockedFlat: 'Requires flat empty land',
    blockedOutsideTown: 'Must build near a town',
    blockedTownLimit: 'Max built in this town',
    nothingToDemolish: 'Nothing to demolish',
    protectedStructure: 'Cannot demolish industry',
    tileInfo: 'Tile ({x}, {y}) · Elev {h}',
    blockedBuilding: 'Blocked by building',
    blockedTrack: 'Track or bridge in the way'
  },
  tools: {
    inspect: 'Inspect',
    rail: 'Rail',
    town: 'Civic',
    station: 'Station',
    depot: 'Depot',
    tunnel: 'Tunnel',
    demolish: 'Demolish',
    terraform: 'Terraform',
    signal: 'Signal',
    finance: 'Finance',
    track: 'Track'
  },
  tunnels: {
    needSlope: 'Tap a straight hillside slope to bore a tunnel',
    noExit: 'No matching opposite slope on the other side of the hill',
    tooLong: 'Tunnel is too long',
    blockedPortal: 'Tunnel entrance or exit is blocked',
    conflict: 'Intersects another tunnel',
    trainInside: 'Train inside tunnel',
    demolishTunnel: 'Demolish Tunnel ({len} tiles)',
    inspectInfo: 'Rail Tunnel · {len} tiles · Elev {h}'
  },
  signals: {
    modeTwoWay: '2-Way',
    modeOneWayA: '1-Way A',
    modeOneWayB: '1-Way B',
    applyDir: 'Update',
    needTrack: 'Place on an existing track tile',
    noJunction: 'Cannot place signal on a switch or crossing',
    noStationDepot: 'Cannot place signal on a station or depot',
    demolishSignal: 'Remove Signal',
    inspectInfo: 'Signal ({dir}) · Block #{a} / #{b} · {state}',
    stateClear: 'Clear',
    stateOccupied: 'Occupied'
  },
  terrain: {
    water: 'Water',
    flat: 'Flat',
    slope: 'Slope'
  },
  trees: {
    spruce: 'Spruce',
    pine: 'Pine',
    birch: 'Birch'
  },
  cargos: {
    timber: 'Timber',
    coal: 'Coal',
    passengers: 'Passengers',
    mail: 'Mail',
    goods: 'Goods'
  },
  vehicles: {
    steamPioneer: 'K3 Pioneer Steam',
    steamHeavy: 'Hr1 Heavy Steam',
    timberWagon: 'Timber Flatcar',
    coalWagon: 'Coal Hopper',
    passengerCoach: 'Wooden Coach',
    mailVan: 'Mail Van',
    goodsBoxcar: 'Goods Boxcar',
    loggingTruck1935: '1935 Logging Truck'
  },
  industries: {
    forest: 'Logging Forest',
    sawmill: 'Sawmill',
    coalMine: 'Coal Mine',
    powerPlant: 'Power Plant',
    accepts: 'Accepts',
    production: 'Output & Storage',
    none: 'None',
    monthlyOutput: '{n} / month',
    powerSinkHint: 'Consumes delivered coal to power regional growth.'
  },
  stations: {
    waiting: 'Waiting Cargo',
    noWaiting: 'No cargo waiting yet. Cargo arrives monthly from nearby towns and industries.'
  },
  towns: {
    park: 'City Park',
    cinema: 'Cinema',
    hotel: 'Grand Hotel',
    pop: 'Pop {n}',
    mo: 'mo',
    builtServices: 'Player-Built Town Buildings',
    buildNewService: 'Build Entertainment & Civic',
    noStructuresYet: 'None built yet. Add buildings below to boost passengers & growth.'
  },
  depot: {
    title: 'Train Depot',
    empty: 'No trains inside depot. Buy a locomotive below to assemble a consist.',
    noWagonsYet: 'Tap Wagons below to attach cars (tap wagon icon to sell)',
    tapToRemoveWagon: 'Tap to detach & sell wagon',
    launch: 'Launch',
    recall: 'Recall',
    editOrders: 'Orders',
    onLine: 'Active trains from this depot',
    enginesTab: 'Locomotives',
    wagonsTab: 'Wagons',
    buyEngineFirst: 'Buy or recall a locomotive first to attach wagons.'
  },
  fleet: {
    title: 'Vehicles',
    tabRail: 'Trains',
    tabRoad: 'Road',
    tabShip: 'Ships',
    tabAir: 'Air',
    noTrains: 'No trains owned yet. Tap a Depot to buy a locomotive.',
    comingSoon: 'No vehicles in this category yet.',
    backToFleet: 'List'
  },
  orders: {
    fleetBtn: 'Trains',
    windowTitle: 'Train {name}',
    noTrains: 'No trains owned yet. Tap a Depot to buy a locomotive.',
    statusInDepot: 'In Depot #{id}',
    statusStopped: 'Stopped',
    statusStalled: 'Stalled on uphill (too heavy!)',
    stalledWarning:
      'Too heavy for this hill! Reverse back to a depot and remove wagons or use a stronger locomotive.',
    statusWaitingSignal: 'Waiting at red signal ({seconds}s)',
    deadlockWarning:
      'Long wait at signal — possible deadlock! Add a passing siding or tap Reverse.',
    statusCrashed: 'Crashed! Clearing wreck ({seconds}s)',
    crashedWarning:
      'Destroyed in a collision! Wreckage blocks this signal block until cleared.',
    crashToast: 'Train crash! Train {a} & Train {b} collided!',
    statusHeadingDepot: 'To Depot #{id} · {speed} km/h',
    statusLoading: 'Loading at {station}',
    statusRunningTo: 'To {station} · {speed} km/h',
    statusFreeRoam: 'Free roam · {speed} km/h',
    slopeUphill: 'Uphill',
    slopeDownhill: 'Downhill',
    massAndPower: '{tons} t · {hp} hp',
    liveUpkeep: '{cost}/yr (×{mult})',
    thisYear: 'This yr',
    lastYear: 'Last yr',
    incomeShort: 'In',
    costShort: 'Cost',
    run: 'Run',
    stop: 'Stop',
    reverse: 'Reverse',
    goToDepot: 'Depot',
    cancelDepot: 'Cancel Depot',
    openDepot: 'Open Depot',
    ordersTitle: 'Route Orders',
    noOrders: 'No route orders (stops at all stations). Add stops below:',
    pickOnMap: 'Tap on Map',
    pickingHint: 'Tap any station on the map to add a stop',
    donePicking: 'Done',
    noStationsBuilt: 'Build stations first to assign route orders.',
    actionNormal: 'Load & Unload',
    actionFullLoad: 'Full Load',
    actionUnload: 'Unload Only',
    skipOrder: 'Skip',
    noDepotFound: 'No reachable depot on this track'
  },
  naming: {
    fallbackTown: 'Valley',
    compassCentral: 'Central',
    compassNorth: 'North',
    compassEast: 'East',
    compassSouth: 'South',
    compassWest: 'West',
    industryPattern: '{town} {industry}',
    stationIndustryPattern: '{town} {industry} Station',
    stationCompassPattern: '{town} {compass} Station',
    shortForest: 'Forest',
    shortSawmill: 'Sawmill',
    shortCoalMine: 'Mine',
    shortPowerPlant: 'Plant'
  },
  finance: {
    title: 'Company Finances',
    cash: 'Cash',
    loan: 'Loan',
    interestRate: 'Interest rate: {rate}% / year',
    category: 'Category',
    deliveryIncome: 'Cargo Income',
    incomeRail: 'Trains',
    incomeRoad: 'Road Vehicles',
    incomeShip: 'Ships',
    incomeAir: 'Aircraft',
    construction: 'Construction',
    vehicles: 'Vehicles',
    runningCosts: 'Running Costs',
    loanInterest: 'Loan Interest',
    netTotal: 'Net Profit',
    borrow: 'Borrow +{amount}',
    repay: 'Repay -{amount}',
    deliveredToast: 'Cargo delivered +{amount}'
  }
} as const;

type DeepString<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepString<T[K]>;
};

export type TranslationDict = DeepString<typeof en>;
