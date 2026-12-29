import type { PlayerTownStructureDef } from './types';

/**
 * Add new player-built civic, tourism, or entertainment town buildings here!
 * Costs, upkeep, and passenger/growth multipliers live in src/data/economy.ts.
 */
export const PLAYER_TOWN_STRUCTURES: readonly PlayerTownStructureDef[] = [
  {
    id: 'park',
    nameKey: 'towns.park',
    icon: '🌳',
    introYear: 1900,
    maxPerTown: 3,
    visualKind: 'park',
    primaryColor: 0x3b7a47,
    accentColor: 0xd4b483
  },
  {
    id: 'cinema',
    nameKey: 'towns.cinema',
    icon: '🎬',
    introYear: 1928,
    maxPerTown: 1,
    visualKind: 'cinema',
    primaryColor: 0x8f342c,
    accentColor: 0xfacc15
  },
  {
    id: 'hotel',
    nameKey: 'towns.hotel',
    icon: '🏨',
    introYear: 1930,
    maxPerTown: 1,
    visualKind: 'hotel',
    primaryColor: 0xd6c3a5,
    accentColor: 0x2b4c65
  }
];

export const TOWN_NAMES: readonly string[] = [
  'Harborvik',
  'Mäntylä',
  'Rautala',
  'Koskela',
  'Nordvik',
  'Salo',
  'Kallio',
  'Vaara',
  'Järvenpää',
  'Laakso',
  'Tervala',
  'Korpilahti',
  'Haapavesi',
  'Siltakylä',
  'Tammiharju',
  'Vuorela',
  'Pihlaja',
  'Rantala',
  'Honkajoki',
  'Kiviniemi',
  'Suvilahti',
  'Länsikari',
  'Kuusamo',
  'Koivula',
  ' Katajaharju',
  'Savilahti',
  'Peltola',
  'Virkkala',
  'Koskenranta',
  'Harjula'
];
