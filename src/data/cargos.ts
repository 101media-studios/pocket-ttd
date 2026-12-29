export type CargoId = 'passengers' | 'mail' | 'timber' | 'coal' | 'goods';

export interface CargoDef {
  id: CargoId;
  nameKey:
    | 'cargos.passengers'
    | 'cargos.mail'
    | 'cargos.timber'
    | 'cargos.coal'
    | 'cargos.goods';
  icon: string;
  color: number;
  baseRate: number;
}

export const CARGOS: Record<CargoId, CargoDef> = {
  timber: {
    id: 'timber',
    nameKey: 'cargos.timber',
    icon: '🪵',
    color: 0x9c6b3b,
    baseRate: 14
  },
  coal: {
    id: 'coal',
    nameKey: 'cargos.coal',
    icon: '🪨',
    color: 0x2a2d30,
    baseRate: 16
  },
  passengers: {
    id: 'passengers',
    nameKey: 'cargos.passengers',
    icon: '🧑',
    color: 0x2f5d8a,
    baseRate: 12
  },
  mail: {
    id: 'mail',
    nameKey: 'cargos.mail',
    icon: '✉️',
    color: 0xc99a2e,
    baseRate: 15
  },
  goods: {
    id: 'goods',
    nameKey: 'cargos.goods',
    icon: '📦',
    color: 0x8f3d2f,
    baseRate: 18
  }
};
