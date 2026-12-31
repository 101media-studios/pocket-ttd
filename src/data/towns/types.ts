export type HouseZone = 'landmark' | 'core' | 'mid' | 'outer';

export type TownArchetype = 'coastal' | 'mountain' | 'industrial' | 'market' | 'woodland';

export type TownLayoutStyle =
  | 'waterfront'
  | 'terrace_spine'
  | 'dense_grid'
  | 'boulevard_cross'
  | 'hamlet_branches';

export type HouseVisualKind =
  | 'town_square'
  | 'clock_tower'
  | 'church'
  | 'harbor_lighthouse'
  | 'mountain_chapel'
  | 'water_tower'
  | 'cottage'
  | 'timber_house'
  | 'alpine_chalet'
  | 'boathouse_row'
  | 'corner_shop'
  | 'row_houses'
  | 'brick_tenement'
  | 'brick_mill'
  | 'villa'
  | 'market_hall'
  | 'courtyard_block'
  | 'office_block';

export interface TownArchetypeDef {
  id: TownArchetype;
  nameKey: string;
  icon: string;
  layoutStyle: TownLayoutStyle;
  /** Fill probability multipliers for (core, mid, outer) rings */
  fillDensity: readonly [number, number, number];
  /** Relative spawn weight multipliers by building visualKind (defaults to 1.0) */
  visualWeights: Partial<Record<HouseVisualKind, number>>;
}

export interface TownHouseDef {
  id: string;
  /** Minimum game year when this building can appear */
  eraStartYear: number;
  /** Footprint size in tiles (can be rotated 90° when placed) */
  width: number;
  height: number;
  /** Number of residents contributed to town population (easy to rebalance) */
  populationCapacity: number;
  zone: HouseZone;
  /** Relative spawn weight within its zone */
  weight: number;
  visualKind: HouseVisualKind;
  wallColor: number;
  roofColor: number;
  accentColor: number;
  stories: number;
  /** Optional restriction to specific town archetypes (omit for universal buildings) */
  archetypes?: readonly TownArchetype[];
}

export interface PlayerTownStructureDef {
  id: string;
  nameKey: string;
  icon: string;
  introYear: number;
  maxPerTown: number;
  visualKind: 'park' | 'cinema' | 'hotel';
  primaryColor: number;
  accentColor: number;
}
