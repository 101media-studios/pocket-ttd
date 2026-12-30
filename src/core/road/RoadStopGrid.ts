import { ECONOMY } from '../../data/economy';
import type { BuildingAxis } from '../rail/StationGrid';
import type { BridgeGrid } from '../world/BridgeGrid';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TreeSystem } from '../world/TreeSystem';
import type { TunnelGrid } from '../world/TunnelGrid';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W, RoadGrid } from './RoadGrid';

export type RoadStopKind = 'bus_stop' | 'freight_bay';

export interface RoadStop {
  id: number;
  name: string;
  kind: RoadStopKind;
  tx: number;
  ty: number;
  axis: BuildingAxis;
  elevation: number;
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
    terrain: TerrainGrid,
    roadGrid: RoadGrid,
    bridgeGrid: BridgeGrid,
    tunnelGrid: TunnelGrid,
    hasRailOrDepotAt?: (x: number, y: number) => boolean
  ): boolean {
    if (!this.isValid(tx, ty)) return false;
    if (terrain.isWaterTile(tx, ty) || terrain.getSlopeMask(tx, ty) !== 0) return false;
    if (this.hasStopAt(tx, ty)) return false;
    if (bridgeGrid.hasBridgeAt(tx, ty)) return false;
    if (tunnelGrid.hasPortalAt(tx, ty)) return false;
    if (hasRailOrDepotAt?.(tx, ty)) return false;

    const bits = roadGrid.getBits(tx, ty);
    if (bits === 0) return false;
    // Keep level crossings free of stops
    const isEW = bits === (ROAD_E | ROAD_W);
    const isNS = bits === (ROAD_N | ROAD_S);
    return isEW || isNS;
  }

  public placeStop(
    tx: number,
    ty: number,
    kind: RoadStopKind,
    terrain: TerrainGrid,
    roadGrid: RoadGrid,
    trees: TreeSystem
  ): RoadStop {
    trees.clearTile(tx, ty);
    const bits = roadGrid.getBits(tx, ty);
    const axis: BuildingAxis =
      bits === (ROAD_N | ROAD_S) ? 'y' : 'x';
    const id = this.nextId++;
    const stop: RoadStop = {
      id,
      name: kind === 'bus_stop' ? `Bus Stop #${id}` : `Freight Bay #${id}`,
      kind,
      tx,
      ty,
      axis,
      elevation: terrain.getTileMinHeight(tx, ty)
    };
    this.stops.set(id, stop);
    this.tileToStop.set(ty * this.width + tx, id);
    return stop;
  }

  public removeStopAt(tx: number, ty: number): RoadStop | null {
    const stop = this.getStopAt(tx, ty);
    if (!stop) return null;
    this.tileToStop.delete(ty * this.width + tx);
    this.stops.delete(stop.id);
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
