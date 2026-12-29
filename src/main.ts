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
import { generateRiverValleyMap } from './core/world/MapGen';
import { TerrainGrid, type TerraformPlan } from './core/world/TerrainGrid';
import { TreeSystem } from './core/world/TreeSystem';
import { IsoCamera } from './render/IsoCamera';
import { TerrainMesh } from './render/TerrainMesh';
import { TreeMesh } from './render/TreeMesh';
import { TouchController } from './ui/TouchController';

type ToolMode = 'inspect' | 'raise' | 'lower';

const MAP_SIZES = [64, 128, 256, 512] as const;
let mapSizeIndex = 1; // Default 128x128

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

let terrainMesh = new TerrainMesh(terrainGrid);
let treeMesh = new TreeMesh(terrainGrid, treeSystem);
scene.add(terrainMesh.group, treeMesh.group);

const isoCamera = new IsoCamera(currentSize, currentSize, window.innerWidth / window.innerHeight);

let toolMode: ToolMode = 'inspect';
let selectedTile: { tx: number; ty: number } | null = null;
let pendingCorner: { cx: number; cy: number } | null = null;
let pendingPlan: TerraformPlan | null = null;
let pendingTotalCost = 0;

let cash = 18400;
const startYear = 1930;
const startMonth = 4; // May (0-indexed)

function clearPendingTerraform(): void {
  pendingCorner = null;
  pendingPlan = null;
  pendingTotalCost = 0;
  terrainMesh.clearCornerHighlight();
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
  pendingPlan = plan;
  pendingTotalCost = plan.earthCost + treeCost;
  terrainMesh.highlightCorner(cx, cy, plan.valid && cash >= pendingTotalCost);
}

function commitTerraform(): void {
  if (!pendingPlan || !pendingPlan.valid || !pendingCorner) return;
  if (cash < pendingTotalCost) return;

  cash -= pendingTotalCost;
  for (const tile of pendingPlan.affectedTiles) {
    treeSystem.clearTile(tile.tx, tile.ty);
  }
  terrainGrid.applyTerraformPlan(pendingPlan);
  terrainMesh.rebuild(terrainGrid);
  treeMesh.rebuild(terrainGrid, treeSystem);

  // Keep corner selected for easy consecutive raise/lower taps
  previewCorner(pendingCorner.cx, pendingCorner.cy);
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

  terrainMesh = new TerrainMesh(terrainGrid);
  terrainMesh.setGridVisible(keepGridVisible);
  treeMesh = new TreeMesh(terrainGrid, treeSystem);
  scene.add(terrainMesh.group, treeMesh.group);

  isoCamera.setMapBounds(currentSize, currentSize);
  selectedTile = null;
  clearPendingTerraform();
  renderHud();
}

function renderHud(): void {
  const locale = getLocale();
  const gridActive = terrainMesh.isGridVisible();

  let badgeText = '';
  let badgeClass = 'tile-badge hidden';

  if (pendingPlan && pendingCorner) {
    if (!pendingPlan.valid) {
      badgeClass = 'tile-badge error';
      badgeText = `${toolMode === 'raise' ? t('hud.raise') : t('hud.lower')} · —`;
    } else if (cash < pendingTotalCost) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(pendingTotalCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      badgeClass = 'tile-badge cost';
      badgeText = `${toolMode === 'raise' ? '▲ ' + t('hud.raise') : '▼ ' + t('hud.lower')} · ${formatCurrency(pendingTotalCost)}`;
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

  const canBuild = Boolean(pendingPlan?.valid && cash >= pendingTotalCost);

  uiRoot.innerHTML = `
    <div class="hud-row">
      <div class="hud-pill grow">
        <span>${formatCurrency(cash)}</span>
        <span>${formatGameDate(startYear, startMonth)}</span>
        <span>${t('hud.speed1x')}</span>
      </div>
      <button id="btn-lang" class="hud-btn">${locale.toUpperCase()}</button>
    </div>

    <div class="bottom-stack">
      <div class="${badgeClass}">${badgeText}</div>
      ${
        pendingPlan
          ? `<div class="hud-row">
              <button id="btn-build" class="hud-btn build" ${canBuild ? '' : 'disabled'}>✓ ${t('hud.build')}</button>
              <button id="btn-cancel" class="hud-btn cancel">✕</button>
            </div>`
          : ''
      }
      <div class="hud-row">
        <button id="btn-raise" class="hud-btn ${toolMode === 'raise' ? 'active' : ''}">▲ ${t('hud.raise')}</button>
        <button id="btn-lower" class="hud-btn ${toolMode === 'lower' ? 'active' : ''}">▼ ${t('hud.lower')}</button>
        <button id="btn-rotate" class="hud-btn">↻</button>
        <button id="btn-grid" class="hud-btn ${gridActive ? 'active' : ''}">#</button>
        <button id="btn-size" class="hud-btn">${currentSize}</button>
        <button id="btn-newmap" class="hud-btn">🗺</button>
      </div>
    </div>
  `;

  document.getElementById('btn-lang')?.addEventListener('click', () => {
    setLocale(getLocale() === 'en' ? 'fi' : 'en');
  });

  document.getElementById('btn-raise')?.addEventListener('click', () => {
    toolMode = toolMode === 'raise' ? 'inspect' : 'raise';
    clearPendingTerraform();
    terrainMesh.clearTileHighlight();
    renderHud();
  });

  document.getElementById('btn-lower')?.addEventListener('click', () => {
    toolMode = toolMode === 'lower' ? 'inspect' : 'lower';
    clearPendingTerraform();
    terrainMesh.clearTileHighlight();
    renderHud();
  });

  document.getElementById('btn-build')?.addEventListener('click', commitTerraform);

  document.getElementById('btn-cancel')?.addEventListener('click', () => {
    clearPendingTerraform();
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

  isoCamera.update(dt);
  renderer.render(scene, isoCamera.camera);
}

requestAnimationFrame(animate);
