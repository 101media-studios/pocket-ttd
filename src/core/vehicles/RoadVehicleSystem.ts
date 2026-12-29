import type { CargoId } from '../../data/cargos';
import { ECONOMY, getVehicleRunningCost } from '../../data/economy';
import {
  edgeToOffset,
  oppositeEdge,
  sampleTrackElev,
  stepTile,
  type EdgeDir
} from '../rail/Pathfinder';
import type { RoadDepot } from '../road/RoadDepotGrid';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W, type RoadGrid } from '../road/RoadGrid';
import type { BridgeGrid } from '../world/BridgeGrid';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TunnelGrid } from '../world/TunnelGrid';
import type { Train } from './TrainSystem';

export type RoadVehicleKind = 'bus' | 'timber_truck' | 'coal_truck' | 'goods_truck';

export interface RoadVehicleSpec {
  id: string;
  kind: RoadVehicleKind;
  nameKey: string;
  cargoType: CargoId;
  capacity: number;
  maxSpeed: number;
  color: number;
  introYear: number;
}

export const ROAD_VEHICLE_CATALOG: readonly RoadVehicleSpec[] = [
  {
    id: 'road_bus_1930',
    kind: 'bus',
    nameKey: 'vehicles.bus1930',
    cargoType: 'passengers',
    capacity: 18,
    maxSpeed: 1.85,
    color: 0x2563eb,
    introYear: 1930
  },
  {
    id: 'road_timber_1930',
    kind: 'timber_truck',
    nameKey: 'vehicles.timberTruck1930',
    cargoType: 'timber',
    capacity: 14,
    maxSpeed: 1.55,
    color: 0x92400e,
    introYear: 1930
  },
  {
    id: 'road_coal_1930',
    kind: 'coal_truck',
    nameKey: 'vehicles.coalTruck1930',
    cargoType: 'coal',
    capacity: 15,
    maxSpeed: 1.5,
    color: 0x374151,
    introYear: 1930
  },
  {
    id: 'road_goods_1930',
    kind: 'goods_truck',
    nameKey: 'vehicles.goodsTruck1930',
    cargoType: 'goods',
    capacity: 16,
    maxSpeed: 1.65,
    color: 0xb91c1c,
    introYear: 1930
  }
];

export function getRoadVehicleSpec(id: string): RoadVehicleSpec | undefined {
  return ROAD_VEHICLE_CATALOG.find((v) => v.id === id);
}

export interface RoadVehicle {
  id: number;
  name: string;
  specId: string;
  kind: RoadVehicleKind;
  homeDepotId: number;
  inDepot: boolean;
  stopped: boolean;
  waitingAtCrossing: boolean;
  crashed: boolean;
  crashTimer: number;
  activeTunnelId: number | null;
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  exitEdge: EdgeDir;
  progress: number;
  speed: number;
  maxSpeed: number;
  x: number;
  elev: number;
  z: number;
  yaw: number;
  accruedRunningCost: number;
}

const ALL_DIRS: readonly EdgeDir[] = ['N', 'E', 'S', 'W'];
const LANE_RIGHT_OFFSET = 0.12;
const CROSSING_STOP_PROGRESS = 0.86;
const TRAIN_HIT_RADIUS_SQ = 0.44 * 0.44;

function dirToRoadBit(dir: EdgeDir): number {
  switch (dir) {
    case 'N':
      return ROAD_N;
    case 'E':
      return ROAD_E;
    case 'S':
      return ROAD_S;
    case 'W':
      return ROAD_W;
  }
}

function getRoadExits(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  roadGrid: RoadGrid,
  bridgeGrid: BridgeGrid,
  tunnelGrid: TunnelGrid
): EdgeDir[] {
  const portal = tunnelGrid.getPortalAt(tx, ty, 'road');
  if (portal) {
    if (enterEdge === portal.outerEdge) return [portal.innerEdge];
    if (enterEdge === portal.innerEdge) return [portal.outerEdge];
    return [];
  }

  const bridge = bridgeGrid.getSpanAt(tx, ty);
  if (bridge && bridge.mode === 'road') {
    if (bridge.axis === 'x') {
      if (enterEdge === 'W') return ['E'];
      if (enterEdge === 'E') return ['W'];
    } else {
      if (enterEdge === 'N') return ['S'];
      if (enterEdge === 'S') return ['N'];
    }
    return [];
  }

  const mask = roadGrid.getBits(tx, ty);
  if (mask === 0) return [];

  const exits: EdgeDir[] = [];
  for (const dir of ALL_DIRS) {
    if (dir === enterEdge) continue;
    if ((mask & dirToRoadBit(dir)) !== 0) {
      exits.push(dir);
    }
  }
  return exits;
}

function evaluateRoadPose(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  exitEdge: EdgeDir,
  t: number,
  terrain: TerrainGrid,
  bridgeGrid: BridgeGrid,
  tunnelElev: number | null
): { x: number; elev: number; z: number; yaw: number } {
  const [u0, v0] = edgeToOffset(enterEdge);
  const [u1, v1] = edgeToOffset(exitEdge);

  let u: number;
  let v: number;
  let fx: number;
  let fz: number;

  if (oppositeEdge(enterEdge) === exitEdge) {
    u = u0 + (u1 - u0) * t;
    v = v0 + (v1 - v0) * t;
    const dx = u1 - u0;
    const dz = v1 - v0;
    const len = Math.hypot(dx, dz) || 1;
    fx = dx / len;
    fz = dz / len;
  } else {
    const inv = 1 - t;
    u = inv * inv * u0 + 2 * inv * t * 0.5 + t * t * u1;
    v = inv * inv * v0 + 2 * inv * t * 0.5 + t * t * v1;
    const du = 2 * inv * (0.5 - u0) + 2 * t * (u1 - 0.5);
    const dv = 2 * inv * (0.5 - v0) + 2 * t * (v1 - 0.5);
    const len = Math.hypot(du, dv) || 1;
    fx = du / len;
    fz = dv / len;
  }

  // Right-hand driving lane offset
  const rx = -fz;
  const rz = fx;
  const lu = Math.max(0.05, Math.min(0.95, u + rx * LANE_RIGHT_OFFSET));
  const lv = Math.max(0.05, Math.min(0.95, v + rz * LANE_RIGHT_OFFSET));

  const elev = sampleTrackElev(terrain, bridgeGrid, tx, ty, lu, lv, tunnelElev);
  const yaw = Math.atan2(fx, fz);
  return { x: tx + lu, elev, z: ty + lv, yaw };
}

export class RoadVehicleSystem {
  private readonly vehicles: RoadVehicle[] = [];
  private nextId = 1;

  public getAllVehicles(): readonly RoadVehicle[] {
    return this.vehicles;
  }

  public getVehicleById(id: number): RoadVehicle | undefined {
    return this.vehicles.find((v) => v.id === id);
  }

  public getVehiclesInDepot(depotId: number): RoadVehicle[] {
    return this.vehicles.filter((v) => v.inDepot && v.homeDepotId === depotId);
  }

  public getActiveVehiclesForDepot(depotId: number): RoadVehicle[] {
    return this.vehicles.filter(
      (v) => !v.inDepot && !v.crashed && v.homeDepotId === depotId
    );
  }

  public buyVehicleInDepot(depot: RoadDepot, specId: string): RoadVehicle | null {
    const spec = getRoadVehicleSpec(specId);
    if (!spec) return null;

    const id = this.nextId++;
    const vehicle: RoadVehicle = {
      id,
      name: `#${id}`,
      specId: spec.id,
      kind: spec.kind,
      homeDepotId: depot.id,
      inDepot: true,
      stopped: false,
      waitingAtCrossing: false,
      crashed: false,
      crashTimer: 0,
      activeTunnelId: null,
      tx: depot.tx,
      ty: depot.ty,
      enterEdge: oppositeEdge(depot.dir),
      exitEdge: depot.dir,
      progress: 0.5,
      speed: 0,
      maxSpeed: spec.maxSpeed,
      x: depot.tx + 0.5,
      elev: depot.elevation,
      z: depot.ty + 0.5,
      yaw: 0,
      accruedRunningCost: 0
    };
    this.vehicles.push(vehicle);
    return vehicle;
  }

  public launchFromDepot(
    vehicleId: number,
    depot: RoadDepot,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): boolean {
    const v = this.getVehicleById(vehicleId);
    if (!v || !v.inDepot || v.crashed) return false;

    v.tx = depot.tx;
    v.ty = depot.ty;
    v.enterEdge = oppositeEdge(depot.dir);
    v.exitEdge = depot.dir;
    v.progress = 0.5;
    v.activeTunnelId = null;
    v.inDepot = false;
    v.stopped = false;
    v.waitingAtCrossing = false;
    v.speed = v.maxSpeed * 0.5;

    const pose = evaluateRoadPose(
      v.tx,
      v.ty,
      v.enterEdge,
      v.exitEdge,
      v.progress,
      terrain,
      bridgeGrid,
      null
    );
    v.x = pose.x;
    v.elev = pose.elev;
    v.z = pose.z;
    v.yaw = pose.yaw;
    return true;
  }

  public recallToDepot(vehicleId: number, depot: RoadDepot): boolean {
    const v = this.getVehicleById(vehicleId);
    if (!v || v.inDepot || v.crashed) return false;
    v.homeDepotId = depot.id;
    v.inDepot = true;
    v.stopped = false;
    v.waitingAtCrossing = false;
    v.activeTunnelId = null;
    v.speed = 0;
    v.tx = depot.tx;
    v.ty = depot.ty;
    return true;
  }

  public sellVehicleInDepot(vehicleId: number): RoadVehicle | null {
    const idx = this.vehicles.findIndex((v) => v.id === vehicleId && v.inDepot);
    if (idx === -1) return null;
    const [removed] = this.vehicles.splice(idx, 1);
    return removed;
  }

  public consumeMonthlyRunningCosts(): number {
    let total = 0;
    for (const v of this.vehicles) {
      const c = Math.round(v.accruedRunningCost);
      v.accruedRunningCost = 0;
      total += c;
    }
    return total;
  }

  public tick(
    dt: number,
    terrain: TerrainGrid,
    roadGrid: RoadGrid,
    bridgeGrid: BridgeGrid,
    tunnelGrid: TunnelGrid,
    trains: readonly Train[],
    onRoadCrash?: (vehicle: RoadVehicle, train: Train) => void
  ): void {
    if (dt <= 0) return;

    const simSecondsPerYear = 12 * ECONOMY.secondsPerMonthAt1x;

    // 1. Tick down wreckage timers and remove cleared wrecks
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (!v.crashed) continue;
      v.crashTimer -= dt;
      if (v.crashTimer <= 0) {
        this.vehicles.splice(i, 1);
      }
    }

    // 2. Move active road vehicles
    for (const v of this.vehicles) {
      if (v.inDepot || v.crashed) continue;

      const annualCost = getVehicleRunningCost(v.specId);
      v.accruedRunningCost += (annualCost / simSecondsPerYear) * dt;

      if (v.stopped) {
        v.speed = 0;
        continue;
      }

      const isUnderground =
        v.activeTunnelId !== null && !tunnelGrid.hasPortalAt(v.tx, v.ty, 'road');

      // Check if the next tile is a protected level crossing with active red warning lights
      const [aheadTx, aheadTy] = stepTile(v.tx, v.ty, v.exitEdge);
      const crossingRedAhead =
        !isUnderground && Boolean(roadGrid.getCrossingLight(aheadTx, aheadTy)?.activeRed);

      if (crossingRedAhead && v.progress >= CROSSING_STOP_PROGRESS) {
        v.progress = CROSSING_STOP_PROGRESS;
        v.speed = 0;
        v.waitingAtCrossing = true;
      } else {
        v.waitingAtCrossing = false;
        const targetSpeed = crossingRedAhead ? v.maxSpeed * 0.45 : v.maxSpeed;
        v.speed = Math.min(targetSpeed, v.speed + 2.2 * dt);

        const stepDist = v.speed * dt;
        v.progress += stepDist;

        if (crossingRedAhead && v.progress >= CROSSING_STOP_PROGRESS) {
          v.progress = CROSSING_STOP_PROGRESS;
          v.speed = 0;
          v.waitingAtCrossing = true;
        }
      }

      while (v.progress >= 1) {
        v.progress -= 1;

        const [nextTx, nextTy] = stepTile(v.tx, v.ty, v.exitEdge);
        const nextEnter = oppositeEdge(v.exitEdge);

        // Underground tunnel traversal
        if (v.activeTunnelId !== null) {
          const activeSpan = tunnelGrid.getTunnelById(v.activeTunnelId);
          const curPortal = tunnelGrid.getPortalAt(v.tx, v.ty, 'road');
          const leavingTunnel =
            !activeSpan ||
            (curPortal?.tunnel.id === v.activeTunnelId &&
              v.exitEdge === curPortal.outerEdge);

          if (!leavingTunnel) {
            v.tx = nextTx;
            v.ty = nextTy;
            v.enterEdge = nextEnter;
            v.exitEdge = oppositeEdge(nextEnter);
            continue;
          }
          v.activeTunnelId = null;
        }

        // Entering a road tunnel portal
        const enteringPortal = tunnelGrid.getPortalAt(nextTx, nextTy, 'road');
        if (enteringPortal && nextEnter === enteringPortal.outerEdge) {
          v.activeTunnelId = enteringPortal.tunnel.id;
          v.tx = nextTx;
          v.ty = nextTy;
          v.enterEdge = nextEnter;
          v.exitEdge = enteringPortal.innerEdge;
          continue;
        }

        const exits = getRoadExits(
          nextTx,
          nextTy,
          nextEnter,
          roadGrid,
          bridgeGrid,
          tunnelGrid
        );

        if (exits.length === 0) {
          // Dead end: U-turn cleanly at the end of the road
          const oldEnter = v.enterEdge;
          v.enterEdge = v.exitEdge;
          v.exitEdge = oldEnter;
          v.progress = 0.25;
          v.speed = Math.min(v.speed, 0.5);
          break;
        }

        // Prefer going straight, otherwise pick a valid 90-degree turn
        const straight = oppositeEdge(nextEnter);
        const chosen = exits.includes(straight)
          ? straight
          : exits[(v.id + nextTx + nextTy) % exits.length];

        v.tx = nextTx;
        v.ty = nextTy;
        v.enterEdge = nextEnter;
        v.exitEdge = chosen;
      }

      const tunnelElev =
        v.activeTunnelId !== null
          ? tunnelGrid.getTunnelById(v.activeTunnelId)?.elevation ?? null
          : null;
      const pose = evaluateRoadPose(
        v.tx,
        v.ty,
        v.enterEdge,
        v.exitEdge,
        v.progress,
        terrain,
        bridgeGrid,
        tunnelElev
      );
      v.x = pose.x;
      v.elev = pose.elev;
      v.z = pose.z;
      v.yaw = pose.yaw;

      // 3. Check collision with any surface train (train keeps going, road vehicle is destroyed!)
      if (v.activeTunnelId === null) {
        for (const tr of trains) {
          if (tr.inDepot || tr.cars.length === 0) continue;
          let hit = false;
          for (const car of tr.cars) {
            if (tunnelGrid.isPoseUnderground(car.x, car.z, car.elev)) continue;
            const dx = car.x - v.x;
            const dz = car.z - v.z;
            if (
              dx * dx + dz * dz < TRAIN_HIT_RADIUS_SQ &&
              Math.abs(car.elev - v.elev) < 0.65
            ) {
              hit = true;
              break;
            }
          }
          if (hit) {
            v.crashed = true;
            v.crashTimer = ECONOMY.signals.crashClearSeconds;
            v.speed = 0;
            v.waitingAtCrossing = false;
            v.yaw += 0.65;
            onRoadCrash?.(v, tr);
            break;
          }
        }
      }
    }
  }

  public clear(): void {
    this.vehicles.length = 0;
    this.nextId = 1;
  }
}
