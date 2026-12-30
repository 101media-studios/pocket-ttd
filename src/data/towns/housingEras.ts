import type { HouseZone, TownHouseDef } from './types';

/**
 * Modular town building catalog (1930s+ starter era: 12 distinct buildings).
 * Tweak `populationCapacity`, `width`, `height`, `weight`, or colors freely here.
 */
export const TOWN_HOUSE_CATALOG: readonly TownHouseDef[] = [
  // --- Central Landmarks ---
  {
    id: 'landmark_square_1x1',
    eraStartYear: 1930,
    width: 1,
    height: 1,
    populationCapacity: 8,
    zone: 'landmark',
    weight: 10,
    visualKind: 'town_square',
    wallColor: 0xb8b2a6,
    roofColor: 0x38bdf8,
    accentColor: 0x4d9b58,
    stories: 1
  },
  {
    id: 'landmark_clocktower_1x1',
    eraStartYear: 1930,
    width: 1,
    height: 1,
    populationCapacity: 12,
    zone: 'landmark',
    weight: 8,
    visualKind: 'clock_tower',
    wallColor: 0xc2b59b,
    roofColor: 0x3b4d5e,
    accentColor: 0xfef3c7,
    stories: 3
  },
  {
    id: 'landmark_church_2x1',
    eraStartYear: 1930,
    width: 2,
    height: 1,
    populationCapacity: 18,
    zone: 'landmark',
    weight: 5,
    visualKind: 'church',
    wallColor: 0xd6cfc2,
    roofColor: 0x4a5568,
    accentColor: 0xd97706,
    stories: 2
  },

  // --- Outer & Suburban (1x1, 2x1) ---
  {
    id: 'house_cottage_1x1',
    eraStartYear: 1930,
    width: 1,
    height: 1,
    populationCapacity: 14,
    zone: 'outer',
    weight: 14,
    visualKind: 'cottage',
    wallColor: 0x9e4736,
    roofColor: 0x3f3732,
    accentColor: 0xe5e0d5,
    stories: 1
  },
  {
    id: 'house_timber_1x1',
    eraStartYear: 1930,
    width: 1,
    height: 1,
    populationCapacity: 18,
    zone: 'outer',
    weight: 12,
    visualKind: 'timber_house',
    wallColor: 0xc29b61,
    roofColor: 0x5c3a28,
    accentColor: 0xf3efe6,
    stories: 1
  },
  {
    id: 'house_villa_2x1',
    eraStartYear: 1930,
    width: 2,
    height: 1,
    populationCapacity: 26,
    zone: 'outer',
    weight: 7,
    visualKind: 'villa',
    wallColor: 0xe2d8c5,
    roofColor: 0x7c3a2d,
    accentColor: 0x4d9b58,
    stories: 2
  },

  // --- Mid-Town Residential & Mixed (1x1, 2x1, 3x1) ---
  {
    id: 'house_corner_shop_1x1',
    eraStartYear: 1930,
    width: 1,
    height: 1,
    populationCapacity: 24,
    zone: 'mid',
    weight: 12,
    visualKind: 'corner_shop',
    wallColor: 0xc9b79c,
    roofColor: 0x4b423b,
    accentColor: 0xb91c1c,
    stories: 2
  },
  {
    id: 'house_row_2x1',
    eraStartYear: 1930,
    width: 2,
    height: 1,
    populationCapacity: 42,
    zone: 'mid',
    weight: 11,
    visualKind: 'row_houses',
    wallColor: 0xb88664,
    roofColor: 0x4a3b34,
    accentColor: 0xd6c7b2,
    stories: 2
  },
  {
    id: 'house_row_3x1',
    eraStartYear: 1930,
    width: 3,
    height: 1,
    populationCapacity: 66,
    zone: 'mid',
    weight: 7,
    visualKind: 'row_houses',
    wallColor: 0xa67c5b,
    roofColor: 0x3d3531,
    accentColor: 0xe5dccb,
    stories: 2
  },
  {
    id: 'house_brick_tenement_2x1',
    eraStartYear: 1930,
    width: 2,
    height: 1,
    populationCapacity: 58,
    zone: 'mid',
    weight: 9,
    visualKind: 'brick_tenement',
    wallColor: 0x9c4a3b,
    roofColor: 0x3a3f47,
    accentColor: 0xd1d5db,
    stories: 3
  },

  // --- Downtown Core (2x1, 2x2) ---
  {
    id: 'house_market_hall_2x1',
    eraStartYear: 1930,
    width: 2,
    height: 1,
    populationCapacity: 48,
    zone: 'core',
    weight: 8,
    visualKind: 'market_hall',
    wallColor: 0xb5533c,
    roofColor: 0x475569,
    accentColor: 0xfde68a,
    stories: 2
  },
  {
    id: 'house_courtyard_2x2',
    eraStartYear: 1930,
    width: 2,
    height: 2,
    populationCapacity: 115,
    zone: 'core',
    weight: 9,
    visualKind: 'courtyard_block',
    wallColor: 0xc4b092,
    roofColor: 0x52463f,
    accentColor: 0x4d9b58,
    stories: 3
  },
  {
    id: 'house_office_2x2',
    eraStartYear: 1930,
    width: 2,
    height: 2,
    populationCapacity: 140,
    zone: 'core',
    weight: 7,
    visualKind: 'office_block',
    wallColor: 0x8f9aa6,
    roofColor: 0x334155,
    accentColor: 0xe2e8f0,
    stories: 4
  }
];

const HOUSE_BY_ID = new Map<string, TownHouseDef>(
  TOWN_HOUSE_CATALOG.map((def) => [def.id, def])
);

export function getHouseDef(id: string): TownHouseDef {
  return HOUSE_BY_ID.get(id) ?? TOWN_HOUSE_CATALOG[3];
}

export function getEligibleHouseDefs(year: number, zone: HouseZone): TownHouseDef[] {
  return TOWN_HOUSE_CATALOG.filter(
    (d) => d.zone === zone && d.eraStartYear <= year
  );
}

/** Legacy helper kept for compatibility if older code references numeric tiers. */
export function getHouseTierDef(tier: number): TownHouseDef {
  if (tier >= 3) return getHouseDef('house_office_2x2');
  if (tier === 2) return getHouseDef('house_corner_shop_1x1');
  return getHouseDef('house_cottage_1x1');
}
