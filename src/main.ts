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
import { TerrainGrid } from './core/world/TerrainGrid';
import { IsoCamera } from './render/IsoCamera';
import { TerrainMesh } from './render/TerrainMesh';
import { TouchController } from './ui/TouchController';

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
let terrainMesh = new TerrainMesh(terrainGrid);
scene.add(terrainMesh.group);

const isoCamera = new IsoCamera(currentSize, currentSize, window.innerWidth / window.innerHeight);

let selectedTile: { tx: number; ty: number } | null = null;
const cash = 18400;
const startYear = 1930;
const startMonth = 4; // May (0-indexed)

function rebuildMap(newSeed: number): void {
  const keepGridVisible = terrainMesh.isGridVisible();
  mapSeed = newSeed;
  currentSize = MAP_SIZES[mapSizeIndex];

  scene.remove(terrainMesh.group);
  terrainMesh.dispose();

  terrainGrid = generateRiverValleyMap(currentSize, currentSize, mapSeed);
  terrainMesh = new TerrainMesh(terrainGrid);
  terrainMesh.setGridVisible(keepGridVisible);
  scene.add(terrainMesh.group);

  isoCamera.setMapBounds(currentSize, currentSize);
  selectedTile = null;
  renderHud();
}

function renderHud(): void {
  const locale = getLocale();
  const gridActive = terrainMesh.isGridVisible();

  let tileText = '';
  if (selectedTile && terrainGrid.isValidTile(selectedTile.tx, selectedTile.ty)) {
    const { tx, ty } = selectedTile;
    const elev = terrainGrid.getTileMinHeight(tx, ty);
    const kind = terrainGrid.isWaterTile(tx, ty)
      ? t('terrain.water')
      : terrainGrid.getSlopeMask(tx, ty) === 0
        ? t('terrain.flat')
        : t('terrain.slope');
    tileText = `${t('hud.tileInfo', { x: tx, y: ty, h: elev })} · ${kind}`;
  }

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
      <div class="tile-badge ${tileText ? '' : 'hidden'}">${tileText}</div>
      <div class="hud-row">
        <button id="btn-rotate" class="hud-btn">↻ ${t('hud.rotate')}</button>
        <button id="btn-grid" class="hud-btn ${gridActive ? 'active' : ''}"># ${t('hud.grid')}</button>
        <button id="btn-size" class="hud-btn">${currentSize}×${currentSize}</button>
        <button id="btn-newmap" class="hud-btn">🗺 ${t('hud.newMap')}</button>
      </div>
    </div>
  `;

  document.getElementById('btn-lang')?.addEventListener('click', () => {
    setLocale(getLocale() === 'en' ? 'fi' : 'en');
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
  (tx, ty) => {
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
