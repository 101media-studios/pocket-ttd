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

/**
 * Central spatial spacing rules (in Euclidean tiles on a standard 128x128 map).
 * Automatically scaled down slightly on 64x64 maps and up on 256x256 / 512x512 maps.
 */
export const INDUSTRY_SPACING = {
  /** Minimum center-to-center distance between ANY two industries */
  minIndustryDist: 18,
  /** Minimum center-to-center distance between two industries of the SAME type */
  minSameIndustryDist: 28,
  /** Empty tile buffer kept clear between any industry footprint and town houses */
  industryTownHouseBuffer: 4,

  /** Minimum distance between two different resource deposits */
  minDepositToDepositDist: 18,
  /** Minimum distance between two deposits of the SAME resource kind */
  minSameDepositDist: 26,
  /** Minimum distance from a deposit to any unrelated industry */
  minDepositToIndustryDist: 16,
  /** Minimum distance from a deposit to an industry of its own chain (e.g. coal <-> coal_mine) */
  minDepositToMatchingIndustryDist: 26,
  /** Minimum distance from a deposit to a town center */
  minDepositToTownCenterDist: 11,
  /** Empty tile buffer between a deposit marker and town houses */
  depositTownHouseBuffer: 5,

  /** Search ring around town center when a wealthy town builds a non-mine factory */
  townInvestMinRadius: 9,
  townInvestMaxRadius: 26,
  /** Cap on total active industries relative to initial map target count (prevents overcrowding) */
  maxMapIndustryMultiplier: 1.5
} as const;

export function getSpacingScale(mapWidth: number, mapHeight: number): number {
  const minDim = Math.min(mapWidth, mapHeight);
  if (minDim <= 64) return 0.68;
  if (minDim <= 128) return 1.0;
  if (minDim <= 256) return 1.28;
  return 1.45;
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
