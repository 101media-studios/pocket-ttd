import type { VehicleDef } from './types';

export const ROAD_VEHICLES: readonly VehicleDef[] = [
  {
    id: 'road_logging_1935',
    domain: 'road',
    role: 'engine',
    nameKey: 'vehicles.loggingTruck1935',
    introYear: 1935,
    retireYear: 1968,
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
