import type { CargoId } from '../../data/cargos';
import type { StationGrid } from '../rail/StationGrid';
import type { RoadStopGrid } from '../road/RoadStopGrid';
import type { WaterStructureGrid } from '../water/WaterStructureGrid';

export type TransportMode = 'rail' | 'road' | 'water' | 'air';

export type TerminalCargoProfile = 'all' | 'pax_mail' | 'freight';

/** Dedicated positive ID namespaces for water docks, waypoint buoys & offshore marine sites */
export const WATER_DOCK_REF_OFFSET = 1_000_000;
export const WATER_BUOY_REF_OFFSET = 2_000_000;
export const MARINE_SITE_REF_OFFSET = 3_000_000;

export function isWaterDockRef(refId: number): boolean {
  return refId > WATER_DOCK_REF_OFFSET && refId < WATER_BUOY_REF_OFFSET;
}

export function isWaterBuoyRef(refId: number): boolean {
  return refId > WATER_BUOY_REF_OFFSET && refId < MARINE_SITE_REF_OFFSET;
}

export function isMarineSiteRef(refId: number): boolean {
  return refId > MARINE_SITE_REF_OFFSET;
}

export interface TerminalFacility {
  refId: number;
  mode: TransportMode;
  cargoProfile: TerminalCargoProfile;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
}

export interface TerminalProvider {
  readonly mode: TransportMode;
  collectFacilities(): TerminalFacility[];
}

export function terminalSupportsCargo(
  profile: TerminalCargoProfile,
  cargo: CargoId
): boolean {
  const isPaxOrMail = cargo === 'passengers' || cargo === 'mail';
  if (profile === 'pax_mail') return isPaxOrMail;
  if (profile === 'freight') return !isPaxOrMail;
  return true;
}

export function createRailTerminalProvider(stationGrid: StationGrid): TerminalProvider {
  return {
    mode: 'rail',
    collectFacilities(): TerminalFacility[] {
      return stationGrid.getAllStations().map((st) => ({
        refId: st.id,
        mode: 'rail',
        cargoProfile: 'all',
        x: st.startX,
        y: st.startY,
        w: st.axis === 'x' ? st.length : st.platforms,
        h: st.axis === 'y' ? st.length : st.platforms,
        name: st.name
      }));
    }
  };
}

export function createRoadTerminalProvider(roadStopGrid: RoadStopGrid): TerminalProvider {
  return {
    mode: 'road',
    collectFacilities(): TerminalFacility[] {
      return roadStopGrid.getAllStops().map((sp) => ({
        refId: -sp.id,
        mode: 'road',
        cargoProfile: sp.kind === 'bus_stop' ? 'pax_mail' : 'freight',
        x: sp.tx,
        y: sp.ty,
        w: 1,
        h: 1,
        name: sp.name
      }));
    }
  };
}

export function createWaterTerminalProvider(
  waterGrid: WaterStructureGrid
): TerminalProvider {
  return {
    mode: 'water',
    collectFacilities(): TerminalFacility[] {
      return waterGrid.getAllDocks().map((dock) => ({
        refId: WATER_DOCK_REF_OFFSET + dock.id,
        mode: 'water',
        cargoProfile: 'all',
        x: dock.shoreX,
        y: dock.shoreY,
        w: 1,
        h: 1,
        name: dock.name
      }));
    }
  };
}

export function collectAllTerminalFacilities(
  stationGrid: StationGrid,
  roadStopGrid?: RoadStopGrid,
  extraProviders: readonly TerminalProvider[] = []
): TerminalFacility[] {
  const facilities = createRailTerminalProvider(stationGrid).collectFacilities();
  if (roadStopGrid) {
    facilities.push(...createRoadTerminalProvider(roadStopGrid).collectFacilities());
  }
  for (const provider of extraProviders) {
    facilities.push(...provider.collectFacilities());
  }
  return facilities;
}
