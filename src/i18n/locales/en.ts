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
    blockedFlat: 'Requires flat empty land',
    nothingToDemolish: 'Nothing to demolish',
    protectedStructure: 'Cannot demolish industry',
    tileInfo: 'Tile ({x}, {y}) · Elev {h}',
    blockedBuilding: 'Blocked by building'
  },
  tools: {
    inspect: 'Inspect',
    rail: 'Rail',
    station: 'Station',
    depot: 'Depot',
    demolish: 'Demolish',
    terraform: 'Terraform',
    signal: 'Signal',
    finance: 'Finance',
    track: 'Track'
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
  depot: {
    title: 'Train Depot',
    empty: 'No trains inside depot. Buy a locomotive below to assemble a consist.',
    noWagonsYet: 'Tap Wagons below to attach cars (tap wagon icon to sell)',
    tapToRemoveWagon: 'Tap to detach & sell wagon',
    launch: 'Launch',
    recall: 'Recall',
    onLine: 'Active trains from this depot',
    enginesTab: 'Locomotives',
    wagonsTab: 'Wagons',
    buyEngineFirst: 'Buy or recall a locomotive first to attach wagons.'
  }
} as const;

type DeepString<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepString<T[K]>;
};

export type TranslationDict = DeepString<typeof en>;
