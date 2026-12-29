import { BridgeGrid } from '../world/BridgeGrid';
import { TerrainGrid } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';
import { RailGrid, TRACK_X, TRACK_Y } from './RailGrid';

export type BuildingAxis = 'x' | 'y';

export const STATION_LENGTH = 3;
export const STATION_BUILD_COST = 450;
export const DEPOT_BUILD_COST = 350;

export interface Station {
  id: number;
  name: string;
  axis: BuildingAxis;
  startX: number;
  startY: number;
  length: number;
  elevation: number;
}

export interface Depot {
  id: number;
  axis: BuildingAxis;
  tx: number;
  ty: number;
  elevation: number;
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

  public hasStructureAt(tx: number, ty: number): boolean {
    return this.getStationAt(tx, ty) !== undefined || this.getDepotAt(tx, ty) !== undefined;
  }

  public getAllStations(): Station[] {
    return Array.from(this.stations.values());
  }

  public getAllDepots(): Depot[] {
    return Array.from(this.depots.values());
  }

  public canPlaceStation(
    startX: number,
    startY: number,
    axis: BuildingAxis,
    length: number,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): boolean {
    let baseElev: number | null = null;

    for (let i = 0; i < length; i++) {
      const tx = axis === 'x' ? startX + i : startX;
      const ty = axis === 'y' ? startY + i : startY;

      if (!terrain.isValidTile(tx, ty)) return false;
      if (terrain.isWaterTile(tx, ty)) return false;
      if (terrain.getSlopeMask(tx, ty) !== 0) return false;
      if (bridgeGrid.hasBridgeAt(tx, ty)) return false;
      if (this.hasStructureAt(tx, ty)) return false;

      const elev = terrain.getTileMinHeight(tx, ty);
      if (baseElev === null) {
        baseElev = elev;
      } else if (elev !== baseElev) {
        return false;
      }
    }

    return baseElev !== null;
  }

  public placeStation(
    startX: number,
    startY: number,
    axis: BuildingAxis,
    length: number,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    trees: TreeSystem
  ): Station {
    const id = this.nextStationId++;
    const elevation = terrain.getTileMinHeight(startX, startY);
    const station: Station = {
      id,
      name: `Station #${id}`,
      axis,
      startX,
      startY,
      length,
      elevation
    };
    this.stations.set(id, station);

    const trackBit = axis === 'x' ? TRACK_X : TRACK_Y;
    for (let i = 0; i < length; i++) {
      const tx = axis === 'x' ? startX + i : startX;
      const ty = axis === 'y' ? startY + i : startY;
      this.tileToStation[ty * this.width + tx] = id;
      trees.clearTile(tx, ty);
      railGrid.addTrack(tx, ty, trackBit);
    }

    return station;
  }

  public removeStation(id: number): boolean {
    const station = this.stations.get(id);
    if (!station) return false;
    this.stations.delete(id);

    for (let i = 0; i < station.length; i++) {
      const tx = station.axis === 'x' ? station.startX + i : station.startX;
      const ty = station.axis === 'y' ? station.startY + i : station.startY;
      if (this.isValid(tx, ty) && this.tileToStation[ty * this.width + tx] === id) {
        this.tileToStation[ty * this.width + tx] = 0;
      }
    }
    return true;
  }

  public canPlaceDepot(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): boolean {
    if (!terrain.isValidTile(tx, ty)) return false;
    if (terrain.isWaterTile(tx, ty)) return false;
    if (terrain.getSlopeMask(tx, ty) !== 0) return false;
    if (bridgeGrid.hasBridgeAt(tx, ty)) return false;
    if (this.hasStructureAt(tx, ty)) return false;
    return true;
  }

  public placeDepot(
    tx: number,
    ty: number,
    axis: BuildingAxis,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    trees: TreeSystem
  ): Depot {
    const id = this.nextDepotId++;
    const elevation = terrain.getTileMinHeight(tx, ty);
    const depot: Depot = {
      id,
      axis,
      tx,
      ty,
      elevation
    };
    this.depots.set(id, depot);
    this.tileToDepot[ty * this.width + tx] = id;
    trees.clearTile(tx, ty);
    railGrid.addTrack(tx, ty, axis === 'x' ? TRACK_X : TRACK_Y);
    return depot;
  }

  public removeDepot(id: number): boolean {
    const depot = this.depots.get(id);
    if (!depot) return false;
    this.depots.delete(id);
    if (this.isValid(depot.tx, depot.ty) && this.tileToDepot[depot.ty * this.width + depot.tx] === id) {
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
