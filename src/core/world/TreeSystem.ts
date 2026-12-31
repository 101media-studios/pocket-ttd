import { getTreeSpeciesByCode, TREE_SPECIES } from '../../data/trees';
import { TerrainGrid } from './TerrainGrid';
import { ECONOMY } from '../../data/economy';

function hashTile(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function forestNoise(x: number, y: number, seed: number): number {
  const sx = x * 0.14;
  const sy = y * 0.14;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const fx = sx - ix;
  const fy = sy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hashTile(ix, iy, seed);
  const b = hashTile(ix + 1, iy, seed);
  const c = hashTile(ix, iy + 1, seed);
  const d = hashTile(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export class TreeSystem {
  public readonly width: number;
  public readonly height: number;
  public readonly treeType: Uint8Array;
  public readonly growthStage: Uint8Array;
  public readonly treeCount: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    const total = width * height;
    this.treeType = new Uint8Array(total);
    this.growthStage = new Uint8Array(total);
    this.treeCount = new Uint8Array(total);
  }

  public getIndex(tx: number, ty: number): number {
    return ty * this.width + tx;
  }

  public hasTrees(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return false;
    return this.treeType[this.getIndex(tx, ty)] > 0;
  }

  public getClearCost(tx: number, ty: number): number {
    if (!this.hasTrees(tx, ty)) return 0;
    const idx = this.getIndex(tx, ty);
    const species = getTreeSpeciesByCode(this.treeType[idx]);
    return (species?.clearCost ?? ECONOMY.terrain.clearTree) * this.treeCount[idx];
  }

  public clearTile(tx: number, ty: number): number {
    const cost = this.getClearCost(tx, ty);
    if (cost > 0) {
      const idx = this.getIndex(tx, ty);
      this.treeType[idx] = 0;
      this.growthStage[idx] = 0;
      this.treeCount[idx] = 0;
    }
    return cost;
  }

  public populateInitialForests(grid: TerrainGrid, seed: number): void {
    this.treeType.fill(0);
    this.growthStage.fill(0);
    this.treeCount.fill(0);

    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        if (grid.isWaterTile(tx, ty)) continue;

        const { nw, ne, se, sw } = grid.getTileCorners(tx, ty);
        const minH = Math.min(nw, ne, se, sw);
        const maxH = Math.max(nw, ne, se, sw);
        if (maxH - minH >= 2 || minH < 2 || maxH > 7) continue;

        const density = forestNoise(tx, ty, seed + 701);
        const jitter = hashTile(tx, ty, seed + 919);

        if (density + jitter * 0.25 < 0.72) continue;

        const candidates = TREE_SPECIES.filter(
          (s) => minH >= s.minElev && maxH <= s.maxElev
        );
        if (candidates.length === 0) continue;

        const speciesRoll = hashTile(tx, ty, seed + 1231);
        const chosen = candidates[Math.floor(speciesRoll * candidates.length)];
        const idx = this.getIndex(tx, ty);

        this.treeType[idx] = chosen.code;
        this.growthStage[idx] = 2 + Math.floor(hashTile(tx, ty, seed + 1511) * 3); // 2..4
        this.treeCount[idx] = density > 0.72 ? 2 : 1;
      }
    }
  }

  public tickMonthlyGrowth(
    grid: TerrainGrid,
    tickSeed: number,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): boolean {
    let changed = false;
    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        const idx = this.getIndex(tx, ty);
        const type = this.treeType[idx];
        if (type === 0) continue;

        if (isBlockedTile?.(tx, ty)) {
          this.treeType[idx] = 0;
          this.growthStage[idx] = 0;
          this.treeCount[idx] = 0;
          changed = true;
          continue;
        }

        if (this.growthStage[idx] < 4 && hashTile(tx, ty, tickSeed) < 0.15) {
          this.growthStage[idx]++;
          changed = true;
        } else if (this.growthStage[idx] === 4 && hashTile(tx, ty, tickSeed + 17) < 0.01) {
          const dx = hashTile(tx, ty, tickSeed + 31) < 0.5 ? -1 : 1;
          const dy = hashTile(tx, ty, tickSeed + 47) < 0.5 ? -1 : 1;
          const nx = tx + dx;
          const ny = ty + dy;
          if (
            grid.isValidTile(nx, ny) &&
            !this.hasTrees(nx, ny) &&
            !grid.isWaterTile(nx, ny) &&
            !isBlockedTile?.(nx, ny)
          ) {
            const { nw, ne, se, sw } = grid.getTileCorners(nx, ny);
            const minH = Math.min(nw, ne, se, sw);
            const maxH = Math.max(nw, ne, se, sw);
            if (maxH - minH < 2 && minH >= 2 && maxH <= 7) {
              const nIdx = this.getIndex(nx, ny);
              this.treeType[nIdx] = type;
              this.growthStage[nIdx] = 1;
              this.treeCount[nIdx] = 1;
              changed = true;
            }
          }
        }
      }
    }
    return changed;
  }
}
