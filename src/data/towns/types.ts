export type HouseVisualTier = 'cottage' | 'townhouse' | 'modern_block';
export type PlayerStructureVisualKind = 'park' | 'cinema' | 'hotel';

export type PlayerStructureNameKey =
  | 'towns.park'
  | 'towns.cinema'
  | 'towns.hotel';

export interface TownHouseTierDef {
  tier: number;
  minYear: number;
  populationCapacity: number;
  visualTier: HouseVisualTier;
  wallColor: number;
  roofColor: number;
}

export interface PlayerTownStructureDef {
  id: string;
  nameKey: PlayerStructureNameKey;
  icon: string;
  introYear: number;
  maxPerTown: number;
  visualKind: PlayerStructureVisualKind;
  primaryColor: number;
  accentColor: number;
}
