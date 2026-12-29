import type { VehicleDef } from './types';

/**
 * Add new freight wagons or passenger coaches here.
 * Each wagon defines its own cargoType, capacity, weight, and 3D visualKind.
 */
export const RAIL_WAGONS: readonly VehicleDef[] = [
  {
    id: 'wagon_timber_1930',
    domain: 'rail',
    role: 'wagon',
    nameKey: 'vehicles.timberWagon',
    introYear: 1925,
    retireYear: 2050,
    cost: 240,
    runningCostPerYear: 15,
    weightTons: 14,
    maxSpeed: 5.0,
    cargoType: 'timber',
    capacity: 22,
    visualKind: 'wagon_timber',
    accentColor: 0x7c4f2b
  },
  {
    id: 'wagon_coal_1930',
    domain: 'rail',
    role: 'wagon',
    nameKey: 'vehicles.coalWagon',
    introYear: 1925,
    retireYear: 2050,
    cost: 260,
    runningCostPerYear: 16,
    weightTons: 15,
    maxSpeed: 5.0,
    cargoType: 'coal',
    capacity: 25,
    visualKind: 'wagon_coal',
    accentColor: 0x45494e
  },
  {
    id: 'wagon_passenger_1930',
    domain: 'rail',
    role: 'wagon',
    nameKey: 'vehicles.passengerCoach',
    introYear: 1925,
    retireYear: 1975,
    cost: 340,
    runningCostPerYear: 25,
    weightTons: 22,
    maxSpeed: 6.0,
    cargoType: 'passengers',
    capacity: 32,
    visualKind: 'wagon_passenger',
    accentColor: 0x294c66
  },
  {
    id: 'wagon_mail_1930',
    domain: 'rail',
    role: 'wagon',
    nameKey: 'vehicles.mailVan',
    introYear: 1925,
    retireYear: 1980,
    cost: 300,
    runningCostPerYear: 20,
    weightTons: 18,
    maxSpeed: 6.0,
    cargoType: 'mail',
    capacity: 20,
    visualKind: 'wagon_mail',
    accentColor: 0x9e7422
  },
  {
    id: 'wagon_goods_1930',
    domain: 'rail',
    role: 'wagon',
    nameKey: 'vehicles.goodsBoxcar',
    introYear: 1925,
    retireYear: 2050,
    cost: 280,
    runningCostPerYear: 18,
    weightTons: 16,
    maxSpeed: 5.5,
    cargoType: 'goods',
    capacity: 24,
    visualKind: 'wagon_boxcar',
    accentColor: 0x8c3b2b
  }
];
