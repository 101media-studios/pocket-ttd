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
    buyTrain: 'Buy Steam Train',
    en.ts: blockedBuilding: 'Blocked by building',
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
    en.ts: track: 'Track',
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
  vehicles: {
    steam1930: '1930 Steam Locomotive',
    timberWagon: 'Timber Wagon'
  }
} as const;

type DeepString<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepString<T[K]>;
};

export type TranslationDict = DeepString<typeof en>;
