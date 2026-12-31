import type { TownArchetype } from './types';

/**
 * Curated regional town name pools (180 unique names: 36 per archetype)
 * designed to support large 256×256 and 512×512 maps without duplicates.
 */
export const TOWN_NAMES_BY_ARCHETYPE: Record<TownArchetype, readonly string[]> = {
  coastal: [
    'Harborvik', 'Nordvik', 'Korpilahti', 'Suvilahti', 'Länsikari', 'Rantala',
    'Kiviniemi', 'Meriniemi', 'Satamala', 'Majakkala', 'Salmela', 'Luotola',
    'Hietaniemi', 'Pursilahti', 'Aaltola', 'Kallioranta', 'Kalasatama', 'Laiturila',
    'Tyrskykari', 'Selkäniemi', 'Ulappa', 'Syvälahti', 'Venelahti', 'Hiekkaranta',
    'Rantakylä', 'Ruoholahti', 'Kaislaranta', 'Lokkikari', 'Tervaniemi', 'Ankkurila',
    'Valkama', 'Kaarnaniemi', 'Merikylä', 'Kalliosaari', 'Matalalahti', 'Aurinkoranta'
  ],
  mountain: [
    'Vaara', 'Kallio', 'Vuorela', 'Harjula', 'Tammiharju', 'Katajaharju',
    'Kuusamo', 'Tunturila', 'Huippula', 'Kivivaara', 'Louhikko', 'Pahtavaara',
    'Rinneharju', 'Ylänkö', 'Kalliopää', 'Korkea', 'Pyhätunturi', 'Pallasvaara',
    'Särkitunturi', 'Sammaltunturi', 'Kuruvaara', 'Kalliorinne', 'Kivilampi', 'Harjunkylä',
    'Vuorikylä', 'Peuravaara', 'Karhuvaara', 'Kotkavuori', 'Haukivaara', 'Susivaara',
    'Kallioselkä', 'Mäkiperä', 'Jyrkkämäki', 'Kiviharju', 'Huippukylä', 'Tunturiranta'
  ],
  industrial: [
    'Rautala', 'Tervala', 'Koskela', 'Siltakylä', 'Koskenranta', 'Pajala',
    'Ruukkila', 'Masuunila', 'Tehtaanmäki', 'Konepaja', 'Veturila', 'Ratakylä',
    'Valimola', 'Seppälä', 'Takkala', 'Kivihiili', 'Pattijoki', 'Voimala',
    'Myllykoski', 'Sahala', 'Paperila', 'Tiililä', 'Harkkola', 'Kiskola',
    'Vaihdekylä', 'Asemakylä', 'Tavarala', 'Kuormala', 'Hiilikylä', 'Rautatiekylä',
    'Pajakoski', 'Ruukinranta', 'Teräskylä', 'Ahjola', 'Varikkola', 'Myllykylä'
  ],
  market: [
    'Laakso', 'Salo', 'Järvenpää', 'Savilahti', 'Peltola', 'Virkkala',
    'Kauppala', 'Torikylä', 'Keskuskylä', 'Kartanola', 'Linnala', 'Kruunula',
    'Raatihuone', 'Aukiola', 'Puistola', 'Kultala', 'Hopeala', 'Valtatie',
    'Risteyskylä', 'Jokilaakso', 'Viljala', 'Peltoharju', 'Niittylä', 'Vainio',
    'Kyläkeskus', 'Suurkylä', 'Vanhakaupunki', 'Uusikaupunki', 'Kaupunginlahti', 'Keskuslaakso',
    'Sydänmaa', 'Rauhala', 'Porvarila', 'Keskustori', 'Maakunta', 'Alakylä'
  ],
  woodland: [
    'Mäntylä', 'Haapavesi', 'Pihlaja', 'Honkajoki', 'Koivula', 'Kuusela',
    'Leppälä', 'Katajala', 'Tuomela', 'Vaahterala', 'Tammela', 'Korpikylä',
    'Metsälä', 'Sammalisto', 'Kanervisto', 'Mustikkala', 'Puolukkala', 'Karpalola',
    'Joutsenla', 'Hirvikylä', 'Ilveskylä', 'Oravala', 'Kettula', 'Purokylä',
    'Lähteelä', 'Lampikylä', 'Kangas', 'Nummela', 'Ahola', 'Hakala',
    'Lehdikkö', 'Salokylä', 'Korpimäki', 'Metsäranta', 'Kuusirinne', 'Koivuniemi'
  ]
};

export const TOWN_NAMES: readonly string[] = [
  ...TOWN_NAMES_BY_ARCHETYPE.coastal,
  ...TOWN_NAMES_BY_ARCHETYPE.mountain,
  ...TOWN_NAMES_BY_ARCHETYPE.industrial,
  ...TOWN_NAMES_BY_ARCHETYPE.market,
  ...TOWN_NAMES_BY_ARCHETYPE.woodland
];

export function pickTownName(
  archetype: TownArchetype,
  usedNames: Set<string>,
  seedRoll: number
): string {
  const primaryPool = TOWN_NAMES_BY_ARCHETYPE[archetype].filter((n) => !usedNames.has(n));
  if (primaryPool.length > 0) {
    const chosen = primaryPool[Math.floor(seedRoll * primaryPool.length) % primaryPool.length];
    usedNames.add(chosen);
    return chosen;
  }

  const fallbackPool = TOWN_NAMES.filter((n) => !usedNames.has(n));
  if (fallbackPool.length > 0) {
    const chosen = fallbackPool[Math.floor(seedRoll * fallbackPool.length) % fallbackPool.length];
    usedNames.add(chosen);
    return chosen;
  }

  const base = TOWN_NAMES[Math.floor(seedRoll * TOWN_NAMES.length) % TOWN_NAMES.length];
  let suffix = 2;
  while (usedNames.has(`${base} ${suffix}`)) suffix++;
  const finalName = `${base} ${suffix}`;
  usedNames.add(finalName);
  return finalName;
}
