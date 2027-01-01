import type { DepotDir } from '../rail/StationGrid';
import type { BridgeGrid } from '../world/BridgeGrid';
import { TerrainGrid, WATER_LEVEL } from '../world/TerrainGrid';
import type { TreeSystem } from '../world/TreeSystem';

export interface Dock {
  id: number;
  name: string;
  shoreX: number;
  shoreY: number;
  waterX: number;
  waterY: number;
  /** Direction pointing from shore tile out into water tile */
  dir: DepotDir;
  elevation: number;
}

export interface DockPlan {
  valid: boolean;
  reason?: 'need_shore' | 'blocked';
  shoreX: number;
  shoreY: number;
  waterX: number;
  waterY: number;
  dir: DepotDir;
  elevation: number;
}

export interface ShipDepot {
  id: number;
  tx: number;
  ty: number;
  dir: DepotDir;
  elevation: number;
}

export interface Buoy {
  id: number;
  name: string;
  tx: number;
  ty: number;
}

const DIR_OFFSETS: ReadonlyArray<{ dir: DepotDir; dx: number; dy: number }> = [
  { dir: 'N', dx: 0, dy: -1 },
  { dir: 'E', dx: 1, dy: 0 },
  { dir: 'S', dx: 0, dy: 1 },
  { dir: 'W', dx: -1, dy: 0 }
];

function dirDelta(dir: DepotDir): [number, number] {
  switch (dir) {
    case 'N':
      return [0, -1];
    case 'E':
      return [1, 0];
    case 'S':
      return [0, 1];
    case 'W':
      return [-1, 0];
  }
}

function oppositeDir(dir: DepotDir): DepotDir {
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

function orderedDirs(preferred: DepotDir): DepotDir[] {
  const rest = DIR_OFFSETS.map((d) => d.dir).filter((d) => d !== preferred);
  return [preferred, ...rest];
}

export class WaterStructureGrid {
  public readonly width: number;
  public readonly height: number;

  private readonly docks = new Map<number, Dock>();
  private readonly depots = new Map<number, ShipDepot>();
  private readonly buoys = new Map<number, Buoy>();

  private readonly tileToDock: Int32Array;
  private readonly tileToDepot: Int32Array;
  private readonly tileToBuoy: Int32Array;

  private nextDockId = 1;
  private nextDepotId = 1;
  private nextBuoyId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.tileToDock = new Int32Array(width * height);
    this.tileToDepot = new Int32Array(width * height);
    this.tileToBuoy = new Int32Array(width * height);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  private idx(tx: number, ty: number): number {
    return ty * this.width + tx;
  }

  public getDockById(id: number): Dock | undefined {
    return this.docks.get(id);
  }

  public getDockAt(tx: number, ty: number): Dock | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToDock[this.idx(tx, ty)];
    return id > 0 ? this.docks.get(id) : undefined;
  }

  public getShipDepotById(id: number): ShipDepot | undefined {
    return this.depots.get(id);
  }

  public getShipDepotAt(tx: number, ty: number): ShipDepot | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToDepot[this.idx(tx, ty)];
    return id > 0 ? this.depots.get(id) : undefined;
  }

  public getBuoyById(id: number): Buoy | undefined {
    return this.buoys.get(id);
  }

  public getBuoyAt(tx: number, ty: number): Buoy | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToBuoy[this.idx(tx, ty)];
    return id > 0 ? this.buoys.get(id) : undefined;
  }

  public hasStructureAt(tx: number, ty: number): boolean {
    if (!this.isValid(tx, ty)) return false;
    const i = this.idx(tx, ty);
    return this.tileToDock[i] > 0 || this.tileToDepot[i] > 0 || this.tileToBuoy[i] > 0;
  }

  public getAllDocks(): Dock[] {
    return Array.from(this.docks.values());
  }

  public getAllShipDepots(): ShipDepot[] {
    return Array.from(this.depots.values());
  }

  public getAllBuoys(): Buoy[] {
    return Array.from(this.buoys.values());
  }

  public setDockName(id: number, name: string): void {
    const dock = this.docks.get(id);
    if (dock) dock.name = name;
  }

  /**
   * Plans a 2-tile shore+water dock placement.
   * Works whether the player taps the shoreline tile OR the adjacent water tile!
   */
  public planDockPlacement(
    tx: number,
    ty: number,
    preferredDir: DepotDir,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid,
    isBlockedShoreTile: (x: number, y: number) => boolean
  ): DockPlan {
    const invalid = (reason: 'need_shore' | 'blocked'): DockPlan => ({
      valid: false,
      reason,
      shoreX: tx,
      shoreY: ty,
      waterX: tx,
      waterY: ty,
      dir: preferredDir,
      elevation: WATER_LEVEL + 1
    });

    if (!terrain.isValidTile(tx, ty)) return invalid('need_shore');

    const checkPair = (sx: number, sy: number, wx: number, wy: number, dir: DepotDir): DockPlan | null => {
      if (!terrain.isValidTile(sx, sy) || !terrain.isValidTile(wx, wy)) return null;
      if (terrain.isWaterTile(sx, sy) || !terrain.isWaterTile(wx, wy)) return null;

      const minH = terrain.getTileMinHeight(sx, sy);
      const maxH = terrain.getTileMaxHeight(sx, sy);
      if (minH > WATER_LEVEL + 1 || maxH - minH > 1) return null;

      if (
        this.hasStructureAt(sx, sy) ||
        this.hasStructureAt(wx, wy) ||
        bridgeGrid.hasBridgeAt(sx, sy) ||
        bridgeGrid.hasBridgeAt(wx, wy) ||
        isBlockedShoreTile(sx, sy)
      ) {
        return {
          valid: false,
          reason: 'blocked',
          shoreX: sx,
          shoreY: sy,
          waterX: wx,
          waterY: wy,
          dir,
          elevation: maxH
        };
      }

      return {
        valid: true,
        shoreX: sx,
        shoreY: sy,
        waterX: wx,
        waterY: wy,
        dir,
        elevation: maxH
      };
    };

    let blockedFallback: DockPlan | null = null;

    if (!terrain.isWaterTile(tx, ty)) {
      // Tapped shore tile: find adjacent water tile
      for (const dir of orderedDirs(preferredDir)) {
        const [dx, dy] = dirDelta(dir);
        const res = checkPair(tx, ty, tx + dx, ty + dy, dir);
        if (res?.valid) return res;
        if (res && !blockedFallback) blockedFallback = res;
      }
    } else {
      // Tapped water tile: snap to an adjacent shore tile automatically
      for (const dir of orderedDirs(preferredDir)) {
        const [dx, dy] = dirDelta(oppositeDir(dir));
        const res = checkPair(tx + dx, ty + dy, tx, ty, dir);
        if (res?.valid) return res;
        if (res && !blockedFallback) blockedFallback = res;
      }
    }

    return blockedFallback ?? invalid('need_shore');
  }

  public placeDock(plan: DockPlan, trees: TreeSystem): Dock | null {
    if (!plan.valid) return null;
    const id = this.nextDockId++;
    const dock: Dock = {
      id,
      name: `Dock #${id}`,
      shoreX: plan.shoreX,
      shoreY: plan.shoreY,
      waterX: plan.waterX,
      waterY: plan.waterY,
      dir: plan.dir,
      elevation: plan.elevation
    };
    this.docks.set(id, dock);
    this.tileToDock[this.idx(plan.shoreX, plan.shoreY)] = id;
    this.tileToDock[this.idx(plan.waterX, plan.waterY)] = id;
    trees.clearTile(plan.shoreX, plan.shoreY);
    return dock;
  }

  public removeDock(id: number): Dock | undefined {
    const dock = this.docks.get(id);
    if (!dock) return undefined;
    if (this.tileToDock[this.idx(dock.shoreX, dock.shoreY)] === id) {
      this.tileToDock[this.idx(dock.shoreX, dock.shoreY)] = 0;
    }
    if (this.tileToDock[this.idx(dock.waterX, dock.waterY)] === id) {
      this.tileToDock[this.idx(dock.waterX, dock.waterY)] = 0;
    }
    this.docks.delete(id);
    return dock;
  }

  public canPlaceShipDepot(
    tx: number,
    ty: number,
    dir: DepotDir,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): boolean {
    if (!terrain.isValidTile(tx, ty)) return false;
    if (!terrain.isWaterTile(tx, ty)) return false;
    if (this.hasStructureAt(tx, ty) || bridgeGrid.hasBridgeAt(tx, ty)) return false;

    const [dx, dy] = dirDelta(dir);
    const ex = tx + dx;
    const ey = ty + dy;
    if (!terrain.isValidTile(ex, ey) || !terrain.isWaterTile(ex, ey)) return false;
    return true;
  }

  public placeShipDepot(tx: number, ty: number, dir: DepotDir): ShipDepot {
    const id = this.nextDepotId++;
    const depot: ShipDepot = {
      id,
      tx,
      ty,
      dir,
      elevation: WATER_LEVEL
    };
    this.depots.set(id, depot);
    this.tileToDepot[this.idx(tx, ty)] = id;
    return depot;
  }

  public removeShipDepot(id: number): ShipDepot | undefined {
    const depot = this.depots.get(id);
    if (!depot) return undefined;
    if (this.tileToDepot[this.idx(depot.tx, depot.ty)] === id) {
      this.tileToDepot[this.idx(depot.tx, depot.ty)] = 0;
    }
    this.depots.delete(id);
    return depot;
  }

  public canPlaceBuoy(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    bridgeGrid: BridgeGrid
  ): boolean {
    if (!terrain.isValidTile(tx, ty)) return false;
    if (!terrain.isWaterTile(tx, ty)) return false;
    if (this.hasStructureAt(tx, ty) || bridgeGrid.hasBridgeAt(tx, ty)) return false;
    return true;
  }

  public placeBuoy(tx: number, ty: number): Buoy {
    const id = this.nextBuoyId++;
    const buoy: Buoy = {
      id,
      name: `Buoy #${id}`,
      tx,
      ty
    };
    this.buoys.set(id, buoy);
    this.tileToBuoy[this.idx(tx, ty)] = id;
    return buoy;
  }

  public removeBuoy(id: number): Buoy | undefined {
    const buoy = this.buoys.get(id);
    if (!buoy) return undefined;
    if (this.tileToBuoy[this.idx(buoy.tx, buoy.ty)] === id) {
      this.tileToBuoy[this.idx(buoy.tx, buoy.ty)] = 0;
    }
    this.buoys.delete(id);
    return buoy;
  }

  public clear(): void {
    this.docks.clear();
    this.depots.clear();
    this.buoys.clear();
    this.tileToDock.fill(0);
    this.tileToDepot.fill(0);
    this.tileToBuoy.fill(0);
    this.nextDockId = 1;
    this.nextDepotId = 1;
    this.nextBuoyId = 1;
  }
}
