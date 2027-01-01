export type DepositKind = 'coal' | 'iron_ore' | 'gold' | 'silver' | 'crude_oil';

export interface DepositDef {
  id: DepositKind;
  nameKey: string;
  icon: string;
  /** IndustryDef.id built when a wealthy town develops this deposit (null = future era/chain) */
  industryDefId: string | null;
  minElevation: number;
  maxElevation: number;
  /** Relative spawn weight on map generation */
  spawnWeight: number;
  markerColor: number;
  accentColor: number;
}

export const DEPOSIT_DEFS: readonly DepositDef[] = [
  {
    id: 'coal',
    nameKey: 'deposits.coal',
    icon: '🪨',
    industryDefId: 'coal_mine',
    minElevation: 2,
    maxElevation: 7,
    spawnWeight: 14,
    markerColor: 0x26292e,
    accentColor: 0x64748b
  },
  {
    id: 'iron_ore',
    nameKey: 'deposits.ironOre',
    icon: '⛏️',
    industryDefId: null,
    minElevation: 3,
    maxElevation: 8,
    spawnWeight: 8,
    markerColor: 0x7c3a27,
    accentColor: 0xb45309
  },
  {
    id: 'crude_oil',
    nameKey: 'deposits.crudeOil',
    icon: '🛢️',
    industryDefId: null,
    minElevation: 2,
    maxElevation: 3,
    spawnWeight: 6,
    markerColor: 0x1e293b,
    accentColor: 0x38bdf8
  },
  {
    id: 'silver',
    nameKey: 'deposits.silver',
    icon: '🥈',
    industryDefId: null,
    minElevation: 4,
    maxElevation: 9,
    spawnWeight: 4,
    markerColor: 0x94a3b8,
    accentColor: 0xe2e8f0
  },
  {
    id: 'gold',
    nameKey: 'deposits.gold',
    icon: '🥇',
    industryDefId: null,
    minElevation: 5,
    maxElevation: 10,
    spawnWeight: 3,
    markerColor: 0xd97706,
    accentColor: 0xfacc15
  }
];

const DEPOSIT_BY_ID = new Map<DepositKind, DepositDef>(
  DEPOSIT_DEFS.map((d) => [d.id, d])
);

export function getDepositDef(kind: DepositKind): DepositDef {
  return DEPOSIT_BY_ID.get(kind) ?? DEPOSIT_DEFS[0];
}
