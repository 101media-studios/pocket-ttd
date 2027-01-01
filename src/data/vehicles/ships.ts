import type { VehicleDef } from './types';

export type ShipCategory = 'ferry' | 'cargo' | 'fishing' | 'tanker';

export interface ShipSpec extends VehicleDef {
  shipCategory: ShipCategory;
  holdCargos: readonly NonNullable<VehicleDef['cargoType']>[];
  capacity: number;
  powerHp: number;
}

export const SHIPS: readonly ShipSpec[] = [
  {
    id: 'ship_ferry_1930',
    domain: 'water',
    role: 'engine',
    shipCategory: 'ferry',
    nameKey: 'vehicles.shipFerry1930',
    introYear: 1930,
    retireYear: 1978,
    weightTons: 65,
    powerHp: 260,
    maxSpeed: 1.55,
    traction: 'steam',
    cargoType: 'passengers',
    holdCargos: ['passengers', 'mail'],
    capacity: 64,
    visualKind: 'ship_ferry',
    accentColor: 0x2563eb
  },
  {
    id: 'ship_barge_timber_1930',
    domain: 'water',
    role: 'engine',
    shipCategory: 'cargo',
    nameKey: 'vehicles.shipTimberBarge1930',
    introYear: 1930,
    retireYear: 1982,
    weightTons: 85,
    powerHp: 380,
    maxSpeed: 1.18,
    traction: 'steam',
    cargoType: 'timber',
    holdCargos: ['timber'],
    capacity: 72,
    visualKind: 'ship_barge',
    accentColor: 0x9c6b3b
  },
  {
    id: 'ship_barge_coal_1930',
    domain: 'water',
    role: 'engine',
    shipCategory: 'cargo',
    nameKey: 'vehicles.shipCoalBarge1930',
    introYear: 1930,
    retireYear: 1982,
    weightTons: 90,
    powerHp: 410,
    maxSpeed: 1.15,
    traction: 'steam',
    cargoType: 'coal',
    holdCargos: ['coal'],
    capacity: 72,
    visualKind: 'ship_barge',
    accentColor: 0x334155
  },
  {
    id: 'ship_freighter_goods_1930',
    domain: 'water',
    role: 'engine',
    shipCategory: 'cargo',
    nameKey: 'vehicles.shipGoodsFreighter1930',
    introYear: 1930,
    retireYear: 1988,
    weightTons: 80,
    powerHp: 360,
    maxSpeed: 1.28,
    traction: 'steam',
    cargoType: 'goods',
    holdCargos: ['goods'],
    capacity: 68,
    visualKind: 'ship_barge',
    accentColor: 0x8f3d2f
  },
  {
    id: 'ship_trawler_coastal_1930',
    domain: 'water',
    role: 'engine',
    shipCategory: 'fishing',
    nameKey: 'vehicles.shipCoastalTrawler1930',
    introYear: 1930,
    retireYear: 1975,
    weightTons: 42,
    /** Light engine: breezes with coastal fish (0.8t), bogs down heavily if loaded with heavy tuna (2.2t)! */
    powerHp: 170,
    maxSpeed: 1.42,
    traction: 'motor',
    cargoType: 'fish',
    holdCargos: ['fish', 'tuna'],
    capacity: 36,
    visualKind: 'ship_trawler',
    accentColor: 0x0ea5e9
  },
  {
    id: 'ship_whaler_1935',
    domain: 'water',
    role: 'engine',
    shipCategory: 'fishing',
    nameKey: 'vehicles.shipWhaler1935',
    introYear: 1935,
    retireYear: 1986,
    weightTons: 135,
    /** High-torque steam plant built to haul 5.5t whale catches */
    powerHp: 780,
    maxSpeed: 1.24,
    traction: 'steam',
    cargoType: 'whale',
    holdCargos: ['whale'],
    capacity: 22,
    visualKind: 'ship_whaler',
    accentColor: 0x1e3a5f
  },
  {
    id: 'ship_trawler_ocean_1938',
    domain: 'water',
    role: 'engine',
    shipCategory: 'fishing',
    nameKey: 'vehicles.shipOceanTrawler1938',
    introYear: 1938,
    retireYear: 2010,
    weightTons: 74,
    /** Strong diesel engine: hauls full tuna catches at full cruising speed */
    powerHp: 460,
    maxSpeed: 1.52,
    traction: 'diesel',
    cargoType: 'tuna',
    holdCargos: ['fish', 'tuna'],
    capacity: 52,
    visualKind: 'ship_trawler',
    accentColor: 0x0284c7
  },
  {
    id: 'ship_tanker_oil_1950',
    domain: 'water',
    role: 'engine',
    shipCategory: 'tanker',
    nameKey: 'vehicles.shipOilTanker1950',
    introYear: 1950,
    retireYear: 2030,
    weightTons: 140,
    powerHp: 740,
    maxSpeed: 1.32,
    traction: 'diesel',
    cargoType: 'crude_oil',
    holdCargos: ['crude_oil'],
    capacity: 96,
    visualKind: 'ship_tanker',
    accentColor: 0xd97706
  }
];

const SHIP_BY_ID = new Map<string, ShipSpec>(SHIPS.map((s) => [s.id, s]));

export function getShipSpec(id: string): ShipSpec | undefined {
  return SHIP_BY_ID.get(id);
}

export function getAvailableShips(year: number): ShipSpec[] {
  return SHIPS.filter((s) => year >= s.introYear && year <= s.retireYear);
}
