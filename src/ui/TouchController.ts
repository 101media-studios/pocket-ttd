import * as THREE from 'three';
import { IsoCamera } from '../render/IsoCamera';

interface PointerPos {
  x: number;
  y: number;
}

export class TouchController {
  private readonly canvas: HTMLCanvasElement;
  private readonly isoCamera: IsoCamera;
  private readonly getPickTarget: () => THREE.Object3D;
  private readonly onTileTap: (tx: number, ty: number, wx: number, wz: number) => void;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointers = new Map<number, PointerPos>();
  private downPos: PointerPos | null = null;
  private movedPx = 0;
  private lastPinchDist = 0;

  constructor(
    canvas: HTMLCanvasElement,
    isoCamera: IsoCamera,
    getPickTarget: () => THREE.Object3D,
    onTileTap: (tx: number, ty: number, wx: number, wz: number) => void
  ) {
    this.canvas = canvas;
    this.isoCamera = isoCamera;
    this.getPickTarget = getPickTarget;
    this.onTileTap = onTileTap;

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.pointers.size === 1) {
      this.downPos = { x: e.clientX, y: e.clientY };
      this.movedPx = 0;
    } else if (this.pointers.size === 2) {
      this.downPos = null;
      this.lastPinchDist = this.getPinchDistance();
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.pointers.size === 1) {
      this.movedPx += Math.hypot(dx, dy);
      if (this.movedPx > 4) {
        this.isoCamera.panByScreenDelta(dx, dy, this.canvas.clientHeight);
      }
    } else if (this.pointers.size === 2) {
      const dist = this.getPinchDistance();
      if (this.lastPinchDist > 0 && dist > 0) {
        this.isoCamera.zoomByFactor(this.lastPinchDist / dist);
      }
      this.lastPinchDist = dist;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const wasTap = this.pointers.size === 1 && this.downPos !== null && this.movedPx < 8;
    this.pointers.delete(e.pointerId);

    if (this.pointers.size < 2) {
      this.lastPinchDist = 0;
    }

    if (wasTap) {
      this.pickTile(e.clientX, e.clientY);
    }
    this.downPos = null;
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.isoCamera.zoomByFactor(e.deltaY > 0 ? 1.1 : 0.9);
  };

  private getPinchDistance(): number {
    const pts = Array.from(this.pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private pickTile(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );

    this.raycaster.setFromCamera(ndc, this.isoCamera.camera);
    const hits = this.raycaster.intersectObject(this.getPickTarget(), false);
    if (hits.length > 0) {
      const p = hits[0].point;
      this.onTileTap(Math.floor(p.x), Math.floor(p.z), p.x, p.z);
    }
  }
}
