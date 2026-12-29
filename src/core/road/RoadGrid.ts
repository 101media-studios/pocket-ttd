import { RailGrid, TRACK_X, TRACK_Y } from '../rail/RailGrid';

export const ROAD_N = 1 << 0; // 1
export const ROAD_E = 1 << 1; // 2
export const ROAD_S = 1 << 2; // 4
export const ROAD_W = 1 << 3; // 8

export const ROAD_NS = ROAD_N | ROAD_S;
export const ROAD_EW = ROAD_E | ROAD_W;

export type RoadBit = typeof ROAD_N | typeof ROAD_E | typeof ROAD_S | typeof ROAD_W;

export interface CrossingLight {
  tx: number;
  ty: number;
  /** True while a train is approaching or occupying this level crossing */
  activeRed: boolean;
}

export class RoadGrid {
  public readonly width: number;
  public readonly height: number;
  private readonly masks: Uint8Array;
  private readonly crossingLights = new Map<number, CrossingLight>();

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.masks = new Uint8Array(width * height);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getBits(tx: number, ty: number): number {
    if (!this.isValid(tx, ty)) return 0;
    return this.masks[ty * this.width + tx];
  }

  public hasRoad(tx: number, ty: number, mask?: number): boolean {
    const bits = this.getBits(tx, ty);
    if (mask === undefined) return bits !== 0;
    return (bits & mask) === mask;
  }

  public addRoad(tx: number, ty: number, mask: number): void {
    if (!this.isValid(tx, ty)) return;
    this.masks[ty * this.width + tx] |= mask & 0x0f;
  }

  public removeRoad(tx: number, ty: number, mask?: number): void {
    if (!this.isValid(tx, ty)) return;
    const idx = ty * this.width + tx;
    if (mask === undefined) {
      this.masks[idx] = 0;
      this.crossingLights.delete(idx);
    } else {
      this.masks[idx] &= ~(mask & 0x0f);
      if (this.masks[idx] === 0) {
        this.crossingLights.delete(idx);
      }
    }
  }

  public isLevelCrossing(tx: number, ty: number, railGrid: RailGrid): boolean {
    const rMask = this.getBits(tx, ty);
    const tMask = railGrid.getBits(tx, ty);
    return (
      (tMask === TRACK_X && rMask === ROAD_NS) ||
      (tMask === TRACK_Y && rMask === ROAD_EW)
    );
  }

  public hasCrossingLight(tx: number, ty: number): boolean {
    if (!this.isValid(tx, ty)) return false;
    return this.crossingLights.has(ty * this.width + tx);
  }

  public getCrossingLight(tx: number, ty: number): CrossingLight | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    return this.crossingLights.get(ty * this.width + tx);
  }

  public getAllCrossingLights(): CrossingLight[] {
    return Array.from(this.crossingLights.values());
  }

  public addCrossingLight(tx: number, ty: number, railGrid: RailGrid): boolean {
    if (!this.isValid(tx, ty) || !this.isLevelCrossing(tx, ty, railGrid)) {
      return false;
    }
    const idx = ty * this.width + tx;
    if (!this.crossingLights.has(idx)) {
      this.crossingLights.set(idx, { tx, ty, activeRed: false });
    }
    return true;
  }

  public removeCrossingLight(tx: number, ty: number): boolean {
    if (!this.isValid(tx, ty)) return false;
    return this.crossingLights.delete(ty * this.width + tx);
  }

  public pruneInvalidCrossingLights(railGrid: RailGrid): boolean {
    let removed = false;
    for (const [idx, light] of Array.from(this.crossingLights.entries())) {
      if (!this.isLevelCrossing(light.tx, light.ty, railGrid)) {
        this.crossingLights.delete(idx);
        removed = true;
      }
    }
    return removed;
  }

  public clear(): void {
    this.masks.fill(0);
    this.crossingLights.clear();
  }
}
