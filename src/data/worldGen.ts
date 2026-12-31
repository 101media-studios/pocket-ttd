export type MapSizeKey = 64 | 128 | 256 | 512;

export interface MapScaleBalance {
  /** Target number of towns spawned on this map size */
  townCount: number;
  /** Target copies of EACH available industry type (e.g. 4 x 4 types = 16 industries) */
  industriesPerType: number;
}

export const WORLD_GEN = {
  /** Per-map-size counts for towns and industries */
  byMapSize: {
    64: { townCount: 4, industriesPerType: 2 },
    128: { townCount: 8, industriesPerType: 4 },
    256: { townCount: 16, industriesPerType: 8 },
    512: { townCount: 28, industriesPerType: 15 }
  } satisfies Record<MapSizeKey, MapScaleBalance>,

  towns: {
    /** Minimum Manhattan distance between two town centers */
    minCenterSpacing: 16,
    /** Distance from map border kept clear for town centers */
    borderMargin: 7,
    /** Allowed terrain elevation range for town centers */
    minCenterElevation: 2,
    maxCenterElevation: 7,
    /** Placement attempts when populating towns across the map */
    maxPlacementAttempts: 1200,

    /** Starter town size tiers (number of houses at map start) */
    smallTownHouses: { min: 9, max: 13 },
    mediumTownHouses: { min: 14, max: 20 },
    largeCityHouses: { min: 22, max: 30 },

    /** Share of towns that spawn as large regional cities or medium towns */
    largeCityChance: 0.22,
    mediumTownChance: 0.45,

    /** Initial spiral search radius when placing starter houses, and max growth radius */
    initialSpreadRadius: 6,
    maxGrowthRadius: 9,

    /** Probability of upgrading inner-ring starter houses to 2-story townhouses in 1930+ */
    downtownTier2Chance: 0.45
  },

  industries: {
    /** Minimum Manhattan distance between any two industries */
    minSpacing: 9,
    /** Minimum Manhattan distance from any town center */
    minDistanceFromTownCenter: 7,
    /** Distance from map border */
    borderMargin: 4,
    /** Placement retries per industry type before giving up */
    maxPlacementAttempts: 450
  }
} as const;

export function getMapScaleBalance(mapWidth: number): MapScaleBalance {
  if (mapWidth <= 64) return WORLD_GEN.byMapSize[64];
  if (mapWidth <= 128) return WORLD_GEN.byMapSize[128];
  if (mapWidth <= 256) return WORLD_GEN.byMapSize[256];
  return WORLD_GEN.byMapSize[512];
}
