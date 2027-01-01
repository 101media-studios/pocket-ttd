export type CargoId =
  | 'passengers'
  | 'mail'
  | 'timber'
  | 'coal'
  | 'goods'
  | 'fish'
  | 'tuna'
  | 'whale'
  | 'crude_oil';

export interface CargoDef {
  id: CargoId;
  nameKey:
    | 'cargos.passengers'
    | 'cargos.mail'
    | 'cargos.timber'
    | 'cargos.coal'
    | 'cargos.goods'
    | 'cargos.fish'
    | 'cargos.tuna'
    | 'cargos.whale'
    | 'cargos.crudeOil';
  icon: string;
  color: number;
}

export const CARGOS: Record<CargoId, CargoDef> = {
  timber: {
    id: 'timber',
    nameKey: 'cargos.timber',
    icon: '🪵',
    color: 0x9c6b3b
  },
  coal: {
    id: 'coal',
    nameKey: 'cargos.coal',
    icon: '🪨',
    color: 0x2a2d30
  },
  passengers: {
    id: 'passengers',
    nameKey: 'cargos.passengers',
    icon: '🧑',
    color: 0x2f5d8a
  },
  mail: {
    id: 'mail',
    nameKey: 'cargos.mail',
    icon: '✉️',
    color: 0xc99a2e
  },
  goods: {
    id: 'goods',
    nameKey: 'cargos.goods',
    icon: '📦',
    color: 0x8f3d2f
  },
  fish: {
    id: 'fish',
    nameKey: 'cargos.fish',
    icon: '🐟',
    color: 0x38bdf8
  },
  tuna: {
    id: 'tuna',
    nameKey: 'cargos.tuna',
    icon: '🐠',
    color: 0x0284c7
  },
  whale: {
    id: 'whale',
    nameKey: 'cargos.whale',
    icon: '🐋',
    color: 0x1e3a5f
  },
  crude_oil: {
    id: 'crude_oil',
    nameKey: 'cargos.crudeOil',
    icon: '🛢️',
    color: 0x1f2937
  }
};
