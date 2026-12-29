import { LOCOMOTIVES } from '../../data/vehicles';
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
  /** Elevation in terrain height units (multiplied by HEIGHT_SCALE in renderer) */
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

export interface Train {
  id: number;
  locoId: string;
  wagonId: string;
  wagonCount: number;
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  exitEdge: EdgeDir;
  /** 0..1 progress across current tile */
  progress: number;
  speed: number;
  maxSpeed: number;
  state: 'running' | 'loading';
  waitTimer: number;
  lastStationId: number | null;
  totalDist: number;
  trail: TrailSample[];
  cars: CarPose[];
}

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

  // Straight segment
  if (oppositeEdge(enterEdge) === exitEdge) {
    const u = u0 + (u1 - u0) * t;
    const v = v0 + (v1 - v0) * t;
    const elev = sampleElev(terrain, bridgeGrid, tx, ty, u, v);
    const yaw = Math.atan2(u1 - u0, v1 - v0);
    return { x: tx + u, elev, z: ty + v, yaw };
  }

  // Quadratic Bezier curve through tile center for smooth 90-degree turns
  const inv = 1 - t;
  const u = inv * inv * u0 + 2 * inv * t * 0.5 + t * t * u1;
  const v = inv * inv * v0 + 2 * inv * t * 0.5 + t * t * v1;
  const du = 2 * inv * (0.5 - u0) + 2 * t * (u1 - 0.5);
  const dv = 2 * inv * (0.5 - v0) + 2 * t * (v1 - 0.5);
  const elev = sampleElev(terrain, bridgeGrid, tx, ty, u, v);
  const yaw = Math.atan2(du, dv);
  return { x: tx + u, elev, z: ty + v, yaw };
}

export class TrainSystem {
  private readonly trains: Train[] = [];
  private nextId = 1;

  public getAllTrains(): readonly Train[] {
    return this.trains;
  }

  public spawnFromDepot(
    depot: Depot,
    locoId: string,
    wagonId: string,
    wagonCount: number,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): Train | null {
    const loco = LOCOMOTIVES[locoId];
    if (!loco) return null;

    const enterEdge: EdgeDir = depot.axis === 'x' ? 'W' : 'N';
    const exitEdge: EdgeDir = depot.axis === 'x' ? 'E' : 'S';
    const pose = evaluatePoseOnTile(
      depot.tx,
      depot.ty,
      enterEdge,
      exitEdge,
      0.5,
      terrain,
      bridgeGrid
    );

    const cars: CarPose[] = [];
    for (let i = 0; i <= wagonCount; i++) {
      cars.push({ ...pose });
    }

    const train: Train = {
      id: this.nextId++,
      locoId,
      wagonId,
      wagonCount,
      tx: depot.tx,
      ty: depot.ty,
      enterEdge,
      exitEdge,
      progress: 0.5,
      speed: loco.maxSpeed,
      maxSpeed: loco.maxSpeed,
      state: 'running',
      waitTimer: 0,
      lastStationId: null,
      totalDist: 0,
      trail: [{ dist: 0, ...pose }],
      cars
    };

    this.trains.push(train);
    return train;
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
      if (train.state === 'loading') {
        train.waitTimer -= dt;
        if (train.waitTimer <= 0) {
          train.state = 'running';
          train.waitTimer = 0;
        }
        continue;
      }

      const stepDist = train.speed * dt;
      train.progress += stepDist;
      train.totalDist += stepDist;

      while (train.progress >= 1) {
        train.progress -= 1;

        const [nextTx, nextTy] = stepTile(train.tx, train.ty, train.exitEdge);
        const nextEnter = oppositeEdge(train.exitEdge);
        const exits = getExitsFromEdge(nextTx, nextTy, nextEnter, railGrid, bridgeGrid);

        if (exits.length === 0) {
          // Dead end: reverse smoothly on current tile
          const oldEnter = train.enterEdge;
          train.enterEdge = train.exitEdge;
          train.exitEdge = oldEnter;
          train.progress = 1 - train.progress;
          train.lastStationId = null;
          break;
        }

        // Prefer straight continuation if available at switches
        const straightExit = oppositeEdge(nextEnter);
        const chosenExit = exits.includes(straightExit) ? straightExit : exits[0];

        train.tx = nextTx;
        train.ty = nextTy;
        train.enterEdge = nextEnter;
        train.exitEdge = chosenExit;

        // Pause briefly when entering a new station
        const station = stationGrid.getStationAt(train.tx, train.ty);
        if (station && station.id !== train.lastStationId) {
          train.lastStationId = station.id;
          train.state = 'loading';
          train.waitTimer = STATION_WAIT_SECONDS;
          train.progress = 0.5;
          break;
        }
      }

      const headPose = evaluatePoseOnTile(
        train.tx,
        train.ty,
        train.enterEdge,
        train.exitEdge,
        train.progress,
        terrain,
        bridgeGrid
      );

      train.trail.push({ dist: train.totalDist, ...headPose });
      const maxTrailLen = (train.wagonCount + 2) * CAR_SPACING;
      while (train.trail.length > 2 && train.totalDist - train.trail[0].dist > maxTrailLen) {
        train.trail.shift();
      }

      // Position locomotive + trailing wagons along trail buffer
      train.cars[0] = headPose;
      for (let i = 1; i <= train.wagonCount; i++) {
        const targetDist = train.totalDist - i * CAR_SPACING;
        train.cars[i] = this.sampleTrail(train.trail, targetDist);
      }
    }
  }

  public clear(): void {
    this.trains.length = 0;
    this.nextId = 1;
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
