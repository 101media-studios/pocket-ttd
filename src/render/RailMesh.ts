import * as THREE from 'three';
import {
  RailGrid,
  TRACK_NE,
  TRACK_NW,
  TRACK_SE,
  TRACK_SW,
  TRACK_X,
  TRACK_Y,
  type TrackBit
} from '../core/rail/RailGrid';
import type { RailPlan } from '../core/rail/RailPlanner';
import { BridgeGrid, type BridgeSpan } from '../core/world/BridgeGrid';
import { TerrainGrid } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

const ALL_BITS: readonly TrackBit[] = [
  TRACK_X,
  TRACK_Y,
  TRACK_NW,
  TRACK_NE,
  TRACK_SE,
  TRACK_SW
];

const RAIL_HALF_GAUGE = 0.11;
const CURVE_STEPS = 4;

interface CurveDef {
  cu: number;
  cv: number;
  startAngle: number;
  endAngle: number;
}

function getCurveDef(bit: TrackBit): CurveDef | null {
  switch (bit) {
    case TRACK_NW:
      return { cu: 0, cv: 0, startAngle: 0, endAngle: Math.PI * 0.5 };
    case TRACK_NE:
      return { cu: 1, cv: 0, startAngle: Math.PI * 0.5, endAngle: Math.PI };
    case TRACK_SE:
      return { cu: 1, cv: 1, startAngle: Math.PI, endAngle: Math.PI * 1.5 };
    case TRACK_SW:
      return { cu: 0, cv: 1, startAngle: Math.PI * 1.5, endAngle: Math.PI * 2 };
    default:
      return null;
  }
}

function sampleTileHeight(grid: TerrainGrid, tx: number, ty: number, u: number, v: number): number {
  const cu = Math.max(0, Math.min(1, u));
  const cv = Math.max(0, Math.min(1, v));
  const { nw, ne, se, sw } = grid.getTileCorners(tx, ty);
  const top = nw * (1 - cu) + ne * cu;
  const bottom = sw * (1 - cu) + se * cu;
  return (top * (1 - cv) + bottom * cv) * HEIGHT_SCALE;
}

export class RailMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  private readonly ballastMat = new THREE.MeshStandardMaterial({
    color: 0x6b645c,
    flatShading: true,
    roughness: 0.95
  });
  private readonly sleeperMat = new THREE.MeshStandardMaterial({
    color: 0x5c3d28,
    flatShading: true,
    roughness: 0.92
  });
  private readonly railMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8cc,
    flatShading: true,
    roughness: 0.4,
    metalness: 0.6
  });
  private readonly woodBridgeMat = new THREE.MeshStandardMaterial({
    color: 0x7c4f2b,
    flatShading: true,
    roughness: 0.9
  });
  private readonly woodPillarMat = new THREE.MeshStandardMaterial({
    color: 0x59361c,
    flatShading: true,
    roughness: 0.95
  });

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(terrain: TerrainGrid, railGrid: RailGrid, bridgeGrid: BridgeGrid): void {
    this.clearGroup(this.builtGroup);

    for (let ty = 0; ty < railGrid.height; ty++) {
      for (let tx = 0; tx < railGrid.width; tx++) {
        const mask = railGrid.getBits(tx, ty);
        if (mask === 0) continue;

        for (const bit of ALL_BITS) {
          if ((mask & bit) !== 0) {
            this.addTrackSegment(this.builtGroup, terrain, tx, ty, bit, false, true);
          }
        }
      }
    }

    for (const span of bridgeGrid.getAllSpans()) {
      this.addBridgeSpan(this.builtGroup, span, false, true);
    }
  }

  public setGhostPlan(
    terrain: TerrainGrid,
    plan: RailPlan | null,
    startTile: { tx: number; ty: number } | null,
    affordable: boolean
  ): void {
    this.clearGroup(this.ghostGroup);

    if (startTile && terrain.isValidTile(startTile.tx, startTile.ty) && !plan) {
      const y = terrain.getTileCenterHeight(startTile.tx, startTile.ty) * HEIGHT_SCALE + 0.12;
      const markerGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.14, 8);
      const markerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85
      });
      const marker = new THREE.Mesh(markerGeo, markerMat);
      marker.position.set(startTile.tx + 0.5, y, startTile.ty + 0.5);
      this.ghostGroup.add(marker);
      return;
    }

    if (!plan) return;
    const isOk = plan.valid && affordable;

    for (const t of plan.tracks) {
      this.addTrackSegment(this.ghostGroup, terrain, t.tx, t.ty, t.bit, true, isOk);
    }
    for (const b of plan.bridges) {
      this.addBridgeSpan(this.ghostGroup, { ...b, id: 0 }, true, isOk);
    }
  }

  public dispose(): void {
    this.clearGroup(this.builtGroup);
    this.clearGroup(this.ghostGroup);
    this.ballastMat.dispose();
    this.sleeperMat.dispose();
    this.railMat.dispose();
    this.woodBridgeMat.dispose();
    this.woodPillarMat.dispose();
  }

  private clearGroup(target: THREE.Group): void {
    while (target.children.length > 0) {
      const child = target.children[0];
      target.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (target === this.ghostGroup) {
            (obj.material as THREE.Material).dispose();
          }
        }
      });
    }
  }

  private addBeam(
    target: THREE.Group,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    width: number,
    height: number,
    pad: number,
    material: THREE.Material
  ): void {
    const dir = p1.clone().sub(p0);
    const len = dir.length();
    if (len < 0.005) return;

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, len + pad), material);
    mesh.position.copy(p0).add(p1).multiplyScalar(0.5);

    const yaw = Math.atan2(dir.x, dir.z);
    const horizLen = Math.hypot(dir.x, dir.z);
    const pitch = -Math.atan2(dir.y, Math.max(0.001, horizLen));
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = yaw;
    mesh.rotation.x = pitch;

    target.add(mesh);
  }

  private addTrackSegment(
    target: THREE.Group,
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    bit: TrackBit,
    isGhost: boolean,
    isOk: boolean
  ): void {
    const curve = getCurveDef(bit);
    if (curve) {
      this.addCurvedTrack(target, terrain, tx, ty, curve, isGhost, isOk);
      return;
    }

    const isX = bit === TRACK_X;
    const u0 = isX ? 0 : 0.5;
    const v0 = isX ? 0.5 : 0;
    const u1 = isX ? 1 : 0.5;
    const v1 = isX ? 0.5 : 1;

    const p0 = new THREE.Vector3(tx + u0, sampleTileHeight(terrain, tx, ty, u0, v0) + 0.035, ty + v0);
    const p1 = new THREE.Vector3(tx + u1, sampleTileHeight(terrain, tx, ty, u1, v1) + 0.035, ty + v1);

    if (isGhost) {
      const ghostMat = new THREE.MeshBasicMaterial({
        color: isOk ? 0x38bdf8 : 0xef4444,
        transparent: true,
        opacity: 0.65
      });
      this.addBeam(target, p0, p1, 0.42, 0.08, 0.02, ghostMat);
      return;
    }

    // Ballast bed
    this.addBeam(target, p0, p1, 0.44, 0.045, 0.02, this.ballastMat);

    // Wooden sleepers
    const sleeperCount = 4;
    const dir = p1.clone().sub(p0);
    const yaw = Math.atan2(dir.x, dir.z);
    const horizLen = Math.hypot(dir.x, dir.z);
    const pitch = -Math.atan2(dir.y, Math.max(0.001, horizLen));

    for (let i = 0; i < sleeperCount; i++) {
      const f = (i + 0.5) / sleeperCount;
      const pos = p0.clone().lerp(p1, f);
      pos.y += 0.03;
      const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.07), this.sleeperMat);
      sleeper.position.copy(pos);
      sleeper.rotation.order = 'YXZ';
      sleeper.rotation.y = yaw;
      sleeper.rotation.x = pitch;
      target.add(sleeper);
    }

    // Two parallel steel rails (exact tile length so they meet curves flush)
    const offsetX = isX ? 0 : RAIL_HALF_GAUGE;
    const offsetZ = isX ? RAIL_HALF_GAUGE : 0;

    const l0 = new THREE.Vector3(p0.x - offsetX, p0.y + 0.055, p0.z - offsetZ);
    const l1 = new THREE.Vector3(p1.x - offsetX, p1.y + 0.055, p1.z - offsetZ);
    const r0 = new THREE.Vector3(p0.x + offsetX, p0.y + 0.055, p0.z + offsetZ);
    const r1 = new THREE.Vector3(p1.x + offsetX, p1.y + 0.055, p1.z + offsetZ);

    this.addBeam(target, l0, l1, 0.045, 0.045, 0.01, this.railMat);
    this.addBeam(target, r0, r1, 0.045, 0.045, 0.01, this.railMat);
  }

  private addCurvedTrack(
    target: THREE.Group,
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    curve: CurveDef,
    isGhost: boolean,
    isOk: boolean
  ): void {
    const sampleArc = (t: number, radius: number, yLift: number): THREE.Vector3 => {
      const a = curve.startAngle + (curve.endAngle - curve.startAngle) * t;
      const u = curve.cu + Math.cos(a) * radius;
      const v = curve.cv + Math.sin(a) * radius;
      return new THREE.Vector3(tx + u, sampleTileHeight(terrain, tx, ty, u, v) + yLift, ty + v);
    };

    if (isGhost) {
      for (let i = 0; i < CURVE_STEPS; i++) {
        const p0 = sampleArc(i / CURVE_STEPS, 0.5, 0.04);
        const p1 = sampleArc((i + 1) / CURVE_STEPS, 0.5, 0.04);
        const ghostMat = new THREE.MeshBasicMaterial({
          color: isOk ? 0x38bdf8 : 0xef4444,
          transparent: true,
          opacity: 0.65
        });
        this.addBeam(target, p0, p1, 0.42, 0.08, 0.04, ghostMat);
      }
      return;
    }

    const innerR = 0.5 - RAIL_HALF_GAUGE;
    const outerR = 0.5 + RAIL_HALF_GAUGE;

    for (let i = 0; i < CURVE_STEPS; i++) {
      const t0 = i / CURVE_STEPS;
      const t1 = (i + 1) / CURVE_STEPS;

      // Ballast segment along centerline
      const b0 = sampleArc(t0, 0.5, 0.035);
      const b1 = sampleArc(t1, 0.5, 0.035);
      this.addBeam(target, b0, b1, 0.44, 0.045, 0.04, this.ballastMat);

      // Sleeper at midpoint of segment
      const mid = b0.clone().add(b1).multiplyScalar(0.5);
      mid.y += 0.03;
      const dir = b1.clone().sub(b0);
      const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.07), this.sleeperMat);
      sleeper.position.copy(mid);
      sleeper.rotation.y = Math.atan2(dir.x, dir.z);
      target.add(sleeper);

      // Concentric inner and outer steel rails (zero overshoot, zero outer gap)
      const in0 = sampleArc(t0, innerR, 0.09);
      const in1 = sampleArc(t1, innerR, 0.09);
      const out0 = sampleArc(t0, outerR, 0.09);
      const out1 = sampleArc(t1, outerR, 0.09);

      this.addBeam(target, in0, in1, 0.045, 0.045, 0.015, this.railMat);
      this.addBeam(target, out0, out1, 0.045, 0.045, 0.015, this.railMat);
    }
  }

  private addBridgeSpan(
    target: THREE.Group,
    span: BridgeSpan,
    isGhost: boolean,
    isOk: boolean
  ): void {
    const minX = Math.min(span.startX, span.endX);
    const maxX = Math.max(span.startX, span.endX);
    const minY = Math.min(span.startY, span.endY);
    const maxY = Math.max(span.startY, span.endY);

    const lenTiles = span.axis === 'x' ? maxX - minX + 1 : maxY - minY + 1;
    const centerX = (minX + maxX + 1) * 0.5;
    const centerZ = (minY + maxY + 1) * 0.5;
    const deckY = span.elevation * HEIGHT_SCALE + 0.05;

    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(centerX, deckY, centerZ);
    if (span.axis === 'x') {
      bridgeGroup.rotation.y = Math.PI / 2;
    }

    if (isGhost) {
      const ghostMat = new THREE.MeshBasicMaterial({
        color: isOk ? 0x38bdf8 : 0xef4444,
        transparent: true,
        opacity: 0.65
      });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, lenTiles + 0.1), ghostMat);
      bridgeGroup.add(deck);
      target.add(bridgeGroup);
      return;
    }

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.12, lenTiles + 0.08),
      this.woodBridgeMat
    );
    bridgeGroup.add(deck);

    const sideGeo = new THREE.BoxGeometry(0.06, 0.16, lenTiles + 0.08);
    const leftSide = new THREE.Mesh(sideGeo, this.woodBridgeMat);
    leftSide.position.set(-0.27, 0.1, 0);
    const rightSide = new THREE.Mesh(sideGeo.clone(), this.woodBridgeMat);
    rightSide.position.set(0.27, 0.1, 0);
    bridgeGroup.add(leftSide, rightSide);

    const railGeo = new THREE.BoxGeometry(0.045, 0.045, lenTiles + 0.08);
    const leftRail = new THREE.Mesh(railGeo, this.railMat);
    leftRail.position.set(-RAIL_HALF_GAUGE, 0.08, 0);
    const rightRail = new THREE.Mesh(railGeo.clone(), this.railMat);
    rightRail.position.set(RAIL_HALF_GAUGE, 0.08, 0);
    bridgeGroup.add(leftRail, rightRail);

    const pillarHeight = deckY + 0.4;
    for (let i = 0; i <= lenTiles; i++) {
      const zOff = -lenTiles * 0.5 + i;
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, pillarHeight, 0.12),
        this.woodPillarMat
      );
      pillar.position.set(0, -pillarHeight * 0.5, zOff);
      bridgeGroup.add(pillar);
    }

    target.add(bridgeGroup);
  }
}
