import * as THREE from 'three';
import type { GameSession } from '../app/GameSession';
import { formatCurrency } from '../i18n';

interface ActivePopup {
  el: HTMLDivElement;
  wx: number;
  wy: number;
  wz: number;
  age: number;
  duration: number;
}

const POPUP_DURATION = 0.95;

export class FloatingTextOverlay {
  private readonly layer: HTMLDivElement;
  private readonly popups: ActivePopup[] = [];
  private readonly projVec = new THREE.Vector3();

  constructor() {
    this.layer = document.createElement('div');
    this.layer.id = 'floating-text-layer';
    this.layer.className = 'floating-text-layer';
    document.body.appendChild(this.layer);
  }

  public sync(
    s: GameSession,
    dt: number,
    viewportW: number,
    viewportH: number
  ): void {
    while (s.pendingCostPopups.length > 0) {
      const next = s.pendingCostPopups.shift()!;
      const el = document.createElement('div');
      el.className = 'cost-popup';
      el.textContent = `-${formatCurrency(next.amount)}`;
      this.layer.appendChild(el);
      this.popups.push({
        el,
        wx: next.x,
        wy: next.y,
        wz: next.z,
        age: 0,
        duration: POPUP_DURATION
      });
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += dt;
      if (p.age >= p.duration) {
        p.el.remove();
        this.popups.splice(i, 1);
        continue;
      }

      this.projVec.set(p.wx, p.wy, p.wz).project(s.isoCamera.camera);
      const sx = (this.projVec.x * 0.5 + 0.5) * viewportW;
      const sy = (-this.projVec.y * 0.5 + 0.5) * viewportH - p.age * 48;
      const opacity = Math.max(0, 1 - Math.max(0, (p.age - 0.32) / (p.duration - 0.32)));

      p.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      p.el.style.opacity = opacity.toFixed(2);
    }
  }
}
