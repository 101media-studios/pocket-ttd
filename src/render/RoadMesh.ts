import * as THREE from 'three';
import {
  ROAD_E,
  ROAD_N,
  ROAD_S,
  ROAD_W,
  type RoadGrid
} from '../core/road/RoadGrid';
import type { RoadPlan } from '../core/road/RoadPlanner';
import type { BridgeGrid, BridgeSpan } from '../core/world/BridgeGrid';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

const ROAD_WIDTH = 0.56;
const ROAD_HALF = ROAD_WIDTH * 0.5;
const SURFACE_LIFT = 0.038;

interface CrossingLightVisual {
  tx: number;
  ty: number;
  lensA: THREE.Mesh;
  lensB: THREE.Mesh;
}

function sampleY(
  terrain: TerrainGrid,
  tx: number,
  ty: number,
  u: number,
  v: number
): number {
  const { nw, ne, se, sw } = terrain.getTileCorners(tx, ty);
  const top = nw * (1 - u) + ne * u;
  const bottom = sw * (1 - u) + se * u;
  return (top * (1 - v) + bottom * v) * HEIGHT_SCALE + SURFACE_LIFT;
}

function pushQuad(
  out: number[],
  terrain: TerrainGrid,
  tx: number,
  ty: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  lift = 0
): void {
  const y00 = sampleY(terrain, tx, ty, u0, v0) + lift;
  const y10 = sampleY(terrain, tx, ty, u1, v0) + lift;
  const y11 = sampleY(terrain, tx, ty, u1, v1) + lift;
  const y01 = sampleY(terrain, tx, ty, u0, v1) + lift;

  const x0 = tx + u0;
  const x1 = tx + u1;
  const z0 = ty + v0;
  const z1 = ty + v1;

  out.push(
    x0, y00, z0,
    x0, y01, z1,
    x1, y11, z1,

    x0, y00, z0,
    x1, y11, z1,
    x1, y10, z0
  );
}

function appendRoadTileQuads(
  surfaceOut: number[],
  stripeOut: number[],
  terrain: TerrainGrid,
  tx: number,
  ty: number,
  mask: number
): void {
  const c0 = 0.5 - ROAD_HALF;
  const c1 = 0.5 + ROAD_HALF;

  // Center square
  pushQuad(surfaceOut, terrain, tx, ty, c0, c0, c1, c1);

  if (mask & ROAD_N) {
    pushQuad(surfaceOut, terrain, tx, ty, c0, 0, c1, c0);
    pushQuad(stripeOut, terrain, tx, ty, 0.48, 0.05, 0.52, 0.34, 0.008);
  }
  if (mask & ROAD_S) {
    pushQuad(surfaceOut, terrain, tx, ty, c0, c1, c1, 1);
    pushQuad(stripeOut, terrain, tx, ty, 0.48, 0.66, 0.52, 0.95, 0.008);
  }
  if (mask & ROAD_W) {
    pushQuad(surfaceOut, terrain, tx, ty, 0, c0, c0, c1);
    pushQuad(stripeOut, terrain, tx, ty, 0.05, 0.48, 0.34, 0.52, 0.008);
  }
  if (mask & ROAD_E) {
    pushQuad(surfaceOut, terrain, tx, ty, c1, c0, 1, c1);
    pushQuad(stripeOut, terrain, tx, ty, 0.66, 0.48, 0.95, 0.52, 0.008);
  }
}

export class RoadMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly lightsGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();
  private readonly lightVisuals: CrossingLightVisual[] = [];
  private flashTime = 0;

  private readonly roadMat = new THREE.MeshLambertMaterial({ color: 0x4b5563 });
  private readonly stripeMat = new THREE.MeshBasicMaterial({ color: 0xe5e7eb });
  private readonly bridgeDeckMat = new THREE.MeshLambertMaterial({ color: 0x6b7280 });
  private readonly bridgeWoodMat = new THREE.MeshLambertMaterial({ color: 0x7c4f2b });
  private readonly postMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
  private readonly crossbuckMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  private readonly lensOffMat = new THREE.MeshBasicMaterial({ color: 0x3f1d1d });
  private readonly lensRedMat = new THREE.MeshBasicMaterial({ color: 0xff2d20 });

  private readonly ghostValidMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.7
  });
  private readonly ghostInvalidMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.7
  });

  private readonly postGeo = new THREE.BoxGeometry(0.04, 0.44, 0.04);
  private readonly barGeo = new THREE.BoxGeometry(0.16, 0.035, 0.02);
  private readonly lensGeo = new THREE.BoxGeometry(0.045, 0.045, 0.03);

  constructor() {
    this.group.add(this.builtGroup, this.lightsGroup, this.ghostGroup);
  }

  public rebuild(
    terrain: TerrainGrid,
    roadGrid: RoadGrid,
    bridgeGrid: BridgeGrid
  ): void {
    this.clearBuilt();

    const surfacePos: number[] = [];
    const stripePos: number[] = [];

    for (let ty = 0; ty < roadGrid.height; ty++) {
      for (let tx = 0; tx < roadGrid.width; tx++) {
        const mask = roadGrid.getBits(tx, ty);
        if (mask === 0) continue;
        appendRoadTileQuads(surfacePos, stripePos, terrain, tx, ty, mask);
      }
    }

    if (surfacePos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(surfacePos, 3));
      geo.computeVertexNormals();
      this.builtGroup.add(new THREE.Mesh(geo, this.roadMat));
    }

    if (stripePos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(stripePos, 3));
      geo.computeVertexNormals();
      this.builtGroup.add(new THREE.Mesh(geo, this.stripeMat));
    }

    for (const span of bridgeGrid.getAllSpans()) {
      if (span.mode === 'road') {
        this.addRoadBridge(span, this.builtGroup);
      }
    }

    for (const light of roadGrid.getAllCrossingLights()) {
      this.addCrossingLightPosts(terrain, light.tx, light.ty);
    }
  }

  public syncCrossingLights(roadGrid: RoadGrid, dt: number): void {
    if (this.lightVisuals.length === 0) return;
    this.flashTime += dt;
    const blinkA = Math.floor(this.flashTime * 5) % 2 === 0;

    for (const vis of this.lightVisuals) {
      const light = roadGrid.getCrossingLight(vis.tx, vis.ty);
      const isRed = Boolean(light?.activeRed);
      vis.lensA.material = isRed && blinkA ? this.lensRedMat : this.lensOffMat;
      vis.lensB.material = isRed && !blinkA ? this.lensRedMat : this.lensOffMat;
    }
  }

  public setGhostPlan(
    terrain: TerrainGrid,
    plan: RoadPlan | null,
    startTile: { tx: number; ty: number } | null,
    affordable: boolean
  ): void {
    this.clearGhost();
    const mat =
      plan && plan.valid && affordable ? this.ghostValidMat : this.ghostInvalidMat;

    if (!plan && startTile && terrain.isValidTile(startTile.tx, startTile.ty)) {
      const pos: number[] = [];
      pushQuad(pos, terrain, startTile.tx, startTile.ty, 0.22, 0.22, 0.78, 0.78, 0.04);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      this.ghostGroup.add(new THREE.Mesh(geo, this.ghostValidMat));
      return;
    }
    if (!plan) return;

    const pos: number[] = [];
    const dummy: number[] = [];
    for (const tile of plan.tiles) {
      if (!terrain.isValidTile(tile.tx, tile.ty)) continue;
      appendRoadTileQuads(pos, dummy, terrain, tile.tx, tile.ty, tile.mask);
    }
    if (pos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = 0.03;
      this.ghostGroup.add(mesh);
    }

    for (const b of plan.bridges) {
      const len = b.axis === 'x' ? b.endX - b.startX + 1 : b.endY - b.startY + 1;
      const cx = (b.startX + b.endX) * 0.5 + 0.5;
      const cz = (b.startY + b.endY) * 0.5 + 0.5;
      const geo = new THREE.BoxGeometry(
        b.axis === 'x' ? len : ROAD_WIDTH,
        0.1,
        b.axis === 'y' ? len : ROAD_WIDTH
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, (b.elevation + 0.12) * HEIGHT_SCALE, cz);
      this.ghostGroup.add(mesh);
    }
  }

  public clearGhost(): void {
    for (const child of this.ghostGroup.children) {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }
    this.ghostGroup.clear();
  }

  private clearBuilt(): void {
    for (const child of this.builtGroup.children) {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }
    this.builtGroup.clear();
    this.lightsGroup.clear();
    this.lightVisuals.length = 0;
  }

  private addRoadBridge(span: BridgeSpan, target: THREE.Group): void {
    const len = span.axis === 'x' ? span.endX - span.startX + 1 : span.endY - span.startY + 1;
    const cx = (span.startX + span.endX) * 0.5 + 0.5;
    const cz = (span.startY + span.endY) * 0.5 + 0.5;
    const deckY = (span.elevation + 0.12) * HEIGHT_SCALE;

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(
        span.axis === 'x' ? len : ROAD_WIDTH,
        0.09,
        span.axis === 'y' ? len : ROAD_WIDTH
      ),
      this.bridgeDeckMat
    );
    deck.position.set(cx, deckY, cz);
    target.add(deck);

    // Side wooden guardrails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(
          span.axis === 'x' ? len : 0.05,
          0.11,
          span.axis === 'y' ? len : 0.05
        ),
        this.bridgeWoodMat
      );
      rail.position.set(
        cx + (span.axis === 'y' ? side * (ROAD_HALF + 0.02) : 0),
        deckY + 0.08,
        cz + (span.axis === 'x' ? side * (ROAD_HALF + 0.02) : 0)
      );
      target.add(rail);
    }

    // Timber piers down into water
    const pierH = Math.max(0.25, deckY + 0.2);
    for (let i = 0; i < len; i++) {
      const px = span.axis === 'x' ? span.startX + i + 0.5 : cx;
      const pz = span.axis === 'y' ? span.startY + i + 0.5 : cz;
      const pier = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, pierH, 0.14),
        this.bridgeWoodMat
      );
      pier.position.set(px, deckY - pierH * 0.5 - 0.03, pz);
      target.add(pier);
    }
  }

  private addCrossingLightPosts(terrain: TerrainGrid, tx: number, ty: number): void {
    const baseY = terrain.getTileMinHeight(tx, ty) * HEIGHT_SCALE;

    const makePost = (px: number, pz: number): THREE.Mesh => {
      const root = new THREE.Group();
      root.position.set(tx + px, baseY, ty + pz);

      const post = new THREE.Mesh(this.postGeo, this.postMat);
      post.position.y = 0.22;
      root.add(post);

      const cross1 = new THREE.Mesh(this.barGeo, this.crossbuckMat);
      cross1.position.set(0, 0.34, 0);
      cross1.rotation.z = 0.65;
      const cross2 = new THREE.Mesh(this.barGeo, this.crossbuckMat);
      cross2.position.set(0, 0.34, 0);
      cross2.rotation.z = -0.65;
      root.add(cross1, cross2);

      const lens = new THREE.Mesh(this.lensGeo, this.lensOffMat);
      lens.position.set(0, 0.43, 0);
      root.add(lens);

      this.lightsGroup.add(root);
      return lens;
    };

    const lensA = makePost(0.16, 0.16);
    const lensB = makePost(0.84, 0.84);
    this.lightVisuals.push({ tx, ty, lensA, lensB });
  }
}
