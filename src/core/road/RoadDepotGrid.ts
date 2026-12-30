import { ECONOMY } from '../../data/economy';
import type { EdgeDir } from '../rail/Pathfinder';
import type { RailGrid } from '../rail/RailGrid';
import type { StationGrid } from '../rail/StationGrid';
import type { BridgeGrid } from '../world/BridgeGrid';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TreeSystem } from '../world/TreeSystem';
import type { TunnelGrid } from '../world/TunnelGrid';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W, RoadGrid } from './RoadGrid';

export interface RoadDepot {
  id: number;
  tx: number;
  ty: number;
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

export class RoadDepotGrid {
  public readonly width: number;
  public readonly height: number;
  private readonly depots = new Map<number, RoadDepot>();
  private readonly tileToDepot = new Map<number, number>();
  private nextId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getDepotAt(tx: number, ty: number): RoadDepot | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToDepot.get(ty * this.width + tx);
    return id !== undefined ? this.depots.get(id) : undefined;
  }

  public getDepotById(id: number): RoadDepot | undefined {
    return this.depots.get(id);
  }

  public hasDepotAt(tx: number, ty: number): boolean {
    return this.getDepotAt(tx, ty) !== undefined;
  }

  public getAllDepots(): RoadDepot[] {
    return Array.from(this.depots.values());
  }

  public canPlaceDepot(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    roadGrid: RoadGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    tunnelGrid: TunnelGrid,
    isExternalBuildingAt?: (x: number, y: number) => boolean
  ): boolean {
    if (!this.isValid(tx, ty)) return false;
    if (terrain.isWaterTile(tx, ty) || terrain.getSlopeMask(tx, ty) !== 0) return false;
    if (this.hasDepotAt(tx, ty)) return false;
    if (railGrid.hasTrack(tx, ty)) return false;
    if (roadGrid.hasRoad(tx, ty)) return false;
    if (bridgeGrid.hasBridgeAt(tx, ty)) return false;
    if (stationGrid.hasStructureAt(tx, ty)) return false;
    if (tunnelGrid.hasPortalAt(tx, ty)) return false;
    if (isExternalBuildingAt?.(tx, ty)) return false;
    return true;
  }

  public placeDepot(
    tx: number,
    ty: number,
    dir: EdgeDir,
    terrain: TerrainGrid,
    roadGrid: RoadGrid,
    trees: TreeSystem
  ): RoadDepot {
    trees.clearTile(tx, ty);
    const id = this.nextId++;
    const depot: RoadDepot = {
      id,
      tx,
      ty,
      dir,
      elevation: terrain.getTileMinHeight(tx, ty)
    };
    this.depots.set(id, depot);
    this.tileToDepot.set(ty * this.width + tx, id);

    // Add stub road on depot tile facing exit direction
    roadGrid.addRoad(tx, ty, dirToRoadBit(dir));

    // Auto-connect to existing road tile directly in front of depot exit
    const nx = tx + (dir === 'E' ? 1 : dir === 'W' ? -1 : 0);
    const ny = ty + (dir === 'S' ? 1 : dir === 'N' ? -1 : 0);
    if (roadGrid.hasRoad(nx, ny)) {
      roadGrid.addRoad(nx, ny, oppositeRoadBit(dir));
    }

    return depot;
  }

  public removeDepotAt(tx: number, ty: number, roadGrid: RoadGrid): boolean {
    const dep = this.getDepotAt(tx, ty);
    if (!dep) return false;
    this.tileToDepot.delete(ty * this.width + tx);
    this.depots.delete(dep.id);
    roadGrid.removeRoad(tx, ty);
    return true;
  }

  public getBuildCost(): number {
    return ECONOMY.road.depot;
  }

  public clear(): void {
    this.depots.clear();
    this.tileToDepot.clear();
    this.nextId = 1;
  }
}
