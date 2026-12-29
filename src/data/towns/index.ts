import { TOWN_HOUSE_TIERS } from './housingEras';
import { PLAYER_TOWN_STRUCTURES, TOWN_NAMES } from './playerStructures';
import type { PlayerTownStructureDef, TownHouseTierDef } from './types';

export * from './types';
export { TOWN_HOUSE_TIERS, PLAYER_TOWN_STRUCTURES, TOWN_NAMES };

const STRUCT_BY_ID = new Map<string, PlayerTownStructureDef>(
  PLAYER_TOWN_STRUCTURES.map((s) => [s.id, s])
);

export function getPlayerTownStructureDef(id: string): PlayerTownStructureDef | undefined {
  return STRUCT_BY_ID.get(id);
}

export function getAvailableTownStructures(year: number): PlayerTownStructureDef[] {
  return PLAYER_TOWN_STRUCTURES.filter((s) => year >= s.introYear);
}

export function getHouseTierDef(tier: number): TownHouseTierDef {
  return TOWN_HOUSE_TIERS.find((h) => h.tier === tier) ?? TOWN_HOUSE_TIERS[0];
}
