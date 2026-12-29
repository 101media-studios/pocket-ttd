import { ECONOMY } from '../../data/economy';
import { BridgeGrid } from '../world/BridgeGrid';
import { TerrainGrid } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';
import {
  RailGrid,
  TRACK_NE,
  TRACK_NW,
  TRACK_SE,
  TRACK_SW,
  TRACK_X,
  TRACK_Y
} from './RailGrid';

export type BuildingAxis = 'x' | 'y';
export type DepotDir = 'N' | 'E' | 'S' | 'W';

export const MIN_STATION_LENGTH = 1;
export const MAX_STATION_LENGTH = 6;

export interface Station {
  id: number;
  name: string;
  axis: BuildingAxis;
  startX: number;
  startY: number;
  length: number;
  platforms: number;
  elevation: number;
}

export interface StationPlan {
  valid: boolean;
  mergeTargetId: number | null;
  axis: BuildingAxis;
  startX: number;
  startY: number;
  length: number;
  platforms: number;
  elevation: number;
  newTileCount: number;
  totalCost: number;
}

export interface Depot {
  id: number;
  dir: DepotDir;
  tx: number;
  ty: number;
  elevation: number;
}

export function getDepotFrontTile(tx: number, ty: number, dir: DepotDir): [number, number] {
  switch (dir) {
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

export class StationGrid {
  public readonly width: number;
  public readonly height: number;
  private readonly stations = new Map<number, Station>();
  private readonly depots = new Map<number, Depot>();
  private readonly tileToStation: Int32Array;
  private readonly tileToDepot: Int32Array;
  private nextStationId = 1;
  private nextDepotId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.tileToStation = new Int32Array(width * height);
    this.tileToDepot = new Int32Array(width * height);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getStationAt(tx: number, ty: number): Station | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToStation[ty * this.width + tx];
    return id > 0 ? this.stations.get(id) : undefined;
  }

  public getDepotAt(tx: number, ty: number): Depot | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToDepot[ty * this.width + tx];
    return id > 0 ? this.depots.get(id) : undefined;
  }

  public getStationById(id: number): Station | undefined {
    return this.stations.get(id);
  }

  public getDepotById(id: number): Depot | undefined {
    return this.depots.get(id);
  }

  public hasStructureAt(tx: number, ty: number): boolean {
    return this.getStationAt(tx, ty) !== undefined || this.getDepotAt(tx, ty) !== undefined;
  }

  public getAllStations(): Station[] {
    return Array.from(this.stations.values());
  }

  public getAllDepots(): Depot[] {
    return Array.from(this.depots.values());
  }

  private findAdjacentMergeTarget(
    startX: number,
    startY: number,
    axis: BuildingAxis,
    length: number,
    elevation: number
  ): Station | undefined {
    for (const s of this.stations.values()) {
      if (s.axis !== axis || s.elevation !== elevation) continue;

      if (axis === 'x') {
        const adjacentY = startY === s.startY - 1 || startY === s.startY + s.platforms;
        const overlapsX = startX <= s.startX + s.length - 1 && startX + length - 1 >= s.startX;
        if (adjacentY && overlapsX) return s;
      } else {
        const adjacentX = startX === s.startX - 1 || startX === s.startX + s.platforms;
        const overlapsY = startY <= s.startY + s.length - 1 && startY + length - 1 >= s.startY;
        if (adjacentX && overlapsY) return s;
      }
    }
    return undefined;
  }

  public planStationPlacement(
    startX: number,
    startY: number,
    axis: BuildingAxis,
    length: number,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid,
    isExternalBuildingAt?: (tx: number, ty: number) => boolean
  ): StationPlan {
    const invalid: StationPlan = {
      valid: false,
      mergeTargetId: null,
      axis,
      startX,
      startY,
      length,
      platforms: 1,
      elevation: 0,
      newTileCount: 0,
      totalCost: 0
    };

    if (!terrain.isValidTile(startX, startY)) return invalid;
    const baseElev = terrain.getTileMinHeight(startX, startY);

    const mergeTarget = this.findAdjacentMergeTarget(startX, startY, axis, length, baseElev);

    let finalStartX = startX;
    let finalStartY = startY;
    let finalLength = length;
    let finalPlatforms = 1;

    if (mergeTarget) {
      finalPlatforms = mergeTarget.platforms + 1;
      if (axis === 'x') {
        const minX = Math.min(mergeTarget.startX, startX);
        const maxX = Math.max(mergeTarget.startX + mergeTarget.length - 1, startX + length - 1);
        finalStartX = minX;
        finalStartY = Math.min(mergeTarget.startY, startY);
        finalLength = maxX - minX + 1;
      } else {
        const minY = Math.min(mergeTarget.startY, startY);
        const maxY = Math.max(mergeTarget.startY + mergeTarget.length - 1, startY + length - 1);
        finalStartX = Math.min(mergeTarget.startX, startX);
        finalStartY = minY;
        finalLength = maxY - minY + 1;
      }
    }

    let newTileCount = 0;
    const w = axis === 'x' ? finalLength : finalPlatforms;
    const h = axis === 'y' ? finalLength : finalPlatforms;

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = finalStartX + dx;
        const ty = finalStartY + dy;

        if (
          !terrain.isValidTile(tx, ty) ||
          terrain.isWaterTile(tx, ty) ||
          terrain.getSlopeMask(tx, ty) !== 0 ||
          terrain.getTileMinHeight(tx, ty) !== baseElev ||
          bridgeGrid.hasBridgeAt(tx, ty)
        ) {
          return {
            ...invalid,
            startX: finalStartX,
            startY: finalStartY,
            length: finalLength,
            platforms: finalPlatforms
          };
        }

        const existingStation = this.getStationAt(tx, ty);
        if (existingStation) {
          if (mergeTarget && existingStation.id === mergeTarget.id) {
            continue;
          }
          return {
            ...invalid,
            startX: finalStartX,
            startY: finalStartY,
            length: finalLength,
            platforms: finalPlatforms
          };
        }
        if (this.getDepotAt(tx, ty)) {
          return {
            ...invalid,
            startX: finalStartX,
            startY: finalStartY,
            length: finalLength,
            platforms: finalPlatforms
          };
        }
        if (isExternalBuildingAt?.(tx, ty)) {
          return {
            ...invalid,
            startX: finalStartX,
            startY: finalStartY,
            length: finalLength,
            platforms: finalPlatforms
          };
        }

        newTileCount++;
      }
    }

    if (newTileCount === 0) return invalid;

    return {
      valid: true,
      mergeTargetId: mergeTarget ? mergeTarget.id : null,
      axis,
      startX: finalStartX,
      startY: finalStartY,
      length: finalLength,
      platforms: finalPlatforms,
      elevation: baseElev,
      newTileCount,
      totalCost: newTileCount * ECONOMY.rail.stationTile
    };
  }

  public applyStationPlan(
    plan: StationPlan,
    railGrid: RailGrid,
    trees: TreeSystem
  ): Station | null {
    if (!plan.valid) return null;

    let station: Station;
    if (plan.mergeTargetId !== null && this.stations.has(plan.mergeTargetId)) {
      station = this.stations.get(plan.mergeTargetId)!;
      station.startX = plan.startX;
      station.startY = plan.startY;
      station.length = plan.length;
      station.platforms = plan.platforms;
    } else {
      const id = this.nextStationId++;
      station = {
        id,
        name: `Station #${id}`,
        axis: plan.axis,
        startX: plan.startX,
        startY: plan.startY,
        length: plan.length,
        platforms: plan.platforms,
        elevation: plan.elevation
      };
      this.stations.set(id, station);
    }

    const trackBit = station.axis === 'x' ? TRACK_X : TRACK_Y;
    const w = station.axis === 'x' ? station.length : station.platforms;
    const h = station.axis === 'y' ? station.length : station.platforms;

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = station.startX + dx;
        const ty = station.startY + dy;
        this.tileToStation[ty * this.width + tx] = station.id;
        trees.clearTile(tx, ty);
        railGrid.addTrack(tx, ty, trackBit);
      }
    }

    return station;
  }

  public removeStation(id: number): boolean {
    const station = this.stations.get(id);
    if (!station) return false;
    this.stations.delete(id);

    const w = station.axis === 'x' ? station.length : station.platforms;
    const h = station.axis === 'y' ? station.length : station.platforms;

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = station.startX + dx;
        const ty = station.startY + dy;
        if (this.isValid(tx, ty) && this.tileToStation[ty * this.width + tx] === id) {
          this.tileToStation[ty * this.width + tx] = 0;
        }
      }
    }
    return true;
  }

  public canPlaceDepot(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid,
    isExternalBuildingAt?: (tx: number, ty: number) => boolean
  ): boolean {
    if (!terrain.isValidTile(tx, ty)) return false;
    if (terrain.isWaterTile(tx, ty)) return false;
    if (terrain.getSlopeMask(tx, ty) !== 0) return false;
    if (bridgeGrid.hasBridgeAt(tx, ty)) return false;
    if (this.hasStructureAt(tx, ty)) return false;
    if (isExternalBuildingAt?.(tx, ty)) return false;
    return true;
  }

  /**
   * Places a depot facing `dir` and auto-connects its door to any existing track in front of it.
   */
  public placeDepot(
    tx: number,
    ty: number,
    dir: DepotDir,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    trees: TreeSystem
  ): Depot {
    const id = this.nextDepotId++;
    const elevation = terrain.getTileMinHeight(tx, ty);
    const depot: Depot = {
      id,
      dir,
      tx,
      ty,
      elevation
    };
    this.depots.set(id, depot);
    this.tileToDepot[ty * this.width + tx] = id;
    trees.clearTile(tx, ty);
    railGrid.addTrack(tx, ty, dir === 'E' || dir === 'W' ? TRACK_X : TRACK_Y);

    // Auto-connect to existing track on the tile directly in front of the depot door
    const [fx, fy] = getDepotFrontTile(tx, ty, dir);
    if (railGrid.isValid(fx, fy) && railGrid.hasTrack(fx, fy)) {
      const mask = railGrid.getBits(fx, fy);
      if (dir === 'N') {
        if (mask & TRACK_X) {
          railGrid.addTrack(fx, fy, TRACK_SE);
          railGrid.addTrack(fx, fy, TRACK_SW);
        } else if (!(mask & TRACK_Y)) {
          railGrid.addTrack(fx, fy, TRACK_Y);
        }
      } else if (dir === 'S') {
        if (mask & TRACK_X) {
          railGrid.addTrack(fx, fy, TRACK_NE);
          railGrid.addTrack(fx, fy, TRACK_NW);
        } else if (!(mask & TRACK_Y)) {
          railGrid.addTrack(fx, fy, TRACK_Y);
        }
      } else if (dir === 'E') {
        if (mask & TRACK_Y) {
          railGrid.addTrack(fx, fy, TRACK_NW);
          railGrid.addTrack(fx, fy, TRACK_SW);
        } else if (!(mask & TRACK_X)) {
          railGrid.addTrack(fx, fy, TRACK_X);
        }
      } else if (dir === 'W') {
        if (mask & TRACK_Y) {
          railGrid.addTrack(fx, fy, TRACK_NE);
          railGrid.addTrack(fx, fy, TRACK_SE);
        } else if (!(mask & TRACK_X)) {
          railGrid.addTrack(fx, fy, TRACK_X);
        }
      }
    }

    return depot;
  }

  public removeDepot(id: number): boolean {
    const depot = this.depots.get(id);
    if (!depot) return false;
    this.depots.delete(id);
    if (
      this.isValid(depot.tx, depot.ty) &&
      this.tileToDepot[depot.ty * this.width + depot.tx] === id
    ) {
      this.tileToDepot[depot.ty * this.width + depot.tx] = 0;
    }
    return true;
  }

  public clear(): void {
    this.stations.clear();
    this.depots.clear();
    this.tileToStation.fill(0);
    this.tileToDepot.fill(0);
    this.nextStationId = 1;
    this.nextDepotId = 1;
  }
}
