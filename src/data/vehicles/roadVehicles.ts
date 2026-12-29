import type { VehicleDef } from './types';

/**
 * Ready-made catalog for upcoming road depots (trucks & buses).
 */
export const ROAD_VEHICLES: readonly VehicleDef[] = [
  {
    id: 'road_logging_1935',
    domain: 'road',
    role: 'engine',
    nameKey: 'vehicles.loggingTruck1935',
    introYear: 1935,
    retireYear: 1968,
    cost: 520,
    runningCostPerYear: 75,
    weightTons: 8,
    maxSpeed: 2.1,
    traction: 'motor',
    powerHp: 95,
    cargoType: 'timber',
    capacity: 12,
    visualKind: 'truck_flatbed',
    accentColor: 0x3b5c45
  }
];
