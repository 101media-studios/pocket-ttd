import type { CargoId } from '../../data/cargos';
import type { StationGrid } from '../rail/StationGrid';
import type { RoadStopGrid } from '../road/RoadStopGrid';

/**
 * Extensible transport modes. Future docks ('water'), airports ('air'),
 * trams, or heliports simply emit TerminalFacility descriptors with their mode.
 */
export type TransportMode = 'rail' | 'road' | 'water' | 'air';

export type TerminalCargoProfile = 'all' | 'pax_mail' | 'freight';

export interface TerminalFacility {
  /**
   * Globally unique terminal reference ID across all modes:
   *  - rail stations: +station.id  (1 .. 999_999)
   *  - road stops:    -stop.id     (-1 .. -999_999)
   *  - future water docks / airports can use dedicated ranges or negative/positive namespaces
   */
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

/** Built-in adapter for Rail Stations (`StationGrid`). */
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

/** Built-in adapter for Road Bus Stops & Freight Bays (`RoadStopGrid`). */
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

/**
 * Helper to collect all facilities from rail, road, and any future registered providers
 * (e.g. water docks, airports).
 */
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
