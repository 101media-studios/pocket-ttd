import * as THREE from 'three';
import './style.css';
import { GameSession, SPEEDS } from './app/GameSession';
import { ECONOMY } from './data/economy';
import { onLocaleChange } from './i18n';
import { FloatingTextOverlay } from './ui/FloatingTextOverlay';
import { HudController } from './ui/HudController';
import { MapLabelsOverlay } from './ui/MapLabelsOverlay';
import { handleMapTap } from './ui/MapTapHandler';
import { TouchController } from './ui/TouchController';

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

const session = new GameSession(scene, window.innerWidth / window.innerHeight);
const hud = new HudController(session, uiRoot);
const mapLabels = new MapLabelsOverlay();
const floatingText = new FloatingTextOverlay();

new TouchController(
  canvas,
  session.isoCamera,
  () => session.terrainMesh.terrainSurface,
  (tx, ty, wx, wz) => handleMapTap(session, hud, tx, ty, wx, wz)
);

onLocaleChange(() => {
  session.refreshNamesAndCatchments();
  hud.render();
});
hud.render();

window.addEventListener('resize', () => {
  session.isoCamera.resize(window.innerWidth, window.innerHeight);
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  if (session.revenueToastTimer > 0) {
    session.revenueToastTimer -= dt;
    if (session.revenueToastTimer <= 0) {
      session.revenueToastTimer = 0;
      session.revenueToastText = null;
      document.getElementById('revenue-toast')?.classList.add('hidden');
    }
  }

  if (session.crashToastTimer > 0) {
    session.crashToastTimer -= dt;
    if (session.crashToastTimer <= 0) {
      session.crashToastTimer = 0;
      session.crashToastText = null;
      document.getElementById('crash-toast')?.classList.add('hidden');
    }
  }

  const simDt = dt * SPEEDS[session.speedIndex];
  if (simDt > 0) {
    session.monthTimer += simDt;
    if (session.monthTimer >= ECONOMY.secondsPerMonthAt1x) {
      session.monthTimer -= ECONOMY.secondsPerMonthAt1x;
      session.advanceOneMonth();
      hud.render();
    }
  }

  let crashOccurredThisFrame = false;
  session.trainSystem.tick(
    simDt,
    session.terrainGrid,
    session.railGrid,
    session.bridgeGrid,
    session.stationGrid,
    session.signalGrid,
    session.getCurrentDay(),
    session.stationCargo,
    session.industrySystem,
    session.townSystem,
    (revenue) => {
      session.finance.recordDeliveryIncome(revenue, 'rail');
      session.showRevenueToast(revenue);
      hud.render();
    },
    (trA, trB) => {
      session.showCrashToast(trA.name, trB.name);
      crashOccurredThisFrame = true;
    },
    session.tunnelGrid,
    session.roadStopGrid
  );

  const currentTrains = session.trainSystem.getAllTrains();
  session.updateCrossingLightStates();

  session.roadVehicleSystem.tick(
    simDt,
    session.terrainGrid,
    session.roadGrid,
    session.bridgeGrid,
    session.tunnelGrid,
    currentTrains,
    (veh, tr) => {
      session.showRoadCrashToast(veh.name, tr.name);
      crashOccurredThisFrame = true;
    },
    session.roadStopGrid,
    session.getCurrentDay(),
    (revenue) => {
      session.finance.recordDeliveryIncome(revenue, 'road');
      session.showRevenueToast(revenue);
      hud.render();
    },
    session.roadDepotGrid,
    session.stationGrid,
    session.stationCargo,
    session.industrySystem,
    session.townSystem
  );

  session.shipSystem.tick(
    simDt,
    session.terrainGrid,
    session.waterGrid,
    session.stationGrid,
    session.roadStopGrid,
    session.stationCargo,
    session.industrySystem,
    session.townSystem,
    session.getCurrentDay(),
    (revenue) => {
      session.finance.recordDeliveryIncome(revenue, 'ship');
      session.showRevenueToast(revenue);
      hud.render();
    }
  );

  const currentRoadVehicles = session.roadVehicleSystem.getAllVehicles();
  const currentShips = session.shipSystem.getAllShips();
  session.trainMesh.sync(currentTrains, simDt, session.tunnelGrid);
  session.roadVehicleMesh.syncVehicles(currentRoadVehicles, session.tunnelGrid);
  session.shipMesh.sync(currentShips, simDt);
  session.crashMesh.sync(
    currentTrains,
    simDt,
    session.terrainGrid,
    session.terrainMesh.terrainSurface,
    session.tunnelGrid
  );
  session.roadMesh.syncCrossingLights(session.roadGrid, dt);

  if (
    crashOccurredThisFrame ||
    currentTrains.length !== session.lastObservedTrainCount ||
    currentRoadVehicles.length !== session.lastObservedRoadCount ||
    currentShips.length !== session.lastObservedShipCount
  ) {
    hud.render();
  }

  const signalAspectsChanged = session.signalGrid.updateOccupancy(
    currentTrains,
    session.tunnelGrid
  );
  session.signalMesh.sync(session.signalGrid, dt);

  hud.updateLiveDom(
    dt,
    currentTrains,
    currentRoadVehicles,
    currentShips,
    signalAspectsChanged
  );

  session.isoCamera.update(dt);
  renderer.render(scene, session.isoCamera.camera);

  mapLabels.sync(session, hud, window.innerWidth, window.innerHeight);
  floatingText.sync(session, dt, window.innerWidth, window.innerHeight);
}

requestAnimationFrame(animate);
