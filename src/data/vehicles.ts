export interface LocomotiveDef {
  id: string;
  nameKey: 'vehicles.steam1930';
  introYear: number;
  cost: number;
  runningCostPerYear: number;
  /** Tiles per second at 1x speed */
  maxSpeed: number;
}

export interface WagonDef {
  id: string;
  nameKey: 'vehicles.timberWagon';
  introYear: number;
  cost: number;
  capacity: number;
}

export const LOCOMOTIVES: Record<string, LocomotiveDef> = {
  steam_1930: {
    id: 'steam_1930',
    nameKey: 'vehicles.steam1930',
    introYear: 1930,
    cost: 1200,
    runningCostPerYear: 180,
    maxSpeed: 2.6
  }
};

export const WAGONS: Record<string, WagonDef> = {
  timber_1930: {
    id: 'timber_1930',
    nameKey: 'vehicles.timberWagon',
    introYear: 1930,
    cost: 250,
    capacity: 20
  }
};

export function getConsistCost(locoId: string, wagonId: string, wagonCount: number): number {
  const loco = LOCOMOTIVES[locoId];
  const wagon = WAGONS[wagonId];
  if (!loco || !wagon) return 0;
  return loco.cost + wagon.cost * wagonCount;
}
