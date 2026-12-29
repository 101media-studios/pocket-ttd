export const TRACK_X = 1 << 0;  // West <-> East
export const TRACK_Y = 1 << 1;  // North <-> South
export const TRACK_NW = 1 << 2; // North <-> West
export const TRACK_NE = 1 << 3; // North <-> East
export const TRACK_SE = 1 << 4; // South <-> East
export const TRACK_SW = 1 << 5; // South <-> West

export type TrackBit =
  | typeof TRACK_X
  | typeof TRACK_Y
  | typeof TRACK_NW
  | typeof TRACK_NE
  | typeof TRACK_SE
  | typeof TRACK_SW;

export class RailGrid {
  public readonly width: number;
  public readonly height: number;
  public readonly bits: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.bits = new Uint8Array(width * height);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getBits(tx: number, ty: number): number {
    if (!this.isValid(tx, ty)) return 0;
    return this.bits[ty * this.width + tx];
  }

  public hasTrack(tx: number, ty: number, bit?: TrackBit): boolean {
    const mask = this.getBits(tx, ty);
    return bit === undefined ? mask !== 0 : (mask & bit) !== 0;
  }

  public addTrack(tx: number, ty: number, bit: TrackBit): boolean {
    if (!this.isValid(tx, ty)) return false;
    const idx = ty * this.width + tx;
    const before = this.bits[idx];
    this.bits[idx] = before | bit;
    return this.bits[idx] !== before;
  }

  public removeTrack(tx: number, ty: number, bit?: TrackBit): boolean {
    if (!this.isValid(tx, ty)) return false;
    const idx = ty * this.width + tx;
    const before = this.bits[idx];
    this.bits[idx] = bit === undefined ? 0 : before & ~bit;
    return this.bits[idx] !== before;
  }

  public clear(): void {
    this.bits.fill(0);
  }
}
