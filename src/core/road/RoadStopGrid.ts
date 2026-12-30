import { ECONOMY } from '../../data/economy';
import type { EdgeDir } from '../rail/Pathfinder';
import type { RailGrid } from '../rail/RailGrid';
import type { BuildingAxis, StationGrid } from '../rail/StationGrid';
import type { BridgeGrid } from '../world/BridgeGrid';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TreeSystem } from '../world/TreeSystem';
import type { TunnelGrid } from '../world/TunnelGrid';
import type { RoadDepotGrid } from './RoadDepotGrid';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W, RoadGrid } from './RoadGrid';

export type RoadStopKind = 'bus_stop' | 'freight_bay';

export interface RoadStop {
  id: number;
  name: string;
  kind: RoadStopKind;
  tx: number;
  ty: number;
  axis: BuildingAxis;
  dir: EdgeDir;
  elevation: number;
}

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

function oppositeRoadBit(dir: EdgeDir): number {
  switch (dir) {
    case 'N':
      return ROAD_S;
    case 'E':
      return ROAD_W;
    case 'S':
      return ROAD_N;
    case 'W':
      return ROAD_E;
  }
}

export class RoadStopGrid {
  public readonly width: number;
  public readonly height: number;
  private readonly stops = new Map<number, RoadStop>();
  private readonly tileToStop = new Map<number, number>();
  private nextId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getStopAt(tx: number, ty: number): RoadStop | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToStop.get(ty * this.width + tx);
    return id !== undefined ? this.stops.get(id) : undefined;
  }

  public getStopById(id: number): RoadStop | undefined {
    return this.stops.get(id);
  }

  public hasStopAt(tx: number, ty: number): boolean {
    return this.getStopAt(tx, ty) !== undefined;
  }

  public getAllStops(): RoadStop[] {
    return Array.from(this.stops.values());
  }

  public canPlaceStop(
    tx: number,
    ty: number,
    kind: RoadStopKind,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    roadGrid: RoadGrid,
    roadDepotGrid: RoadDepotGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    tunnelGrid: TunnelGrid,
    isExternalBuildingAt?: (x: number, y: number) => boolean
  ): boolean {
    if (!this.isValid(tx, ty)) return false;
    if (terrain.isWaterTile(tx, ty) || terrain.getSlopeMask(tx, ty) !== 0) return false;
    if (this.hasStopAt(tx, ty)) return false;
    if (railGrid.hasTrack(tx, ty)) return false;
    if (roadDepotGrid.hasDepotAt(tx, ty)) return false;
    if (bridgeGrid.hasBridgeAt(tx, ty)) return false;
    if (stationGrid.hasStructureAt(tx, ty)) return false;
    if (tunnelGrid.hasPortalAt(tx, ty)) return false;
    if (isExternalBuildingAt?.(tx, ty)) return false;

    if (kind === 'freight_bay') {
      // Separate loading bay like a depot: requires flat empty land (no road on tile)
      return !roadGrid.hasRoad(tx, ty);
    }

    // Bus stop: placed directly on a straight road segment
    const bits = roadGrid.getBits(tx, ty);
    const isEW = bits === (ROAD_E | ROAD_W);
    const isNS = bits === (ROAD_N | ROAD_S);
    return isEW || isNS;
  }

  public placeStop(
    tx: number,
    ty: number,
    kind: RoadStopKind,
    dir: EdgeDir,
    terrain: TerrainGrid,
    roadGrid: RoadGrid,
    trees: TreeSystem
  ): RoadStop {
    trees.clearTile(tx, ty);
    const id = this.nextId++;

    let axis: BuildingAxis = dir === 'N' || dir === 'S' ? 'y' : 'x';
    if (kind === 'bus_stop') {
      const bits = roadGrid.getBits(tx, ty);
      axis = bits === (ROAD_N | ROAD_S) ? 'y' : 'x';
    } else {
      // Freight bay: add stub road facing entrance and auto-connect to adjacent road
      roadGrid.addRoad(tx, ty, dirToRoadBit(dir));
      const nx = tx + (dir === 'E' ? 1 : dir === 'W' ? -1 : 0);
      const ny = ty + (dir === 'S' ? 1 : dir === 'N' ? -1 : 0);
      if (roadGrid.hasRoad(nx, ny)) {
        roadGrid.addRoad(nx, ny, oppositeRoadBit(dir));
      }
    }

    const stop: RoadStop = {
      id,
      name: kind === 'bus_stop' ? `Bus Stop #${id}` : `Freight Bay #${id}`,
      kind,
      tx,
      ty,
      axis,
      dir,
      elevation: terrain.getTileMinHeight(tx, ty)
    };
    this.stops.set(id, stop);
    this.tileToStop.set(ty * this.width + tx, id);
    return stop;
  }

  public removeStopAt(tx: number, ty: number, roadGrid: RoadGrid): RoadStop | null {
    const stop = this.getStopAt(tx, ty);
    if (!stop) return null;
    this.tileToStop.delete(ty * this.width + tx);
    this.stops.delete(stop.id);
    if (stop.kind === 'freight_bay') {
      roadGrid.removeRoad(tx, ty);
    }
    return stop;
  }

  public setStopName(id: number, name: string): void {
    const stop = this.stops.get(id);
    if (stop) stop.name = name;
  }

  public getBuildCost(): number {
    return ECONOMY.road.stationTile;
  }

  public clear(): void {
    this.stops.clear();
    this.tileToStop.clear();
    this.nextId = 1;
  }
}
