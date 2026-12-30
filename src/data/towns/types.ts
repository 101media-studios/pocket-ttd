export type HouseZone = 'landmark' | 'core' | 'mid' | 'outer';

export type HouseVisualKind =
  | 'town_square'
  | 'clock_tower'
  | 'church'
  | 'cottage'
  | 'timber_house'
  | 'corner_shop'
  | 'row_houses'
  | 'brick_tenement'
  | 'villa'
  | 'market_hall'
  | 'courtyard_block'
  | 'office_block';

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
