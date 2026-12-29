import * as THREE from 'three';
import './style.css';
import {
  formatCurrency,
  formatGameDate,
  getLocale,
  onLocaleChange,
  setLocale,
  t
} from './i18n';
import { ECONOMY, getSellRefund, getVehicleCost } from './data/economy';
import { getIndustryDef, type IndustryDef } from './data/industries';
import { getAvailableTownStructures, getPlayerTownStructureDef } from './data/towns';
import { getVehicleDef } from './data/vehicles';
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
  formatSignalDirectionLabel,
  SIGNAL_MODES,
  SignalGrid,
  type Signal,
  type SignalMode,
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
import { RoadGrid } from './core/road/RoadGrid';
import { applyRoadPlan, planRoadRoute, type RoadPlan } from './core/road/RoadPlanner';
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
import { SignalMesh } from './render/SignalMesh';
import { StationMesh } from './render/StationMesh';
import { TerrainMesh } from './render/TerrainMesh';
import { TownMesh } from './render/TownMesh';
import { TrainMesh } from './render/TrainMesh';
import { TreeMesh } from './render/TreeMesh';
import { TunnelMesh } from './render/TunnelMesh';
import { renderDepotSheetHtml, type DepotCatalogTab } from './ui/DepotModal';
import {
  renderIndustrySheetHtml,
  renderStationSheetHtml,
  renderTownSheetHtml
} from './ui/EntityInfoModal';
import { renderFinanceSheetHtml } from './ui/FinanceModal';
import { renderFleetSheetHtml } from './ui/FleetModal';
import { TouchController } from './ui/TouchController';
import {
  formatTrainLiveStatus,
  formatTrainLiveUpkeep,
  isTrainDeadlocked,
  renderTrainSheetHtml
} from './ui/TrainModal';

type ToolMode =
  | 'inspect'
  | 'rail'
  | 'station'
  | 'depot'
  | 'signal'
  | 'tunnel'
  | 'road'
  | 'road_tunnel'
  | 'crossing_light'
  | 'town_build'
  | 'demolish'
  | 'raise'
  | 'lower';

const MAP_SIZES = [64, 128, 256, 512] as const;
const SPEEDS = [0, 1, 2, 4] as const;
const DEPOT_DIRS: readonly DepotDir[] = ['N', 'E', 'S', 'W'];

let mapSizeIndex = 1; // Default 128x128
let speedIndex = 1; // Default 1x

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
let currentMonth = 4; // May (0-indexed)
let monthTimer = 0;

const finance = new FinanceSystem(currentYear);

let terrainGrid: TerrainGrid = generateRiverValleyMap(currentSize, currentSize, mapSeed);
let treeSystem = new TreeSystem(currentSize, currentSize);
treeSystem.populateInitialForests(terrainGrid, mapSeed);
let railGrid = new RailGrid(currentSize, currentSize);
let roadGrid = new RoadGrid(currentSize, currentSize);
let bridgeGrid = new BridgeGrid(currentSize, currentSize);
let tunnelGrid = new TunnelGrid(currentSize, currentSize);
let stationGrid = new StationGrid(currentSize, currentSize);
let signalGrid = new SignalGrid(currentSize, currentSize);
let townSystem = new TownSystem(currentSize, currentSize);
let industrySystem = new IndustrySystem(currentSize, currentSize);
const stationCargo = new StationCargoSystem();
const trainSystem = new TrainSystem();

function isExternalBuildingAt(tx: number, ty: number): boolean {
  return industrySystem.hasIndustryAt(tx, ty) || townSystem.hasTownBuildingAt(tx, ty);
}

function isSurfaceBuildingOrPortalAt(tx: number, ty: number): boolean {
  return (
    isExternalBuildingAt(tx, ty) ||
    tunnelGrid.hasPortalAt(tx, ty) ||
    roadGrid.hasRoad(tx, ty)
  );
}

function isBlockedForWorldGrowth(tx: number, ty: number): boolean {
  return (
    railGrid.hasTrack(tx, ty) ||
    roadGrid.hasRoad(tx, ty) ||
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
      formatIndustryName(
        ind.tx,
        ind.ty,
        ind.width,
        ind.height,
        def,
        townSystem,
        namingFormatter
      )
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
let depotDirIndex = 1; // Default East
let signalModeIndex = 0; // Default 'twoway'
let railMenuOpen = false;
let roadMenuOpen = false;
let townMenuOpen = false;
let activeTownStructId = 'park';
let stationLength = 3;
let selectedTile: { tx: number; ty: number } | null = null;

// Open modals state
let selectedDepot: Depot | null = null;
let selectedDepotTrainId: number | null = null;
let depotTab: DepotCatalogTab = 'engines';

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

// Toast banners state
let revenueToastText: string | null = null;
let revenueToastTimer = 0;
let crashToastText: string | null = null;
let crashToastTimer = 0;

// Live UI tracking
let lastStationWaiting = -1;
let lastObservedOrderIdx = -1;
let lastObservedInDepot = false;
let lastObservedCargoTotal = -1;
let lastObservedStalled = false;
let lastObservedWaitingSignal = false;
let lastObservedDeadlock = false;
let lastObservedCrashed = false;
let lastObservedTrainCount = 0;

// Pending ghost plans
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
let pendingCrossingLightDemolish: { tx: number; ty: number } | null = null;
let pendingRoadDemolish: { tx: number; ty: number } | null = null;

function formatSignalModeButtonLabel(mode: SignalMode, plan: SignalPlan | null): string {
  if (plan && plan.valid) {
    return formatSignalDirectionLabel(plan.edgeA, plan.edgeB, mode);
  }
  switch (mode) {
    case 'twoway':
      return t('signals.modeTwoWay');
    case 'ab':
      return t('signals.modeOneWayA');
    case 'ba':
      return t('signals.modeOneWayB');
  }
}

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
  stationMesh.clearGhost();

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
  pendingCrossingLightDemolish = null;
  pendingRoadDemolish = null;
  selectedDepot = null;
  selectedDepotTrainId = null;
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
      (isExternalBuildingAt(tile.tx, tile.ty) || stationGrid.hasStructureAt(tile.tx, tile.ty))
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
  finance.recordRunningCosts(townMonthlyUpkeep + trainMonthlyUpkeep);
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
  trainMesh.clear();
  crashMesh.clear();

  terrainMesh = new TerrainMesh(terrainGrid);
  terrainMesh.setGridVisible(keepGridVisible);
  treeMesh = new TreeMesh(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
  roadMesh.rebuild(terrainGrid, roadGrid, bridgeGrid);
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

function wireDepotEvents(): void {
  if (!selectedDepot) return;
  const depot = selectedDepot;

  document.getElementById('btn-close-depot')?.addEventListener('click', () => {
    selectedDepot = null;
    selectedDepotTrainId = null;
    renderHud();
  });

  uiRoot.querySelectorAll<HTMLElement>('[data-depot-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      depotTab = el.dataset.depotTab === 'wagons' ? 'wagons' : 'engines';
      renderHud();
    });
  });

  uiRoot.querySelectorAll<HTMLElement>('[data-select-train]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('button')) return;
      selectedDepotTrainId = Number(el.dataset.selectTrain);
      renderHud();
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-buy-engine]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const locoId = btn.dataset.buyEngine ?? '';
      const def = getVehicleDef(locoId);
      const cost = getVehicleCost(locoId);
      if (!def || !finance.canAfford(cost)) return;
      const train = trainSystem.createLocomotiveInDepot(depot, locoId);
      if (train) {
        finance.recordVehiclePurchase(cost);
        selectedDepotTrainId = train.id;
        depotTab = 'wagons';
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-buy-wagon]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wagonId = btn.dataset.buyWagon ?? '';
      const def = getVehicleDef(wagonId);
      const cost = getVehicleCost(wagonId);
      if (!def || !finance.canAfford(cost)) return;
      const parked = trainSystem.getTrainsInDepot(depot.id);
      const target =
        parked.find((tr) => tr.id === selectedDepotTrainId) ?? parked[0] ?? null;
      if (!target) return;
      if (trainSystem.attachWagon(target.id, wagonId)) {
        finance.recordVehiclePurchase(cost);
        selectedDepotTrainId = target.id;
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-sell-wagon]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const [trainStr, uidStr] = (btn.dataset.sellWagon ?? '').split(':');
      const removed = trainSystem.removeWagon(Number(trainStr), Number(uidStr));
      if (removed) {
        finance.recordVehicleSale(getSellRefund(getVehicleCost(removed.defId)));
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-sell-train]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const removed = trainSystem.sellTrainInDepot(Number(btn.dataset.sellTrain));
      if (removed) {
        let refund = getSellRefund(getVehicleCost(removed.locoId));
        for (const w of removed.wagons) {
          refund += getSellRefund(getVehicleCost(w.defId));
        }
        finance.recordVehicleSale(refund);
        if (selectedDepotTrainId === removed.id) selectedDepotTrainId = null;
        if (selectedTrainId === removed.id) selectedTrainId = null;
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-launch-train]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const id = Number(btn.dataset.launchTrain);
      if (trainSystem.launchFromDepot(id, depot, terrainGrid, bridgeGrid)) {
        if (selectedDepotTrainId === id) selectedDepotTrainId = null;
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-orders]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openTrainModal(Number(btn.dataset.openOrders));
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-recall-train]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.recallTrain);
      if (trainSystem.recallToDepot(id, depot)) {
        selectedDepotTrainId = id;
        renderHud();
      }
    });
  });
}

function wireFleetModalEvents(): void {
  if (!fleetModalOpen) return;

  document.getElementById('btn-close-fleet')?.addEventListener('click', () => {
    fleetModalOpen = false;
    renderHud();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-fleet-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.fleetTab as TransportCategory | undefined;
      if (tab) {
        fleetTab = tab;
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-fleet-train]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openTrainModal(Number(btn.dataset.openFleetTrain));
    });
  });
}

function wireTrainModalEvents(): void {
  if (!trainModalOpen) return;

  document.getElementById('btn-back-fleet')?.addEventListener('click', () => {
    trainModalOpen = false;
    orderPickMode = false;
    trainNotice = null;
    fleetModalOpen = true;
    renderHud();
  });

  document.getElementById('btn-close-train')?.addEventListener('click', () => {
    trainModalOpen = false;
    orderPickMode = false;
    trainNotice = null;
    renderHud();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-train-depot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dep = stationGrid.getDepotById(Number(btn.dataset.openTrainDepot));
      if (dep) {
        trainModalOpen = false;
        orderPickMode = false;
        selectedDepot = dep;
        selectedDepotTrainId = selectedTrainId;
        depotTab = 'wagons';
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-train-toggle-stop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      trainSystem.toggleTrainStopped(Number(btn.dataset.trainToggleStop));
      renderHud();
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-train-reverse]').forEach((btn) => {
    btn.addEventListener('click', () => {
      trainSystem.reverseTrainManual(
        Number(btn.dataset.trainReverse),
        terrainGrid,
        bridgeGrid,
        tunnelGrid
      );
      renderHud();
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-train-depot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = trainSystem.sendTrainToDepot(
        Number(btn.dataset.trainDepot),
        terrainGrid,
        railGrid,
        bridgeGrid,
        stationGrid,
        signalGrid,
        tunnelGrid
      );
      trainNotice = res === 'unreachable' ? t('orders.noDepotFound') : null;
      renderHud();
    });
  });

  document.getElementById('btn-order-pick-map')?.addEventListener('click', () => {
    orderPickMode = !orderPickMode;
    renderHud();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-add-order-station]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (selectedTrainId === null) return;
      trainSystem.addOrder(selectedTrainId, Number(btn.dataset.addOrderStation));
      renderHud();
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-cycle-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (selectedTrainId === null) return;
      trainSystem.cycleOrderAction(selectedTrainId, Number(btn.dataset.cycleOrder));
      renderHud();
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-del-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (selectedTrainId === null) return;
      trainSystem.removeOrder(selectedTrainId, Number(btn.dataset.delOrder));
      renderHud();
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-skip-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      trainSystem.skipToNextOrder(Number(btn.dataset.skipOrder));
      renderHud();
    });
  });
}

function wireEntityModalEvents(): void {
  document.getElementById('btn-close-entity')?.addEventListener('click', () => {
    selectedIndustry = null;
    selectedStation = null;
    selectedTown = null;
    lastStationWaiting = -1;
    renderHud();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-pick-town-struct]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTownStructId = btn.dataset.pickTownStruct ?? 'park';
      railMenuOpen = false;
      roadMenuOpen = false;
      townMenuOpen = true;
      toolMode = 'town_build';
      clearPendingAll();
      renderHud();
    });
  });
}

function wireFinanceModalEvents(): void {
  if (!financeModalOpen) return;

  document.getElementById('btn-close-finance')?.addEventListener('click', () => {
    financeModalOpen = false;
    renderHud();
  });

  document.getElementById('btn-loan-borrow')?.addEventListener('click', () => {
    if (finance.borrow() > 0) renderHud();
  });

  document.getElementById('btn-loan-repay')?.addEventListener('click', () => {
    if (finance.repay() > 0) renderHud();
  });
}

function renderHud(): void {
  const locale = getLocale();
  const cash = finance.getCash();
  const gridActive = terrainMesh.isGridVisible();
  const speed = SPEEDS[speedIndex];
  const speedLabel = speed === 0 ? `⏸ ${t('hud.pause')}` : `${speed}x`;
  const allTrains = trainSystem.getAllTrains();
  lastObservedTrainCount = allTrains.length;

  if (selectedTrainId !== null && !trainSystem.getTrainById(selectedTrainId)) {
    selectedTrainId = allTrains[0]?.id ?? null;
    if (selectedTrainId === null) {
      orderPickMode = false;
    }
  }

  let badgeText = '';
  let badgeClass = 'tile-badge hidden';
  let showConfirmBar = false;
  let canConfirm = false;
  let confirmLabel = `✓ ${t('hud.build')}`;

  if (trainModalOpen && orderPickMode) {
    badgeClass = 'tile-badge cost';
    badgeText = `🎯 ${t('orders.pickingHint')}`;
  } else if (toolMode === 'town_build' && pendingTownStructPlan) {
    showConfirmBar = true;
    const def = getPlayerTownStructureDef(pendingTownStructPlan.defId);
    if (!pendingTownStructPlan.valid) {
      badgeClass = 'tile-badge error';
      const key =
        pendingTownStructPlan.reason === 'outside_town'
          ? 'hud.blockedOutsideTown'
          : pendingTownStructPlan.reason === 'limit_reached'
            ? 'hud.blockedTownLimit'
            : 'hud.blockedFlat';
      badgeText = t(key);
    } else if (!finance.canAfford(pendingTownStructPlan.cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(pendingTownStructPlan.cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `${def?.icon ?? '🏛'} ${def ? t(def.nameKey) : ''} (${pendingTownStructPlan.townName}) · ${formatCurrency(pendingTownStructPlan.cost)}`;
    }
  } else if (toolMode === 'station' && pendingStationPlan) {
    showConfirmBar = true;
    if (!pendingStationPlan.valid) {
      badgeClass = 'tile-badge error';
      badgeText = t('hud.blockedFlat');
    } else if (!finance.canAfford(pendingStationPlan.totalCost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(pendingStationPlan.totalCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      const dims = `${pendingStationPlan.platforms}×${pendingStationPlan.length}`;
      badgeText = `🏛 ${t('tools.station')} (${dims}) · ${formatCurrency(pendingStationPlan.totalCost)}`;
    }
  } else if (toolMode === 'depot' && pendingBuildTile) {
    showConfirmBar = true;
    if (!pendingDepotValid) {
      badgeClass = 'tile-badge error';
      badgeText = t('hud.blockedFlat');
    } else if (!finance.canAfford(ECONOMY.rail.depot)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.rail.depot)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `🏭 ${t('tools.depot')} (${DEPOT_DIRS[depotDirIndex]}) · ${formatCurrency(ECONOMY.rail.depot)}`;
    }
  } else if (toolMode === 'crossing_light') {
    if (pendingCrossingLight) {
      showConfirmBar = true;
      if (!pendingCrossingLight.valid) {
        badgeClass = 'tile-badge error';
        badgeText =
          pendingCrossingLight.reason === 'exists'
            ? t('roads.alreadyHasLights')
            : t('roads.needCrossing');
      } else if (!finance.canAfford(ECONOMY.road.crossingLight)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(ECONOMY.road.crossingLight)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `🚨 ${t('tools.crossingLight')} · ${formatCurrency(ECONOMY.road.crossingLight)}`;
      }
    } else {
      badgeClass = 'tile-badge cost';
      badgeText = `🚨 ${t('roads.needCrossing')}`;
    }
  } else if (toolMode === 'tunnel' || toolMode === 'road_tunnel') {
    if (pendingTunnelPlan) {
      showConfirmBar = true;
      const treeCost = pendingTunnelPlan.valid
        ? treeSystem.getClearCost(pendingTunnelPlan.startX, pendingTunnelPlan.startY) +
          treeSystem.getClearCost(pendingTunnelPlan.endX, pendingTunnelPlan.endY)
        : 0;
      const fullCost = pendingTunnelPlan.totalCost + treeCost;

      if (!pendingTunnelPlan.valid) {
        badgeClass = 'tile-badge error';
        const reasonKey =
          pendingTunnelPlan.reason === 'no_exit'
            ? 'tunnels.noExit'
            : pendingTunnelPlan.reason === 'too_long'
              ? 'tunnels.tooLong'
              : pendingTunnelPlan.reason === 'water'
                ? 'hud.blockedWater'
                : pendingTunnelPlan.reason === 'blocked_portal' ||
                    pendingTunnelPlan.reason === 'blocked_exit'
                  ? 'tunnels.blockedPortal'
                  : pendingTunnelPlan.reason === 'tunnel_conflict'
                    ? 'tunnels.conflict'
                    : 'tunnels.needSlope';
        badgeText = t(reasonKey);
      } else if (!finance.canAfford(fullCost)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(fullCost)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `🚇 ${t('tools.tunnel')} (${pendingTunnelPlan.length}) · ${formatCurrency(fullCost)}`;
      }
    } else {
      badgeClass = 'tile-badge cost';
      badgeText = `🚇 ${t('tunnels.needSlope')}`;
    }
  } else if (toolMode === 'signal' && pendingSignalPlan) {
    showConfirmBar = true;
    if (pendingSignalPlan.isModifyExisting) {
      confirmLabel = `✓ ${t('signals.applyDir')}`;
    }
    if (!pendingSignalPlan.valid) {
      badgeClass = 'tile-badge error';
      const reasonKey =
        pendingSignalPlan.reason === 'junction'
          ? 'signals.noJunction'
          : pendingSignalPlan.reason === 'bridge'
            ? 'hud.blockedBridge'
            : pendingSignalPlan.reason === 'structure'
              ? 'signals.noStationDepot'
              : 'signals.needTrack';
      badgeText = t(reasonKey);
    } else if (!finance.canAfford(pendingSignalPlan.cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(pendingSignalPlan.cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      const dirLabel = formatSignalDirectionLabel(
        pendingSignalPlan.edgeA,
        pendingSignalPlan.edgeB,
        pendingSignalPlan.mode
      );
      badgeText = pendingSignalPlan.isModifyExisting
        ? `🚦 ${t('tools.signal')} (${dirLabel})`
        : `🚦 ${t('tools.signal')} (${dirLabel}) · ${formatCurrency(pendingSignalPlan.cost)}`;
    }
  } else if (toolMode === 'demolish' && pendingTunnelDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    const len = tunnelGrid.getSpanLength(pendingTunnelDemolish);
    const cost = len * ECONOMY.demolish.tunnelTile;
    if (
      pendingTunnelDemolish.mode === 'rail' &&
      trainSystem.isTunnelOccupied(pendingTunnelDemolish.id, tunnelGrid)
    ) {
      badgeClass = 'tile-badge error';
      badgeText = `🚇 ${t('tunnels.trainInside')}`;
    } else if (!finance.canAfford(cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('tunnels.demolishTunnel', { len })} · ${formatCurrency(cost)}`;
    }
  } else if (toolMode === 'demolish' && pendingSignalDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!finance.canAfford(ECONOMY.demolish.signal)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.demolish.signal)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('signals.demolishSignal')} · ${formatCurrency(ECONOMY.demolish.signal)}`;
    }
  } else if (toolMode === 'demolish' && pendingCrossingLightDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!finance.canAfford(ECONOMY.demolish.crossingLight)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.demolish.crossingLight)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('roads.demolishLights')} · ${formatCurrency(ECONOMY.demolish.crossingLight)}`;
    }
  } else if (toolMode === 'demolish' && pendingRoadDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!finance.canAfford(ECONOMY.demolish.roadTile)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.demolish.roadTile)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('roads.demolishRoad')} · ${formatCurrency(ECONOMY.demolish.roadTile)}`;
    }
  } else if (toolMode === 'demolish' && pendingDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!pendingDemolish.valid) {
      badgeClass = 'tile-badge error';
      badgeText =
        pendingDemolish.reason === 'protected'
          ? t('hud.protectedStructure')
          : t('hud.nothingToDemolish');
    } else if (!finance.canAfford(pendingDemolish.totalCost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(pendingDemolish.totalCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('tools.demolish')} · ${formatCurrency(pendingDemolish.totalCost)}`;
    }
  } else if (toolMode === 'road') {
    if (pendingRoadPlan) {
      showConfirmBar = true;
      if (!pendingRoadPlan.valid) {
        badgeClass = 'tile-badge error';
        const reasonKey =
          pendingRoadPlan.reason === 'slope'
            ? 'hud.blockedSlope'
            : pendingRoadPlan.reason === 'bridge'
              ? 'hud.blockedBridge'
              : pendingRoadPlan.reason === 'building'
                ? 'hud.blockedBuilding'
                : pendingRoadPlan.reason === 'rail'
                  ? 'hud.blockedRail'
                  : 'hud.blockedWater';
        badgeText = t(reasonKey);
      } else if (!finance.canAfford(pendingRoadPlan.totalCost)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(pendingRoadPlan.totalCost)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `🛣 ${t('tools.road')} · ${formatCurrency(pendingRoadPlan.totalCost)}`;
      }
    } else if (roadStartTile) {
      badgeClass = 'tile-badge cost';
      badgeText = t('hud.selectRoadEndTile');
    }
  } else if (toolMode === 'rail') {
    if (pendingRailPlan) {
      showConfirmBar = true;
      if (!pendingRailPlan.valid) {
        badgeClass = 'tile-badge error';
        const reasonKey =
          pendingRailPlan.reason === 'slope'
            ? 'hud.blockedSlope'
            : pendingRailPlan.reason === 'bridge'
              ? 'hud.blockedBridge'
              : pendingRailPlan.reason === 'building'
                ? 'hud.blockedBuilding'
                : 'hud.blockedWater';
        badgeText = t(reasonKey);
      } else if (!finance.canAfford(pendingRailPlan.totalCost)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(pendingRailPlan.totalCost)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `🛤 ${t('tools.rail')} · ${formatCurrency(pendingRailPlan.totalCost)}`;
      }
    } else if (railStartTile) {
      badgeClass = 'tile-badge cost';
      badgeText = t('hud.selectEndTile');
    }
  } else if (pendingTerraform && pendingCorner) {
    showConfirmBar = true;
    if (!pendingTerraform.valid) {
      badgeClass = 'tile-badge error';
      badgeText =
        pendingTerraformBlockReason === 'tunnel'
          ? t('hud.blockedTunnel')
          : pendingTerraformBlockReason === 'track'
            ? t('hud.blockedTrack')
            : pendingTerraformBlockReason === 'building'
              ? t('hud.blockedBuilding')
              : `${toolMode === 'raise' ? t('hud.raise') : t('hud.lower')} · —`;
    } else if (!finance.canAfford(pendingTerraformCost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(pendingTerraformCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `${toolMode === 'raise' ? '▲ ' + t('hud.raise') : '▼ ' + t('hud.lower')} · ${formatCurrency(pendingTerraformCost)}`;
    }
  } else if (
    !selectedDepot &&
    !fleetModalOpen &&
    !trainModalOpen &&
    !financeModalOpen &&
    !selectedIndustry &&
    !selectedStation &&
    !selectedTown &&
    selectedTile &&
    terrainGrid.isValidTile(selectedTile.tx, selectedTile.ty)
  ) {
    const { tx, ty } = selectedTile;
    const inspectedPortal = tunnelGrid.getPortalAt(tx, ty);
    const inspectedSignal = signalGrid.getSignalAt(tx, ty);
    if (inspectedPortal) {
      const len = tunnelGrid.getSpanLength(inspectedPortal.tunnel);
      const key =
        inspectedPortal.tunnel.mode === 'road'
          ? 'tunnels.inspectRoadInfo'
          : 'tunnels.inspectInfo';
      badgeClass = 'tile-badge';
      badgeText = `🚇 ${t(key, { len, h: inspectedPortal.tunnel.elevation })}`;
    } else if (roadGrid.isLevelCrossing(tx, ty, railGrid)) {
      const lightsText = roadGrid.hasCrossingLight(tx, ty)
        ? t('roads.lightsInstalled')
        : t('roads.lightsNone');
      badgeClass = 'tile-badge';
      badgeText = `🚨 ${t('roads.inspectCrossing', { lights: lightsText })}`;
    } else if (inspectedSignal) {
      const dirLabel = formatSignalDirectionLabel(
        inspectedSignal.edgeA,
        inspectedSignal.edgeB,
        inspectedSignal.mode
      );
      const isOccupied =
        inspectedSignal.mode === 'ab'
          ? inspectedSignal.redAB
          : inspectedSignal.mode === 'ba'
            ? inspectedSignal.redBA
            : inspectedSignal.redAB || inspectedSignal.redBA;
      const stateText = isOccupied ? t('signals.stateOccupied') : t('signals.stateClear');
      badgeClass = 'tile-badge';
      badgeText = `🚦 ${t('signals.inspectInfo', {
        dir: dirLabel,
        a: inspectedSignal.blockA,
        b: inspectedSignal.blockB,
        state: stateText
      })}`;
    } else {
      const elev = terrainGrid.getTileMinHeight(tx, ty);
      const kind = terrainGrid.isWaterTile(tx, ty)
        ? t('terrain.water')
        : terrainGrid.getSlopeMask(tx, ty) === 0
          ? t('terrain.flat')
          : t('terrain.slope');
      badgeClass = 'tile-badge';
      badgeText = `${t('hud.tileInfo', { x: tx, y: ty, h: elev })} · ${kind}`;
    }
  }

  const showAxisBtn =
    toolMode === 'station' || toolMode === 'depot' || toolMode === 'signal';
  const showLenBtn = toolMode === 'station';
  const axisLabel =
    toolMode === 'depot'
      ? DEPOT_DIRS[depotDirIndex]
      : toolMode === 'signal'
        ? formatSignalModeButtonLabel(SIGNAL_MODES[signalModeIndex], pendingSignalPlan)
        : buildAxis.toUpperCase();

  const activeSelectedTrain =
    (selectedTrainId !== null ? trainSystem.getTrainById(selectedTrainId) : undefined) ??
    allTrains[0] ??
    null;

  const depotSheetHtml =
    toolMode === 'inspect' && selectedDepot
      ? renderDepotSheetHtml({
          depot: selectedDepot,
          year: currentYear,
          cash,
          parkedTrains: trainSystem.getTrainsInDepot(selectedDepot.id),
          activeTrains: trainSystem.getActiveTrainsForDepot(selectedDepot.id),
          selectedTrainId: selectedDepotTrainId,
          tab: depotTab
        })
      : '';

  const fleetSheetHtml =
    toolMode === 'inspect' && fleetModalOpen
      ? renderFleetSheetHtml({
          activeTab: fleetTab,
          trains: allTrains,
          stationGrid
        })
      : '';

  const trainSheetHtml =
    toolMode === 'inspect' && trainModalOpen
      ? renderTrainSheetHtml({
          trains: allTrains,
          selectedTrain: activeSelectedTrain,
          stations: stationGrid.getAllStations(),
          stationGrid,
          orderPickMode,
          notice: trainNotice
        })
      : '';

  const financeSheetHtml =
    toolMode === 'inspect' && financeModalOpen ? renderFinanceSheetHtml(finance) : '';

  const entitySheetHtml =
    toolMode === 'inspect' && selectedIndustry
      ? renderIndustrySheetHtml(selectedIndustry)
      : toolMode === 'inspect' && selectedStation
        ? renderStationSheetHtml(selectedStation, stationCargo.getPool(selectedStation.id))
        : toolMode === 'inspect' && selectedTown
          ? renderTownSheetHtml(
              selectedTown,
              townSystem.getStructuresForTown(selectedTown.id),
              currentYear,
              null
            )
          : '';

  const townStructures = getAvailableTownStructures(currentYear);

  uiRoot.innerHTML = `
    <div class="hud-row">
      <div class="hud-pill grow">
        <button id="btn-finance" class="hud-cash-btn ${financeModalOpen ? 'active' : ''}">💰 ${formatCurrency(cash)}</button>
        <span>${formatGameDate(currentYear, currentMonth)}</span>
        <button id="btn-speed" class="hud-btn" style="min-height:32px;padding:0 10px;">${speedLabel}</button>
      </div>
      <button id="btn-fleet" class="hud-btn ${fleetModalOpen || trainModalOpen ? 'active' : ''}">🚦 ${allTrains.length}</button>
      <button id="btn-lang" class="hud-btn">${locale.toUpperCase()}</button>
    </div>

    <div id="crash-toast" class="crash-toast ${crashToastText ? '' : 'hidden'}">
      ${crashToastText ?? ''}
    </div>
    <div id="revenue-toast" class="revenue-toast ${revenueToastText ? '' : 'hidden'}">
      ${revenueToastText ?? ''}
    </div>

    <div class="bottom-stack">
      ${depotSheetHtml}
      ${fleetSheetHtml}
      ${trainSheetHtml}
      ${financeSheetHtml}
      ${entitySheetHtml}
      <div class="${badgeClass}">${badgeText}</div>
      ${
        showConfirmBar || showAxisBtn
          ? `<div class="hud-row">
              ${showAxisBtn ? `<button id="btn-axis" class="hud-btn">⇄ ${axisLabel}</button>` : ''}
              ${showLenBtn ? `<button id="btn-len" class="hud-btn">📏 ${stationLength}</button>` : ''}
              ${
                showConfirmBar
                  ? `<button id="btn-build" class="hud-btn ${toolMode === 'demolish' ? 'cancel' : 'build'}" ${canConfirm ? '' : 'disabled'}>${confirmLabel}</button>
                     <button id="btn-cancel" class="hud-btn">✕</button>`
                  : ''
              }
            </div>`
          : ''
      }
      ${
        railMenuOpen
          ? `<div class="hud-row">
              <button id="btn-rail" class="hud-btn ${toolMode === 'rail' ? 'active' : ''}">🛤 ${t('tools.track')}</button>
              <button id="btn-tunnel" class="hud-btn ${toolMode === 'tunnel' ? 'active' : ''}">🚇 ${t('tools.tunnel')}</button>
              <button id="btn-station" class="hud-btn ${toolMode === 'station' ? 'active' : ''}">🏛 ${t('tools.station')}</button>
              <button id="btn-depot" class="hud-btn ${toolMode === 'depot' ? 'active' : ''}">🏭 ${t('tools.depot')}</button>
              <button id="btn-signal" class="hud-btn ${toolMode === 'signal' ? 'active' : ''}">🚦 ${t('tools.signal')}</button>
            </div>`
          : ''
      }
      ${
        roadMenuOpen
          ? `<div class="hud-row">
              <button id="btn-road" class="hud-btn ${toolMode === 'road' ? 'active' : ''}">🛣 ${t('tools.road')}</button>
              <button id="btn-road-tunnel" class="hud-btn ${toolMode === 'road_tunnel' ? 'active' : ''}">🚇 ${t('tools.tunnel')}</button>
              <button id="btn-crossing-light" class="hud-btn ${toolMode === 'crossing_light' ? 'active' : ''}">🚨 ${t('tools.crossingLight')}</button>
            </div>`
          : ''
      }
      ${
        townMenuOpen
          ? `<div class="hud-row">
              ${townStructures
                .map(
                  (s) =>
                    `<button class="hud-btn ${toolMode === 'town_build' && activeTownStructId === s.id ? 'active' : ''}" data-town-tool="${s.id}">${s.icon} ${t(s.nameKey)}</button>`
                )
                .join('')}
            </div>`
          : ''
      }
      <div class="toolbar-scroll">
        <button id="btn-rail-menu" class="hud-btn ${railMenuOpen ? 'active' : ''}">🛤 ${t('tools.rail')}</button>
        <button id="btn-road-menu" class="hud-btn ${roadMenuOpen ? 'active' : ''}">🛣 ${t('tools.road')}</button>
        <button id="btn-town-menu" class="hud-btn ${townMenuOpen ? 'active' : ''}">🏙 ${t('tools.town')}</button>
        <button id="btn-demolish" class="hud-btn ${toolMode === 'demolish' ? 'active' : ''}">💣</button>
        <button id="btn-raise" class="hud-btn ${toolMode === 'raise' ? 'active' : ''}">▲</button>
        <button id="btn-lower" class="hud-btn ${toolMode === 'lower' ? 'active' : ''}">▼</button>
        <button id="btn-rotate" class="hud-btn">↻</button>
        <button id="btn-grid" class="hud-btn ${gridActive ? 'active' : ''}">#</button>
        <button id="btn-size" class="hud-btn">${currentSize}</button>
        <button id="btn-newmap" class="hud-btn">🗺</button>
      </div>
    </div>
  `;

  wireDepotEvents();
  wireFleetModalEvents();
  wireTrainModalEvents();
  wireEntityModalEvents();
  wireFinanceModalEvents();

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
    .getElementById('btn-road-tunnel')
    ?.addEventListener('click', () => setTool('road_tunnel'));
  document
    .getElementById('btn-crossing-light')
    ?.addEventListener('click', () => setTool('crossing_light'));
  document.getElementById('btn-demolish')?.addEventListener('click', () => setTool('demolish'));
  document.getElementById('btn-raise')?.addEventListener('click', () => setTool('raise'));
  document.getElementById('btn-lower')?.addEventListener('click', () => setTool('lower'));

  document.getElementById('btn-axis')?.addEventListener('click', () => {
    if (toolMode === 'depot') {
      depotDirIndex = (depotDirIndex + 1) % DEPOT_DIRS.length;
    } else if (toolMode === 'signal') {
      signalModeIndex = (signalModeIndex + 1) % SIGNAL_MODES.length;
    } else {
      buildAxis = buildAxis === 'x' ? 'y' : 'x';
    }
    if (pendingBuildTile) {
      previewBuilding(pendingBuildTile.tx, pendingBuildTile.ty);
    }
    renderHud();
  });

  document.getElementById('btn-len')?.addEventListener('click', () => {
    stationLength =
      stationLength >= MAX_STATION_LENGTH ? MIN_STATION_LENGTH : stationLength + 1;
    if (pendingBuildTile) {
      previewBuilding(pendingBuildTile.tx, pendingBuildTile.ty);
    }
    renderHud();
  });

  document.getElementById('btn-build')?.addEventListener('click', () => {
    if (
      toolMode === 'station' ||
      toolMode === 'depot' ||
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

      pendingTunnelDemolish = null;
      pendingSignalDemolish = null;
      pendingCrossingLightDemolish = null;
      pendingRoadDemolish = null;
      pendingDemolish = null;

      if (existingPortal) {
        pendingTunnelDemolish = existingPortal.tunnel;
      } else if (existingSignal) {
        pendingSignalDemolish = existingSignal;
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
  trainMesh.sync(currentTrains, simDt, tunnelGrid);
  crashMesh.sync(
    currentTrains,
    simDt,
    terrainGrid,
    terrainMesh.terrainSurface,
    tunnelGrid
  );

  updateCrossingLightStates();
  roadMesh.syncCrossingLights(roadGrid, dt);

  if (crashOccurredThisFrame || currentTrains.length !== lastObservedTrainCount) {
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
