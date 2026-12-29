import type { CargoId } from '../../data/cargos';
import { getVehicleDef } from '../../data/vehicles';
import {
  RailGrid,
  TRACK_NE,
  TRACK_NW,
  TRACK_SE,
  TRACK_SW,
  TRACK_X,
  TRACK_Y
} from '../rail/RailGrid';
import { StationGrid, type Depot } from '../rail/StationGrid';
import { BridgeGrid } from '../world/BridgeGrid';
import { TerrainGrid } from '../world/TerrainGrid';

export type EdgeDir = 'N' | 'E' | 'S' | 'W';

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
}

export interface TrainWagon {
  uid: number;
  defId: string;
  cargoType: CargoId;
  cargoAmount: number;
  capacity: number;
}

export interface Train {
  id: number;
  name: string;
  locoId: string;
  wagons: TrainWagon[];
  homeDepotId: number;
  inDepot: boolean;
  returnToDepot: boolean;
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  exitEdge: EdgeDir;
  progress: number;
  speed: number;
  maxSpeed: number;
  state: 'in_depot' | 'running' | 'loading';
  waitTimer: number;
  lastStationId: number | null;
  /** True when the train must reverse right after finishing its station stop */
  reverseAfterLoad: boolean;
  totalDist: number;
  trail: TrailSample[];
  cars: CarPose[];
  consistVersion: number;
}

export const MAX_WAGONS_PER_TRAIN = 8;
const CAR_SPACING = 0.78;
const STATION_WAIT_SECONDS = 2.0;

function oppositeEdge(dir: EdgeDir): EdgeDir {
  switch (dir) {
    case 'N':
      return 'S';
    case 'S':
      return 'N';
    case 'E':
      return 'W';
    case 'W':
      return 'E';
  }
}

function edgeToOffset(dir: EdgeDir): [number, number] {
  switch (dir) {
    case 'N':
      return [0.5, 0];
    case 'S':
      return [0.5, 1];
    case 'E':
      return [1, 0.5];
    case 'W':
      return [0, 0.5];
  }
}

function stepTile(tx: number, ty: number, exitEdge: EdgeDir): [number, number] {
  switch (exitEdge) {
    case 'N':
      return [tx, ty - 1];
    case 'S':
      return [tx, ty + 1];
    case 'E':
      return [tx + 1, ty];
    case 'W':
      return [tx - 1, ty];
  }
}

function getExitsFromEdge(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid
): EdgeDir[] {
  const exits: EdgeDir[] = [];
  const bridge = bridgeGrid.getSpanAt(tx, ty);

  if (bridge && bridge.mode === 'rail') {
    if (bridge.axis === 'x') {
      if (enterEdge === 'W') exits.push('E');
      if (enterEdge === 'E') exits.push('W');
    } else {
      if (enterEdge === 'N') exits.push('S');
      if (enterEdge === 'S') exits.push('N');
    }
  }

  const mask = railGrid.getBits(tx, ty);
  const addIf = (bit: number, a: EdgeDir, b: EdgeDir): void => {
    if ((mask & bit) === 0) return;
    if (enterEdge === a && !exits.includes(b)) exits.push(b);
    if (enterEdge === b && !exits.includes(a)) exits.push(a);
  };

  addIf(TRACK_X, 'W', 'E');
  addIf(TRACK_Y, 'N', 'S');
  addIf(TRACK_NW, 'N', 'W');
  addIf(TRACK_NE, 'N', 'E');
  addIf(TRACK_SE, 'S', 'E');
  addIf(TRACK_SW, 'S', 'W');

  return exits;
}

function sampleElev(
  terrain: TerrainGrid,
  bridgeGrid: BridgeGrid,
  tx: number,
  ty: number,
  u: number,
  v: number
): number {
  const bridge = bridgeGrid.getSpanAt(tx, ty);
  if (bridge) {
    return bridge.elevation + 0.12;
  }
  const cu = Math.max(0, Math.min(1, u));
  const cv = Math.max(0, Math.min(1, v));
  const { nw, ne, se, sw } = terrain.getTileCorners(tx, ty);
  const top = nw * (1 - cu) + ne * cu;
  const bottom = sw * (1 - cu) + se * cu;
  return top * (1 - cv) + bottom * cv;
}

function evaluatePoseOnTile(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  exitEdge: EdgeDir,
  t: number,
  terrain: TerrainGrid,
  bridgeGrid: BridgeGrid
): CarPose {
  const [u0, v0] = edgeToOffset(enterEdge);
  const [u1, v1] = edgeToOffset(exitEdge);

  if (oppositeEdge(enterEdge) === exitEdge) {
    const u = u0 + (u1 - u0) * t;
    const v = v0 + (v1 - v0) * t;
    const elev = sampleElev(terrain, bridgeGrid, tx, ty, u, v);
    const yaw = Math.atan2(u1 - u0, v1 - v0);
    return { x: tx + u, elev, z: ty + v, yaw };
  }

  const inv = 1 - t;
  const u = inv * inv * u0 + 2 * inv * t * 0.5 + t * t * u1;
  const v = inv * inv * v0 + 2 * inv * t * 0.5 + t * t * v1;
  const du = 2 * inv * (0.5 - u0) + 2 * t * (u1 - 0.5);
  const dv = 2 * inv * (0.5 - v0) + 2 * t * (v1 - 0.5);
  const elev = sampleElev(terrain, bridgeGrid, tx, ty, u, v);
  const yaw = Math.atan2(du, dv);
  return { x: tx + u, elev, z: ty + v, yaw };
}

function computeConsistMaxSpeed(locoId: string, wagons: readonly TrainWagon[]): number {
  const loco = getVehicleDef(locoId);
  if (!loco) return 2.0;

  let limit = loco.maxSpeed;
  let totalWeight = loco.weightTons;

  for (const w of wagons) {
    const def = getVehicleDef(w.defId);
    if (def) {
      limit = Math.min(limit, def.maxSpeed);
      totalWeight += def.weightTons;
    }
  }

  const power = loco.powerHp ?? 600;
  const ratioFactor = Math.min(1, Math.max(0.45, power / (totalWeight * 8)));
  return limit * ratioFactor;
}

export class TrainSystem {
  private readonly trains: Train[] = [];
  private nextTrainId = 1;
  private nextWagonUid = 1;

  public getAllTrains(): readonly Train[] {
    return this.trains;
  }

  public getTrainById(id: number): Train | undefined {
    return this.trains.find((t) => t.id === id);
  }

  public getTrainsInDepot(depotId: number): Train[] {
    return this.trains.filter((t) => t.inDepot && t.homeDepotId === depotId);
  }

  public getActiveTrainsForDepot(depotId: number): Train[] {
    return this.trains.filter((t) => !t.inDepot && t.homeDepotId === depotId);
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
      homeDepotId: depot.id,
      inDepot: true,
      returnToDepot: false,
      tx: depot.tx,
      ty: depot.ty,
      enterEdge,
      exitEdge,
      progress: 0.5,
      speed: loco.maxSpeed,
      maxSpeed: loco.maxSpeed,
      state: 'in_depot',
      waitTimer: 0,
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
      capacity: def.capacity ?? 20
    };
    train.wagons.push(wagon);
    train.maxSpeed = computeConsistMaxSpeed(train.locoId, train.wagons);
    train.speed = train.maxSpeed;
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
    train.speed = train.maxSpeed;
    train.consistVersion++;
    return removed;
  }

  public sellTrainInDepot(trainId: number): Train | null {
    const idx = this.trains.findIndex((t) => t.id === trainId && t.inDepot);
    if (idx === -1) return null;
    const [removed] = this.trains.splice(idx, 1);
    return removed;
  }

  public launchFromDepot(
    trainId: number,
    depot: Depot,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): boolean {
    const train = this.getTrainById(trainId);
    if (!train || !train.inDepot) return false;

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
    train.maxSpeed = computeConsistMaxSpeed(train.locoId, train.wagons);
    train.speed = train.maxSpeed;
    train.inDepot = false;
    train.returnToDepot = false;
    train.state = 'running';
    train.lastStationId = null;
    train.reverseAfterLoad = false;
    train.totalDist = 0;
    train.trail = [{ dist: 0, ...pose }];
    train.cars = Array.from({ length: 1 + train.wagons.length }, () => ({ ...pose }));
    train.consistVersion++;
    return true;
  }

  public recallToDepot(trainId: number, depot: Depot): boolean {
    const train = this.getTrainById(trainId);
    if (!train || train.inDepot) return false;

    train.homeDepotId = depot.id;
    train.inDepot = true;
    train.returnToDepot = false;
    train.state = 'in_depot';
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
    stationGrid: StationGrid
  ): void {
    if (dt <= 0) return;

    for (const train of this.trains) {
      if (train.inDepot || train.state === 'in_depot') continue;

      if (train.state === 'loading') {
        train.waitTimer -= dt;
        if (train.waitTimer <= 0) {
          train.state = 'running';
          train.waitTimer = 0;
          if (train.reverseAfterLoad) {
            train.reverseAfterLoad = false;
            this.reverseTrainInPlace(train, terrain, bridgeGrid);
          }
        }
        continue;
      }

      const stepDist = train.speed * dt;
      train.progress += stepDist;
      train.totalDist += stepDist;

      // Check if locomotive has reached the far end of a station platform (t >= 0.5)
      const curStation = stationGrid.getStationAt(train.tx, train.ty);
      if (
        curStation &&
        curStation.id !== train.lastStationId &&
        train.progress >= 0.5
      ) {
        const [aheadTx, aheadTy] = stepTile(train.tx, train.ty, train.exitEdge);
        const aheadEnter = oppositeEdge(train.exitEdge);
        const aheadExits = getExitsFromEdge(
          aheadTx,
          aheadTy,
          aheadEnter,
          railGrid,
          bridgeGrid
        );
        const nextStation =
          aheadExits.length > 0 ? stationGrid.getStationAt(aheadTx, aheadTy) : undefined;
        const isLastPlatformTile = !nextStation || nextStation.id !== curStation.id;

        if (isLastPlatformTile) {
          // Clamp excess distance so wagons stop smoothly aligned along the platform
          const overshoot = train.progress - 0.5;
          train.progress = 0.5;
          train.totalDist -= overshoot;
          train.lastStationId = curStation.id;
          train.state = 'loading';
          train.waitTimer = STATION_WAIT_SECONDS;
          train.reverseAfterLoad = aheadExits.length === 0;
        }
      }

      if (train.state === 'running') {
        while (train.progress >= 1) {
          train.progress -= 1;

          const [nextTx, nextTy] = stepTile(train.tx, train.ty, train.exitEdge);
          const nextEnter = oppositeEdge(train.exitEdge);
          const exits = getExitsFromEdge(nextTx, nextTy, nextEnter, railGrid, bridgeGrid);

          if (exits.length === 0) {
            // Non-station dead end: reverse the whole consist cleanly
            train.progress = 0.5;
            this.reverseTrainInPlace(train, terrain, bridgeGrid);
            break;
          }

          const straightExit = oppositeEdge(nextEnter);
          const chosenExit = exits.includes(straightExit) ? straightExit : exits[0];

          const prevStation = stationGrid.getStationAt(train.tx, train.ty);
          const nextStation = stationGrid.getStationAt(nextTx, nextTy);

          // Once the train leaves a station completely, allow stopping at it again on return
          if (prevStation && (!nextStation || nextStation.id !== prevStation.id)) {
            if (train.lastStationId === prevStation.id && prevStation.platforms >= 1) {
              // Keep lastStationId until we enter another station OR leave on a single-station line
              if (stationGrid.getAllStations().length <= 1) {
                train.lastStationId = null;
              }
            }
          }

          train.tx = nextTx;
          train.ty = nextTy;
          train.enterEdge = nextEnter;
          train.exitEdge = chosenExit;
        }
      }

      this.updateCarPoses(train, terrain, bridgeGrid);
    }
  }

  public clear(): void {
    this.trains.length = 0;
    this.nextTrainId = 1;
    this.nextWagonUid = 1;
  }

  /**
   * TTD-style consist reversal at a terminal platform or dead-end:
   * flips travel direction and mirrors the trail so the locomotive leads from the new front
   * without stopping a second time on the same platform.
   */
  private reverseTrainInPlace(
    train: Train,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): void {
    const oldEnter = train.enterEdge;
    train.enterEdge = train.exitEdge;
    train.exitEdge = oldEnter;
    train.progress = 1 - train.progress;

    // If the consist had trailing cars, swap end-to-end along the existing occupied track
    if (train.cars.length > 1) {
      const reversedPoses = [...train.cars]
        .reverse()
        .map((c) => ({ ...c, yaw: c.yaw + Math.PI }));

      // Snap locomotive tile coordinates to the former tail car's tile so it departs cleanly
      const newLead = reversedPoses[0];
      const snappedTx = Math.floor(newLead.x);
      const snappedTy = Math.floor(newLead.z);
      if (terrain.isValidTile(snappedTx, snappedTy)) {
        train.tx = snappedTx;
        train.ty = snappedTy;
        const localU = newLead.x - snappedTx;
        const localV = newLead.z - snappedTy;
        if (train.exitEdge === 'E') train.progress = localU;
        else if (train.exitEdge === 'W') train.progress = 1 - localU;
        else if (train.exitEdge === 'S') train.progress = localV;
        else if (train.exitEdge === 'N') train.progress = 1 - localV;
        train.progress = Math.max(0.1, Math.min(0.9, train.progress));
      }

      // Rebuild trail behind the new locomotive position
      train.trail = [];
      const baseDist = train.totalDist;
      for (let i = reversedPoses.length - 1; i >= 0; i--) {
        train.trail.push({
          dist: baseDist - i * CAR_SPACING,
          ...reversedPoses[i]
        });
      }
      train.cars = reversedPoses;
    } else {
      const pose = evaluatePoseOnTile(
        train.tx,
        train.ty,
        train.enterEdge,
        train.exitEdge,
        train.progress,
        terrain,
        bridgeGrid
      );
      train.trail = [{ dist: train.totalDist, ...pose }];
      train.cars = [pose];
    }
  }

  private updateCarPoses(
    train: Train,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): void {
    const headPose = evaluatePoseOnTile(
      train.tx,
      train.ty,
      train.enterEdge,
      train.exitEdge,
      train.progress,
      terrain,
      bridgeGrid
    );

    const lastSample = train.trail[train.trail.length - 1];
    if (!lastSample || train.totalDist > lastSample.dist) {
      train.trail.push({ dist: train.totalDist, ...headPose });
    } else {
      train.trail[train.trail.length - 1] = { dist: train.totalDist, ...headPose };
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
