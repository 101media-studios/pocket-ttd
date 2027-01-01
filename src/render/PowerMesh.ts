import * as THREE from 'three';
import {
  POWER_E,
  POWER_N,
  POWER_S,
  POWER_W,
  type PowerGrid,
  type Substation
} from '../core/power/PowerGrid';
import type { PowerLinePlan } from '../core/power/PowerPlanner';
import {
  TRACK_NE,
  TRACK_NW,
  TRACK_SE,
  TRACK_SW,
  TRACK_X,
  TRACK_Y,
  type RailGrid
} from '../core/rail/RailGrid';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W, type RoadGrid } from '../core/road/RoadGrid';
import { TerrainGrid, WATER_LEVEL } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

const PYLON_HEIGHT = 0.76;
const WIRE_SAG = 0.08;
const SHOULDER_OFFSET = 0.34;

function getPylonBaseY(terrain: TerrainGrid, tx: number, ty: number): number {
  if (terrain.isWaterTile(tx, ty)) {
    return (WATER_LEVEL + 0.35) * HEIGHT_SCALE;
  }
  return terrain.getTileCenterHeight(tx, ty) * HEIGHT_SCALE;
}

/**
 * Tile lane offset for power pylons:
 * - Free tiles / substations / water spans: centered (0, 0)
 * - Tiles carrying rail or road: shifted onto the shoulder (±0.34) away from track/carriageway
 */
function getPylonOffset(
  tx: number,
  ty: number,
  isSubstation: boolean,
  isWater: boolean,
  railGrid?: RailGrid,
  roadGrid?: RoadGrid
): [number, number] {
  if (isSubstation || isWater) return [0, 0];

  const railMask = railGrid?.getBits(tx, ty) ?? 0;
  const roadMask = roadGrid?.getBits(tx, ty) ?? 0;
  if (railMask === 0 && roadMask === 0) return [0, 0];

  const hasNS = (railMask & TRACK_Y) !== 0 || (roadMask & (ROAD_N | ROAD_S)) !== 0;
  const hasEW = (railMask & TRACK_X) !== 0 || (roadMask & (ROAD_E | ROAD_W)) !== 0;

  if (hasNS && !hasEW && (railMask & (TRACK_NW | TRACK_NE | TRACK_SE | TRACK_SW)) === 0) {
    return [SHOULDER_OFFSET, 0];
  }
  if (hasEW && !hasNS && (railMask & (TRACK_NW | TRACK_NE | TRACK_SE | TRACK_SW)) === 0) {
    return [0, -SHOULDER_OFFSET];
  }

  if (roadMask === 0) {
    if (railMask === TRACK_NW) return [SHOULDER_OFFSET, SHOULDER_OFFSET];
    if (railMask === TRACK_NE) return [-SHOULDER_OFFSET, SHOULDER_OFFSET];
    if (railMask === TRACK_SE) return [-SHOULDER_OFFSET, -SHOULDER_OFFSET];
    if (railMask === TRACK_SW) return [SHOULDER_OFFSET, -SHOULDER_OFFSET];
  }

  return [SHOULDER_OFFSET, -SHOULDER_OFFSET];
}

export class PowerMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  private readonly poleGeo = new THREE.CylinderGeometry(0.032, 0.045, PYLON_HEIGHT, 5);
  private readonly crossArmGeo = new THREE.BoxGeometry(0.32, 0.032, 0.038);
  private readonly subBaseGeo = new THREE.BoxGeometry(0.76, 0.1, 0.76);
  private readonly subHouseGeo = new THREE.BoxGeometry(0.46, 0.36, 0.42);
  private readonly subCoilGeo = new THREE.CylinderGeometry(0.05, 0.055, 0.28, 6);
  private readonly lampGeo = new THREE.OctahedronGeometry(0.075, 0);

  private readonly woodMat = new THREE.MeshStandardMaterial({
    color: 0x6b4a2e,
    flatShading: true,
    roughness: 0.9
  });
  private readonly steelMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    flatShading: true,
    roughness: 0.55,
    metalness: 0.35
  });
  private readonly concreteMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    flatShading: true,
    roughness: 0.88
  });
  private readonly coilMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    flatShading: true,
    roughness: 0.5,
    metalness: 0.4
  });
  private readonly liveLampMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  private readonly idleLampMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  private readonly wireMat = new THREE.LineBasicMaterial({
    color: 0x1e293b,
    transparent: true,
    opacity: 0.88
  });

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(
    terrain: TerrainGrid,
    powerGrid: PowerGrid,
    railGrid?: RailGrid,
    roadGrid?: RoadGrid
  ): void {
    this.clearGroup(this.builtGroup);

    const wireCoords: number[] = [];

    for (let ty = 0; ty < powerGrid.height; ty++) {
      for (let tx = 0; tx < powerGrid.width; tx++) {
        const sub = powerGrid.getSubstationAt(tx, ty);
        const bits = powerGrid.getBits(tx, ty);
        if (!sub && bits === 0) continue;

        const isWater = terrain.isWaterTile(tx, ty);
        const baseY = getPylonBaseY(terrain, tx, ty);
        const [ox, oz] = getPylonOffset(tx, ty, Boolean(sub), isWater, railGrid, roadGrid);
        const worldX = tx + 0.5 + ox;
        const worldZ = ty + 0.5 + oz;

        if (sub) {
          this.addSubstationModel(sub, baseY);
        } else if (!isWater) {
          this.addPylonModel(worldX, worldZ, baseY, bits);
        }

        // Add wire segments strictly toward East and South to avoid duplicates
        const topY = baseY + (sub ? 0.54 : PYLON_HEIGHT - 0.04);
        if ((bits & POWER_E) !== 0 && powerGrid.isValid(tx + 1, ty)) {
          const nextSub = powerGrid.hasSubstationAt(tx + 1, ty);
          const nextWater = terrain.isWaterTile(tx + 1, ty);
          const [nox, noz] = getPylonOffset(
            tx + 1,
            ty,
            nextSub,
            nextWater,
            railGrid,
            roadGrid
          );
          const nextTopY =
            getPylonBaseY(terrain, tx + 1, ty) + (nextSub ? 0.54 : PYLON_HEIGHT - 0.04);
          this.pushSaggedWire(
            wireCoords,
            worldX,
            topY,
            worldZ,
            tx + 1.5 + nox,
            nextTopY,
            ty + 0.5 + noz
          );
        }
        if ((bits & POWER_S) !== 0 && powerGrid.isValid(tx, ty + 1)) {
          const nextSub = powerGrid.hasSubstationAt(tx, ty + 1);
          const nextWater = terrain.isWaterTile(tx, ty + 1);
          const [nox, noz] = getPylonOffset(
            tx,
            ty + 1,
            nextSub,
            nextWater,
            railGrid,
            roadGrid
          );
          const nextTopY =
            getPylonBaseY(terrain, tx, ty + 1) + (nextSub ? 0.54 : PYLON_HEIGHT - 0.04);
          this.pushSaggedWire(
            wireCoords,
            worldX,
            topY,
            worldZ,
            tx + 0.5 + nox,
            nextTopY,
            ty + 1.5 + noz
          );
        }
      }
    }

    if (wireCoords.length > 0) {
      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireCoords, 3));
      const lines = new THREE.LineSegments(wireGeo, this.wireMat);
      lines.userData.ownGeo = true;
      this.builtGroup.add(lines);
    }
  }

  public setGhostSubstation(
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    isOk: boolean
  ): void {
    this.clearGhost();
    if (!terrain.isValidTile(tx, ty)) return;
    const y = terrain.getTileMinHeight(tx, ty) * HEIGHT_SCALE;
    const mat = new THREE.MeshBasicMaterial({
      color: isOk ? 0x38bdf8 : 0xef4444,
      transparent: true,
      opacity: 0.58
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 0.76), mat);
    box.position.set(tx + 0.5, y + 0.26, ty + 0.5);
    box.userData.ownGeo = true;
    box.userData.ownMat = true;
    this.ghostGroup.add(box);
  }

  public setGhostLinePlan(
    terrain: TerrainGrid,
    plan: PowerLinePlan | null,
    startTile: { tx: number; ty: number } | null,
    affordable: boolean,
    railGrid?: RailGrid,
    roadGrid?: RoadGrid
  ): void {
    this.clearGhost();
    const isOk = Boolean(plan ? plan.valid && affordable : true);
    const color = isOk ? 0x38bdf8 : 0xef4444;

    if (!plan && startTile && terrain.isValidTile(startTile.tx, startTile.ty)) {
      const y = getPylonBaseY(terrain, startTile.tx, startTile.ty);
      const [ox, oz] = getPylonOffset(
        startTile.tx,
        startTile.ty,
        false,
        terrain.isWaterTile(startTile.tx, startTile.ty),
        railGrid,
        roadGrid
      );
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7 });
      const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.75, 6), mat);
      marker.position.set(startTile.tx + 0.5 + ox, y + 0.38, startTile.ty + 0.5 + oz);
      marker.userData.ownGeo = true;
      marker.userData.ownMat = true;
      this.ghostGroup.add(marker);
      return;
    }

    if (!plan || plan.tiles.length === 0) return;

    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65 });
    const wirePts: number[] = [];

    for (let i = 0; i < plan.tiles.length; i++) {
      const tile = plan.tiles[i];
      const y = getPylonBaseY(terrain, tile.tx, tile.ty);
      const [ox, oz] = getPylonOffset(
        tile.tx,
        tile.ty,
        false,
        tile.isWaterSpan,
        railGrid,
        roadGrid
      );
      const wx = tile.tx + 0.5 + ox;
      const wz = tile.ty + 0.5 + oz;

      if (!tile.isWaterSpan) {
        const pylon = new THREE.Mesh(this.poleGeo, mat);
        pylon.position.set(wx, y + PYLON_HEIGHT * 0.5, wz);
        this.ghostGroup.add(pylon);
      }
      if (i < plan.tiles.length - 1) {
        const next = plan.tiles[i + 1];
        const ny = getPylonBaseY(terrain, next.tx, next.ty);
        const [nox, noz] = getPylonOffset(
          next.tx,
          next.ty,
          false,
          next.isWaterSpan,
          railGrid,
          roadGrid
        );
        wirePts.push(
          wx,
          y + PYLON_HEIGHT - 0.05,
          wz,
          next.tx + 0.5 + nox,
          ny + PYLON_HEIGHT - 0.05,
          next.ty + 0.5 + noz
        );
      }
    }

    if (wirePts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
      const lineMat = new THREE.LineBasicMaterial({ color });
      const lines = new THREE.LineSegments(geo, lineMat);
      lines.userData.ownGeo = true;
      lines.userData.ownMat = true;
      this.ghostGroup.add(lines);
    }
  }

  public clearGhost(): void {
    this.clearGroup(this.ghostGroup);
  }

  private addPylonModel(worldX: number, worldZ: number, baseY: number, bits: number): void {
    const node = new THREE.Group();
    node.position.set(worldX, baseY, worldZ);

    const pole = new THREE.Mesh(this.poleGeo, this.woodMat);
    pole.position.y = PYLON_HEIGHT * 0.5;
    node.add(pole);

    const arm = new THREE.Mesh(this.crossArmGeo, this.steelMat);
    arm.position.y = PYLON_HEIGHT - 0.08;
    const mostlyEW = ((bits & (POWER_E | POWER_W)) !== 0) && ((bits & (POWER_N | POWER_S)) === 0);
    if (mostlyEW) {
      arm.rotation.y = Math.PI * 0.5;
    }
    node.add(arm);

    this.builtGroup.add(node);
  }

  private addSubstationModel(sub: Substation, baseY: number): void {
    const node = new THREE.Group();
    node.position.set(sub.tx + 0.5, baseY, sub.ty + 0.5);

    const slab = new THREE.Mesh(this.subBaseGeo, this.concreteMat);
    slab.position.y = 0.05;
    node.add(slab);

    const house = new THREE.Mesh(this.subHouseGeo, this.steelMat);
    house.position.set(-0.1, 0.28, -0.06);
    node.add(house);

    for (const [cx, cz] of [
      [0.2, -0.14],
      [0.2, 0.16]
    ]) {
      const coil = new THREE.Mesh(this.subCoilGeo, this.coilMat);
      coil.position.set(cx, 0.24, cz);
      node.add(coil);
    }

    const gantry = new THREE.Mesh(this.crossArmGeo, this.steelMat);
    gantry.position.set(0, 0.54, 0);
    node.add(gantry);

    const isLive = sub.suppliedMw > 0;
    const lamp = new THREE.Mesh(
      this.lampGeo,
      isLive ? this.liveLampMat : this.idleLampMat
    );
    lamp.position.set(-0.1, 0.52, -0.06);
    node.add(lamp);

    this.builtGroup.add(node);
  }

  private pushSaggedWire(
    out: number[],
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number
  ): void {
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5 - WIRE_SAG;
    const mz = (z0 + z1) * 0.5;
    out.push(x0, y0, z0, mx, my, mz, mx, my, mz, x1, y1, z1);
  }

  private clearGroup(target: THREE.Group): void {
    while (target.children.length > 0) {
      const child = target.children[0];
      target.remove(child);
      if (child.userData.ownGeo && 'geometry' in child) {
        (child as THREE.Mesh).geometry.dispose();
      }
      if (child.userData.ownMat && 'material' in child) {
        ((child as THREE.Mesh).material as THREE.Material).dispose();
      }
    }
  }
}
