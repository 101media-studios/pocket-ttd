import { getTownArchetypeDef, TOWN_ARCHETYPES } from './archetypes';
import {
  getEligibleHouseDefs,
  getHouseDef,
  getHouseTierDef,
  TOWN_HOUSE_CATALOG
} from './housingEras';
import { PLAYER_TOWN_STRUCTURES } from './playerStructures';
import { pickTownName, TOWN_NAMES, TOWN_NAMES_BY_ARCHETYPE } from './townNames';
import type { PlayerTownStructureDef } from './types';

export * from './types';
export {
  TOWN_ARCHETYPES,
  TOWN_HOUSE_CATALOG,
  PLAYER_TOWN_STRUCTURES,
  TOWN_NAMES,
  TOWN_NAMES_BY_ARCHETYPE,
  getTownArchetypeDef,
  getHouseDef,
  getEligibleHouseDefs,
  getHouseTierDef,
  pickTownName
};

const STRUCT_BY_ID = new Map<string, PlayerTownStructureDef>(
  PLAYER_TOWN_STRUCTURES.map((s) => [s.id, s])
);

export function getPlayerTownStructureDef(id: string): PlayerTownStructureDef | undefined {
  return STRUCT_BY_ID.get(id);
}

export function getAvailableTownStructures(year: number): PlayerTownStructureDef[] {
  return PLAYER_TOWN_STRUCTURES.filter((s) => year >= s.introYear);
}
