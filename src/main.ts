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
import { ECONOMY } from './data/economy';
import { getConsistCost } from './data/vehicles';
import { RailGrid } from './core/rail/RailGrid';
import { applyRailPlan, planRailRoute, type RailPlan } from './core/rail/RailPlanner';
import {
  MAX_STATION_LENGTH,
  MIN_STATION_LENGTH,
  StationGrid,
  type BuildingAxis,
  type Depot,
  type DepotDir,
  type StationPlan
} from './core/rail/StationGrid';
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
import { IsoCamera } from './render/IsoCamera';
import { RailMesh } from './render/RailMesh';
import { StationMesh } from './render/StationMesh';
import { TerrainMesh } from './render/TerrainMesh';
import { TrainMesh } from './render/TrainMesh';
import { TreeMesh } from './render/TreeMesh';
import { TouchController } from './ui/TouchController';

type ToolMode = 'inspect' | 'rail' | 'station' | 'depot' | 'demolish' | 'raise' | 'lower';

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
let terrainGrid: TerrainGrid = generateRiverValleyMap(currentSize, currentSize, mapSeed);
let treeSystem = new TreeSystem(currentSize, currentSize);
treeSystem.populateInitialForests(terrainGrid, mapSeed);
let railGrid = new RailGrid(currentSize, currentSize);
let bridgeGrid = new BridgeGrid(currentSize, currentSize);
let stationGrid = new StationGrid(currentSize, currentSize);
const trainSystem = new TrainSystem();

let terrainMesh = new TerrainMesh(terrainGrid);
let treeMesh = new TreeMesh(terrainGrid, treeSystem);
const railMesh = new RailMesh();
const stationMesh = new StationMesh();
const trainMesh = new TrainMesh();
scene.add(terrainMesh.group, treeMesh.group, railMesh.group, stationMesh.group, trainMesh.group);

const isoCamera = new IsoCamera(currentSize, currentSize, window.innerWidth / window.innerHeight);

let toolMode: ToolMode = 'inspect';
let buildAxis: BuildingAxis = 'x';
let depotDirIndex = 1; // Default East
let railMenuOpen = false;
let stationLength = 3;
let selectedTile: { tx: number; ty: number } | null = null;
let selectedDepot: Depot | null = null;

// Pending terraform state
let pendingCorner: { cx: number; cy: number } | null = null;
let pendingTerraform: TerraformPlan | null = null;
let pendingTerraformCost = 0;

// Pending rail ghost state
let railStartTile: { tx: number; ty: number } | null = null;
let pendingRailPlan: RailPlan | null = null;

// Pending station / depot placement
let pendingBuildTile: { tx: number; ty: number } | null = null;
let pendingStationPlan: StationPlan | null = null;
let pendingDepotValid = false;

// Pending demolish state
let pendingDemolish: DemolishPlan | null = null;

let cash = ECONOMY.startingCash;
const startYear = 1930;
const startMonth = 4; // May (0-indexed)

function clearPendingAll(): void {
  pendingCorner = null;
  pendingTerraform = null;
  pendingTerraformCost = 0;
  terrainMesh.clearCornerHighlight();

  railStartTile = null;
  pendingRailPlan = null;
  railMesh.setGhostPlan(terrainGrid, null, null, true);

  pendingBuildTile = null;
  pendingStationPlan = null;
  pendingDepotValid = false;
  stationMesh.clearGhost();

  pendingDemolish = null;
  selectedDepot = null;
  terrainMesh.clearTileHighlight();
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
      bridgeGrid
    );
    stationMesh.setGhostStation(
      terrainGrid,
      pendingStationPlan,
      pendingStationPlan.valid && cash >= pendingStationPlan.totalCost
    );
  } else if (toolMode === 'depot') {
    pendingDepotValid = stationGrid.canPlaceDepot(tx, ty, terrainGrid, bridgeGrid);
    stationMesh.setGhostDepot(
      terrainGrid,
      tx,
      ty,
      DEPOT_DIRS[depotDirIndex],
      pendingDepotValid && cash >= ECONOMY.rail.depot
    );
  }
}

function commitBuilding(): void {
  if (!pendingBuildTile) return;

  if (toolMode === 'station') {
    if (!pendingStationPlan || !pendingStationPlan.valid) return;
    if (cash < pendingStationPlan.totalCost) return;
    cash -= pendingStationPlan.totalCost;
    stationGrid.applyStationPlan(pendingStationPlan, railGrid, treeSystem);
  } else if (toolMode === 'depot') {
    if (!pendingDepotValid || cash < ECONOMY.rail.depot) return;
    cash -= ECONOMY.rail.depot;
    stationGrid.placeDepot(
      pendingBuildTile.tx,
      pendingBuildTile.ty,
      DEPOT_DIRS[depotDirIndex],
      terrainGrid,
      railGrid,
      treeSystem
    );
  }

  treeMesh.rebuild(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
  stationMesh.rebuild(stationGrid);
  pendingBuildTile = null;
  pendingStationPlan = null;
  pendingDepotValid = false;
  stationMesh.clearGhost();
  renderHud();
}

function buySteamTrain(): void {
  if (!selectedDepot) return;
  const cost = getConsistCost('steam_1930', 'timber_1930', 2);
  if (cash < cost) return;

  cash -= cost;
  trainSystem.spawnFromDepot(
    selectedDepot,
    'steam_1930',
    'timber_1930',
    2,
    terrainGrid,
    bridgeGrid
  );
  renderHud();
}

function previewCorner(cx: number, cy: number): void {
  if (toolMode !== 'raise' && toolMode !== 'lower') return;
  const delta: 1 | -1 = toolMode === 'raise' ? 1 : -1;
  const plan = terrainGrid.planTerraformCorner(cx, cy, delta);

  let treeCost = 0;
  for (const tile of plan.affectedTiles) {
    treeCost += treeSystem.getClearCost(tile.tx, tile.ty);
  }

  pendingCorner = { cx, cy };
  pendingTerraform = plan;
  pendingTerraformCost = plan.earthCost + treeCost;
  terrainMesh.highlightCorner(cx, cy, plan.valid && cash >= pendingTerraformCost);
}

function commitTerraform(): void {
  if (!pendingTerraform || !pendingTerraform.valid || !pendingCorner) return;
  if (cash < pendingTerraformCost) return;

  cash -= pendingTerraformCost;
  for (const tile of pendingTerraform.affectedTiles) {
    treeSystem.clearTile(tile.tx, tile.ty);
  }
  terrainGrid.applyTerraformPlan(pendingTerraform);
  terrainMesh.rebuild(terrainGrid);
  treeMesh.rebuild(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);

  previewCorner(pendingCorner.cx, pendingCorner.cy);
  renderHud();
}

function commitRail(): void {
  if (!pendingRailPlan || !pendingRailPlan.valid) return;
  if (cash < pendingRailPlan.totalCost) return;

  cash -= pendingRailPlan.totalCost;
  applyRailPlan(pendingRailPlan, railGrid, bridgeGrid, treeSystem);
  treeMesh.rebuild(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);

  const lastTrack = pendingRailPlan.tracks[pendingRailPlan.tracks.length - 1];
  pendingRailPlan = null;
  railStartTile = lastTrack ? { tx: lastTrack.tx, ty: lastTrack.ty } : null;
  railMesh.setGhostPlan(terrainGrid, null, railStartTile, true);
  renderHud();
}

function commitDemolish(): void {
  if (!pendingDemolish || !pendingDemolish.valid) return;
  if (cash < pendingDemolish.totalCost) return;

  cash -= pendingDemolish.totalCost;
  applyDemolishPlan(pendingDemolish, {
    terrain: terrainGrid,
    trees: treeSystem,
    railGrid,
    bridgeGrid,
    stationGrid
  });
  treeMesh.rebuild(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
  stationMesh.rebuild(stationGrid);

  pendingDemolish = null;
  terrainMesh.clearTileHighlight();
  renderHud();
}

function rebuildMap(newSeed: number): void {
  const keepGridVisible = terrainMesh.isGridVisible();
  mapSeed = newSeed;
  currentSize = MAP_SIZES[mapSizeIndex];

  scene.remove(terrainMesh.group, treeMesh.group);
  terrainMesh.dispose();
  treeMesh.dispose();

  terrainGrid = generateRiverValleyMap(currentSize, currentSize, mapSeed);
  treeSystem = new TreeSystem(currentSize, currentSize);
  treeSystem.populateInitialForests(terrainGrid, mapSeed);
  railGrid = new RailGrid(currentSize, currentSize);
  bridgeGrid = new BridgeGrid(currentSize, currentSize);
  stationGrid = new StationGrid(currentSize, currentSize);
  trainSystem.clear();
  trainMesh.clear();

  terrainMesh = new TerrainMesh(terrainGrid);
  terrainMesh.setGridVisible(keepGridVisible);
  treeMesh = new TreeMesh(terrainGrid, treeSystem);
  railMesh.rebuild(terrainGrid, railGrid, bridgeGrid);
  stationMesh.rebuild(stationGrid);
  scene.add(terrainMesh.group, treeMesh.group);

  isoCamera.setMapBounds(currentSize, currentSize);
  selectedTile = null;
  clearPendingAll();
  renderHud();
}

function setTool(next: ToolMode): void {
  toolMode = toolMode === next ? 'inspect' : next;
  if (toolMode !== 'rail' && toolMode !== 'station' && toolMode !== 'depot') {
    railMenuOpen = false;
  }
  clearPendingAll();
  renderHud();
}

function renderHud(): void {
  const locale = getLocale();
  const gridActive = terrainMesh.isGridVisible();
  const speed = SPEEDS[speedIndex];
  const speedLabel = speed === 0 ? `⏸ ${t('hud.pause')}` : `${speed}x`;

  let badgeText = '';
  let badgeClass = 'tile-badge hidden';
  let showConfirmBar = false;
  let canConfirm = false;
  let confirmLabel = `✓ ${t('hud.build')}`;

  if (toolMode === 'inspect' && selectedDepot) {
    const trainCost = getConsistCost('steam_1930', 'timber_1930', 2);
    badgeClass = cash >= trainCost ? 'tile-badge cost' : 'tile-badge error';
    badgeText = `🚂 ${t('vehicles.steam1930')} + 2× · ${formatCurrency(trainCost)}`;
  } else if (toolMode === 'station' && pendingStationPlan) {
    showConfirmBar = true;
    if (!pendingStationPlan.valid) {
      badgeClass = 'tile-badge error';
      badgeText = t('hud.blockedFlat');
    } else if (cash < pendingStationPlan.totalCost) {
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
    } else if (cash < ECONOMY.rail.depot) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.rail.depot)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `🏭 ${t('tools.depot')} (${DEPOT_DIRS[depotDirIndex]}) · ${formatCurrency(ECONOMY.rail.depot)}`;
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
    } else if (cash < pendingDemolish.totalCost) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(pendingDemolish.totalCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('tools.demolish')} · ${formatCurrency(pendingDemolish.totalCost)}`;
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
      } else if (cash < pendingRailPlan.totalCost) {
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
      badgeText = `${toolMode === 'raise' ? t('hud.raise') : t('hud.lower')} · —`;
    } else if (cash < pendingTerraformCost) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(pendingTerraformCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `${toolMode === 'raise' ? '▲ ' + t('hud.raise') : '▼ ' + t('hud.lower')} · ${formatCurrency(pendingTerraformCost)}`;
    }
  } else if (selectedTile && terrainGrid.isValidTile(selectedTile.tx, selectedTile.ty)) {
    const { tx, ty } = selectedTile;
    const elev = terrainGrid.getTileMinHeight(tx, ty);
    const kind = terrainGrid.isWaterTile(tx, ty)
      ? t('terrain.water')
      : terrainGrid.getSlopeMask(tx, ty) === 0
        ? t('terrain.flat')
        : t('terrain.slope');
    badgeClass = 'tile-badge';
    badgeText = `${t('hud.tileInfo', { x: tx, y: ty, h: elev })} · ${kind}`;
  }

  const showAxisBtn = toolMode === 'station' || toolMode === 'depot';
  const showLenBtn = toolMode === 'station';
  const axisLabel = toolMode === 'depot' ? DEPOT_DIRS[depotDirIndex] : buildAxis.toUpperCase();
  const trainCost = getConsistCost('steam_1930', 'timber_1930', 2);

  uiRoot.innerHTML = `
    <div class="hud-row">
      <div class="hud-pill grow">
        <span>${formatCurrency(cash)}</span>
        <span>${formatGameDate(startYear, startMonth)}</span>
        <button id="btn-speed" class="hud-btn" style="min-height:32px;padding:0 10px;">${speedLabel}</button>
      </div>
      <button id="btn-lang" class="hud-btn">${locale.toUpperCase()}</button>
    </div>

    <div class="bottom-stack">
      <div class="${badgeClass}">${badgeText}</div>
      ${
        toolMode === 'inspect' && selectedDepot
          ? `<div class="hud-row">
              <button id="btn-buy-train" class="hud-btn build" ${cash >= trainCost ? '' : 'disabled'}>🚂 ${t('hud.buyTrain')}</button>
              <button id="btn-cancel" class="hud-btn">✕</button>
            </div>`
          : showConfirmBar || showAxisBtn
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
              <button id="btn-station" class="hud-btn ${toolMode === 'station' ? 'active' : ''}">🏛 ${t('tools.station')}</button>
              <button id="btn-depot" class="hud-btn ${toolMode === 'depot' ? 'active' : ''}">🏭 ${t('tools.depot')}</button>
            </div>`
          : ''
      }
      <div class="toolbar-scroll">
        <button id="btn-rail-menu" class="hud-btn ${railMenuOpen ? 'active' : ''}">🛤 ${t('tools.rail')}</button>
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

  document.getElementById('btn-speed')?.addEventListener('click', () => {
    speedIndex = (speedIndex + 1) % SPEEDS.length;
    renderHud();
  });

  document.getElementById('btn-lang')?.addEventListener('click', () => {
    setLocale(getLocale() === 'en' ? 'fi' : 'en');
  });

  document.getElementById('btn-rail-menu')?.addEventListener('click', () => {
    railMenuOpen = !railMenuOpen;
    if (!railMenuOpen && (toolMode === 'rail' || toolMode === 'station' || toolMode === 'depot')) {
      toolMode = 'inspect';
      clearPendingAll();
    }
    renderHud();
  });

  document.getElementById('btn-rail')?.addEventListener('click', () => setTool('rail'));
  document.getElementById('btn-station')?.addEventListener('click', () => setTool('station'));
  document.getElementById('btn-depot')?.addEventListener('click', () => setTool('depot'));
  document.getElementById('btn-demolish')?.addEventListener('click', () => setTool('demolish'));
  document.getElementById('btn-raise')?.addEventListener('click', () => setTool('raise'));
  document.getElementById('btn-lower')?.addEventListener('click', () => setTool('lower'));

  document.getElementById('btn-buy-train')?.addEventListener('click', () => {
    buySteamTrain();
  });

  document.getElementById('btn-axis')?.addEventListener('click', () => {
    if (toolMode === 'depot') {
      depotDirIndex = (depotDirIndex + 1) % DEPOT_DIRS.length;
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
    if (toolMode === 'station' || toolMode === 'depot') {
      commitBuilding();
    } else if (toolMode === 'demolish') {
      commitDemolish();
    } else if (toolMode === 'rail') {
      commitRail();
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
    if (toolMode === 'station' || toolMode === 'depot') {
      if (!terrainGrid.isValidTile(tx, ty)) return;
      previewBuilding(tx, ty);
      renderHud();
      return;
    }

    if (toolMode === 'demolish') {
      if (!terrainGrid.isValidTile(tx, ty)) return;
      terrainMesh.highlightTile(tx, ty);
      pendingDemolish = planDemolishTile(tx, ty, {
        terrain: terrainGrid,
        trees: treeSystem,
        railGrid,
        bridgeGrid,
        stationGrid
      });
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
          stationGrid
        );
        railMesh.setGhostPlan(
          terrainGrid,
          pendingRailPlan,
          railStartTile,
          cash >= pendingRailPlan.totalCost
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
    selectedTile = { tx, ty };
    selectedDepot = stationGrid.getDepotAt(tx, ty) ?? null;
    terrainMesh.highlightTile(tx, ty);
    renderHud();
  }
);

onLocaleChange(renderHud);
renderHud();

window.addEventListener('resize', () => {
  isoCamera.resize(window.innerWidth, window.innerHeight);
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  const simDt = dt * SPEEDS[speedIndex];
  trainSystem.tick(simDt, terrainGrid, railGrid, bridgeGrid, stationGrid);
  trainMesh.sync(trainSystem.getAllTrains(), simDt);

  isoCamera.update(dt);
  renderer.render(scene, isoCamera.camera);
}

requestAnimationFrame(animate);
