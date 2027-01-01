import * as THREE from 'three';
import { clearPendingAll } from '../app/BuildController';
import type { GameSession } from '../app/GameSession';
import { ECONOMY } from '../data/economy';
import { getIndustryDef } from '../data/industries';
import { HEIGHT_SCALE } from '../render/TerrainMesh';
import type { HudController } from './HudController';

type LabelKind = 'town' | 'industry' | 'station' | 'road_stop' | 'dock';

interface LabelDescriptor {
  key: string;
  kind: LabelKind;
  id: number;
  wx: number;
  wy: number;
  wz: number;
  text: string;
  tier: 'primary' | 'secondary';
  alert: boolean;
}

const SECONDARY_MAX_FRUSTUM = 54;
const PRIMARY_MAX_FRUSTUM = 135;

export class MapLabelsOverlay {
  private readonly layer: HTMLDivElement;
  private readonly elements = new Map<string, HTMLButtonElement>();
  private readonly projVec = new THREE.Vector3();

  constructor() {
    this.layer = document.createElement('div');
    this.layer.id = 'map-labels-layer';
    this.layer.className = 'map-labels-layer';
    document.body.appendChild(this.layer);
  }

  public sync(
    s: GameSession,
    hud: HudController,
    viewportW: number,
    viewportH: number
  ): void {
    if (!s.labelsVisible) {
      this.layer.style.display = 'none';
      return;
    }

    const frustum = s.isoCamera.getFrustumSize();
    if (frustum > PRIMARY_MAX_FRUSTUM) {
      this.layer.style.display = 'none';
      return;
    }

    this.layer.style.display = '';
    const interactive = s.toolMode === 'inspect';
    this.layer.classList.toggle('interactive', interactive);

    const descriptors = this.collectDescriptors(s, frustum);
    const activeKeys = new Set<string>();
    const primaryScale = THREE.MathUtils.clamp(1.06 - (frustum - 22) * 0.0055, 0.72, 1.06);
    const secondaryScale = THREE.MathUtils.clamp(1.0 - (frustum - 18) * 0.006, 0.74, 1.0);

    for (const d of descriptors) {
      activeKeys.add(d.key);
      let el = this.elements.get(d.key);
      if (!el) {
        el = this.createElement(d, s, hud);
        this.elements.set(d.key, el);
        this.layer.appendChild(el);
      }

      if (el.dataset.text !== d.text) {
        el.textContent = d.text;
        el.dataset.text = d.text;
      }
      el.classList.toggle('is-alert', d.alert);

      this.projVec.set(d.wx, d.wy, d.wz).project(s.isoCamera.camera);
      const sx = (this.projVec.x * 0.5 + 0.5) * viewportW;
      const sy = (-this.projVec.y * 0.5 + 0.5) * viewportH;

      const onScreen =
        this.projVec.z >= -1 &&
        this.projVec.z <= 1 &&
        sx >= -80 &&
        sx <= viewportW + 80 &&
        sy >= 42 &&
        sy <= viewportH - 64;

      if (!onScreen) {
        el.style.display = 'none';
        continue;
      }

      const scale = d.tier === 'primary' ? primaryScale : secondaryScale;
      el.style.display = '';
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
    }

    for (const [key, el] of this.elements.entries()) {
      if (!activeKeys.has(key)) {
        el.remove();
        this.elements.delete(key);
      }
    }
  }

  private collectDescriptors(s: GameSession, frustum: number): LabelDescriptor[] {
    const out: LabelDescriptor[] = [];
    const cfg = ECONOMY.industryLifecycle;

    for (const town of s.townSystem.getAllTowns()) {
      const tx = Math.max(0, Math.min(s.terrainGrid.width - 1, Math.round(town.centerX)));
      const ty = Math.max(0, Math.min(s.terrainGrid.height - 1, Math.round(town.centerY)));
      const elev = s.terrainGrid.getTileCenterHeight(tx, ty);
      const crisis = (town.treasury ?? 1) <= 0;
      const powerTag = town.powered ? ' ⚡' : '';
      const alertTag = crisis ? ' ⚠️' : '';
      out.push({
        key: `town:${town.id}`,
        kind: 'town',
        id: town.id,
        wx: town.centerX + 0.5,
        wy: elev * HEIGHT_SCALE + 1.35,
        wz: town.centerY + 0.5,
        text: `${town.name} (${town.population})${powerTag}${alertTag}`,
        tier: 'primary',
        alert: crisis
      });
    }

    for (const ind of s.industrySystem.getAllIndustries()) {
      if (ind.closed) continue;
      const def = getIndustryDef(ind.defId);
      const icon = def?.icon ?? '🏭';
      const isLowMine =
        ind.maxReserves !== null &&
        ind.remainingReserves !== null &&
        ind.remainingReserves / Math.max(1, ind.maxReserves) <= cfg.mineLowReserveRatio;
      const isClosing = ind.idleMonths >= cfg.factoryIdleWarningMonths;
      const alert = isLowMine || isClosing;
      const powerTag = ind.powered ? ' ⚡' : '';
      const alertTag = alert ? ' ⚠️' : '';

      out.push({
        key: `ind:${ind.id}`,
        kind: 'industry',
        id: ind.id,
        wx: ind.tx + ind.width * 0.5,
        wy: ind.elevation * HEIGHT_SCALE + 1.25,
        wz: ind.ty + ind.height * 0.5,
        text: `${icon} ${ind.name}${powerTag}${alertTag}`,
        tier: 'primary',
        alert
      });
    }

    if (frustum <= SECONDARY_MAX_FRUSTUM) {
      for (const st of s.stationGrid.getAllStations()) {
        const w = st.axis === 'x' ? st.length : st.platforms;
        const h = st.axis === 'y' ? st.length : st.platforms;
        out.push({
          key: `st:${st.id}`,
          kind: 'station',
          id: st.id,
          wx: st.startX + w * 0.5,
          wy: st.elevation * HEIGHT_SCALE + 0.9,
          wz: st.startY + h * 0.5,
          text: `🏛 ${st.name}`,
          tier: 'secondary',
          alert: false
        });
      }

      for (const stop of s.roadStopGrid.getAllStops()) {
        const icon = stop.kind === 'bus_stop' ? '🚌' : '📦';
        out.push({
          key: `stop:${stop.id}`,
          kind: 'road_stop',
          id: stop.id,
          wx: stop.tx + 0.5,
          wy: stop.elevation * HEIGHT_SCALE + 0.8,
          wz: stop.ty + 0.5,
          text: `${icon} ${stop.name}`,
          tier: 'secondary',
          alert: false
        });
      }

      for (const dock of s.waterGrid.getAllDocks()) {
        out.push({
          key: `dock:${dock.id}`,
          kind: 'dock',
          id: dock.id,
          wx: dock.shoreX + 0.5,
          wy: dock.elevation * HEIGHT_SCALE + 0.85,
          wz: dock.shoreY + 0.5,
          text: `⚓ ${dock.name}`,
          tier: 'secondary',
          alert: false
        });
      }
    }

    return out;
  }

  private createElement(
    d: LabelDescriptor,
    s: GameSession,
    hud: HudController
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `map-label map-label-${d.tier} map-label-${d.kind}`;
    btn.textContent = d.text;
    btn.dataset.text = d.text;

    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (s.toolMode !== 'inspect') return;

      clearPendingAll(s);
      if (d.kind === 'town') {
        const town = s.townSystem.getTownById(d.id);
        if (town) {
          s.selectedTown = town;
          s.terrainMesh.highlightTile(Math.round(town.centerX), Math.round(town.centerY));
        }
      } else if (d.kind === 'industry') {
        const ind = s.industrySystem.getIndustryById(d.id);
        if (ind) {
          s.selectedIndustry = ind;
          s.terrainMesh.highlightTile(ind.tx, ind.ty);
        }
      } else if (d.kind === 'station') {
        const st = s.stationGrid.getStationById(d.id);
        if (st) {
          s.selectedStation = st;
          s.lastStationWaiting = -1;
          s.terrainMesh.highlightTile(st.startX, st.startY);
        }
      } else if (d.kind === 'road_stop') {
        const stop = s.roadStopGrid.getStopById(d.id);
        if (stop) {
          s.selectedRoadStop = stop;
          s.lastStationWaiting = -1;
          s.terrainMesh.highlightTile(stop.tx, stop.ty);
        }
      } else if (d.kind === 'dock') {
        const dock = s.waterGrid.getDockById(d.id);
        if (dock) {
          s.selectedDock = dock;
          s.lastStationWaiting = -1;
          s.terrainMesh.highlightTile(dock.shoreX, dock.shoreY);
        }
      }
      hud.render();
    });

    return btn;
  }
}
