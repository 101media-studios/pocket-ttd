export interface TileCorners {
  nw: number;
  ne: number;
  se: number;
  sw: number;
}

export const WATER_LEVEL = 1;
export const MAX_HEIGHT = 12;

export class TerrainGrid {
  public readonly width: number;
  public readonly height: number;
  public readonly corners: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.corners = new Uint8Array((width + 1) * (height + 1));
  }

  public isValidTile(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public isValidCorner(cx: number, cy: number): boolean {
    return cx >= 0 && cy >= 0 && cx <= this.width && cy <= this.height;
  }

  public getCorner(cx: number, cy: number): number {
    const x = Math.max(0, Math.min(this.width, cx));
    const y = Math.max(0, Math.min(this.height, cy));
    return this.corners[y * (this.width + 1) + x];
  }

  public setCorner(cx: number, cy: number, value: number): void {
    if (!this.isValidCorner(cx, cy)) return;
    const clamped = Math.max(0, Math.min(MAX_HEIGHT, Math.round(value)));
    this.corners[cy * (this.width + 1) + cx] = clamped;
  }

  public getTileCorners(tx: number, ty: number): TileCorners {
    return {
      nw: this.getCorner(tx, ty),
      ne: this.getCorner(tx + 1, ty),
      se: this.getCorner(tx + 1, ty + 1),
      sw: this.getCorner(tx, ty + 1)
    };
  }

  public getSlopeMask(tx: number, ty: number): number {
    const { nw, ne, se, sw } = this.getTileCorners(tx, ty);
    const minH = Math.min(nw, ne, se, sw);
    return (
      ((nw > minH ? 1 : 0) << 3) |
      ((ne > minH ? 1 : 0) << 2) |
      ((se > minH ? 1 : 0) << 1) |
      (sw > minH ? 1 : 0)
    );
  }

  public getTileMinHeight(tx: number, ty: number): number {
    const { nw, ne, se, sw } = this.getTileCorners(tx, ty);
    return Math.min(nw, ne, se, sw);
  }

  public getTileCenterHeight(tx: number, ty: number): number {
    const { nw, ne, se, sw } = this.getTileCorners(tx, ty);
    return (nw + ne + se + sw) * 0.25;
  }

  public isWaterTile(tx: number, ty: number): boolean {
    const { nw, ne, se, sw } = this.getTileCorners(tx, ty);
    return nw <= WATER_LEVEL && ne <= WATER_LEVEL && se <= WATER_LEVEL && sw <= WATER_LEVEL;
  }
}
