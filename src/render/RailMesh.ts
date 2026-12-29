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

function getBitEndpoints(bit: TrackBit): [[number, number], [number, number]] {
  switch (bit) {
    case TRACK_X:
      return [
        [0, 0.5],
        [1, 0.5]
      ];
    case TRACK_Y:
      return [
        [0.5, 0],
        [0.5, 1]
      ];
    case TRACK_NW:
      return [
        [0.5, 0],
        [0, 0.5]
      ];
    case TRACK_NE:
      return [
        [0.5, 0],
        [1, 0.5]
      ];
    case TRACK_SE:
      return [
        [0.5, 1],
        [1, 0.5]
      ];
    case TRACK_SW:
      return [
        [0.5, 1],
        [0, 0.5]
      ];
      default:
      return [
        [0, 0.5],
        [1, 0.5]
      ];
  }
}

function sampleTileHeight(grid: TerrainGrid, tx: number, ty: number, u: number, v: number): number {
  const { nw, ne, se, sw } = grid.getTileCorners(tx, ty);
  const top = nw * (1 - u) + ne * u;
  const bottom = sw * (1 - u) + se * u;
  return (top * (1 - v) + bottom * v) * HEIGHT_SCALE;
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

    // Build ground tracks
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

    // Build bridges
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

  private addTrackSegment(
    target: THREE.Group,
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    bit: TrackBit,
    isGhost: boolean,
    isOk: boolean
  ): void {
    const [[u0, v0], [u1, v1]] = getBitEndpoints(bit);
    const p0 = new THREE.Vector3(tx + u0, sampleTileHeight(terrain, tx, ty, u0, v0), ty + v0);
    const p1 = new THREE.Vector3(tx + u1, sampleTileHeight(terrain, tx, ty, u1, v1), ty + v1);

    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const dir = p1.clone().sub(p0);
    const len = dir.length();
    if (len < 0.01) return;

    const segGroup = new THREE.Group();
    segGroup.position.copy(mid);
    segGroup.position.y += 0.035;

    const yaw = Math.atan2(dir.x, dir.z);
    const horizLen = Math.hypot(dir.x, dir.z);
    const pitch = -Math.atan2(dir.y, Math.max(0.001, horizLen));
    segGroup.rotation.order = 'YXZ';
    segGroup.rotation.y = yaw;
    segGroup.rotation.x = pitch;

    if (isGhost) {
      const ghostMat = new THREE.MeshBasicMaterial({
        color: isOk ? 0x38bdf8 : 0xef4444,
        transparent: true,
        opacity: 0.65
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, len + 0.04), ghostMat);
      segGroup.add(strip);
      target.add(segGroup);
      return;
    }

    // Ballast bed
    const ballast = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, len + 0.04), this.ballastMat);
    segGroup.add(ballast);

    // Wooden sleepers
    const sleeperCount = len > 0.85 ? 4 : 3;
    for (let i = 0; i < sleeperCount; i++) {
      const t = (i + 0.5) / sleeperCount - 0.5;
      const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.07), this.sleeperMat);
      sleeper.position.set(0, 0.03, t * len);
      segGroup.add(sleeper);
    }

    // Two parallel steel rails
    const railGeo = new THREE.BoxGeometry(0.045, 0.045, len + 0.03);
    const leftRail = new THREE.Mesh(railGeo, this.railMat);
    leftRail.position.set(-0.11, 0.055, 0);
    const rightRail = new THREE.Mesh(railGeo.clone(), this.railMat);
    rightRail.position.set(0.11, 0.055, 0);
    segGroup.add(leftRail, rightRail);

    target.add(segGroup);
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

    // 1930s wooden trestle deck + side railings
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

    // Steel rails on top of the bridge
    const railGeo = new THREE.BoxGeometry(0.045, 0.045, lenTiles + 0.08);
    const leftRail = new THREE.Mesh(railGeo, this.railMat);
    leftRail.position.set(-0.11, 0.08, 0);
    const rightRail = new THREE.Mesh(railGeo.clone(), this.railMat);
    rightRail.position.set(0.11, 0.08, 0);
    bridgeGroup.add(leftRail, rightRail);

    // Wooden trestle pillars reaching down to riverbed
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
