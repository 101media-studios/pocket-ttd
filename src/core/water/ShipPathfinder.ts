import type { TerrainGrid } from '../world/TerrainGrid';
import type { WaterStructureGrid } from './WaterStructureGrid';

export interface WaterWaypoint {
  tx: number;
  ty: number;
}

const SQRT2 = Math.SQRT2;
const MAX_EXPANSIONS = 14000;

const DIRS_8: ReadonlyArray<{ dx: number; dy: number; cost: number }> = [
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 1, dy: -1, cost: SQRT2 },
  { dx: 1, dy: 1, cost: SQRT2 },
  { dx: -1, dy: 1, cost: SQRT2 },
  { dx: -1, dy: -1, cost: SQRT2 }
];

interface HeapItem {
  key: number;
  tx: number;
  ty: number;
  g: number;
  f: number;
}

class MinHeap {
  private readonly items: HeapItem[] = [];

  public get length(): number {
    return this.items.length;
  }

  public push(item: HeapItem): void {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.items[p].f <= this.items[i].f) break;
      const tmp = this.items[p];
      this.items[p] = this.items[i];
      this.items[i] = tmp;
      i = p;
    }
  }

  public pop(): HeapItem | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const len = this.items.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < len && this.items[l].f < this.items[smallest].f) smallest = l;
        if (r < len && this.items[r].f < this.items[smallest].f) smallest = r;
        if (smallest === i) break;
        const tmp = this.items[i];
        this.items[i] = this.items[smallest];
        this.items[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}

function octileHeuristic(x0: number, y0: number, x1: number, y1: number): number {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
}

/**
 * 8-directional A* across navigable water tiles.
 * - All bridges are freely passable underneath.
 * - Diagonal steps require both adjacent cardinal tiles to be water (no corner clipping).
 */
export function findWaterRoute(
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  terrain: TerrainGrid,
  waterGrid?: WaterStructureGrid
): WaterWaypoint[] | null {
  if (!terrain.isValidTile(startX, startY) || !terrain.isValidTile(goalX, goalY)) {
    return null;
  }
  if (!terrain.isWaterTile(startX, startY) || !terrain.isWaterTile(goalX, goalY)) {
    return null;
  }
  if (startX === goalX && startY === goalY) {
    return [{ tx: startX, ty: startY }];
  }

  const w = terrain.width;
  const toKey = (x: number, y: number): number => y * w + x;
  const startKey = toKey(startX, startY);
  const goalKey = toKey(goalX, goalY);

  const bestG = new Map<number, number>();
  const cameFrom = new Map<number, number>();
  const open = new MinHeap();

  bestG.set(startKey, 0);
  open.push({
    key: startKey,
    tx: startX,
    ty: startY,
    g: 0,
    f: octileHeuristic(startX, startY, goalX, goalY)
  });

  let expansions = 0;

  while (open.length > 0 && expansions < MAX_EXPANSIONS) {
    const cur = open.pop()!;
    expansions++;

    if (cur.key === goalKey) {
      const path: WaterWaypoint[] = [];
      let trace: number | undefined = goalKey;
      while (trace !== undefined) {
        path.push({ tx: trace % w, ty: Math.floor(trace / w) });
        trace = cameFrom.get(trace);
      }
      path.reverse();
      return path;
    }

    const recorded = bestG.get(cur.key);
    if (recorded !== undefined && cur.g > recorded + 1e-6) continue;

    for (const d of DIRS_8) {
      const nx = cur.tx + d.dx;
      const ny = cur.ty + d.dy;
      if (!terrain.isValidTile(nx, ny) || !terrain.isWaterTile(nx, ny)) continue;

      if (d.dx !== 0 && d.dy !== 0) {
        if (
          !terrain.isWaterTile(cur.tx + d.dx, cur.ty) ||
          !terrain.isWaterTile(cur.tx, cur.ty + d.dy)
        ) {
          continue;
        }
      }

      const nKey = toKey(nx, ny);
      let stepCost = d.cost;
      if (nKey !== goalKey && waterGrid?.getShipDepotAt(nx, ny)) {
        stepCost += 1.8;
      }

      const tentativeG = cur.g + stepCost;
      if (tentativeG >= (bestG.get(nKey) ?? Infinity)) continue;

      bestG.set(nKey, tentativeG);
      cameFrom.set(nKey, cur.key);
      open.push({
        key: nKey,
        tx: nx,
        ty: ny,
        g: tentativeG,
        f: tentativeG + octileHeuristic(nx, ny, goalX, goalY) * 1.03
      });
    }
  }

  return null;
}
