import {
  clearPendingAll,
  commitBuilding,
  commitDemolish,
  commitPowerLine,
  commitRail,
  commitRoad,
  commitTerraform,
  previewBuilding
} from '../app/BuildController';
import {
  DEPOT_DIRS,
  MAP_SIZES,
  SPEEDS,
  type GameSession
} from '../app/GameSession';
import { SIGNAL_MODES } from '../core/rail/SignalGrid';
import { MAX_STATION_LENGTH, MIN_STATION_LENGTH } from '../core/rail/StationGrid';
import { getNextLocale, setLocale } from '../i18n';
import type { ToolMode } from './HudView';

const RAIL_TOOLS: ReadonlySet<ToolMode> = new Set([
  'rail',
  'tunnel',
  'station',
  'depot',
  'signal'
]);
const ROAD_TOOLS: ReadonlySet<ToolMode> = new Set([
  'road',
  'road_depot',
  'road_stop',
  'road_tunnel',
  'crossing_light'
]);
const WATER_TOOLS: ReadonlySet<ToolMode> = new Set(['dock', 'ship_depot', 'buoy']);
const POWER_TOOLS: ReadonlySet<ToolMode> = new Set(['power_line', 'substation']);

function resetToolIfOutside(s: GameSession, allowed: ReadonlySet<ToolMode>): void {
  if (!allowed.has(s.toolMode)) {
    s.toolMode = 'inspect';
    clearPendingAll(s);
  }
}

export function wireHudToolbarButtons(
  uiRoot: HTMLElement,
  s: GameSession,
  setTool: (next: ToolMode) => void,
  openFleetModal: () => void,
  render: () => void
): void {
  document.getElementById('btn-finance')?.addEventListener('click', () => {
    if (s.financeModalOpen) {
      s.financeModalOpen = false;
      render();
    } else {
      s.toolMode = 'inspect';
      s.railMenuOpen = false;
      s.roadMenuOpen = false;
      s.waterMenuOpen = false;
      s.powerMenuOpen = false;
      s.townMenuOpen = false;
      clearPendingAll(s);
      s.financeModalOpen = true;
      render();
    }
  });

  document.getElementById('btn-notifications')?.addEventListener('click', () => {
    if (s.notificationsModalOpen) {
      s.notificationsModalOpen = false;
      render();
    } else {
      s.toolMode = 'inspect';
      s.railMenuOpen = false;
      s.roadMenuOpen = false;
      s.waterMenuOpen = false;
      s.powerMenuOpen = false;
      s.townMenuOpen = false;
      clearPendingAll(s);
      s.notificationsModalOpen = true;
      render();
    }
  });

  document.getElementById('btn-speed')?.addEventListener('click', () => {
    s.speedIndex = (s.speedIndex + 1) % SPEEDS.length;
    render();
  });

  document.getElementById('btn-fleet')?.addEventListener('click', () => {
    if (s.fleetModalOpen) {
      s.fleetModalOpen = false;
      render();
    } else {
      s.toolMode = 'inspect';
      s.railMenuOpen = false;
      s.roadMenuOpen = false;
      s.waterMenuOpen = false;
      s.powerMenuOpen = false;
      s.townMenuOpen = false;
      openFleetModal();
    }
  });

  document.getElementById('btn-lang')?.addEventListener('click', () => {
    setLocale(getNextLocale());
  });

  document.getElementById('btn-labels')?.addEventListener('click', () => {
    s.labelsVisible = !s.labelsVisible;
    render();
  });

  document.getElementById('btn-rail-menu')?.addEventListener('click', () => {
    s.railMenuOpen = !s.railMenuOpen;
    if (s.railMenuOpen) {
      s.roadMenuOpen = false;
      s.waterMenuOpen = false;
      s.powerMenuOpen = false;
      s.townMenuOpen = false;
      resetToolIfOutside(s, RAIL_TOOLS);
    } else if (RAIL_TOOLS.has(s.toolMode)) {
      s.toolMode = 'inspect';
      clearPendingAll(s);
    }
    render();
  });

  document.getElementById('btn-road-menu')?.addEventListener('click', () => {
    s.roadMenuOpen = !s.roadMenuOpen;
    if (s.roadMenuOpen) {
      s.railMenuOpen = false;
      s.waterMenuOpen = false;
      s.powerMenuOpen = false;
      s.townMenuOpen = false;
      resetToolIfOutside(s, ROAD_TOOLS);
    } else if (ROAD_TOOLS.has(s.toolMode)) {
      s.toolMode = 'inspect';
      clearPendingAll(s);
    }
    render();
  });

  document.getElementById('btn-water-menu')?.addEventListener('click', () => {
    s.waterMenuOpen = !s.waterMenuOpen;
    if (s.waterMenuOpen) {
      s.railMenuOpen = false;
      s.roadMenuOpen = false;
      s.powerMenuOpen = false;
      s.townMenuOpen = false;
      resetToolIfOutside(s, WATER_TOOLS);
    } else if (WATER_TOOLS.has(s.toolMode)) {
      s.toolMode = 'inspect';
      clearPendingAll(s);
    }
    render();
  });

  document.getElementById('btn-power-menu')?.addEventListener('click', () => {
    s.powerMenuOpen = !s.powerMenuOpen;
    if (s.powerMenuOpen) {
      s.railMenuOpen = false;
      s.roadMenuOpen = false;
      s.waterMenuOpen = false;
      s.townMenuOpen = false;
      resetToolIfOutside(s, POWER_TOOLS);
    } else if (POWER_TOOLS.has(s.toolMode)) {
      s.toolMode = 'inspect';
      clearPendingAll(s);
    }
    render();
  });

  document.getElementById('btn-town-menu')?.addEventListener('click', () => {
    s.townMenuOpen = !s.townMenuOpen;
    if (s.townMenuOpen) {
      s.railMenuOpen = false;
      s.roadMenuOpen = false;
      s.waterMenuOpen = false;
      s.powerMenuOpen = false;
      s.toolMode = 'town_build';
    } else if (s.toolMode === 'town_build') {
      s.toolMode = 'inspect';
    }
    clearPendingAll(s);
    render();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-town-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.townTool ?? 'park';
      if (s.toolMode === 'town_build' && s.activeTownStructId === id) {
        s.toolMode = 'inspect';
        clearPendingAll(s);
      } else {
        s.activeTownStructId = id;
        s.toolMode = 'town_build';
        clearPendingAll(s);
      }
      render();
    });
  });

  document.getElementById('btn-rail')?.addEventListener('click', () => setTool('rail'));
  document.getElementById('btn-tunnel')?.addEventListener('click', () => setTool('tunnel'));
  document.getElementById('btn-station')?.addEventListener('click', () => setTool('station'));
  document.getElementById('btn-depot')?.addEventListener('click', () => setTool('depot'));
  document.getElementById('btn-signal')?.addEventListener('click', () => setTool('signal'));

  document.getElementById('btn-road')?.addEventListener('click', () => setTool('road'));
  document.getElementById('btn-road-stop')?.addEventListener('click', () => setTool('road_stop'));
  document
    .getElementById('btn-road-depot')
    ?.addEventListener('click', () => setTool('road_depot'));
  document
    .getElementById('btn-road-tunnel')
    ?.addEventListener('click', () => setTool('road_tunnel'));
  document
    .getElementById('btn-crossing-light')
    ?.addEventListener('click', () => setTool('crossing_light'));

  document.getElementById('btn-dock')?.addEventListener('click', () => setTool('dock'));
  document
    .getElementById('btn-ship-depot')
    ?.addEventListener('click', () => setTool('ship_depot'));
  document.getElementById('btn-buoy')?.addEventListener('click', () => setTool('buoy'));

  document
    .getElementById('btn-power-line')
    ?.addEventListener('click', () => setTool('power_line'));
  document
    .getElementById('btn-substation')
    ?.addEventListener('click', () => setTool('substation'));

  document.getElementById('btn-demolish')?.addEventListener('click', () => setTool('demolish'));
  document.getElementById('btn-raise')?.addEventListener('click', () => setTool('raise'));
  document.getElementById('btn-lower')?.addEventListener('click', () => setTool('lower'));

  document.getElementById('btn-stop-kind')?.addEventListener('click', () => {
    s.roadStopKind = s.roadStopKind === 'bus_stop' ? 'freight_bay' : 'bus_stop';
    if (s.pendingBuildTile) {
      previewBuilding(s, s.pendingBuildTile.tx, s.pendingBuildTile.ty);
    }
    render();
  });

  document.getElementById('btn-axis')?.addEventListener('click', () => {
    if (
      s.toolMode === 'depot' ||
      s.toolMode === 'road_depot' ||
      s.toolMode === 'road_stop' ||
      s.toolMode === 'dock' ||
      s.toolMode === 'ship_depot'
    ) {
      s.depotDirIndex = (s.depotDirIndex + 1) % DEPOT_DIRS.length;
    } else if (s.toolMode === 'signal') {
      s.signalModeIndex = (s.signalModeIndex + 1) % SIGNAL_MODES.length;
    } else {
      s.buildAxis = s.buildAxis === 'x' ? 'y' : 'x';
    }
    if (s.pendingBuildTile) {
      previewBuilding(s, s.pendingBuildTile.tx, s.pendingBuildTile.ty);
    }
    render();
  });

  document.getElementById('btn-len')?.addEventListener('click', () => {
    s.stationLength =
      s.stationLength >= MAX_STATION_LENGTH ? MIN_STATION_LENGTH : s.stationLength + 1;
    if (s.pendingBuildTile) {
      previewBuilding(s, s.pendingBuildTile.tx, s.pendingBuildTile.ty);
    }
    render();
  });

  document.getElementById('btn-build')?.addEventListener('click', () => {
    if (
      s.toolMode === 'station' ||
      s.toolMode === 'depot' ||
      s.toolMode === 'road_depot' ||
      s.toolMode === 'road_stop' ||
      s.toolMode === 'dock' ||
      s.toolMode === 'ship_depot' ||
      s.toolMode === 'buoy' ||
      s.toolMode === 'signal' ||
      s.toolMode === 'tunnel' ||
      s.toolMode === 'road_tunnel' ||
      s.toolMode === 'crossing_light' ||
      s.toolMode === 'substation' ||
      s.toolMode === 'town_build'
    ) {
      commitBuilding(s, render);
    } else if (s.toolMode === 'demolish') {
      commitDemolish(s, render);
    } else if (s.toolMode === 'rail') {
      commitRail(s, render);
    } else if (s.toolMode === 'road') {
      commitRoad(s, render);
    } else if (s.toolMode === 'power_line') {
      commitPowerLine(s, render);
    } else {
      commitTerraform(s, render);
    }
  });

  document.getElementById('btn-cancel')?.addEventListener('click', () => {
    s.toolMode = 'inspect';
    clearPendingAll(s);
    render();
  });

  document.getElementById('btn-rotate')?.addEventListener('click', () => {
    s.isoCamera.rotate90();
  });

  document.getElementById('btn-grid')?.addEventListener('click', () => {
    s.terrainMesh.setGridVisible(!s.terrainMesh.isGridVisible());
    render();
  });

  document.getElementById('btn-size')?.addEventListener('click', () => {
    s.mapSizeIndex = (s.mapSizeIndex + 1) % MAP_SIZES.length;
    s.rebuildMap(s.mapSeed, () => clearPendingAll(s));
    render();
  });

  document.getElementById('btn-newmap')?.addEventListener('click', () => {
    s.rebuildMap(Math.floor(Math.random() * 999999), () => clearPendingAll(s));
    render();
  });
}
