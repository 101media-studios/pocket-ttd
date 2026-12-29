import type { VehicleDef } from './types';

/**
 * Add new steam, diesel, or electric locomotives here.
 * Any entry with introYear <= currentYear automatically appears in the depot!
 */
export const RAIL_LOCOMOTIVES: readonly VehicleDef[] = [
  {
    id: 'loco_steam_k3',
    domain: 'rail',
    role: 'engine',
    nameKey: 'vehicles.steamPioneer',
    introYear: 1928,
    retireYear: 1958,
    cost: 1200,
    runningCostPerYear: 180,
    weightTons: 58,
    maxSpeed: 2.5,
    traction: 'steam',
    powerHp: 650,
    visualKind: 'steam_pioneer',
    accentColor: 0x1d4d3a
  },
  {
    id: 'loco_steam_heavy',
    domain: 'rail',
    role: 'engine',
    nameKey: 'vehicles.steamHeavy',
    introYear: 1930,
    retireYear: 1964,
    cost: 1850,
    runningCostPerYear: 260,
    weightTons: 84,
    maxSpeed: 3.3,
    traction: 'steam',
    powerHp: 1150,
    visualKind: 'steam_heavy',
    accentColor: 0x7a2420
  }
];
