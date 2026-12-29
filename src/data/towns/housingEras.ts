import type { TownHouseTierDef } from './types';

export const TOWN_HOUSE_TIERS: readonly TownHouseTierDef[] = [
  {
    tier: 1,
    minYear: 1900,
    populationCapacity: 35,
    visualTier: 'cottage',
    wallColor: 0x9c4a38,
    roofColor: 0x3e3a37
  },
  {
    tier: 2,
    minYear: 1930,
    populationCapacity: 75,
    visualTier: 'townhouse',
    wallColor: 0xcab99f,
    roofColor: 0x4b382e
  },
  {
    tier: 3,
    minYear: 1975,
    populationCapacity: 160,
    visualTier: 'modern_block',
    wallColor: 0xcfd6dc,
    roofColor: 0x3c4650
  }
];
