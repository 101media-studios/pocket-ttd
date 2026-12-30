import {
  getEligibleHouseDefs,
  getHouseDef,
  getHouseTierDef,
  TOWN_HOUSE_CATALOG
} from './housingEras';
import { PLAYER_TOWN_STRUCTURES, TOWN_NAMES } from './playerStructures';
import type { PlayerTownStructureDef } from './types';

export * from './types';
export {
  TOWN_HOUSE_CATALOG,
  PLAYER_TOWN_STRUCTURES,
  TOWN_NAMES,
  getHouseDef,
  getEligibleHouseDefs,
  getHouseTierDef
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
