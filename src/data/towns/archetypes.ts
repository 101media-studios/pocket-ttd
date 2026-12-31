import type { TownArchetype, TownArchetypeDef } from './types';

/**
 * Modular town archetype definitions controlling street structure and architectural character.
 * Contains zero monetary values — all financial balance lives exclusively in src/data/economy.ts.
 */
export const TOWN_ARCHETYPES: Record<TownArchetype, TownArchetypeDef> = {
  coastal: {
    id: 'coastal',
    nameKey: 'towns.archetypeCoastal',
    icon: '⚓',
    layoutStyle: 'waterfront',
    fillDensity: [0.86, 0.72, 0.5],
    visualWeights: {
      harbor_lighthouse: 3.4,
      boathouse_row: 3.2,
      market_hall: 1.8,
      villa: 1.7,
      corner_shop: 1.4,
      timber_house: 1.3,
      row_houses: 1.2,
      office_block: 0.45,
      brick_mill: 0.3
    }
  },
  mountain: {
    id: 'mountain',
    nameKey: 'towns.archetypeMountain',
    icon: '⛰️',
    layoutStyle: 'terrace_spine',
    fillDensity: [0.74, 0.58, 0.42],
    visualWeights: {
      mountain_chapel: 3.2,
      alpine_chalet: 3.6,
      timber_house: 2.2,
      cottage: 1.8,
      corner_shop: 1.2,
      church: 1.4,
      office_block: 0.15,
      courtyard_block: 0.25,
      brick_tenement: 0.35
    }
  },
  industrial: {
    id: 'industrial',
    nameKey: 'towns.archetypeIndustrial',
    icon: '🏭',
    layoutStyle: 'dense_grid',
    fillDensity: [0.92, 0.8, 0.56],
    visualWeights: {
      water_tower: 3.4,
      brick_mill: 3.0,
      brick_tenement: 2.6,
      row_houses: 2.2,
      office_block: 1.6,
      courtyard_block: 1.5,
      villa: 0.35,
      cottage: 0.55
    }
  },
  market: {
    id: 'market',
    nameKey: 'towns.archetypeMarket',
    icon: '🏛️',
    layoutStyle: 'boulevard_cross',
    fillDensity: [0.88, 0.68, 0.48],
    visualWeights: {
      town_square: 2.4,
      clock_tower: 2.2,
      church: 1.6,
      market_hall: 2.5,
      courtyard_block: 2.2,
      office_block: 1.9,
      corner_shop: 1.5,
      villa: 1.4
    }
  },
  woodland: {
    id: 'woodland',
    nameKey: 'towns.archetypeWoodland',
    icon: '🌲',
    layoutStyle: 'hamlet_branches',
    fillDensity: [0.68, 0.52, 0.38],
    visualWeights: {
      church: 2.2,
      mountain_chapel: 1.8,
      cottage: 2.5,
      timber_house: 2.6,
      alpine_chalet: 1.9,
      villa: 1.8,
      corner_shop: 1.1,
      office_block: 0.1,
      courtyard_block: 0.2,
      brick_tenement: 0.3
    }
  }
};

export function getTownArchetypeDef(archetype: TownArchetype): TownArchetypeDef {
  return TOWN_ARCHETYPES[archetype];
}
