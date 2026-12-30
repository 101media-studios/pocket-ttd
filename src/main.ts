import * as THREE from 'three';
import './style.css';
import { formatCurrency, getLocale, onLocaleChange, setLocale, t } from './i18n';
import { ECONOMY } from './data/economy';
import { getIndustryDef, type IndustryDef } from './data/industries';
import { FinanceSystem, type TransportCategory } from './core/economy/FinanceSystem';
import { IndustrySystem, type IndustryInstance } from './core/economy/IndustrySystem';
import {
  formatIndustryName,
  formatStationName,
  type CompassDir,
  type NamingFormatter
} from './core/economy/NamingSystem';
import { StationCargoSystem } from './core/economy/StationCargoSystem';
import {
  TownSystem,
  type Town,
  type TownStructurePlan
} from './core/economy/TownSystem';
import { RailGrid } from './core/rail/RailGrid';
import { applyRailPlan, planRailRoute, type RailPlan } from './core/rail/RailPlanner';
import {
  SIGNAL_MODES,
  SignalGrid,
  type Signal,
  type SignalPlan
} from './core/rail/SignalGrid';
import {
  MAX_STATION_LENGTH,
  MIN_STATION_LENGTH,
  StationGrid,
  type BuildingAxis,
  type Depot,
  type DepotDir,
  type Station,
  type StationPlan
} from './core/rail/StationGrid';
import { RoadDepotGrid, type RoadDepot } from './core/road/RoadDepotGrid';
import { RoadGrid } from './core/road/RoadGrid';
import { applyRoadPlan, planRoadRoute, type RoadPlan } from './core/road/RoadPlanner';
import { RoadVehicleSystem } from './core/vehicles/RoadVehicleSystem';
import { TrainSystem } from './core/vehicles/TrainSystem';
import { BridgeGrid } from './core/world/BridgeGrid';
import {
  applyDemolishPlan,
  planDemolishTile,
  type DemolishPlan
} from './core/world/DemolishSystem';
import { generateRiverValleyMap } from './core/world/MapGen';
import { TerrainGrid, type TerraformPlan } from './core/world/TerrainGrid';
import { TreeSystem } from './core/world/TreeSystem';
import {
  TunnelGrid,
  type TunnelPlan,
  type TunnelSpan
} from './core/world/TunnelGrid';
import { CrashMesh } from './render/CrashMesh';
import { IndustryMesh } from './render/IndustryMesh';
import { IsoCamera } from './render/IsoCamera';
import { RailMesh } from './render/RailMesh';
import { RoadMesh } from './render/RoadMesh';
import { RoadVehicleMesh } from './render/RoadVehicleMesh';
import { SignalMesh } from './render/SignalMesh';
import { StationMesh } from './render/StationMesh';
import { TerrainMesh } from './render/TerrainMesh';
import { TownMesh } from './render/TownMesh';
import { TrainMesh } from './render/TrainMesh';
import { TreeMesh } from './render/TreeMesh';
import { TunnelMesh } from './render/TunnelMesh';
import type { DepotCatalogTab } from './ui/DepotModal';
import { formatRoadVehicleLiveStatus } from './ui/FleetModal';
import { buildHudHtml, type ToolMode } from './ui/HudView';
import {
  wireDepotModal,
  wireEntityAndFinanceModals,
  wireFleetModal,
  wireRoadDepotModal,
  wireTrainModal
} from './ui/ModalWiring';
import { TouchController } from './ui/TouchController';
import {
  formatTrainLiveStatus,
  formatTrainLiveUpkeep,
  isTrainDeadlocked
} from './ui/TrainModal';

const MAP_SIZES = [64, 128, 256, 512] as const;
const SPEEDS = [0, 1, 2, 4] as const;
const DEPOT_DIRS: readonly DepotDir[] = ['N', 'E', 'S', 'W'];

let mapSizeIndex = 1;
let speedIndex = 1;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#22392f');

const sun = new THREE.DirectionalLight(0xfff7e6, 1.8);
sun.position.set(90, 140, 70);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x5c4d3c, 0.75));

let mapSeed = 193005;
let currentSize = MAP_SIZES[mapSizeIndex];
let currentYear = 1930;
let currentMonth = 4;
let monthTimer = 0;

const finance = new FinanceSystem(currentYear);

let terrainGrid: TerrainGrid = generateRiverValleyMap(currentSize, currentSize, mapSeed);
let treeSystem = new TreeSystem(currentSize, currentSize);
treeSystem.populateInitialForests(terrainGrid, mapSeed);
let railGrid = new RailGrid(currentSize, currentSize);
let roadGrid = new RoadGrid(currentSize, currentSize);
let roadDepotGrid = new RoadDepotGrid(currentSize, currentSize);
let bridgeGrid = new BridgeGrid(currentSize, currentSize);
let tunnelGrid = new TunnelGrid(currentSize, currentSize);
let stationGrid = new StationGrid(currentSize, currentSize);
let signalGrid = new SignalGrid(currentSize, currentSize);
let townSystem = new TownSystem(currentSize, currentSize);
let industrySystem = new IndustrySystem(currentSize, currentSize);
const stationCargo = new StationCargoSystem();
const trainSystem = new TrainSystem();
const roadVehicleSystem = new RoadVehicleSystem();

function isExternalBuildingAt(tx: number, ty: number): boolean {
  return industrySystem.hasIndustryAt(tx, ty) || townSystem.hasTownBuildingAt(tx, ty);
}

function isSurfaceBuildingOrPortalAt(tx: number, ty: number): boolean {
  return (
    isExternalBuildingAt(tx, ty) ||
    tunnelGrid.hasPortalAt(tx, ty) ||
    roadGrid.hasRoad(tx, ty) ||
    roadDepotGrid.hasDepotAt(tx, ty)
  );
}

function isBlockedForWorldGrowth(tx: number, ty: number): boolean {
  return (
    railGrid.hasTrack(tx, ty) ||
    roadGrid.hasRoad(tx, ty) ||
    roadDepotGrid.hasDepotAt(tx, ty) ||
    bridgeGrid.hasBridgeAt(tx, ty) ||
    tunnelGrid.hasPortalAt(tx, ty) ||
    stationGrid.hasStructureAt(tx, ty) ||
    industrySystem.hasIndustryAt(tx, ty) ||
    townSystem.hasTownBuildingAt(tx, ty)
  );
}

function getCurrentDay(): number {
  const dayInMonth = Math.min(
    29,
    Math.floor((monthTimer / ECONOMY.secondsPerMonthAt1x) * 30)
  );
  return currentYear * 360 + currentMonth * 30 + dayInMonth;
}

function getCompassLabel(dir: CompassDir): string {
  switch (dir) {
    case 'central':
      return t('naming.compassCentral');
    case 'north':
      return t('naming.compassNorth');
    case 'east':
      return t('naming.compassEast');
    case 'south':
      return t('naming.compassSouth');
    case 'west':
      return t('naming.compassWest');
  }
}

function getIndustryShortLabel(def: IndustryDef): string {
  switch (def.id) {
    case 'forest':
      return t('naming.shortForest');
    case 'sawmill':
      return t('naming.shortSawmill');
    case 'coal_mine':
      return t('naming.shortCoalMine');
    case 'power_plant':
      return t('naming.shortPowerPlant');
    default:
      return t(def.nameKey);
  }
}

const namingFormatter: NamingFormatter = {
  fallbackTown: () => t('naming.fallbackTown'),
  compass: getCompassLabel,
  industryShort: getIndustryShortLabel,
  formatIndustry: (town, industry) => t('naming.industryPattern', { town, industry }),
  formatStationIndustry: (town, industry) =>
    t('naming.stationIndustryPattern', { town, industry }),
  formatStationCompass: (town, compass) =>
    t('naming.stationCompassPattern', { town, compass })
};

function refreshNamesAndCatchments(): void {
  const industries = industrySystem.getAllIndustries();
  for (const ind of industries) {
    const def = getIndustryDef(ind.defId);
    if (!def) continue;
    industrySystem.setIndustryName(
      ind.id,
      formatIndustryName(ind.tx, ind.ty, ind.width, ind.height, def, townSystem, namingFormatter)
    );
  }

  const usedStationNames = new Set<string>();
  for (const st of stationGrid.getAllStations()) {
    const name = formatStationName(
      st,
      townSystem,
      industries,
      getIndustryDef,
      usedStationNames,
      namingFormatter
    );
    usedStationNames.add(name);
    stationGrid.setStationName(st.id, name);
  }

  stationCargo.refreshCatchments(stationGrid, industrySystem, townSystem);
}

townSystem.populateInitialTowns(terrainGrid, treeSystem, mapSeed, currentYear);
industrySystem.populateInitialIndustries(
  terrainGrid,
  treeSystem,
  mapSeed,
  currentYear,
  (tx, ty) => townSystem.hasTownBuildingAt(tx, ty)
);
refreshNamesAndCatchments();

let terrainMesh = new TerrainMesh(terrainGrid);
let treeMesh = new TreeMesh(terrainGrid, treeSystem);
const railMesh = new RailMesh();
const roadMesh = new RoadMesh();
const roadVehicleMesh = new RoadVehicleMesh();
const tunnelMesh = new TunnelMesh();
const stationMesh = new StationMesh();
const signalMesh = new SignalMesh();
const industryMesh = new IndustryMesh();
const townMesh = new TownMesh();
const trainMesh = new TrainMesh();
const crashMesh = new CrashMesh();

function refreshSignals(): void {
  signalGrid.pruneInvalidSignals(railGrid, bridgeGrid, stationGrid, tunnelGrid);
  signalGrid.recomputeBlocks(railGrid, bridgeGrid, stationGrid, tunnelGrid);
  signalGrid.updateOccupancy(trainSystem.getAllTrains(), tunnelGrid);
  signalMesh.rebuild(terrainGrid, signalGrid, terrainMesh.terrainSurface);
}

function updateCrossingLightStates(): void {
  const lights = roadGrid.getAllCrossingLights();
  if (lights.length === 0) return;

  const trains = trainSystem.getAllTrains();
  const warnDistSq = 2.6 * 2.6;

  for (const light of lights) {
    const cx = light.tx + 0.5;
    const cz = light.ty + 0.5;
    let active = false;
    for (const tr of trains) {
      if (tr.inDepot) continue;
      for (const car of tr.cars) {
        if (tunnelGrid.isPoseUnderground(car.x, car.z, car.elev)) continue;
        const dx = car.x - cx;
        const dz = car.z - cz;
        if (dx * dx + dz * dz <= warnDistSq) {
          active = true;
          break;
        }
      }
      if (active) break;
    }
    light.activeRed = active;
  }
}

industryMesh.rebuild(industrySystem);
townMesh.rebuild(townSystem);
treeMesh.rebuild(terrainGrid, treeSystem);

scene.add(
  terrainMesh.group,
  treeMesh.group,
  railMesh.group,
  roadMesh.group,
  roadVehicleMesh.group,
  tunnelMesh.group,
  stationMesh.group,
  signalMesh.group,
  industryMesh.group,
  townMesh.group,
  trainMesh.group,
  crashMesh.group
);

const isoCamera = new IsoCamera(currentSize, currentSize, window.innerWidth / window.innerHeight);

let toolMode: ToolMode = 'inspect';
let buildAxis: BuildingAxis = 'x';
let depotDirIndex = 1;
let signalModeIndex = 0;
let railMenuOpen = false;
let roadMenuOpen = false;
let townMenuOpen = false;
let activeTownStructId = 'park';
let stationLength = 3;
let selectedTile: { tx: number; ty: number } | null = null;

let selectedDepot: Depot | null = null;
let selectedDepotTrainId: number | null = null;
let depotTab: DepotCatalogTab = 'engines';
let selectedRoadDepot: RoadDepot | null = null;

let fleetModalOpen = false;
let fleetTab: TransportCategory = 'rail';

let trainModalOpen = false;
let selectedTrainId: number | null = null;
let orderPickMode = false;
let trainNotice: string | null = null;
let financeModalOpen = false;

let selectedIndustry: IndustryInstance | null = null;
let selectedStation: Station | null = null;
let selectedTown: Town | null = null;

let revenueToastText: string | null = null;
let revenueToastTimer = 0;
let crashToastText: string | null = null;
let crashToastTimer = 0;

let lastStationWaiting = -1;
let lastObservedOrderIdx = -1;
let lastObservedInDepot = false;
let lastObservedCargoTotal = -1;
let lastObservedStalled = false;
let lastObservedWaitingSignal = false;
let lastObservedDeadlock = false;
let lastObservedCrashed = false;
let lastObservedTrainCount = 0;
let lastObservedRoadCount = 0;

let pendingCorner: { cx: number; cy: number } | null = null;
let pendingTerraform: TerraformPlan | null = null;
let pendingTerraformCost = 0;
let pendingTerraformBlockReason: 'track' | 'building' | 'tunnel' | null = null;

let railStartTile: { tx: number; ty: number } | null = null;
let pendingRailPlan: RailPlan | null = null;

let roadStartTile: { tx: number; ty: number } | null = null;
let pendingRoadPlan: RoadPlan | null = null;

let pendingBuildTile: { tx: number; ty: number } | null = null;
let pendingStationPlan: StationPlan | null = null;
let pendingDepotValid = false;
let pendingRoadDepotValid = false;
let pendingSignalPlan: SignalPlan | null = null;
let pendingTunnelPlan: TunnelPlan | null = null;
let pendingCrossingLight: {
  tx: number;
  ty: number;
  valid: boolean;
  reason?: 'not_crossing' | 'exists';
} | null = null;
let pendingTownStructPlan: TownStructurePlan | null = null;

let pendingDemolish: DemolishPlan | null = null;
let pendingSignalDemolish: Signal | null = null;
let pendingTunnelDemolish: TunnelSpan | null = null;
let pendingRoadDepotDemolish: RoadDepot | null = null;
let pendingCrossingLightDemolish: { tx: number; ty: number } | null = null;
let pendingRoadDemolish: { tx: number; ty: number } | null = null;

function clearPendingAll(): void {
  pendingCorner = null;
  pendingTerraform = null;
  pendingTerraformCost = 0;
  pendingTerraformBlockReason = null;
  terrainMesh.clearCornerHighlight();

  railStartTile = null;
  pendingRailPlan = null;
  railMesh.setGhostPlan(terrainGrid, null, null, true);

  roadStartTile = null;
  pendingRoadPlan = null;
  roadMesh.clearGhost();

  pendingBuildTile = null;
  pendingStationPlan = null;
  pendingDepotValid = false;
  pendingRoadDepotValid = false;
  stationMesh.clearGhost();
  roadVehicleMesh.clearGhost();

  pendingSignalPlan = null;
  signalMesh.clearGhost();

  pendingTunnelPlan = null;
  tunnelMesh.clearGhost();

  pendingCrossingLight = null;
  pendingTownStructPlan = null;
  townMesh.clearGhost();

  pendingDemolish = null;
  pendingSignalDemolish = null;
  pendingTunnelDemolish = null;
  pendingRoadDepotDemolish = null;
  pendingCrossingLightDemolish = null;
  pendingRoadDemolish = null;
  selectedDepot = null;
  selectedDepotTrainId = null;
  selectedRoadDepot = null;
  selectedIndustry = null;
  selectedStation = null;
  selectedTown = null;
  lastStationWaiting = -1;

  fleetModalOpen = false;
  trainModalOpen = false;
  orderPickMode = false;
  trainNotice = null;
  financeModalOpen = false;
  terrainMesh.clearTileHighlight();
}

function openFleetModal(): void {
  clearPendingAll();
  fleetModalOpen = true;
  renderHud();
}

function openTrainModal(trainId?: number): void {
  selectedDepot = null;
  selectedDepotTrainId = null;
  selectedRoadDepot = null;
  selectedIndustry = null;
  selectedStation = null;
  selectedTown = null;
  financeModalOpen = false;
  fleetModalOpen = false;
  lastStationWaiting = -1;
  trainModalOpen = true;
  orderPickMode = false;
  trainNotice = null;

  const all = trainSystem.getAllTrains();
  if (trainId !== undefined && trainSystem.getTrainById(trainId)) {
    selectedTrainId = trainId;
  } else if (selectedTrainId === null || !trainSystem.getTrainById(selectedTrainId)) {
    selectedTrainId = all[0]?.id ?? null;
  }
  renderHud();
}

function showRevenueToast(amount: number): void {
  revenueToastText = `💰 ${t('finance.deliveredToast', { amount: formatCurrency(amount) })}`;
  revenueToastTimer = 2.6;
}

function showCrashToast(nameA: string, nameB: string): void {
  crashToastText = `💥 ${t('orders.crashToast', { a: nameA, b: nameB })}`;
  crashToastTimer = 4.8;
}

function showRoadCrashToast(vehicleName: string, trainName: string): void {
  crashToastText = `💥 ${t('roads.crashToast', { v: vehicleName, t: trainName })}`;
  crashToastTimer = 4.8;
}

function previewBuilding(tx: number, ty: number): void {
  pendingBuildTile = { tx, ty };
  if (toolMode === 'station') {
    pendingStationPlan = stationGrid.planStationPlacement(
      tx,
      ty,
      buildAxis,
      stationLength,
      terrainGrid,
      bridgeGrid,
      isSurfaceBuildingOrPortalAt
    );
    stationMesh.setGhostStation(
      terrainGrid,
      pendingStationPlan,
      pendingStationPlan.valid && finance.canAfford(pendingStationPlan.totalCost)
    );
  } else if (toolMode === 'depot') {
    pendingDepotValid = stationGrid.canPlaceDepot(
      tx,
      ty,
      terrainGrid,
      bridgeGrid,
      isSurfaceBuildingOrPortalAt
    );
    stationMesh.setGhostDepot(
      terrainGrid,
      tx,
      ty,
      DEPOT_DIRS[depotDirIndex],
      pendingDepotValid && finance.canAfford(ECONOMY.rail.depot)
    );
  } else if (toolMode === 'road_depot') {
    pendingRoadDepotValid = roadDepotGrid.canPlaceDepot(
      tx,
      ty,
      terrainGrid,
      railGrid,
      roadGrid,
      bridgeGrid,
      stationGrid,
      tunnelGrid,
      isExternalBuildingAt
    );
    roadVehicleMesh.setGhostDepot(
      terrainGrid,
      tx,
      ty,
      DEPOT_DIRS[depotDirIndex],
      pendingRoadDepotValid && finance.canAfford(ECONOMY.road.depot)
    );
  } else if (toolMode === 'signal') {
    pendingSignalPlan = signalGrid.planSignalPlacement(
      tx,
      ty,
      SIGNAL_MODES[signalModeIndex],
      railGrid,
      bridgeGrid,
      stationGrid,
      tunnelGrid
    );
    terrainMesh.highlightTile(tx, ty);
    signalMesh.setGhostSignal(
      terrainGrid,
      pendingSignalPlan,
      pendingSignalPlan.valid && finance.canAfford(pendingSignalPlan.cost),
      terrainMesh.terrainSurface
    );
  } else if (toolMode === 'tunnel' || toolMode === 'road_tunnel') {
    const mode = toolMode === 'road_tunnel' ? 'road' : 'rail';
    pendingTunnelPlan = tunnelGrid.planTunnelFromEntrance(
      tx,
      ty,
      terrainGrid,
      railGrid,
      bridgeGrid,
      stationGrid,
      (sx, sy) => signalGrid.hasSignalAt(sx, sy),
      isExternalBuildingAt,
      mode,
      roadGrid
    );
    terrainMesh.highlightTile(tx, ty);
    tunnelMesh.setGhostTunnel(
      terrainGrid,
      pendingTunnelPlan,
      pendingTunnelPlan.valid && finance.canAfford(pendingTunnelPlan.totalCost)
    );
  } else if (toolMode === 'crossing_light') {
    terrainMesh.highlightTile(tx, ty);
    if (!roadGrid.isLevelCrossing(tx, ty, railGrid)) {
      pendingCrossingLight = { tx, ty, valid: false, reason: 'not_crossing' };
    } else if (roadGrid.hasCrossingLight(tx, ty)) {
      pendingCrossingLight = { tx, ty, valid: false, reason: 'exists' };
    } else {
      pendingCrossingLight = { tx, ty, valid: true };
    }
  } else if (toolMode === 'town_build') {
    pendingTownStructPlan = townSystem.planPlayerStructure(
      activeTownStructId,
      tx,
      ty,
      terrainGrid,
      isBlockedForWorldGrowth
    );
    townMesh.setGhostStructure(
      terrainGrid,
      tx,
      ty,
      pendingTownStructPlan.valid && finance.canAfford(pendingTownStructPlan.cost)
    );
  }
}

function commitBuilding(): void {
  if (!pendingBuildTile) return;

  if (toolMode === 'station') {
    if (!pendingStationPlan || !pendingStationPlan.valid) return;
    if (!finance.recordConstruction(pendingStationPlan.totalCost)) return;
    stationGrid.applyStationPlan(pendingStationPlan, railGrid, treeSystem);
    refreshNamesAndCatchments();
    railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
    stationMesh.rebuild(stationGrid);
    stationMesh.clearGhost();
    refreshSignals();
  } else if (toolMode === 'depot') {
    if (!pendingDepotValid || !finance.recordConstruction(ECONOMY.rail.depot)) return;
    stationGrid.placeDepot(
      pendingBuildTile.tx,
      pendingBuildTile.ty,
      DEPOT_DIRS[depotDirIndex],
      terrainGrid,
      railGrid,
      treeSystem
    );
    railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
    stationMesh.rebuild(stationGrid);
    stationMesh.clearGhost();
    refreshSignals();
  } else if (toolMode === 'road_depot') {
    if (!pendingRoadDepotValid || !finance.recordConstruction(ECONOMY.road.depot)) return;
    roadDepotGrid.placeDepot(
      pendingBuildTile.tx,
      pendingBuildTile.ty,
      DEPOT_DIRS[depotDirIndex],
      terrainGrid,
      roadGrid,
      treeSystem
    );
    roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
    roadVehicleMesh.rebuildDepots(roadDepotGrid);
    roadVehicleMesh.clearGhost();
  } else if (toolMode === 'signal') {
    if (!pendingSignalPlan || !pendingSignalPlan.valid) return;
    if (!finance.recordConstruction(pendingSignalPlan.cost)) return;
    signalGrid.applySignalPlan(pendingSignalPlan);
    signalMesh.clearGhost();
    terrainMesh.clearTileHighlight();
    refreshSignals();
  } else if (toolMode === 'tunnel' || toolMode === 'road_tunnel') {
    if (!pendingTunnelPlan || !pendingTunnelPlan.valid) return;
    const treeCost =
      treeSystem.getClearCost(pendingTunnelPlan.startX, pendingTunnelPlan.startY) +
      treeSystem.getClearCost(pendingTunnelPlan.endX, pendingTunnelPlan.endY);
    const totalCost = pendingTunnelPlan.totalCost + treeCost;
    if (!finance.recordConstruction(totalCost)) return;

    treeSystem.clearTile(pendingTunnelPlan.startX, pendingTunnelPlan.startY);
    treeSystem.clearTile(pendingTunnelPlan.endX, pendingTunnelPlan.endY);
    tunnelGrid.applyTunnelPlan(pendingTunnelPlan);
    tunnelMesh.rebuild(tunnelGrid);
    tunnelMesh.clearGhost();
    terrainMesh.clearTileHighlight();
    refreshSignals();
  } else if (toolMode === 'crossing_light') {
    if (!pendingCrossingLight || !pendingCrossingLight.valid) return;
    if (!finance.recordConstruction(ECONOMY.road.crossingLight)) return;
    roadGrid.addCrossingLight(pendingCrossingLight.tx, pendingCrossingLight.ty, railGrid);
    roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
    terrainMesh.clearTileHighlight();
  } else if (toolMode === 'town_build') {
    if (!pendingTownStructPlan || !pendingTownStructPlan.valid) return;
    if (!finance.recordConstruction(pendingTownStructPlan.cost)) return;
    townSystem.applyPlayerStructurePlan(pendingTownStructPlan, terrainGrid, treeSystem);
    townMesh.rebuild(townSystem);
    townMesh.clearGhost();
  }

  treeMesh.rebuild(terrainGrid, treeSystem);
  pendingBuildTile = null;
  pendingStationPlan = null;
  pendingDepotValid = false;
  pendingRoadDepotValid = false;
  pendingSignalPlan = null;
  pendingTunnelPlan = null;
  pendingCrossingLight = null;
  pendingTownStructPlan = null;
  renderHud();
}

function previewCorner(cx: number, cy: number): void {
  if (toolMode !== 'raise' && toolMode !== 'lower') return;
  const delta: 1 | -1 = toolMode === 'raise' ? 1 : -1;
  const plan = terrainGrid.planTerraformCorner(cx, cy, delta);

  const changedCorners = new Set<number>();
  const cornerStride = terrainGrid.width + 1;
  for (const ch of plan.changes) {
    changedCorners.add(ch.cy * cornerStride + ch.cx);
  }
  const getPlannedCorner = (x: number, y: number, currentH: number): number =>
    changedCorners.has(y * cornerStride + x) ? currentH + delta : currentH;

  let blockReason: 'track' | 'building' | 'tunnel' | null = null;
  let treeCost = 0;
  for (const tile of plan.affectedTiles) {
    const cur = terrainGrid.getTileCorners(tile.tx, tile.ty);
    const nw = getPlannedCorner(tile.tx, tile.ty, cur.nw);
    const ne = getPlannedCorner(tile.tx + 1, tile.ty, cur.ne);
    const se = getPlannedCorner(tile.tx + 1, tile.ty + 1, cur.se);
    const sw = getPlannedCorner(tile.tx, tile.ty + 1, cur.sw);
    const newMinH = Math.min(nw, ne, se, sw);

    if (!tunnelGrid.allowsTileTerraform(tile.tx, tile.ty, newMinH)) {
      blockReason = 'tunnel';
    } else if (
      blockReason === null &&
      (railGrid.hasTrack(tile.tx, tile.ty) ||
        roadGrid.hasRoad(tile.tx, tile.ty) ||
        bridgeGrid.hasBridgeAt(tile.tx, tile.ty))
    ) {
      blockReason = 'track';
    } else if (
      blockReason === null &&
      (isExternalBuildingAt(tile.tx, tile.ty) ||
        stationGrid.hasStructureAt(tile.tx, tile.ty) ||
        roadDepotGrid.hasDepotAt(tile.tx, tile.ty))
    ) {
      blockReason = 'building';
    }
    treeCost += treeSystem.getClearCost(tile.tx, tile.ty);
  }

  pendingCorner = { cx, cy };
  pendingTerraformBlockReason = blockReason;
  pendingTerraform = blockReason !== null ? { ...plan, valid: false } : plan;
  pendingTerraformCost = plan.earthCost + treeCost;
  terrainMesh.highlightCorner(
    cx,
    cy,
    pendingTerraform.valid && finance.canAfford(pendingTerraformCost)
  );
}

function commitTerraform(): void {
  if (!pendingTerraform || !pendingTerraform.valid || !pendingCorner) return;
  if (!finance.recordConstruction(pendingTerraformCost)) return;

  for (const tile of pendingTerraform.affectedTiles) {
    treeSystem.clearTile(tile.tx, tile.ty);
  }
  terrainGrid.applyTerraformPlan(pendingTerraform);
  terrainMesh.rebuild(terrainGrid);
  treeMesh.rebuild(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
  roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
  signalMesh.rebuild(terrainGrid, signalGrid, terrainMesh.terrainSurface);

  previewCorner(pendingCorner.cx, pendingCorner.cy);
  renderHud();
}

function commitRail(): void {
  if (!pendingRailPlan || !pendingRailPlan.valid) return;
  if (!finance.recordConstruction(pendingRailPlan.totalCost)) return;

  applyRailPlan(pendingRailPlan, railGrid, bridgeGrid, treeSystem);
  roadGrid.pruneInvalidCrossingLights(railGrid);
  treeMesh.rebuild(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
  roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
  refreshSignals();

  const lastTrack = pendingRailPlan.tracks[pendingRailPlan.tracks.length - 1];
  pendingRailPlan = null;
  railStartTile = lastTrack ? { tx: lastTrack.tx, ty: lastTrack.ty } : null;
  railMesh.setGhostPlan(terrainGrid, null, railStartTile, true);
  renderHud();
}

function commitRoad(): void {
  if (!pendingRoadPlan || !pendingRoadPlan.valid) return;
  if (!finance.recordConstruction(pendingRoadPlan.totalCost)) return;

  applyRoadPlan(pendingRoadPlan, roadGrid, bridgeGrid, treeSystem);
  treeMesh.rebuild(terrainGrid, treeSystem);
  roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);

  const lastTile = pendingRoadPlan.tiles[pendingRoadPlan.tiles.length - 1];
  pendingRoadPlan = null;
  roadStartTile = lastTile ? { tx: lastTile.tx, ty: lastTile.ty } : null;
  roadMesh.setGhostPlan(terrainGrid, null, roadStartTile, true);
  renderHud();
}

function commitDemolish(): void {
  if (pendingTunnelDemolish) {
    if (
      pendingTunnelDemolish.mode === 'rail' &&
      trainSystem.isTunnelOccupied(pendingTunnelDemolish.id, tunnelGrid)
    ) {
      renderHud();
      return;
    }
    const len = tunnelGrid.getSpanLength(pendingTunnelDemolish);
    const cost = len * ECONOMY.demolish.tunnelTile;
    if (!finance.recordConstruction(cost)) return;
    tunnelGrid.removeTunnel(pendingTunnelDemolish.id);
    pendingTunnelDemolish = null;
    tunnelMesh.rebuild(tunnelGrid);
    refreshSignals();
    terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (pendingSignalDemolish) {
    if (!finance.recordConstruction(ECONOMY.demolish.signal)) return;
    signalGrid.removeSignalAt(pendingSignalDemolish.tx, pendingSignalDemolish.ty);
    pendingSignalDemolish = null;
    refreshSignals();
    terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (pendingRoadDepotDemolish) {
    if (!finance.recordConstruction(ECONOMY.demolish.depot)) return;
    roadDepotGrid.removeDepotAt(
      pendingRoadDepotDemolish.tx,
      pendingRoadDepotDemolish.ty,
      roadGrid
    );
    pendingRoadDepotDemolish = null;
    roadVehicleMesh.rebuildDepots(roadDepotGrid);
    roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
    terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (pendingCrossingLightDemolish) {
    if (!finance.recordConstruction(ECONOMY.demolish.crossingLight)) return;
    roadGrid.removeCrossingLight(
      pendingCrossingLightDemolish.tx,
      pendingCrossingLightDemolish.ty
    );
    pendingCrossingLightDemolish = null;
    roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
    terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (pendingRoadDemolish) {
    if (!finance.recordConstruction(ECONOMY.demolish.roadTile)) return;
    roadGrid.removeRoad(pendingRoadDemolish.tx, pendingRoadDemolish.ty);
    pendingRoadDemolish = null;
    roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
    terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (!pendingDemolish || !pendingDemolish.valid) return;
  if (!finance.recordConstruction(pendingDemolish.totalCost)) return;

  const removedStationId = pendingDemolish.removeStationId;
  const removedTownBuilding =
    pendingDemolish.removeHouseId !== null || pendingDemolish.removeTownStructId !== null;

  applyDemolishPlan(pendingDemolish, {
    terrain: terrainGrid,
    trees: treeSystem,
    railGrid,
    bridgeGrid,
    stationGrid,
    industrySystem,
    townSystem
  });

  if (removedStationId !== null) {
    trainSystem.onStationRemoved(removedStationId);
    stationCargo.removeStation(removedStationId);
    if (selectedStation?.id === removedStationId) {
      selectedStation = null;
      lastStationWaiting = -1;
    }
    refreshNamesAndCatchments();
  }
  if (removedTownBuilding) {
    townMesh.rebuild(townSystem);
  }

  roadGrid.pruneInvalidCrossingLights(railGrid);
  treeMesh.rebuild(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
  roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
  stationMesh.rebuild(stationGrid);
  refreshSignals();

  pendingDemolish = null;
  terrainMesh.clearTileHighlight();
  renderHud();
}

function advanceOneMonth(): void {
  const townMonthlyUpkeep = Math.round(townSystem.getTotalAnnualStructureUpkeep() / 12);
  const trainMonthlyUpkeep = trainSystem.consumeMonthlyRunningCosts();
  const roadMonthlyUpkeep = roadVehicleSystem.consumeMonthlyRunningCosts();
  finance.recordRunningCosts(townMonthlyUpkeep + trainMonthlyUpkeep + roadMonthlyUpkeep);
  finance.tickMonthlyInterest();

  currentMonth++;
  if (currentMonth >= 12) {
    currentMonth = 0;
    currentYear++;
    finance.onNewYear(currentYear);
    trainSystem.onNewYear();
  }

  industrySystem.tickMonthly();
  const tickSeed = mapSeed + currentYear * 13 + currentMonth;

  if (
    townSystem.tickMonthly(
      currentYear,
      tickSeed,
      terrainGrid,
      treeSystem,
      isBlockedForWorldGrowth
    )
  ) {
    townMesh.rebuild(townSystem);
    treeMesh.rebuild(terrainGrid, treeSystem);
  }

  stationCargo.tickMonthly(stationGrid, industrySystem, townSystem);

  if (treeSystem.tickMonthlyGrowth(terrainGrid, tickSeed)) {
    treeMesh.rebuild(terrainGrid, treeSystem);
  }

  renderHud();
}

function rebuildMap(newSeed: number): void {
  const keepGridVisible = terrainMesh.isGridVisible();
  mapSeed = newSeed;
  currentSize = MAP_SIZES[mapSizeIndex];
  currentYear = 1930;
  currentMonth = 4;
  monthTimer = 0;
  finance.reset(currentYear);
  revenueToastText = null;
  revenueToastTimer = 0;
  crashToastText = null;
  crashToastTimer = 0;

  scene.remove(terrainMesh.group, treeMesh.group);
  terrainMesh.dispose();
  treeMesh.dispose();

  terrainGrid = generateRiverValleyMap(currentSize, currentSize, mapSeed);
  treeSystem = new TreeSystem(currentSize, currentSize);
  treeSystem.populateInitialForests(terrainGrid, mapSeed);
  railGrid = new RailGrid(currentSize, currentSize);
  roadGrid = new RoadGrid(currentSize, currentSize);
  roadDepotGrid = new RoadDepotGrid(currentSize, currentSize);
  bridgeGrid = new BridgeGrid(currentSize, currentSize);
  tunnelGrid = new TunnelGrid(currentSize, currentSize);
  stationGrid = new StationGrid(currentSize, currentSize);
  signalGrid = new SignalGrid(currentSize, currentSize);
  townSystem = new TownSystem(currentSize, currentSize);
  industrySystem = new IndustrySystem(currentSize, currentSize);
  stationCargo.clear();

  townSystem.populateInitialTowns(terrainGrid, treeSystem, mapSeed, currentYear);
  industrySystem.populateInitialIndustries(
    terrainGrid,
    treeSystem,
    mapSeed,
    currentYear,
    (tx, ty) => townSystem.hasTownBuildingAt(tx, ty)
  );
  refreshNamesAndCatchments();

  trainSystem.clear();
  roadVehicleSystem.clear();
  trainMesh.clear();
  roadVehicleMesh.clear();
  crashMesh.clear();

  terrainMesh = new TerrainMesh(terrainGrid);
  terrainMesh.setGridVisible(keepGridVisible);
  treeMesh = new TreeMesh(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
  roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
  roadVehicleMesh.rebuildDepots(roadDepotGrid);
  tunnelMesh.rebuild(tunnelGrid);
  stationMesh.rebuild(stationGrid);
  signalMesh.rebuild(terrainGrid, signalGrid, terrainMesh.terrainSurface);
  industryMesh.rebuild(industrySystem);
  townMesh.rebuild(townSystem);
  scene.add(terrainMesh.group, treeMesh.group);

  isoCamera.setMapBounds(currentSize, currentSize);
  selectedTile = null;
  selectedTrainId = null;
  clearPendingAll();
  renderHud();
}

function setTool(next: ToolMode): void {
  toolMode = toolMode === next ? 'inspect' : next;
  if (
    toolMode !== 'rail' &&
    toolMode !== 'station' &&
    toolMode !== 'depot' &&
    toolMode !== 'signal' &&
    toolMode !== 'tunnel'
  ) {
    railMenuOpen = false;
  }
  if (
    toolMode !== 'road' &&
    toolMode !== 'road_depot' &&
    toolMode !== 'road_tunnel' &&
    toolMode !== 'crossing_light'
  ) {
    roadMenuOpen = false;
  }
  if (toolMode !== 'town_build') {
    townMenuOpen = false;
  }
  clearPendingAll();
  renderHud();
}

function renderHud(): void {
  const allTrains = trainSystem.getAllTrains();
  const allRoadVehicles = roadVehicleSystem.getAllVehicles();
  lastObservedTrainCount = allTrains.length;
  lastObservedRoadCount = allRoadVehicles.length;

  if (selectedTrainId !== null && !trainSystem.getTrainById(selectedTrainId)) {
    selectedTrainId = allTrains[0]?.id ?? null;
    if (selectedTrainId === null) orderPickMode = false;
  }

  uiRoot.innerHTML = buildHudHtml({
    toolMode,
    currentYear,
    currentMonth,
    currentSize,
    speed: SPEEDS[speedIndex],
    gridActive: terrainMesh.isGridVisible(),
    buildAxis,
    depotDir: DEPOT_DIRS[depotDirIndex],
    signalModeIndex,
    stationLength,
    railMenuOpen,
    roadMenuOpen,
    townMenuOpen,
    activeTownStructId,
    selectedTile,
    finance,
    terrainGrid,
    treeSystem,
    railGrid,
    roadGrid,
    tunnelGrid,
    stationGrid,
    signalGrid,
    townSystem,
    stationCargo,
    trainSystem,
    roadVehicleSystem,
    selectedDepot,
    selectedDepotTrainId,
    depotTab,
    selectedRoadDepot,
    fleetModalOpen,
    fleetTab,
    trainModalOpen,
    selectedTrainId,
    orderPickMode,
    trainNotice,
    financeModalOpen,
    selectedIndustry,
    selectedStation,
    selectedTown,
    crashToastText,
    revenueToastText,
    pendingCorner,
    pendingTerraform,
    pendingTerraformCost,
    pendingTerraformBlockReason,
    railStartTile,
    pendingRailPlan,
    roadStartTile,
    pendingRoadPlan,
    pendingBuildTile,
    pendingStationPlan,
    pendingDepotValid,
    pendingRoadDepotValid,
    pendingSignalPlan,
    pendingTunnelPlan,
    pendingCrossingLight,
    pendingTownStructPlan,
    pendingDemolish,
    pendingSignalDemolish,
    pendingTunnelDemolish,
    pendingRoadDepotDemolish,
    pendingCrossingLightDemolish,
    pendingRoadDemolish
  });

  wireDepotModal({
    uiRoot,
    depot: selectedDepot,
    finance,
    trainSystem,
    terrainGrid,
    bridgeGrid,
    getSelectedDepotTrainId: () => selectedDepotTrainId,
    setSelectedDepotTrainId: (id) => {
      selectedDepotTrainId = id;
    },
    getSelectedTrainId: () => selectedTrainId,
    setSelectedTrainId: (id) => {
      selectedTrainId = id;
    },
    setDepotTab: (tab) => {
      depotTab = tab;
    },
    closeDepot: () => {
      selectedDepot = null;
      selectedDepotTrainId = null;
    },
    openTrainModal,
    renderHud
  });

  wireRoadDepotModal({
    uiRoot,
    depot: selectedRoadDepot,
    finance,
    roadVehicleSystem,
    terrainGrid,
    bridgeGrid,
    closeRoadDepot: () => {
      selectedRoadDepot = null;
    },
    renderHud
  });

  wireFleetModal(
    uiRoot,
    fleetModalOpen,
    () => {
      fleetModalOpen = false;
    },
    (tab) => {
      fleetTab = tab;
    },
    openTrainModal,
    renderHud
  );

  wireTrainModal({
    uiRoot,
    isOpen: trainModalOpen,
    selectedTrainId,
    trainSystem,
    stationGrid,
    terrainGrid,
    railGrid,
    bridgeGrid,
    signalGrid,
    tunnelGrid,
    backToFleet: () => {
      trainModalOpen = false;
      orderPickMode = false;
      trainNotice = null;
      fleetModalOpen = true;
    },
    closeTrainModal: () => {
      trainModalOpen = false;
      orderPickMode = false;
      trainNotice = null;
    },
    openDepotFromTrain: (dep) => {
      trainModalOpen = false;
      orderPickMode = false;
      selectedDepot = dep;
      selectedDepotTrainId = selectedTrainId;
      depotTab = 'wagons';
    },
    toggleOrderPickMode: () => {
      orderPickMode = !orderPickMode;
    },
    setTrainNotice: (msg) => {
      trainNotice = msg;
    },
    renderHud
  });

  wireEntityAndFinanceModals(
    uiRoot,
    financeModalOpen,
    finance,
    () => {
      selectedIndustry = null;
      selectedStation = null;
      selectedTown = null;
      lastStationWaiting = -1;
    },
    (structId) => {
      activeTownStructId = structId;
      railMenuOpen = false;
      roadMenuOpen = false;
      townMenuOpen = true;
      toolMode = 'town_build';
      clearPendingAll();
    },
    () => {
      financeModalOpen = false;
    },
    renderHud
  );

  document.getElementById('btn-finance')?.addEventListener('click', () => {
    if (financeModalOpen) {
      financeModalOpen = false;
      renderHud();
    } else {
      toolMode = 'inspect';
      railMenuOpen = false;
      roadMenuOpen = false;
      townMenuOpen = false;
      clearPendingAll();
      financeModalOpen = true;
      renderHud();
    }
  });

  document.getElementById('btn-speed')?.addEventListener('click', () => {
    speedIndex = (speedIndex + 1) % SPEEDS.length;
    renderHud();
  });

  document.getElementById('btn-fleet')?.addEventListener('click', () => {
    if (fleetModalOpen) {
      fleetModalOpen = false;
      renderHud();
    } else {
      toolMode = 'inspect';
      railMenuOpen = false;
      roadMenuOpen = false;
      townMenuOpen = false;
      openFleetModal();
    }
  });

  document.getElementById('btn-lang')?.addEventListener('click', () => {
    setLocale(getLocale() === 'en' ? 'fi' : 'en');
  });

  document.getElementById('btn-rail-menu')?.addEventListener('click', () => {
    railMenuOpen = !railMenuOpen;
    if (railMenuOpen) {
      roadMenuOpen = false;
      townMenuOpen = false;
    }
    if (
      !railMenuOpen &&
      (toolMode === 'rail' ||
        toolMode === 'tunnel' ||
        toolMode === 'station' ||
        toolMode === 'depot' ||
        toolMode === 'signal')
    ) {
      toolMode = 'inspect';
      clearPendingAll();
    }
    renderHud();
  });

  document.getElementById('btn-road-menu')?.addEventListener('click', () => {
    roadMenuOpen = !roadMenuOpen;
    if (roadMenuOpen) {
      railMenuOpen = false;
      townMenuOpen = false;
    }
    if (
      !roadMenuOpen &&
      (toolMode === 'road' ||
        toolMode === 'road_depot' ||
        toolMode === 'road_tunnel' ||
        toolMode === 'crossing_light')
    ) {
      toolMode = 'inspect';
      clearPendingAll();
    }
    renderHud();
  });

  document.getElementById('btn-town-menu')?.addEventListener('click', () => {
    townMenuOpen = !townMenuOpen;
    if (townMenuOpen) {
      railMenuOpen = false;
      roadMenuOpen = false;
      toolMode = 'town_build';
    } else if (toolMode === 'town_build') {
      toolMode = 'inspect';
    }
    clearPendingAll();
    renderHud();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-town-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.townTool ?? 'park';
      if (toolMode === 'town_build' && activeTownStructId === id) {
        toolMode = 'inspect';
        clearPendingAll();
      } else {
        activeTownStructId = id;
        toolMode = 'town_build';
        clearPendingAll();
      }
      renderHud();
    });
  });

  document.getElementById('btn-rail')?.addEventListener('click', () => setTool('rail'));
  document.getElementById('btn-tunnel')?.addEventListener('click', () => setTool('tunnel'));
  document.getElementById('btn-station')?.addEventListener('click', () => setTool('station'));
  document.getElementById('btn-depot')?.addEventListener('click', () => setTool('depot'));
  document.getElementById('btn-signal')?.addEventListener('click', () => setTool('signal'));
  document.getElementById('btn-road')?.addEventListener('click', () => setTool('road'));
  document
    .getElementById('btn-road-depot')
    ?.addEventListener('click', () => setTool('road_depot'));
  document
    .getElementById('btn-road-tunnel')
    ?.addEventListener('click', () => setTool('road_tunnel'));
  document
    .getElementById('btn-crossing-light')
    ?.addEventListener('click', () => setTool('crossing_light'));
  document.getElementById('btn-demolish')?.addEventListener('click', () => setTool('demolish'));
  document.getElementById('btn-raise')?.addEventListener('click', () => setTool('raise'));
  document.getElementById('btn-lower')?.addEventListener('click', () => setTool('lower'));

  document.getElementById('btn-axis')?.addEventListener('click', () => {
    if (toolMode === 'depot' || toolMode === 'road_depot') {
      depotDirIndex = (depotDirIndex + 1) % DEPOT_DIRS.length;
    } else if (toolMode === 'signal') {
      signalModeIndex = (signalModeIndex + 1) % SIGNAL_MODES.length;
    } else {
      buildAxis = buildAxis === 'x' ? 'y' : 'x';
    }
    if (pendingBuildTile) previewBuilding(pendingBuildTile.tx, pendingBuildTile.ty);
    renderHud();
  });

  document.getElementById('btn-len')?.addEventListener('click', () => {
    stationLength =
      stationLength >= MAX_STATION_LENGTH ? MIN_STATION_LENGTH : stationLength + 1;
    if (pendingBuildTile) previewBuilding(pendingBuildTile.tx, pendingBuildTile.ty);
    renderHud();
  });

  document.getElementById('btn-build')?.addEventListener('click', () => {
    if (
      toolMode === 'station' ||
      toolMode === 'depot' ||
      toolMode === 'road_depot' ||
      toolMode === 'signal' ||
      toolMode === 'tunnel' ||
      toolMode === 'road_tunnel' ||
      toolMode === 'crossing_light' ||
      toolMode === 'town_build'
    ) {
      commitBuilding();
    } else if (toolMode === 'demolish') {
      commitDemolish();
    } else if (toolMode === 'rail') {
      commitRail();
    } else if (toolMode === 'road') {
      commitRoad();
    } else {
      commitTerraform();
    }
  });

  document.getElementById('btn-cancel')?.addEventListener('click', () => {
    clearPendingAll();
    renderHud();
  });

  document.getElementById('btn-rotate')?.addEventListener('click', () => {
    isoCamera.rotate90();
  });

  document.getElementById('btn-grid')?.addEventListener('click', () => {
    terrainMesh.setGridVisible(!terrainMesh.isGridVisible());
    renderHud();
  });

  document.getElementById('btn-size')?.addEventListener('click', () => {
    mapSizeIndex = (mapSizeIndex + 1) % MAP_SIZES.length;
    rebuildMap(mapSeed);
  });

  document.getElementById('btn-newmap')?.addEventListener('click', () => {
    rebuildMap(Math.floor(Math.random() * 999999));
  });
}

new TouchController(
  canvas,
  isoCamera,
  () => terrainMesh.terrainSurface,
  (tx, ty, wx, wz) => {
    if (toolMode === 'signal') {
      if (!terrainGrid.isValidTile(tx, ty)) return;
      if (
        pendingBuildTile &&
        pendingBuildTile.tx === tx &&
        pendingBuildTile.ty === ty &&
        pendingSignalPlan?.valid
      ) {
        signalModeIndex = (signalModeIndex + 1) % SIGNAL_MODES.length;
      } else {
        const existingSig = signalGrid.getSignalAt(tx, ty);
        if (existingSig) {
          const curIdx = SIGNAL_MODES.indexOf(existingSig.mode);
          signalModeIndex = (curIdx + 1) % SIGNAL_MODES.length;
        }
      }
      previewBuilding(tx, ty);
      renderHud();
      return;
    }

    if (
      toolMode === 'station' ||
      toolMode === 'depot' ||
      toolMode === 'road_depot' ||
      toolMode === 'tunnel' ||
      toolMode === 'road_tunnel' ||
      toolMode === 'crossing_light' ||
      toolMode === 'town_build'
    ) {
      if (!terrainGrid.isValidTile(tx, ty)) return;
      previewBuilding(tx, ty);
      renderHud();
      return;
    }

    if (toolMode === 'demolish') {
      if (!terrainGrid.isValidTile(tx, ty)) return;
      terrainMesh.highlightTile(tx, ty);
      const existingPortal = tunnelGrid.getPortalAt(tx, ty);
      const existingSignal = signalGrid.getSignalAt(tx, ty);
      const existingRoadDepot = roadDepotGrid.getDepotAt(tx, ty);

      pendingTunnelDemolish = null;
      pendingSignalDemolish = null;
      pendingRoadDepotDemolish = null;
      pendingCrossingLightDemolish = null;
      pendingRoadDemolish = null;
      pendingDemolish = null;

      if (existingPortal) {
        pendingTunnelDemolish = existingPortal.tunnel;
      } else if (existingSignal) {
        pendingSignalDemolish = existingSignal;
      } else if (existingRoadDepot) {
        pendingRoadDepotDemolish = existingRoadDepot;
      } else if (roadGrid.hasCrossingLight(tx, ty)) {
        pendingCrossingLightDemolish = { tx, ty };
      } else if (roadGrid.hasRoad(tx, ty)) {
        pendingRoadDemolish = { tx, ty };
      } else {
        pendingDemolish = planDemolishTile(tx, ty, {
          terrain: terrainGrid,
          trees: treeSystem,
          railGrid,
          bridgeGrid,
          stationGrid,
          industrySystem,
          townSystem
        });
      }
      renderHud();
      return;
    }

    if (toolMode === 'road') {
      if (!terrainGrid.isValidTile(tx, ty)) return;
      if (!roadStartTile) {
        roadStartTile = { tx, ty };
        pendingRoadPlan = null;
        roadMesh.setGhostPlan(terrainGrid, null, roadStartTile, true);
      } else {
        pendingRoadPlan = planRoadRoute(
          roadStartTile.tx,
          roadStartTile.ty,
          tx,
          ty,
          terrainGrid,
          roadGrid,
          railGrid,
          bridgeGrid,
          treeSystem,
          stationGrid,
          (sx, sy) => signalGrid.hasSignalAt(sx, sy),
          isExternalBuildingAt,
          tunnelGrid
        );
        roadMesh.setGhostPlan(
          terrainGrid,
          pendingRoadPlan,
          roadStartTile,
          finance.canAfford(pendingRoadPlan.totalCost)
        );
      }
      renderHud();
      return;
    }

    if (toolMode === 'rail') {
      if (!terrainGrid.isValidTile(tx, ty)) return;
      if (!railStartTile) {
        railStartTile = { tx, ty };
        pendingRailPlan = null;
        railMesh.setGhostPlan(terrainGrid, null, railStartTile, true);
      } else {
        pendingRailPlan = planRailRoute(
          railStartTile.tx,
          railStartTile.ty,
          tx,
          ty,
          terrainGrid,
          railGrid,
          bridgeGrid,
          treeSystem,
          stationGrid,
          isExternalBuildingAt,
          tunnelGrid
        );
        railMesh.setGhostPlan(
          terrainGrid,
          pendingRailPlan,
          railStartTile,
          finance.canAfford(pendingRailPlan.totalCost)
        );
      }
      renderHud();
      return;
    }

    if (toolMode === 'raise' || toolMode === 'lower') {
      const cx = Math.round(wx);
      const cy = Math.round(wz);
      if (!terrainGrid.isValidCorner(cx, cy)) return;
      previewCorner(cx, cy);
      renderHud();
      return;
    }

    if (!terrainGrid.isValidTile(tx, ty)) return;

    if (trainModalOpen && orderPickMode && selectedTrainId !== null) {
      const tappedStation = stationGrid.getStationAt(tx, ty);
      if (tappedStation) {
        trainSystem.addOrder(selectedTrainId, tappedStation.id);
        terrainMesh.highlightTile(tx, ty);
        renderHud();
      }
      return;
    }

    const hitTrain = trainSystem.findTrainNearWorldPoint(wx, wz, 0.8, tunnelGrid);
    if (hitTrain) {
      openTrainModal(hitTrain.id);
      return;
    }

    selectedTile = { tx, ty };
    const tappedDepot = stationGrid.getDepotAt(tx, ty) ?? null;
    const tappedRoadDepot = roadDepotGrid.getDepotAt(tx, ty) ?? null;
    const tappedStation = stationGrid.getStationAt(tx, ty) ?? null;
    const tappedIndustry = industrySystem.getIndustryAt(tx, ty) ?? null;
    const tappedHouse = townSystem.getHouseAt(tx, ty);
    const tappedStruct = townSystem.getPlayerStructureAt(tx, ty);
    const tappedTown =
      tappedHouse !== undefined
        ? townSystem.getTownById(tappedHouse.townId) ?? null
        : tappedStruct !== undefined
          ? townSystem.getTownById(tappedStruct.townId) ?? null
          : null;

    if (tappedDepot) {
      clearPendingAll();
      selectedDepot = tappedDepot;
      depotTab = 'engines';
    } else if (tappedRoadDepot) {
      clearPendingAll();
      selectedRoadDepot = tappedRoadDepot;
    } else if (tappedStation) {
      clearPendingAll();
      selectedStation = tappedStation;
      lastStationWaiting = -1;
    } else if (tappedIndustry) {
      clearPendingAll();
      selectedIndustry = tappedIndustry;
    } else if (tappedTown) {
      clearPendingAll();
      selectedTown = tappedTown;
    } else {
      selectedDepot = null;
      selectedRoadDepot = null;
      selectedStation = null;
      selectedIndustry = null;
      selectedTown = null;
      fleetModalOpen = false;
      financeModalOpen = false;
      lastStationWaiting = -1;
    }

    terrainMesh.highlightTile(tx, ty);
    renderHud();
  }
);

onLocaleChange(() => {
  refreshNamesAndCatchments();
  renderHud();
});
renderHud();

window.addEventListener('resize', () => {
  isoCamera.resize(window.innerWidth, window.innerHeight);
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
let uiStatusTimer = 0;

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  if (revenueToastTimer > 0) {
    revenueToastTimer -= dt;
    if (revenueToastTimer <= 0) {
      revenueToastTimer = 0;
      revenueToastText = null;
      document.getElementById('revenue-toast')?.classList.add('hidden');
    }
  }

  if (crashToastTimer > 0) {
    crashToastTimer -= dt;
    if (crashToastTimer <= 0) {
      crashToastTimer = 0;
      crashToastText = null;
      document.getElementById('crash-toast')?.classList.add('hidden');
    }
  }

  const simDt = dt * SPEEDS[speedIndex];
  if (simDt > 0) {
    monthTimer += simDt;
    if (monthTimer >= ECONOMY.secondsPerMonthAt1x) {
      monthTimer -= ECONOMY.secondsPerMonthAt1x;
      advanceOneMonth();
    }
  }

  let crashOccurredThisFrame = false;
  trainSystem.tick(
    simDt,
    terrainGrid,
    railGrid,
    bridgeGrid,
    stationGrid,
    signalGrid,
    getCurrentDay(),
    stationCargo,
    industrySystem,
    townSystem,
    (revenue) => {
      finance.recordDeliveryIncome(revenue, 'rail');
      showRevenueToast(revenue);
      renderHud();
    },
    (trA, trB) => {
      showCrashToast(trA.name, trB.name);
      crashOccurredThisFrame = true;
    },
    tunnelGrid
  );

  const currentTrains = trainSystem.getAllTrains();
  updateCrossingLightStates();

  roadVehicleSystem.tick(
    simDt,
    terrainGrid,
    roadGrid,
    bridgeGrid,
    tunnelGrid,
    currentTrains,
    (veh, tr) => {
      showRoadCrashToast(veh.name, tr.name);
      crashOccurredThisFrame = true;
    }
  );

  const currentRoadVehicles = roadVehicleSystem.getAllVehicles();
  trainMesh.sync(currentTrains, simDt, tunnelGrid);
  roadVehicleMesh.syncVehicles(currentRoadVehicles, tunnelGrid);
  crashMesh.sync(
    currentTrains,
    simDt,
    terrainGrid,
    terrainMesh.terrainSurface,
    tunnelGrid
  );
  roadMesh.syncCrossingLights(roadGrid, dt);

  if (
    crashOccurredThisFrame ||
    currentTrains.length !== lastObservedTrainCount ||
    currentRoadVehicles.length !== lastObservedRoadCount
  ) {
    renderHud();
  }

  const signalAspectsChanged = signalGrid.updateOccupancy(currentTrains, tunnelGrid);
  signalMesh.sync(signalGrid, dt);

  if (
    signalAspectsChanged &&
    toolMode === 'inspect' &&
    selectedTile &&
    signalGrid.hasSignalAt(selectedTile.tx, selectedTile.ty)
  ) {
    renderHud();
  }

  if (selectedStation && toolMode === 'inspect') {
    const pool = stationCargo.getPool(selectedStation.id);
    const waitingTotal = Object.values(pool.waiting).reduce(
      (sum, v) => sum + (v ?? 0),
      0
    );
    if (waitingTotal !== lastStationWaiting) {
      lastStationWaiting = waitingTotal;
      renderHud();
    }
  }

  if (fleetModalOpen) {
    uiStatusTimer += dt;
    if (uiStatusTimer >= 0.35) {
      uiStatusTimer = 0;
      for (const tr of currentTrains) {
        const el = uiRoot.querySelector<HTMLElement>(`[data-fleet-status="${tr.id}"]`);
        if (el) el.textContent = formatTrainLiveStatus(tr, stationGrid);
      }
      for (const v of currentRoadVehicles) {
        const el = uiRoot.querySelector<HTMLElement>(
          `[data-fleet-road-status="${v.id}"]`
        );
        if (el) el.textContent = formatRoadVehicleLiveStatus(v);
      }
    }
  } else if (trainModalOpen && selectedTrainId !== null) {
    const tr = trainSystem.getTrainById(selectedTrainId);
    if (tr) {
      const cargoTotal = tr.wagons.reduce((sum, w) => sum + w.cargoAmount, 0);
      const deadlocked = isTrainDeadlocked(tr);
      if (
        tr.currentOrderIndex !== lastObservedOrderIdx ||
        tr.inDepot !== lastObservedInDepot ||
        cargoTotal !== lastObservedCargoTotal ||
        tr.stalledOnHill !== lastObservedStalled ||
        tr.waitingAtSignal !== lastObservedWaitingSignal ||
        deadlocked !== lastObservedDeadlock ||
        tr.crashed !== lastObservedCrashed
      ) {
        lastObservedOrderIdx = tr.currentOrderIndex;
        lastObservedInDepot = tr.inDepot;
        lastObservedCargoTotal = cargoTotal;
        lastObservedStalled = tr.stalledOnHill;
        lastObservedWaitingSignal = tr.waitingAtSignal;
        lastObservedDeadlock = deadlocked;
        lastObservedCrashed = tr.crashed;
        renderHud();
      } else {
        uiStatusTimer += dt;
        if (uiStatusTimer >= 0.25) {
          uiStatusTimer = 0;
          const statusEl = document.getElementById('train-live-status');
          if (statusEl) {
            statusEl.textContent = formatTrainLiveStatus(tr, stationGrid);
          }
          const upkeepEl = document.getElementById('train-live-upkeep');
          if (upkeepEl) {
            upkeepEl.textContent = formatTrainLiveUpkeep(tr);
          }
        }
      }
    }
  }

  isoCamera.update(dt);
  renderer.render(scene, isoCamera.camera);
}

requestAnimationFrame(animate);
