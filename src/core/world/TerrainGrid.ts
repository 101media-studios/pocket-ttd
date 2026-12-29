import { ECONOMY } from '../../data/economy';
export interface TileCorners {
  nw: number;
  ne: number;
  se: number;
  sw: number;
}

export interface CornerChange {
  cx: number;
  cy: number;
  oldH: number;
  newH: number;
}

export interface TerraformPlan {
  valid: boolean;
  changes: CornerChange[];
  affectedTiles: Array<{ tx: number; ty: number }>;
  earthCost: number;
}

export const WATER_LEVEL = 1;
export const MAX_HEIGHT = 12;
export const TERRAFORM_CORNER_COST = 45;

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

  public planTerraformCorner(cx: number, cy: number, delta: 1 | -1): TerraformPlan {
    if (!this.isValidCorner(cx, cy)) {
      return { valid: false, changes: [], affectedTiles: [], earthCost: 0 };
    }

    const stride = this.width + 1;
    const startH = this.corners[cy * stride + cx];
    const targetH = startH + delta;
    if (targetH < 0 || targetH > MAX_HEIGHT) {
      return { valid: false, changes: [], affectedTiles: [], earthCost: 0 };
    }

    const temp = new Uint8Array(this.corners);
    const queue: Array<[number, number]> = [[cx, cy]];
    temp[cy * stride + cx] = targetH;

    const dirs: ReadonlyArray<[number, number]> = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1]
    ];

    let head = 0;
    while (head < queue.length) {
      const [qx, qy] = queue[head++];
      const qh = temp[qy * stride + qx];

      for (const [dx, dy] of dirs) {
        const nx = qx + dx;
        const ny = qy + dy;
        if (!this.isValidCorner(nx, ny)) continue;
        const nIdx = ny * stride + nx;
        const nh = temp[nIdx];

        if (delta === 1 && nh < qh - 1) {
          temp[nIdx] = qh - 1;
          queue.push([nx, ny]);
        } else if (delta === -1 && nh > qh + 1) {
          temp[nIdx] = qh + 1;
          queue.push([nx, ny]);
        }
      }
    }

    const changes: CornerChange[] = [];
    const tileSet = new Set<number>();

    for (let y = 0; y <= this.height; y++) {
      for (let x = 0; x <= this.width; x++) {
        const idx = y * stride + x;
        if (temp[idx] !== this.corners[idx]) {
          changes.push({ cx: x, cy: y, oldH: this.corners[idx], newH: temp[idx] });
          for (let ty = y - 1; ty <= y; ty++) {
            for (let tx = x - 1; tx <= x; tx++) {
              if (this.isValidTile(tx, ty)) {
                tileSet.add(ty * this.width + tx);
              }
            }
          }
        }
      }
    }

    const affectedTiles = Array.from(tileSet).map((tIdx) => ({
      tx: tIdx % this.width,
      ty: Math.floor(tIdx / this.width)
    }));

    return {
      valid: changes.length > 0,
      changes,
      affectedTiles,
      earthCost: changes.length * ECONOMY.terrain.terraformCorner
    };
  }

  public applyTerraformPlan(plan: TerraformPlan): void {
    if (!plan.valid) return;
    const stride = this.width + 1;
    for (const c of plan.changes) {
      this.corners[c.cy * stride + c.cx] = c.newH;
    }
  }
}
