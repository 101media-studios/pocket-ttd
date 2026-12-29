import type { VehicleDef } from './types';

export const RAIL_WAGONS: readonly VehicleDef[] = [
  {
    id: 'wagon_timber_1930',
    domain: 'rail',
    role: 'wagon',
    nameKey: 'vehicles.timberWagon',
    introYear: 1925,
    retireYear: 2050,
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
    weightTons: 16,
    maxSpeed: 5.5,
    cargoType: 'goods',
    capacity: 24,
    visualKind: 'wagon_boxcar',
    accentColor: 0x8c3b2b
  }
];
