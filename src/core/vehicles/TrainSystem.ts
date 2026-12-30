import type { CargoId } from '../../data/cargos';
import {
  ECONOMY,
  getCargoWeightPerUnit,
  getVehicleRunningCost
} from '../../data/economy';
import { getVehicleDef } from '../../data/vehicles';
import type { IndustrySystem } from '../economy/IndustrySystem';
import type { StationCargoSystem } from '../economy/StationCargoSystem';
import type { TownSystem } from '../economy/TownSystem';
import {
  canEnterDepot,
  canReachStation,
  chooseExitToDepot,
  chooseExitToStation,
  chooseFreeRoamExit,
  edgeToOffset,
  findNearestReachableDepot,
  getExitsFromEdge,
  oppositeEdge,
  sampleTrackElev,
  stepTile,
  type EdgeDir
} from '../rail/Pathfinder';
import {
  RailGrid,
  TRACK_NE,
  TRACK_NW,
  TRACK_SE,
  TRACK_SW
} from '../rail/RailGrid';
import { SIGNAL_STOP_PROGRESS, type SignalGrid } from '../rail/SignalGrid';
import { StationGrid, type Depot } from '../rail/StationGrid';
import type { RoadStopGrid } from '../road/RoadStopGrid';
import { BridgeGrid } from '../world/BridgeGrid';
import { TerrainGrid } from '../world/TerrainGrid';
import type { TunnelGrid } from '../world/TunnelGrid';
import {
  nextOrderAction,
  type CargoLot,
  type OrderAction,
  type TrainOrder
} from './Orders';

export type { EdgeDir };
export type TrainSlope = -1 | 0 | 1;

export interface CarPose {
  x: number;
  elev: number;
  z: number;
  yaw: number;
}

interface TrailSample {
  dist: number;
  x: number;
  elev: number;
  z: number;
  yaw: number;
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  exitEdge: EdgeDir;
  progress: number;
  tunnelId: number | null;
}

export interface TrainWagon {
  uid: number;
  defId: string;
  cargoType: CargoId;
  cargoAmount: number;
  capacity: number;
  lots: CargoLot[];
}

export interface Train {
  id: number;
  name: string;
  locoId: string;
  wagons: TrainWagon[];
  orders: TrainOrder[];
  currentOrderIndex: number;
  homeDepotId: number;
  inDepot: boolean;
  stopped: boolean;
  returnToDepot: boolean;
  targetDepotId: number | null;
  enteringDepotId: number | null;
  /** Non-null while the locomotive is traversing a tunnel portal or underground bore */
  activeTunnelId: number | null;
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  exitEdge: EdgeDir;
  progress: number;
  speed: number;
  maxSpeed: number;
  totalWeightTons: number;
  stalledOnHill: boolean;
  waitingAtSignal: boolean;
  signalWaitElapsed: number;
  crashed: boolean;
  crashTimer: number;
  currentSlope: TrainSlope;
  runningCostMultiplier: number;
  liveAnnualRunningCost: number;
  accruedRunningCost: number;
  incomeThisYear: number;
  incomeLastYear: number;
  runningCostThisYear: number;
  runningCostLastYear: number;
  state: 'in_depot' | 'running' | 'loading' | 'crashed';
  loadingElapsed: number;
  activeLoadAction: OrderAction;
  lastStationId: number | null;
  reverseAfterLoad: boolean;
  totalDist: number;
  trail: TrailSample[];
  cars: CarPose[];
  consistVersion: number;
}

export const MAX_WAGONS_PER_TRAIN = 8;
const CAR_SPACING = 0.78;
const FULL_LOAD_MIN_DWELL_SECONDS = 1.5;
const MAX_SUBSTEP_DT = 0.05;
const CRASH_RADIUS_SQ = 0.42 * 0.42;
const ALL_EDGES: readonly EdgeDir[] = ['N', 'E', 'S', 'W'];

function getDwellSeconds(action: OrderAction): number {
  switch (action) {
    case 'full_load':
      return ECONOMY.stationCargo.fullLoadMaxWaitSeconds;
    case 'unload_only':
    case 'transfer':
      return 1.4;
    case 'normal':
      return 2.0;
  }
}

function allowsStationLoading(action: OrderAction): boolean {
  return action !== 'unload_only' && action !== 'transfer';
}

function resolveActiveTunnelElev(
  tx: number,
  ty: number,
  activeTunnelId: number | null,
  tunnelGrid?: TunnelGrid
): number | null {
  if (activeTunnelId !== null && tunnelGrid) {
    const span = tunnelGrid.getTunnelById(activeTunnelId);
    if (span) return span.elevation;
  }
  const portal = tunnelGrid?.getPortalAt(tx, ty);
  return portal ? portal.tunnel.elevation : null;
}

function evaluatePoseOnTile(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  exitEdge: EdgeDir,
  t: number,
  terrain: TerrainGrid,
  bridgeGrid: BridgeGrid,
  tunnelElevOverride?: number | null
): CarPose {
  const [u0, v0] = edgeToOffset(enterEdge);
  const [u1, v1] = edgeToOffset(exitEdge);

  if (oppositeEdge(enterEdge) === exitEdge) {
    const u = u0 + (u1 - u0) * t;
    const v = v0 + (v1 - v0) * t;
    const elev = sampleTrackElev(
      terrain,
      bridgeGrid,
      tx,
      ty,
      u,
      v,
      tunnelElevOverride
    );
    const yaw = Math.atan2(u1 - u0, v1 - v0);
    return { x: tx + u, elev, z: ty + v, yaw };
  }

  const inv = 1 - t;
  const u = inv * inv * u0 + 2 * inv * t * 0.5 + t * t * u1;
  const v = inv * inv * v0 + 2 * inv * t * 0.5 + t * t * v1;
  const du = 2 * inv * (0.5 - u0) + 2 * t * (u1 - 0.5);
  const dv = 2 * inv * (0.5 - v0) + 2 * t * (v1 - 0.5);
  const elev = sampleTrackElev(
    terrain,
    bridgeGrid,
    tx,
    ty,
    u,
    v,
    tunnelElevOverride
  );
  const yaw = Math.atan2(du, dv);
  return { x: tx + u, elev, z: ty + v, yaw };
}

function getBaseAnnualRunningCost(train: Train): number {
  let total = getVehicleRunningCost(train.locoId);
  for (const w of train.wagons) {
    total += getVehicleRunningCost(w.defId);
  }
  return total;
}

function getConsistMassAndPower(locoId: string, wagons: readonly TrainWagon[]): {
  baseSpeedLimit: number;
  powerHp: number;
  totalWeightTons: number;
  loadRatio: number;
} {
  const loco = getVehicleDef(locoId);
  if (!loco) {
    return { baseSpeedLimit: 2.0, powerHp: 600, totalWeightTons: 60, loadRatio: 0 };
  }

  let baseSpeedLimit = loco.maxSpeed;
  let totalWeightTons = loco.weightTons;
  let totalCargo = 0;
  let totalCapacity = 0;

  for (const w of wagons) {
    const def = getVehicleDef(w.defId);
    if (def) {
      baseSpeedLimit = Math.min(baseSpeedLimit, def.maxSpeed);
      totalWeightTons += def.weightTons;
    }
    totalWeightTons += w.cargoAmount * getCargoWeightPerUnit(w.cargoType);
    totalCargo += w.cargoAmount;
    totalCapacity += w.capacity;
  }

  return {
    baseSpeedLimit,
    powerHp: loco.powerHp ?? 600,
    totalWeightTons,
    loadRatio: totalCapacity > 0 ? totalCargo / totalCapacity : 0
  };
}

function computeConsistMaxSpeed(locoId: string, wagons: readonly TrainWagon[]): number {
  const { baseSpeedLimit, powerHp, totalWeightTons } = getConsistMassAndPower(locoId, wagons);
  const requiredFlatPower = totalWeightTons * ECONOMY.trainOperation.flatPowerPerTon;
  const ratio = Math.min(1, Math.max(0.35, powerHp / Math.max(1, requiredFlatPower)));
  return baseSpeedLimit * ratio;
}

function detectEffectiveGrade(
  train: Train,
  terrain: TerrainGrid,
  bridgeGrid: BridgeGrid,
  tunnelGrid?: TunnelGrid
): number {
  const tunnelElev = resolveActiveTunnelElev(
    train.tx,
    train.ty,
    train.activeTunnelId,
    tunnelGrid
  );

  if (tunnelElev === null) {
    const [u0, v0] = edgeToOffset(train.enterEdge);
    const [u1, v1] = edgeToOffset(train.exitEdge);
    const locoGrade =
      sampleTrackElev(terrain, bridgeGrid, train.tx, train.ty, u1, v1) -
      sampleTrackElev(terrain, bridgeGrid, train.tx, train.ty, u0, v0);

    if (Math.abs(locoGrade) > 0.1) {
      return Math.max(-1, Math.min(1, locoGrade));
    }
  }

  if (train.cars.length > 1) {
    const diff = train.cars[0].elev - train.cars[train.cars.length - 1].elev;
    if (Math.abs(diff) > 0.18) {
      return Math.max(-1, Math.min(1, diff * 0.7));
    }
  }

  return 0;
}

function isSignalBlockingAhead(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  exitEdge: EdgeDir,
  signalGrid: SignalGrid,
  trainId: number
): boolean {
  if (!signalGrid.hasSignalAt(tx, ty)) return false;
  if (!signalGrid.allowsTravel(tx, ty, enterEdge, exitEdge)) return true;
  const blockId = signalGrid.getProtectedBlockForDirection(tx, ty, enterEdge, exitEdge);
  return blockId > 0 && signalGrid.isBlockOccupied(blockId, trainId);
}

function resolveCarBlockAndSide(
  car: CarPose,
  signalGrid: SignalGrid,
  tunnelGrid?: TunnelGrid
): {
  tx: number;
  ty: number;
  blockId: number;
  signalSide: 'A' | 'B' | null;
  tunnelId: number | null;
} {
  const tx = Math.floor(car.x);
  const ty = Math.floor(car.z);
  if (!signalGrid.isValid(tx, ty)) {
    return { tx, ty, blockId: 0, signalSide: null, tunnelId: null };
  }

  const tun = tunnelGrid?.getTunnelAtElevation(tx, ty, car.elev);
  if (tun) {
    const startOuter: EdgeDir = tun.axis === 'x' ? 'W' : 'N';
    const blockId = signalGrid.getBlockAtTileEdge(tun.startX, tun.startY, startOuter);
    return { tx, ty, blockId, signalSide: null, tunnelId: tun.id };
  }

  const sig = signalGrid.getSignalAt(tx, ty);
  if (sig) {
    const u = car.x - tx;
    const v = car.z - ty;
    const [ax, az] = edgeToOffset(sig.edgeA);
    const [bx, bz] = edgeToOffset(sig.edgeB);
    const dA = (u - ax) * (u - ax) + (v - az) * (v - az);
    const dB = (u - bx) * (u - bx) + (v - bz) * (v - bz);
    return dA <= dB
      ? { tx, ty, blockId: sig.blockA, signalSide: 'A', tunnelId: null }
      : { tx, ty, blockId: sig.blockB, signalSide: 'B', tunnelId: null };
  }

  for (let i = 0; i < ALL_EDGES.length; i++) {
    const blockId = signalGrid.getBlockAtTileEdge(tx, ty, ALL_EDGES[i]);
    if (blockId > 0) {
      return { tx, ty, blockId, signalSide: null, tunnelId: null };
    }
  }

  return { tx, ty, blockId: 0, signalSide: null, tunnelId: null };
}

function areCarsOnCollidingTrack(
  carA: CarPose,
  carB: CarPose,
  railGrid: RailGrid,
  signalGrid: SignalGrid,
  tunnelGrid?: TunnelGrid
): boolean {
  const infoA = resolveCarBlockAndSide(carA, signalGrid, tunnelGrid);
  const infoB = resolveCarBlockAndSide(carB, signalGrid, tunnelGrid);

  if (infoA.tunnelId !== infoB.tunnelId) {
    return false;
  }
  if (infoA.tunnelId !== null) {
    return true;
  }

  if (infoA.tx === infoB.tx && infoA.ty === infoB.ty) {
    if (
      infoA.signalSide !== null &&
      infoB.signalSide !== null &&
      infoA.signalSide !== infoB.signalSide
    ) {
      return false;
    }

    const mask = railGrid.getBits(infoA.tx, infoA.ty);
    const uA = carA.x - infoA.tx;
    const vA = carA.z - infoA.ty;
    const uB = carB.x - infoB.tx;
    const vB = carB.z - infoB.ty;

    if (mask === (TRACK_NW | TRACK_SE) && (uA + vA - 1) * (uB + vB - 1) < 0) {
      return false;
    }
    if (mask === (TRACK_NE | TRACK_SW) && (uA - vA) * (uB - vB) < 0) {
      return false;
    }
  }

  return infoA.blockId > 0 && infoA.blockId === infoB.blockId;
}

export class TrainSystem {
  private readonly trains: Train[] = [];
  private nextTrainId = 1;
  private nextWagonUid = 1;
  private nextOrderUid = 1;

  public getAllTrains(): readonly Train[] {
    return this.trains;
  }

  public getTrainById(id: number): Train | undefined {
    return this.trains.find((tr) => tr.id === id);
  }

  public getTrainsInDepot(depotId: number): Train[] {
    return this.trains.filter((tr) => tr.inDepot && tr.homeDepotId === depotId);
  }

  public getActiveTrainsForDepot(depotId: number): Train[] {
    return this.trains.filter((tr) => !tr.inDepot && !tr.crashed && tr.homeDepotId === depotId);
  }

  public isTunnelOccupied(tunnelId: number, tunnelGrid: TunnelGrid): boolean {
    const span = tunnelGrid.getTunnelById(tunnelId);
    if (!span) return false;

    for (const tr of this.trains) {
      if (tr.inDepot) continue;
      if (tr.activeTunnelId === tunnelId) return true;
      for (const car of tr.cars) {
        const tx = Math.floor(car.x);
        const ty = Math.floor(car.z);
        if (tunnelGrid.getTunnelAtElevation(tx, ty, car.elev)?.id === tunnelId) {
          return true;
        }
      }
    }
    return false;
  }

  public consumeMonthlyRunningCosts(): number {
    let total = 0;
    for (const tr of this.trains) {
      const trainCost = Math.round(tr.accruedRunningCost);
      tr.accruedRunningCost = 0;
      if (trainCost > 0) {
        tr.runningCostThisYear += trainCost;
        total += trainCost;
      }
    }
    return total;
  }

  public onNewYear(): void {
    for (const tr of this.trains) {
      tr.incomeLastYear = tr.incomeThisYear;
      tr.runningCostLastYear = tr.runningCostThisYear;
      tr.incomeThisYear = 0;
      tr.runningCostThisYear = 0;
    }
  }

  public findTrainNearWorldPoint(
    wx: number,
    wz: number,
    maxDist = 0.75,
    tunnelGrid?: TunnelGrid
  ): Train | null {
    let best: Train | null = null;
    let bestD2 = maxDist * maxDist;

    for (const tr of this.trains) {
      if (tr.inDepot) continue;
      for (const car of tr.cars) {
        if (tunnelGrid?.isPoseUnderground(car.x, car.z, car.elev)) continue;
        const dx = car.x - wx;
        const dz = car.z - wz;
        const d2 = dx * dx + dz * dz;
        if (d2 <= bestD2) {
          bestD2 = d2;
          best = tr;
        }
      }
    }
    return best;
  }

  public createLocomotiveInDepot(depot: Depot, locoId: string): Train | null {
    const loco = getVehicleDef(locoId);
    if (!loco || loco.role !== 'engine') return null;

    const id = this.nextTrainId++;
    const exitEdge: EdgeDir = depot.dir;
    const enterEdge: EdgeDir = oppositeEdge(depot.dir);

    const train: Train = {
      id,
      name: `#${id}`,
      locoId,
      wagons: [],
      orders: [],
      currentOrderIndex: 0,
      homeDepotId: depot.id,
      inDepot: true,
      stopped: false,
      returnToDepot: false,
      targetDepotId: null,
      enteringDepotId: null,
      activeTunnelId: null,
      tx: depot.tx,
      ty: depot.ty,
      enterEdge,
      exitEdge,
      progress: 0.5,
      speed: 0,
      maxSpeed: loco.maxSpeed,
      totalWeightTons: loco.weightTons,
      stalledOnHill: false,
      waitingAtSignal: false,
      signalWaitElapsed: 0,
      crashed: false,
      crashTimer: 0,
      currentSlope: 0,
      runningCostMultiplier: 0,
      liveAnnualRunningCost: 0,
      accruedRunningCost: 0,
      incomeThisYear: 0,
      incomeLastYear: 0,
      runningCostThisYear: 0,
      runningCostLastYear: 0,
      state: 'in_depot',
      loadingElapsed: 0,
      activeLoadAction: 'normal',
      lastStationId: null,
      reverseAfterLoad: false,
      totalDist: 0,
      trail: [],
      cars: [],
      consistVersion: 1
    };

    this.trains.push(train);
    return train;
  }

  public attachWagon(trainId: number, wagonDefId: string): TrainWagon | null {
    const train = this.getTrainById(trainId);
    const def = getVehicleDef(wagonDefId);
    if (!train || !train.inDepot || !def || def.role !== 'wagon' || !def.cargoType) {
      return null;
    }
    if (train.wagons.length >= MAX_WAGONS_PER_TRAIN) return null;

    const wagon: TrainWagon = {
      uid: this.nextWagonUid++,
      defId: def.id,
      cargoType: def.cargoType,
      cargoAmount: 0,
      capacity: def.capacity ?? 20,
      lots: []
    };
    train.wagons.push(wagon);
    train.maxSpeed = computeConsistMaxSpeed(train.locoId, train.wagons);
    train.totalWeightTons = Math.round(
      getConsistMassAndPower(train.locoId, train.wagons).totalWeightTons
    );
    train.consistVersion++;
    return wagon;
  }

  public removeWagon(trainId: number, wagonUid: number): TrainWagon | null {
    const train = this.getTrainById(trainId);
    if (!train || !train.inDepot) return null;

    const idx = train.wagons.findIndex((w) => w.uid === wagonUid);
    if (idx === -1) return null;

    const [removed] = train.wagons.splice(idx, 1);
    train.maxSpeed = computeConsistMaxSpeed(train.locoId, train.wagons);
    train.totalWeightTons = Math.round(
      getConsistMassAndPower(train.locoId, train.wagons).totalWeightTons
    );
    train.consistVersion++;
    return removed;
  }

  public sellTrainInDepot(trainId: number): Train | null {
    const idx = this.trains.findIndex((tr) => tr.id === trainId && tr.inDepot);
    if (idx === -1) return null;
    const [removed] = this.trains.splice(idx, 1);
    return removed;
  }

  public addOrder(trainId: number, stationId: number): TrainOrder | null {
    const train = this.getTrainById(trainId);
    if (!train || train.crashed) return null;

    const last = train.orders[train.orders.length - 1];
    if (last && last.stationId === stationId) return null;

    const order: TrainOrder = {
      uid: this.nextOrderUid++,
      stationId,
      action: 'normal'
    };
    train.orders.push(order);
    if (train.currentOrderIndex >= train.orders.length) {
      train.currentOrderIndex = 0;
    }
    return order;
  }

  public removeOrder(trainId: number, orderUid: number): boolean {
    const train = this.getTrainById(trainId);
    if (!train || train.crashed) return false;

    const idx = train.orders.findIndex((o) => o.uid === orderUid);
    if (idx === -1) return false;

    train.orders.splice(idx, 1);
    if (train.orders.length === 0 || train.currentOrderIndex >= train.orders.length) {
      train.currentOrderIndex = 0;
    } else if (idx < train.currentOrderIndex) {
      train.currentOrderIndex--;
    }
    return true;
  }

  public cycleOrderAction(trainId: number, orderUid: number): boolean {
    const train = this.getTrainById(trainId);
    if (!train || train.crashed) return false;
    const order = train.orders.find((o) => o.uid === orderUid);
    if (!order) return false;
    order.action = nextOrderAction(order.action);
    return true;
  }

  public skipToNextOrder(trainId: number): boolean {
    const train = this.getTrainById(trainId);
    if (!train || train.crashed || train.orders.length === 0) return false;
    train.currentOrderIndex = (train.currentOrderIndex + 1) % train.orders.length;
    train.lastStationId = null;
    return true;
  }

  public onStationRemoved(stationId: number): void {
    for (const train of this.trains) {
      train.orders = train.orders.filter((o) => o.stationId !== stationId);
      if (train.currentOrderIndex >= train.orders.length) {
        train.currentOrderIndex = 0;
      }
      if (train.lastStationId === stationId) {
        train.lastStationId = null;
      }
      for (const w of train.wagons) {
        for (const lot of w.lots) {
          if (lot.originPoolId === stationId) lot.originPoolId = 0;
          if (lot.boardedPoolId === stationId) lot.boardedPoolId = 0;
        }
      }
    }
  }

  public toggleTrainStopped(trainId: number): boolean {
    const train = this.getTrainById(trainId);
    if (!train || train.inDepot || train.crashed) return false;
    train.stopped = !train.stopped;
    if (train.stopped) {
      train.speed = 0;
      train.currentSlope = 0;
      train.stalledOnHill = false;
    }
    return true;
  }

  public reverseTrainManual(
    trainId: number,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid,
    tunnelGrid?: TunnelGrid
  ): boolean {
    const train = this.getTrainById(trainId);
    if (!train || train.inDepot || train.crashed) return false;
    train.state = 'running';
    train.stalledOnHill = false;
    train.waitingAtSignal = false;
    train.signalWaitElapsed = 0;
    train.loadingElapsed = 0;
    train.reverseAfterLoad = false;
    train.speed = Math.min(train.speed, 0.45);
    this.reverseTrainInPlace(train, terrain, bridgeGrid, tunnelGrid);
    return true;
  }

  public sendTrainToDepot(
    trainId: number,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    signalGrid?: SignalGrid,
    tunnelGrid?: TunnelGrid
  ): 'sent' | 'cancelled' | 'unreachable' | 'in_depot' {
    const train = this.getTrainById(trainId);
    if (!train || train.inDepot || train.crashed) return 'in_depot';

    if (train.returnToDepot) {
      train.returnToDepot = false;
      train.targetDepotId = null;
      train.enteringDepotId = null;
      return 'cancelled';
    }

    const tail = this.getTailSample(train);
    const revTx = tail ? tail.tx : train.tx;
    const revTy = tail ? tail.ty : train.ty;
    const revExit = tail ? tail.enterEdge : train.enterEdge;

    let fwdTx = train.tx;
    let fwdTy = train.ty;
    let fwdExit = train.exitEdge;

    if (train.activeTunnelId !== null && tunnelGrid) {
      const span = tunnelGrid.getTunnelById(train.activeTunnelId);
      if (span) {
        if (train.exitEdge === 'E' || train.exitEdge === 'S') {
          fwdTx = span.endX;
          fwdTy = span.endY;
        } else {
          fwdTx = span.startX;
          fwdTy = span.startY;
        }
      }
    }

    let rSearchTx = revTx;
    let rSearchTy = revTy;
    const rSearchExit = revExit;
    if (tail && tail.tunnelId !== null && tunnelGrid) {
      const span = tunnelGrid.getTunnelById(tail.tunnelId);
      if (span) {
        if (rSearchExit === 'E' || rSearchExit === 'S') {
          rSearchTx = span.endX;
          rSearchTy = span.endY;
        } else {
          rSearchTx = span.startX;
          rSearchTy = span.startY;
        }
      }
    }

    const found = findNearestReachableDepot(
      fwdTx,
      fwdTy,
      fwdExit,
      rSearchTx,
      rSearchTy,
      rSearchExit,
      terrain,
      railGrid,
      bridgeGrid,
      stationGrid,
      signalGrid,
      train.id,
      tunnelGrid
    );

    if (!found) return 'unreachable';

    train.returnToDepot = true;
    train.targetDepotId = found.depotId;
    train.enteringDepotId = null;
    train.stopped = false;

    if (found.reverseImmediately) {
      train.state = 'running';
      train.stalledOnHill = false;
      train.waitingAtSignal = false;
      train.signalWaitElapsed = 0;
      train.loadingElapsed = 0;
      train.reverseAfterLoad = false;
      train.speed = Math.min(train.speed, 0.45);
      this.reverseTrainInPlace(train, terrain, bridgeGrid, tunnelGrid);
    }

    return 'sent';
  }

  public launchFromDepot(
    trainId: number,
    depot: Depot,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): boolean {
    const train = this.getTrainById(trainId);
    if (!train || !train.inDepot || train.crashed) return false;

    const exitEdge: EdgeDir = depot.dir;
    const enterEdge: EdgeDir = oppositeEdge(depot.dir);
    const pose = evaluatePoseOnTile(
      depot.tx,
      depot.ty,
      enterEdge,
      exitEdge,
      0.5,
      terrain,
      bridgeGrid
    );

    train.tx = depot.tx;
    train.ty = depot.ty;
    train.enterEdge = enterEdge;
    train.exitEdge = exitEdge;
    train.progress = 0.5;
    train.activeTunnelId = null;
    train.maxSpeed = computeConsistMaxSpeed(train.locoId, train.wagons);
    train.totalWeightTons = Math.round(
      getConsistMassAndPower(train.locoId, train.wagons).totalWeightTons
    );
    train.speed = Math.min(0.6, train.maxSpeed);
    train.stalledOnHill = false;
    train.waitingAtSignal = false;
    train.signalWaitElapsed = 0;
    train.crashed = false;
    train.crashTimer = 0;
    train.currentSlope = 0;
    train.runningCostMultiplier = ECONOMY.trainOperation.costMultiplierFlat;
    train.liveAnnualRunningCost = Math.round(
      getBaseAnnualRunningCost(train) * train.runningCostMultiplier
    );
    train.inDepot = false;
    train.stopped = false;
    train.returnToDepot = false;
    train.targetDepotId = null;
    train.enteringDepotId = null;
    train.state = 'running';
    train.loadingElapsed = 0;
    train.activeLoadAction = 'normal';
    train.lastStationId = null;
    train.reverseAfterLoad = false;
    train.totalDist = 0;
    train.trail = [
      {
        dist: 0,
        ...pose,
        tx: depot.tx,
        ty: depot.ty,
        enterEdge,
        exitEdge,
        progress: 0.5,
        tunnelId: null
      }
    ];
    train.cars = Array.from({ length: 1 + train.wagons.length }, () => ({ ...pose }));
    train.consistVersion++;
    return true;
  }

  public recallToDepot(trainId: number, depot: Depot): boolean {
    const train = this.getTrainById(trainId);
    if (!train || train.inDepot || train.crashed) return false;

    train.homeDepotId = depot.id;
    train.inDepot = true;
    train.stopped = false;
    train.returnToDepot = false;
    train.targetDepotId = null;
    train.enteringDepotId = null;
    train.activeTunnelId = null;
    train.state = 'in_depot';
    train.speed = 0;
    train.stalledOnHill = false;
    train.waitingAtSignal = false;
    train.signalWaitElapsed = 0;
    train.currentSlope = 0;
    train.runningCostMultiplier = 0;
    train.liveAnnualRunningCost = 0;
    train.loadingElapsed = 0;
    train.tx = depot.tx;
    train.ty = depot.ty;
    train.cars = [];
    train.trail = [];
    train.consistVersion++;
    return true;
  }

  public tick(
    dt: number,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    signalGrid: SignalGrid,
    currentDay: number,
    stationCargo: StationCargoSystem,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    onDeliveryRevenue?: (amount: number, trainId: number) => void,
    onTrainCrash?: (trainA: Train, trainB: Train, tx: number, ty: number) => void,
    tunnelGrid?: TunnelGrid,
    roadStopGrid?: RoadStopGrid
  ): void {
    if (dt <= 0) return;

    const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP_DT));
    const subDt = dt / steps;

    for (let s = 0; s < steps; s++) {
      this.stepSubTick(
        subDt,
        terrain,
        railGrid,
        bridgeGrid,
        stationGrid,
        signalGrid,
        currentDay,
        stationCargo,
        industrySystem,
        townSystem,
        onDeliveryRevenue,
        onTrainCrash,
        tunnelGrid,
        roadStopGrid
      );
    }
  }

  public clear(): void {
    this.trains.length = 0;
    this.nextTrainId = 1;
    this.nextWagonUid = 1;
    this.nextOrderUid = 1;
  }

  private stepSubTick(
    dt: number,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    signalGrid: SignalGrid,
    currentDay: number,
    stationCargo: StationCargoSystem,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    onDeliveryRevenue?: (amount: number, trainId: number) => void,
    onTrainCrash?: (trainA: Train, trainB: Train, tx: number, ty: number) => void,
    tunnelGrid?: TunnelGrid,
    roadStopGrid?: RoadStopGrid
  ): void {
    for (let i = this.trains.length - 1; i >= 0; i--) {
      const tr = this.trains[i];
      if (!tr.crashed) continue;
      tr.crashTimer -= dt;
      if (tr.crashTimer <= 0) {
        this.trains.splice(i, 1);
      }
    }

    signalGrid.updateOccupancy(this.trains, tunnelGrid);

    const op = ECONOMY.trainOperation;
    const simSecondsPerYear = 12 * ECONOMY.secondsPerMonthAt1x;

    for (const train of this.trains) {
      if (train.inDepot || train.state === 'in_depot' || train.crashed) continue;

      const baseAnnualCost = getBaseAnnualRunningCost(train);
      const massInfo = getConsistMassAndPower(train.locoId, train.wagons);
      train.totalWeightTons = Math.round(massInfo.totalWeightTons);

      if (train.stopped) {
        train.speed = 0;
        train.currentSlope = 0;
        train.stalledOnHill = false;
        train.runningCostMultiplier = op.costMultiplierIdle;
        train.liveAnnualRunningCost = Math.round(
          baseAnnualCost * train.runningCostMultiplier
        );
        train.accruedRunningCost += (train.liveAnnualRunningCost / simSecondsPerYear) * dt;
        continue;
      }

      if (train.state === 'loading') {
        train.speed = 0;
        train.currentSlope = 0;
        train.stalledOnHill = false;
        train.waitingAtSignal = false;
        train.signalWaitElapsed = 0;
        train.runningCostMultiplier = op.costMultiplierIdle;
        train.liveAnnualRunningCost = Math.round(
          baseAnnualCost * train.runningCostMultiplier
        );
        train.accruedRunningCost += (train.liveAnnualRunningCost / simSecondsPerYear) * dt;

        train.loadingElapsed += dt;
        const curSt = stationGrid.getStationAt(train.tx, train.ty);

        let isFull = true;
        if (curSt && allowsStationLoading(train.activeLoadAction)) {
          const loadRes = stationCargo.loadTrainAtStation(
            train,
            curSt,
            true,
            currentDay,
            stationGrid,
            roadStopGrid
          );
          isFull = loadRes.isFull;
        }

        const done =
          train.activeLoadAction === 'full_load'
            ? (isFull && train.loadingElapsed >= FULL_LOAD_MIN_DWELL_SECONDS) ||
              train.loadingElapsed >= ECONOMY.stationCargo.fullLoadMaxWaitSeconds
            : train.loadingElapsed >= getDwellSeconds(train.activeLoadAction);

        if (done) {
          train.state = 'running';
          train.loadingElapsed = 0;
          train.maxSpeed = computeConsistMaxSpeed(train.locoId, train.wagons);
          train.speed = Math.min(0.45, train.maxSpeed);

          let shouldReverse = train.reverseAfterLoad;
          train.reverseAfterLoad = false;

          if (!shouldReverse && !train.returnToDepot && train.orders.length > 0) {
            const nextTarget = train.orders[train.currentOrderIndex]?.stationId;
            if (nextTarget !== undefined && nextTarget !== curSt?.id) {
              const fwdOk = canReachStation(
                train.tx,
                train.ty,
                train.exitEdge,
                nextTarget,
                terrain,
                railGrid,
                bridgeGrid,
                stationGrid,
                signalGrid,
                train.id,
                tunnelGrid
              );
              if (!fwdOk) {
                const tail = this.getTailSample(train);
                const revOk = canReachStation(
                  tail ? tail.tx : train.tx,
                  tail ? tail.ty : train.ty,
                  tail ? tail.enterEdge : train.enterEdge,
                  nextTarget,
                  terrain,
                  railGrid,
                  bridgeGrid,
                  stationGrid,
                  signalGrid,
                  train.id,
                  tunnelGrid
                );
                if (revOk) shouldReverse = true;
              }
            }
          }

          if (shouldReverse) {
            this.reverseTrainInPlace(train, terrain, bridgeGrid, tunnelGrid);
          }
        }
        continue;
      }

      const isUnderground =
        train.activeTunnelId !== null && !tunnelGrid?.hasPortalAt(train.tx, train.ty);

      if (!isUnderground && train.waitingAtSignal) {
        const canProceed =
          !signalGrid.hasSignalAt(train.tx, train.ty) ||
          signalGrid.tryPassSignal(
            train.tx,
            train.ty,
            train.enterEdge,
            train.exitEdge,
            train.id
          );

        if (!canProceed) {
          train.speed = 0;
          train.currentSlope = 0;
          train.stalledOnHill = false;
          train.signalWaitElapsed += dt;
          train.runningCostMultiplier = ECONOMY.signals.waitCostMultiplier;
          train.liveAnnualRunningCost = Math.round(
            baseAnnualCost * train.runningCostMultiplier
          );
          train.accruedRunningCost +=
            (train.liveAnnualRunningCost / simSecondsPerYear) * dt;
          this.updateCarPoses(train, terrain, bridgeGrid, tunnelGrid);
          continue;
        }

        train.waitingAtSignal = false;
        train.signalWaitElapsed = 0;
        if (train.progress <= SIGNAL_STOP_PROGRESS) {
          const nudge = SIGNAL_STOP_PROGRESS + 0.002 - train.progress;
          train.progress += nudge;
          train.totalDist += nudge;
        }
        train.speed = Math.min(0.32, train.maxSpeed);
      }

      const grade = detectEffectiveGrade(train, terrain, bridgeGrid, tunnelGrid);
      const slope: TrainSlope = grade > 0.1 ? 1 : grade < -0.1 ? -1 : 0;
      train.currentSlope = slope;

      const { baseSpeedLimit, powerHp, totalWeightTons, loadRatio } = massInfo;
      train.maxSpeed = computeConsistMaxSpeed(train.locoId, train.wagons);

      let targetSpeed = train.maxSpeed;
      let accel =
        op.accelRate * Math.min(1, Math.max(0.35, powerHp / (totalWeightTons * 3.5)));
      let costMult: number;
      train.stalledOnHill = false;

      if (slope === 1) {
        const requiredUphillHp =
          totalWeightTons * op.uphillPowerPerTon * Math.abs(grade);
        const pullRatio = powerHp / Math.max(1, requiredUphillHp);

        if (pullRatio < op.uphillStallRatio) {
          train.stalledOnHill = true;
          targetSpeed = 0;
          costMult = op.costMultiplierStalled;
        } else {
          const norm = Math.min(1, (pullRatio - op.uphillStallRatio) / 0.85);
          const uphillRatio =
            op.minUphillSpeedRatio + norm * (0.85 - op.minUphillSpeedRatio);
          targetSpeed = baseSpeedLimit * uphillRatio;
          accel *= 0.6;
          costMult = op.costMultiplierUphill + loadRatio * op.cargoUphillCostBonus;
        }
      } else if (slope === -1) {
        targetSpeed = baseSpeedLimit * op.downhillSpeedBonus;
        accel = op.accelRate * 1.45;
        costMult = op.costMultiplierDownhill;
      } else {
        costMult = op.costMultiplierFlat + loadRatio * op.cargoFlatCostBonus;
      }

      if (
        !isUnderground &&
        train.progress < SIGNAL_STOP_PROGRESS &&
        isSignalBlockingAhead(
          train.tx,
          train.ty,
          train.enterEdge,
          train.exitEdge,
          signalGrid,
          train.id
        )
      ) {
        const rem = Math.max(0, SIGNAL_STOP_PROGRESS - train.progress);
        const brakeLimit = Math.max(0.18, Math.sqrt(2 * op.decelRate * rem));
        targetSpeed = Math.min(targetSpeed, brakeLimit);
      } else {
        const [aheadTx, aheadTy] = stepTile(train.tx, train.ty, train.exitEdge);
        const aheadwillBeSurface =
          train.activeTunnelId === null ||
          Boolean(
            tunnelGrid?.hasPortalAt(train.tx, train.ty) &&
              tunnelGrid.getPortalAt(train.tx, train.ty)?.outerEdge === train.exitEdge
          );

        if (aheadwillBeSurface && signalGrid.hasSignalAt(aheadTx, aheadTy)) {
          const aheadEnter = oppositeEdge(train.exitEdge);
          const aheadExits = getExitsFromEdge(
            aheadTx,
            aheadTy,
            aheadEnter,
            railGrid,
            bridgeGrid,
            stationGrid,
            tunnelGrid
          );
          if (
            aheadExits.length === 1 &&
            isSignalBlockingAhead(
              aheadTx,
              aheadTy,
              aheadEnter,
              aheadExits[0],
              signalGrid,
              train.id
            )
          ) {
            const rem = 1 - train.progress + SIGNAL_STOP_PROGRESS;
            const brakeLimit = Math.max(0.24, Math.sqrt(2 * op.decelRate * rem));
            targetSpeed = Math.min(targetSpeed, brakeLimit);
          }
        }
      }

      if (train.speed < targetSpeed) {
        train.speed = Math.min(targetSpeed, train.speed + accel * dt);
      } else if (train.speed > targetSpeed) {
        train.speed = Math.max(targetSpeed, train.speed - op.decelRate * dt);
      }

      train.runningCostMultiplier = Number(costMult.toFixed(2));
      train.liveAnnualRunningCost = Math.round(baseAnnualCost * costMult);
      train.accruedRunningCost += (train.liveAnnualRunningCost / simSecondsPerYear) * dt;

      if (train.speed <= 0.001) {
        continue;
      }

      const prevProgress = train.progress;
      const stepDist = train.speed * dt;
      train.progress += stepDist;
      train.totalDist += stepDist;

      if (
        !isUnderground &&
        signalGrid.hasSignalAt(train.tx, train.ty) &&
        prevProgress <= SIGNAL_STOP_PROGRESS &&
        train.progress >= SIGNAL_STOP_PROGRESS
      ) {
        if (
          !signalGrid.tryPassSignal(
            train.tx,
            train.ty,
            train.enterEdge,
            train.exitEdge,
            train.id
          )
        ) {
          const overshoot = train.progress - SIGNAL_STOP_PROGRESS;
          train.progress = SIGNAL_STOP_PROGRESS;
          train.totalDist -= overshoot;
          train.speed = 0;
          train.waitingAtSignal = true;
          train.signalWaitElapsed = 0;
          this.updateCarPoses(train, terrain, bridgeGrid, tunnelGrid);
          continue;
        }
        if (train.progress <= SIGNAL_STOP_PROGRESS) {
          const nudge = SIGNAL_STOP_PROGRESS + 0.002 - train.progress;
          train.progress += nudge;
          train.totalDist += nudge;
        }
      }

      if (!isUnderground && train.enteringDepotId !== null && train.progress >= 0.5) {
        const dep = stationGrid.getDepotById(train.enteringDepotId);
        if (dep) {
          this.recallToDepot(train.id, dep);
          continue;
        }
        train.enteringDepotId = null;
      }

      const activeOrder =
        !train.returnToDepot && train.orders.length > 0
          ? train.orders[train.currentOrderIndex]
          : null;

      const curStation = isUnderground
        ? undefined
        : stationGrid.getStationAt(train.tx, train.ty);
      const shouldStopHere =
        !train.returnToDepot &&
        curStation !== undefined &&
        curStation.id !== train.lastStationId &&
        (activeOrder === null || activeOrder.stationId === curStation.id);

      if (shouldStopHere && curStation && train.progress >= 0.5) {
        const [aheadTx, aheadTy] = stepTile(train.tx, train.ty, train.exitEdge);
        const aheadEnter = oppositeEdge(train.exitEdge);
        const aheadExits = getExitsFromEdge(
          aheadTx,
          aheadTy,
          aheadEnter,
          railGrid,
          bridgeGrid,
          stationGrid,
          tunnelGrid
        );
        const nextStation =
          aheadExits.length > 0 ? stationGrid.getStationAt(aheadTx, aheadTy) : undefined;
        const isLastPlatformTile = !nextStation || nextStation.id !== curStation.id;

        if (isLastPlatformTile) {
          const overshoot = train.progress - 0.5;
          train.progress = 0.5;
          train.totalDist -= overshoot;
          train.lastStationId = curStation.id;
          train.state = 'loading';
          train.speed = 0;
          train.stalledOnHill = false;
          train.loadingElapsed = 0;
          train.activeLoadAction = activeOrder?.action ?? 'normal';
          train.reverseAfterLoad = aheadExits.length === 0;

          const delivery = stationCargo.unloadTrainAtStation(
            train,
            curStation,
            train.activeLoadAction,
            stationGrid,
            roadStopGrid,
            industrySystem,
            townSystem,
            currentDay
          );
          if (delivery.revenue > 0) {
            train.incomeThisYear += delivery.revenue;
            onDeliveryRevenue?.(delivery.revenue, train.id);
          }

          if (allowsStationLoading(train.activeLoadAction)) {
            stationCargo.loadTrainAtStation(
              train,
              curStation,
              true,
              currentDay,
              stationGrid,
              roadStopGrid
            );
          }

          if (activeOrder && train.orders.length > 0) {
            train.currentOrderIndex = (train.currentOrderIndex + 1) % train.orders.length;
          }
        }
      }

      if (train.state === 'running') {
        while (train.progress >= 1) {
          train.progress -= 1;

          const [nextTx, nextTy] = stepTile(train.tx, train.ty, train.exitEdge);
          const nextEnter = oppositeEdge(train.exitEdge);

          if (train.activeTunnelId !== null && tunnelGrid) {
            const activeSpan = tunnelGrid.getTunnelById(train.activeTunnelId);
            const curPortal = tunnelGrid.getPortalAt(train.tx, train.ty);
            const leavingTunnel =
              !activeSpan ||
              (curPortal?.tunnel.id === train.activeTunnelId &&
                train.exitEdge === curPortal.outerEdge);

            if (!leavingTunnel) {
              const straightExit = oppositeEdge(nextEnter);
              train.tx = nextTx;
              train.ty = nextTy;
              train.enterEdge = nextEnter;
              train.exitEdge = straightExit;
              continue;
            }
            train.activeTunnelId = null;
          }

          const enteringPortal = tunnelGrid?.getPortalAt(nextTx, nextTy);
          if (enteringPortal && nextEnter === enteringPortal.outerEdge) {
            train.activeTunnelId = enteringPortal.tunnel.id;
            train.tx = nextTx;
            train.ty = nextTy;
            train.enterEdge = nextEnter;
            train.exitEdge = enteringPortal.innerEdge;
            continue;
          }

          if (train.returnToDepot && canEnterDepot(nextTx, nextTy, nextEnter, stationGrid)) {
            const dep = stationGrid.getDepotAt(nextTx, nextTy)!;
            if (train.targetDepotId === null || dep.id === train.targetDepotId) {
              train.tx = nextTx;
              train.ty = nextTy;
              train.enterEdge = nextEnter;
              train.exitEdge = oppositeEdge(nextEnter);
              train.enteringDepotId = dep.id;
              if (train.progress >= 0.5) {
                this.recallToDepot(train.id, dep);
              }
              break;
            }
          }

          const exits = getExitsFromEdge(
            nextTx,
            nextTy,
            nextEnter,
            railGrid,
            bridgeGrid,
            stationGrid,
            tunnelGrid
          );

          if (exits.length === 0) {
            train.progress = 0.5;
            train.speed = Math.min(train.speed, 0.45);
            this.reverseTrainInPlace(train, terrain, bridgeGrid, tunnelGrid);
            break;
          }

          let chosenExit: EdgeDir;
          if (train.returnToDepot && train.targetDepotId !== null) {
            chosenExit = chooseExitToDepot(
              nextTx,
              nextTy,
              nextEnter,
              exits,
              train.targetDepotId,
              terrain,
              railGrid,
              bridgeGrid,
              stationGrid,
              signalGrid,
              train.id,
              tunnelGrid
            );
          } else if (train.orders.length > 0) {
            const targetStationId = train.orders[train.currentOrderIndex].stationId;
            chosenExit = chooseExitToStation(
              nextTx,
              nextTy,
              nextEnter,
              exits,
              targetStationId,
              terrain,
              railGrid,
              bridgeGrid,
              stationGrid,
              signalGrid,
              train.id,
              tunnelGrid
            );
          } else {
            chosenExit = chooseFreeRoamExit(
              nextTx,
              nextTy,
              nextEnter,
              exits,
              railGrid,
              bridgeGrid,
              stationGrid,
              signalGrid,
              train.id,
              tunnelGrid
            );
          }

          const prevStation = stationGrid.getStationAt(train.tx, train.ty);
          const nextStation = stationGrid.getStationAt(nextTx, nextTy);
          if (prevStation && (!nextStation || nextStation.id !== prevStation.id)) {
            const singleStopOrder =
              train.orders.length === 1 && train.orders[0].stationId === prevStation.id;
            if (
              singleStopOrder ||
              (train.orders.length === 0 && stationGrid.getAllStations().length <= 1)
            ) {
              train.lastStationId = null;
            }
          }

          train.tx = nextTx;
          train.ty = nextTy;
          train.enterEdge = nextEnter;
          train.exitEdge = chosenExit;

          if (
            signalGrid.hasSignalAt(train.tx, train.ty) &&
            train.progress >= SIGNAL_STOP_PROGRESS
          ) {
            if (
              !signalGrid.tryPassSignal(
                train.tx,
                train.ty,
                train.enterEdge,
                train.exitEdge,
                train.id
              )
            ) {
              const overshoot = train.progress - SIGNAL_STOP_PROGRESS;
              train.progress = SIGNAL_STOP_PROGRESS;
              train.totalDist -= overshoot;
              train.speed = 0;
              train.waitingAtSignal = true;
              train.signalWaitElapsed = 0;
              break;
            }
          }
        }
      }

      if (!train.inDepot) {
        this.updateCarPoses(train, terrain, bridgeGrid, tunnelGrid);
      }
    }

    this.detectAndTriggerCollisions(railGrid, signalGrid, onTrainCrash, tunnelGrid);
  }

  private detectAndTriggerCollisions(
    railGrid: RailGrid,
    signalGrid: SignalGrid,
    onTrainCrash?: (trainA: Train, trainB: Train, tx: number, ty: number) => void,
    tunnelGrid?: TunnelGrid
  ): void {
    const count = this.trains.length;
    if (count < 2) return;

    for (let i = 0; i < count; i++) {
      const trA = this.trains[i];
      if (trA.inDepot || trA.cars.length === 0) continue;

      for (let j = i + 1; j < count; j++) {
        const trB = this.trains[j];
        if (trB.inDepot || trB.cars.length === 0) continue;
        if (trA.crashed && trB.crashed) continue;
        if (!trA.crashed && !trB.crashed && trA.speed <= 0.005 && trB.speed <= 0.005) {
          continue;
        }

        let hitCarA: CarPose | null = null;
        let hitCarB: CarPose | null = null;

        for (let a = 0; a < trA.cars.length && !hitCarA; a++) {
          const carA = trA.cars[a];
          for (let b = 0; b < trB.cars.length; b++) {
            const carB = trB.cars[b];
            const dx = carA.x - carB.x;
            const dz = carA.z - carB.z;
            if (dx * dx + dz * dz >= CRASH_RADIUS_SQ) continue;
            if (Math.abs(carA.elev - carB.elev) > 0.65) continue;
            if (!areCarsOnCollidingTrack(carA, carB, railGrid, signalGrid, tunnelGrid)) {
              continue;
            }

            hitCarA = carA;
            hitCarB = carB;
            break;
          }
        }

        if (hitCarA && hitCarB) {
          const newlyCrashed = !trA.crashed || !trB.crashed;
          this.crashTrain(trA);
          this.crashTrain(trB);
          if (newlyCrashed) {
            const crashTx = Math.floor(0.5 * (hitCarA.x + hitCarB.x));
            const crashTy = Math.floor(0.5 * (hitCarA.z + hitCarB.z));
            onTrainCrash?.(trA, trB, crashTx, crashTy);
          }
        }
      }
    }
  }

  private crashTrain(train: Train): void {
    const alreadyCrashed = train.crashed;
    train.crashed = true;
    train.crashTimer = ECONOMY.signals.crashClearSeconds;
    train.state = 'crashed';
    train.speed = 0;
    train.stopped = false;
    train.returnToDepot = false;
    train.targetDepotId = null;
    train.enteringDepotId = null;
    train.waitingAtSignal = false;
    train.signalWaitElapsed = 0;
    train.stalledOnHill = false;
    train.currentSlope = 0;
    train.runningCostMultiplier = 0;
    train.liveAnnualRunningCost = 0;

    for (const w of train.wagons) {
      w.cargoAmount = 0;
      w.lots = [];
    }

    if (!alreadyCrashed) {
      for (let idx = 0; idx < train.cars.length; idx++) {
        const c = train.cars[idx];
        const side = idx % 2 === 0 ? 1 : -1;
        const perpX = Math.cos(c.yaw);
        const perpZ = -Math.sin(c.yaw);
        c.x += perpX * side * 0.13;
        c.z += perpZ * side * 0.13;
        c.yaw += side * 0.44;
      }
      train.consistVersion++;
    }
  }

  private getTailSample(train: Train): TrailSample | null {
    if (train.trail.length === 0) return null;
    const targetDist = train.totalDist - train.wagons.length * CAR_SPACING;
    if (targetDist <= train.trail[0].dist) return train.trail[0];
    for (let i = train.trail.length - 1; i >= 1; i--) {
      if (targetDist >= train.trail[i - 1].dist) {
        return train.trail[i - 1];
      }
    }
    return train.trail[0];
  }

  private reverseTrainInPlace(
    train: Train,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid,
    tunnelGrid?: TunnelGrid
  ): void {
    if (train.cars.length > 1 && train.trail.length > 0) {
      const tailSample = this.getTailSample(train) ?? train.trail[0];

      train.tx = tailSample.tx;
      train.ty = tailSample.ty;
      train.enterEdge = tailSample.exitEdge;
      train.exitEdge = tailSample.enterEdge;
      train.progress = Math.max(0.08, Math.min(0.92, 1 - tailSample.progress));
      train.activeTunnelId =
        tailSample.tunnelId ??
        tunnelGrid?.getPortalAt(train.tx, train.ty)?.tunnel.id ??
        null;

      const reversedCars = [...train.cars]
        .reverse()
        .map((c) => ({ ...c, yaw: c.yaw + Math.PI }));

      const baseDist = train.totalDist;
      const newTrail: TrailSample[] = [];
      for (let i = reversedCars.length - 1; i >= 0; i--) {
        const c = reversedCars[i];
        const carTx = Math.floor(c.x);
        const carTy = Math.floor(c.z);
        const carTun = tunnelGrid?.getTunnelAtElevation(carTx, carTy, c.elev);
        newTrail.push({
          dist: baseDist - i * CAR_SPACING,
          x: c.x,
          elev: c.elev,
          z: c.z,
          yaw: c.yaw,
          tx: i === 0 ? train.tx : carTx,
          ty: i === 0 ? train.ty : carTy,
          enterEdge: train.enterEdge,
          exitEdge: train.exitEdge,
          progress: train.progress,
          tunnelId: carTun ? carTun.id : null
        });
      }
      train.trail = newTrail;
      train.cars = reversedCars;
      return;
    }

    const oldEnter = train.enterEdge;
    train.enterEdge = train.exitEdge;
    train.exitEdge = oldEnter;
    train.progress = 1 - train.progress;

    const tunnelElev = resolveActiveTunnelElev(
      train.tx,
      train.ty,
      train.activeTunnelId,
      tunnelGrid
    );
    const pose = evaluatePoseOnTile(
      train.tx,
      train.ty,
      train.enterEdge,
      train.exitEdge,
      train.progress,
      terrain,
      bridgeGrid,
      tunnelElev
    );
    train.trail = [
      {
        dist: train.totalDist,
        ...pose,
        tx: train.tx,
        ty: train.ty,
        enterEdge: train.enterEdge,
        exitEdge: train.exitEdge,
        progress: train.progress,
        tunnelId: train.activeTunnelId
      }
    ];
    train.cars = [pose];
  }

  private updateCarPoses(
    train: Train,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid,
    tunnelGrid?: TunnelGrid
  ): void {
    const tunnelElev = resolveActiveTunnelElev(
      train.tx,
      train.ty,
      train.activeTunnelId,
      tunnelGrid
    );
    const headPose = evaluatePoseOnTile(
      train.tx,
      train.ty,
      train.enterEdge,
      train.exitEdge,
      train.progress,
      terrain,
      bridgeGrid,
      tunnelElev
    );

    const sample: TrailSample = {
      dist: train.totalDist,
      ...headPose,
      tx: train.tx,
      ty: train.ty,
      enterEdge: train.enterEdge,
      exitEdge: train.exitEdge,
      progress: train.progress,
      tunnelId: train.activeTunnelId
    };

    const lastSample = train.trail[train.trail.length - 1];
    if (!lastSample || train.totalDist > lastSample.dist) {
      train.trail.push(sample);
    } else {
      train.trail[train.trail.length - 1] = sample;
    }

    const maxTrailLen = (train.wagons.length + 2) * CAR_SPACING;
    while (train.trail.length > 2 && train.totalDist - train.trail[0].dist > maxTrailLen) {
      train.trail.shift();
    }

    if (train.cars.length !== 1 + train.wagons.length) {
      train.cars = Array.from({ length: 1 + train.wagons.length }, () => ({ ...headPose }));
    }

    train.cars[0] = headPose;
    for (let i = 1; i <= train.wagons.length; i++) {
      const targetDist = train.totalDist - i * CAR_SPACING;
      train.cars[i] = this.sampleTrail(train.trail, targetDist);
    }
  }

  private sampleTrail(trail: TrailSample[], targetDist: number): CarPose {
    if (trail.length === 0) return { x: 0, elev: 0, z: 0, yaw: 0 };
    if (targetDist <= trail[0].dist) {
      const s = trail[0];
      return { x: s.x, elev: s.elev, z: s.z, yaw: s.yaw };
    }
    for (let i = trail.length - 1; i >= 1; i--) {
      const b = trail[i];
      const a = trail[i - 1];
      if (targetDist >= a.dist) {
        const span = Math.max(0.0001, b.dist - a.dist);
        const f = Math.max(0, Math.min(1, (targetDist - a.dist) / span));
        return {
          x: a.x + (b.x - a.x) * f,
          elev: a.elev + (b.elev - a.elev) * f,
          z: a.z + (b.z - a.z) * f,
          yaw: b.yaw
        };
      }
    }
    const last = trail[trail.length - 1];
    return { x: last.x, elev: last.elev, z: last.z, yaw: last.yaw };
  }
}
