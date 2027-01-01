export type DepositKind =
  | 'coal'
  | 'iron_ore'
  | 'silver'
  | 'crude_oil'
  | 'offshore_oil'
  | 'whale_pod'
  | 'gold'
  | 'lithium';

export interface DepositDef {
  id: DepositKind;
  nameKey: string;
  icon: string;
  /** Game year when surveys reveal this resource on the map */
  discoveryYear: number;
  /** IndustryDef.id built when developed (null = future chain) */
  industryDefId: string | null;
  /** Optional year shown in UI when extraction industry technology unlocks */
  industryUnlockYear: number;
  minElevation: number;
  maxElevation: number;
  /** True when this deposit spawns on open water tiles rather than dry land */
  onWater?: boolean;
  /** Minimum distance in tiles from dry land for offshore deposits */
  minShoreClearance?: number;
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
  minIndustryDist: 18,
  minSameIndustryDist: 28,
  industryTownHouseBuffer: 4,

  minDepositToDepositDist: 18,
  minSameDepositDist: 26,
  minDepositToIndustryDist: 16,
  minDepositToMatchingIndustryDist: 26,
  minDepositToTownCenterDist: 11,
  depositTownHouseBuffer: 5,

  townInvestMinRadius: 9,
  townInvestMaxRadius: 26,
  maxMapIndustryMultiplier: 1.65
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
    discoveryYear: 1930,
    industryDefId: 'coal_mine',
    industryUnlockYear: 1930,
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
    discoveryYear: 1930,
    industryDefId: null,
    industryUnlockYear: 1938,
    minElevation: 3,
    maxElevation: 8,
    spawnWeight: 8,
    markerColor: 0x7c3a27,
    accentColor: 0xb45309
  },
  {
    id: 'silver',
    nameKey: 'deposits.silver',
    icon: '🥈',
    discoveryYear: 1942,
    industryDefId: null,
    industryUnlockYear: 1945,
    minElevation: 4,
    maxElevation: 9,
    spawnWeight: 5,
    markerColor: 0x94a3b8,
    accentColor: 0xe2e8f0
  },
  {
    id: 'crude_oil',
    nameKey: 'deposits.crudeOil',
    icon: '🛢️',
    discoveryYear: 1950,
    industryDefId: null,
    industryUnlockYear: 1950,
    minElevation: 2,
    maxElevation: 3,
    spawnWeight: 6,
    markerColor: 0x1e293b,
    accentColor: 0x38bdf8
  },
  {
    id: 'offshore_oil',
    nameKey: 'deposits.offshoreOil',
    icon: '🛢️',
    discoveryYear: 1950,
    industryDefId: 'oil_rig',
    industryUnlockYear: 1950,
    minElevation: 0,
    maxElevation: 1,
    onWater: true,
    minShoreClearance: 2,
    spawnWeight: 12,
    markerColor: 0x0f172a,
    accentColor: 0xf59e0b
  },
  {
    id: 'whale_pod',
    nameKey: 'deposits.whalePod',
    icon: '🐋',
    discoveryYear: 1930,
    industryDefId: 'whale_grounds',
    industryUnlockYear: 1935,
    minElevation: 0,
    maxElevation: 1,
    onWater: true,
    minShoreClearance: 3,
    spawnWeight: 5,
    markerColor: 0x1e3a5f,
    accentColor: 0x7dd3fc
  },
  {
    id: 'gold',
    nameKey: 'deposits.gold',
    icon: '🥇',
    discoveryYear: 1960,
    industryDefId: null,
    industryUnlockYear: 1960,
    minElevation: 5,
    maxElevation: 10,
    spawnWeight: 4,
    markerColor: 0xd97706,
    accentColor: 0xfacc15
  },
  {
    id: 'lithium',
    nameKey: 'deposits.lithium',
    icon: '🔋',
    discoveryYear: 1985,
    industryDefId: null,
    industryUnlockYear: 1990,
    minElevation: 4,
    maxElevation: 9,
    spawnWeight: 3,
    markerColor: 0x0f766e,
    accentColor: 0x2dd4bf
  }
];

const DEPOSIT_BY_ID = new Map<DepositKind, DepositDef>(
  DEPOSIT_DEFS.map((d) => [d.id, d])
);

export function getDepositDef(kind: DepositKind): DepositDef {
  return DEPOSIT_BY_ID.get(kind) ?? DEPOSIT_DEFS[0];
}
