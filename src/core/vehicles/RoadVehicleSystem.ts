import type { CargoId } from '../../data/cargos';
import { ECONOMY, getVehicleRunningCost } from '../../data/economy';
import type { IndustrySystem } from '../economy/IndustrySystem';
import type { StationCargoSystem } from '../economy/StationCargoSystem';
import type { TownSystem } from '../economy/TownSystem';
import {
  edgeToOffset,
  oppositeEdge,
  sampleTrackElev,
  stepTile,
  type EdgeDir
} from '../rail/Pathfinder';
import type { StationGrid } from '../rail/StationGrid';
import type { RoadDepot, RoadDepotGrid } from '../road/RoadDepotGrid';
import type { RoadGrid } from '../road/RoadGrid';
import { findBestRoadExit, getRoadTileExits } from '../road/RoadPathfinder';
import type { RoadStopGrid } from '../road/RoadStopGrid';
import type { BridgeGrid } from '../world/BridgeGrid';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TunnelGrid } from '../world/TunnelGrid';
import { nextOrderAction, type CargoLot, type OrderAction } from './Orders';
import type { Train } from './TrainSystem';

export type RoadVehicleKind = 'bus' | 'timber_truck' | 'coal_truck' | 'goods_truck';
export type RoadOrderAction = OrderAction;

export interface RoadOrder {
  /** Positive = Station ID, negative = -RoadStop ID */
  stopRefId: number;
  action: OrderAction;
}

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
  cargoType: CargoId;
  capacity: number;
  cargoAmount: number;
  lots: CargoLot[];
  homeDepotId: number;
  inDepot: boolean;
  stopped: boolean;
  headingToDepot: boolean;
  waitingAtCrossing: boolean;
  crashed: boolean;
  crashTimer: number;
  activeTunnelId: number | null;
  servicingStopRefId: number | null;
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
  orders: RoadOrder[];
  currentOrderIndex: number;
  loadingTimer: number;
  accruedRunningCost: number;
  incomeThisYear: number;
  incomeLastYear: number;
  runningCostThisYear: number;
  runningCostLastYear: number;
  totalCargoDelivered: number;
}

const LANE_RIGHT_OFFSET = 0.12;
const CROSSING_STOP_PROGRESS = 0.86;
const TRAIN_HIT_RADIUS_SQ = 0.44 * 0.44;
const STOP_SERVICE_SECONDS = 1.6;
const FULL_LOAD_POLL_SECONDS = 0.8;

function allowsStopLoading(action: OrderAction): boolean {
  return action !== 'unload_only' && action !== 'transfer';
}

function isTileAdjacentToStation(
  tx: number,
  ty: number,
  stationId: number,
  terrain: TerrainGrid,
  stationGrid: StationGrid
): boolean {
  return (
    (terrain.isValidTile(tx - 1, ty) &&
      stationGrid.getStationAt(tx - 1, ty)?.id === stationId) ||
    (terrain.isValidTile(tx + 1, ty) &&
      stationGrid.getStationAt(tx + 1, ty)?.id === stationId) ||
    (terrain.isValidTile(tx, ty - 1) &&
      stationGrid.getStationAt(tx, ty - 1)?.id === stationId) ||
    (terrain.isValidTile(tx, ty + 1) &&
      stationGrid.getStationAt(tx, ty + 1)?.id === stationId)
  );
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

  if (enterEdge === exitEdge) {
    const inDx = 0.5 - u0;
    const inDz = 0.5 - v0;
    const inLen = Math.hypot(inDx, inDz) || 1;
    if (t <= 0.5) {
      const s = t * 2;
      u = u0 + inDx * s;
      v = v0 + inDz * s;
      fx = inDx / inLen;
      fz = inDz / inLen;
    } else {
      const s = (t - 0.5) * 2;
      u = 0.5 - inDx * s;
      v = 0.5 - inDz * s;
      fx = -inDx / inLen;
      fz = -inDz / inLen;
    }
  } else if (oppositeEdge(enterEdge) === exitEdge) {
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

  public findVehicleNearWorldPoint(
    wx: number,
    wz: number,
    radius = 0.65,
    tunnelGrid?: TunnelGrid
  ): RoadVehicle | undefined {
    const rSq = radius * radius;
    let best: RoadVehicle | undefined;
    let bestDist = rSq;
    for (const v of this.vehicles) {
      if (v.inDepot || v.crashed) continue;
      if (tunnelGrid?.isPoseUnderground(v.x, v.z, v.elev, 'road')) continue;
      const dx = v.x - wx;
      const dz = v.z - wz;
      const d = dx * dx + dz * dz;
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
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
      cargoType: spec.cargoType,
      capacity: spec.capacity,
      cargoAmount: 0,
      lots: [],
      homeDepotId: depot.id,
      inDepot: true,
      stopped: false,
      headingToDepot: false,
      waitingAtCrossing: false,
      crashed: false,
      crashTimer: 0,
      activeTunnelId: null,
      servicingStopRefId: null,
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
      orders: [],
      currentOrderIndex: 0,
      loadingTimer: 0,
      accruedRunningCost: 0,
      incomeThisYear: 0,
      incomeLastYear: 0,
      runningCostThisYear: 0,
      runningCostLastYear: 0,
      totalCargoDelivered: 0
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
    v.servicingStopRefId = null;
    v.inDepot = false;
    v.stopped = false;
    v.headingToDepot = false;
    v.waitingAtCrossing = false;
    v.loadingTimer = 0;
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
    v.headingToDepot = false;
    v.waitingAtCrossing = false;
    v.loadingTimer = 0;
    v.activeTunnelId = null;
    v.servicingStopRefId = null;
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

  public toggleStopped(vehicleId: number): void {
    const v = this.getVehicleById(vehicleId);
    if (!v || v.inDepot || v.crashed) return;
    v.stopped = !v.stopped;
    if (v.stopped) v.speed = 0;
  }

  public reverseManual(vehicleId: number): void {
    const v = this.getVehicleById(vehicleId);
    if (!v || v.inDepot || v.crashed) return;
    const oldEnter = v.enterEdge;
    v.enterEdge = v.exitEdge;
    v.exitEdge = oldEnter;
    v.progress = Math.max(0.05, Math.min(0.95, 1 - v.progress));
    v.loadingTimer = 0;
    v.servicingStopRefId = null;
  }

  public sendToDepot(vehicleId: number): void {
    const v = this.getVehicleById(vehicleId);
    if (!v || v.inDepot || v.crashed) return;
    v.headingToDepot = !v.headingToDepot;
    if (v.headingToDepot) {
      v.loadingTimer = 0;
      v.servicingStopRefId = null;
    }
  }

  public addOrder(vehicleId: number, stopRefId: number): void {
    const v = this.getVehicleById(vehicleId);
    if (!v) return;
    v.orders.push({ stopRefId, action: 'normal' });
  }

  public removeOrder(vehicleId: number, orderIdx: number): void {
    const v = this.getVehicleById(vehicleId);
    if (!v || orderIdx < 0 || orderIdx >= v.orders.length) return;
    v.orders.splice(orderIdx, 1);
    if (v.currentOrderIndex >= v.orders.length) {
      v.currentOrderIndex = 0;
    }
    v.servicingStopRefId = null;
    v.loadingTimer = 0;
  }

  public cycleOrderAction(vehicleId: number, orderIdx: number): void {
    const v = this.getVehicleById(vehicleId);
    const ord = v?.orders[orderIdx];
    if (!ord) return;
    ord.action = nextOrderAction(ord.action);
  }

  public onStopRemoved(stopRefId: number): void {
    for (const v of this.vehicles) {
      v.orders = v.orders.filter((o) => o.stopRefId !== stopRefId);
      if (v.currentOrderIndex >= v.orders.length) {
        v.currentOrderIndex = 0;
      }
      if (v.servicingStopRefId === stopRefId) {
        v.servicingStopRefId = null;
        v.loadingTimer = 0;
      }
    }
  }

  public onNewYear(): void {
    for (const v of this.vehicles) {
      v.incomeLastYear = v.incomeThisYear;
      v.runningCostLastYear = v.runningCostThisYear;
      v.incomeThisYear = 0;
      v.runningCostThisYear = 0;
    }
  }

  public consumeMonthlyRunningCosts(): number {
    let total = 0;
    for (const v of this.vehicles) {
      const c = Math.round(v.accruedRunningCost);
      v.accruedRunningCost = 0;
      v.runningCostThisYear += c;
      total += c;
    }
    return total;
  }

  private resolveTargetMatcher(
    v: RoadVehicle,
    terrain: TerrainGrid,
    stopGrid?: RoadStopGrid,
    roadDepotGrid?: RoadDepotGrid,
    stationGrid?: StationGrid
  ): ((tx: number, ty: number) => boolean) | null {
    if (v.headingToDepot && roadDepotGrid) {
      const dep =
        roadDepotGrid.getDepotById(v.homeDepotId) ?? roadDepotGrid.getAllDepots()[0];
      if (dep) {
        const tx = dep.tx;
        const ty = dep.ty;
        return (x, y) => x === tx && y === ty;
      }
    }

    const activeOrder = v.orders[v.currentOrderIndex];
    if (!activeOrder) return null;

    if (activeOrder.stopRefId < 0 && stopGrid) {
      const stop = stopGrid.getStopById(-activeOrder.stopRefId);
      if (stop) {
        const tx = stop.tx;
        const ty = stop.ty;
        return (x, y) => x === tx && y === ty;
      }
    } else if (activeOrder.stopRefId > 0 && stationGrid) {
      const st = stationGrid.getStationById(activeOrder.stopRefId);
      if (st) {
        const targetId = st.id;
        return (x, y) => isTileAdjacentToStation(x, y, targetId, terrain, stationGrid);
      }
    }
    return null;
  }

  public tick(
    dt: number,
    terrain: TerrainGrid,
    roadGrid: RoadGrid,
    bridgeGrid: BridgeGrid,
    tunnelGrid: TunnelGrid,
    trains: readonly Train[],
    onRoadCrash?: (vehicle: RoadVehicle, train: Train) => void,
    stopGrid?: RoadStopGrid,
    currentDay = 0,
    onDelivery?: (revenue: number) => void,
    roadDepotGrid?: RoadDepotGrid,
    stationGrid?: StationGrid,
    stationCargo?: StationCargoSystem,
    industrySystem?: IndustrySystem,
    townSystem?: TownSystem
  ): void {
    if (dt <= 0) return;

    const simSecondsPerYear = 12 * ECONOMY.secondsPerMonthAt1x;

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (!v.crashed) continue;
      v.crashTimer -= dt;
      if (v.crashTimer <= 0) {
        this.vehicles.splice(i, 1);
      }
    }

    for (const v of this.vehicles) {
      if (v.inDepot || v.crashed) continue;

      const annualCost = getVehicleRunningCost(v.specId);
      v.accruedRunningCost += (annualCost / simSecondsPerYear) * dt;

      if (v.stopped) {
        v.speed = 0;
        continue;
      }

      if (v.loadingTimer > 0) {
        v.loadingTimer = Math.max(0, v.loadingTimer - dt);
        v.speed = 0;

        if (v.loadingTimer <= 0 && v.servicingStopRefId !== null) {
          const activeOrder = v.orders[v.currentOrderIndex];
          const action: OrderAction =
            activeOrder?.stopRefId === v.servicingStopRefId
              ? activeOrder.action
              : 'normal';

          let isFull = v.cargoAmount >= v.capacity;
          if (stationCargo && stationGrid && stopGrid && allowsStopLoading(action)) {
            const loadRes = stationCargo.loadRoadVehicleAtStop(
              v,
              v.servicingStopRefId,
              stationGrid,
              stopGrid,
              true,
              currentDay
            );
            isFull = loadRes.isFull;
          }

          if (action === 'full_load' && !isFull && !v.headingToDepot) {
            v.loadingTimer = FULL_LOAD_POLL_SECONDS;
            continue;
          }

          v.servicingStopRefId = null;
          if (v.orders.length > 0) {
            v.currentOrderIndex = (v.currentOrderIndex + 1) % v.orders.length;
          }
        } else {
          continue;
        }
      }

      const isUnderground =
        v.activeTunnelId !== null && !tunnelGrid.hasPortalAt(v.tx, v.ty, 'road');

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
        v.progress += v.speed * dt;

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

        if (v.headingToDepot && roadDepotGrid) {
          const dep = roadDepotGrid.getDepotAt(nextTx, nextTy);
          if (dep && nextEnter === dep.dir) {
            this.recallToDepot(v.id, dep);
            break;
          }
        }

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

        const enteringPortal = tunnelGrid.getPortalAt(nextTx, nextTy, 'road');
        if (enteringPortal && nextEnter === enteringPortal.outerEdge) {
          v.activeTunnelId = enteringPortal.tunnel.id;
          v.tx = nextTx;
          v.ty = nextTy;
          v.enterEdge = nextEnter;
          v.exitEdge = enteringPortal.innerEdge;
          continue;
        }

        const targetStop = stopGrid?.getStopAt(nextTx, nextTy);
        const enteringFreightBay =
          targetStop !== undefined &&
          targetStop.kind === 'freight_bay' &&
          nextEnter === targetStop.dir;

        const exits = enteringFreightBay
          ? [nextEnter]
          : getRoadTileExits(
              nextTx,
              nextTy,
              nextEnter,
              roadGrid,
              bridgeGrid,
              tunnelGrid
            );

        if (exits.length === 0) {
          const oldEnter = v.enterEdge;
          v.enterEdge = v.exitEdge;
          v.exitEdge = oldEnter;
          v.progress = 0.25;
          v.speed = Math.min(v.speed, 0.5);
          break;
        }

        let chosen: EdgeDir;
        if (exits.length === 1) {
          chosen = exits[0];
        } else {
          const isGoal = this.resolveTargetMatcher(
            v,
            terrain,
            stopGrid,
            roadDepotGrid,
            stationGrid
          );
          const bfsChoice = isGoal
            ? findBestRoadExit(
                nextTx,
                nextTy,
                exits,
                isGoal,
                terrain,
                roadGrid,
                bridgeGrid,
                tunnelGrid
              )
            : null;
          if (bfsChoice) {
            chosen = bfsChoice;
          } else {
            const straight = oppositeEdge(nextEnter);
            chosen = exits.includes(straight)
              ? straight
              : exits[(v.id + nextTx + nextTy) % exits.length];
          }
        }

        v.tx = nextTx;
        v.ty = nextTy;
        v.enterEdge = nextEnter;
        v.exitEdge = chosen;

        if (!v.headingToDepot) {
          const activeOrder = v.orders[v.currentOrderIndex];
          const stop = stopGrid?.getStopAt(v.tx, v.ty);
          const stopRefId = stop ? -stop.id : null;

          const matchedRoadStop =
            stopRefId !== null &&
            (v.orders.length === 0 || activeOrder?.stopRefId === stopRefId);

          const matchedRailStation =
            !matchedRoadStop &&
            activeOrder !== undefined &&
            activeOrder.stopRefId > 0 &&
            stationGrid !== undefined &&
            isTileAdjacentToStation(
              v.tx,
              v.ty,
              activeOrder.stopRefId,
              terrain,
              stationGrid
            );

          const targetRefId =
            matchedRoadStop && stopRefId !== null
              ? stopRefId
              : matchedRailStation && activeOrder
                ? activeOrder.stopRefId
                : null;

          if (targetRefId !== null) {
            const action: OrderAction = activeOrder?.action ?? 'normal';
            this.beginStopService(
              v,
              targetRefId,
              action,
              currentDay,
              stationGrid,
              stopGrid,
              stationCargo,
              industrySystem,
              townSystem,
              onDelivery
            );
            v.servicingStopRefId = targetRefId;
            v.loadingTimer = STOP_SERVICE_SECONDS;
            v.progress = 0.5;
            v.speed = 0;
            break;
          }
        }
      }

      if (v.inDepot) continue;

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
            v.servicingStopRefId = null;
            v.cargoAmount = 0;
            v.lots = [];
            v.yaw += 0.65;
            onRoadCrash?.(v, tr);
            break;
          }
        }
      }
    }
  }

  private beginStopService(
    v: RoadVehicle,
    stopRefId: number,
    action: OrderAction,
    currentDay: number,
    stationGrid?: StationGrid,
    stopGrid?: RoadStopGrid,
    stationCargo?: StationCargoSystem,
    industrySystem?: IndustrySystem,
    townSystem?: TownSystem,
    onDelivery?: (revenue: number) => void
  ): void {
    if (stationCargo && stationGrid && stopGrid && industrySystem && townSystem) {
      const unloadRes = stationCargo.unloadRoadVehicleAtStop(
        v,
        stopRefId,
        action,
        stationGrid,
        stopGrid,
        industrySystem,
        townSystem,
        currentDay
      );
      if (unloadRes.revenue > 0) {
        v.incomeThisYear += unloadRes.revenue;
        onDelivery?.(unloadRes.revenue);
      }
      if (unloadRes.deliveredUnits > 0 || unloadRes.transferredUnits > 0) {
        v.totalCargoDelivered += unloadRes.deliveredUnits + unloadRes.transferredUnits;
      }

      stationCargo.loadRoadVehicleAtStop(
        v,
        stopRefId,
        stationGrid,
        stopGrid,
        allowsStopLoading(action),
        currentDay
      );
    }
  }

  public clear(): void {
    this.vehicles.length = 0;
    this.nextId = 1;
  }
}
