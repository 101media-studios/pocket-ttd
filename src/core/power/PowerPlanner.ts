import { ECONOMY } from '../../data/economy';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TreeSystem } from '../world/TreeSystem';
import {
  POWER_E,
  POWER_N,
  POWER_S,
  POWER_W,
  type PowerGrid
} from './PowerGrid';

export interface PlannedPowerTile {
  tx: number;
  ty: number;
  addBits: number;
  isWaterSpan: boolean;
  alreadyHasLine: boolean;
}

export interface PowerLinePlan {
  valid: boolean;
  reason?: 'building' | 'water_too_wide' | 'no_path';
  tiles: PlannedPowerTile[];
  lineCost: number;
  treeCost: number;
  totalCost: number;
}

const MAX_WATER_SPAN = 5;
const MAX_SEARCH_NODES = 6500;

const STEP_DIRS: ReadonlyArray<{ dx: number; dy: number; outBit: number; inBit: number }> = [
  { dx: 0, dy: -1, outBit: POWER_N, inBit: POWER_S },
  { dx: 1, dy: 0, outBit: POWER_E, inBit: POWER_W },
  { dx: 0, dy: 1, outBit: POWER_S, inBit: POWER_N },
  { dx: -1, dy: 0, outBit: POWER_W, inBit: POWER_E }
];

interface SearchNode {
  tx: number;
  ty: number;
  waterRun: number;
  g: number;
  f: number;
}

export function planPowerLineRoute(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  terrain: TerrainGrid,
  powerGrid: PowerGrid,
  trees: TreeSystem,
  isBlockingBuildingAt: (tx: number, ty: number) => boolean,
  isTransportCorridorAt?: (tx: number, ty: number) => boolean
): PowerLinePlan {
  const invalid = (reason: PowerLinePlan['reason']): PowerLinePlan => ({
    valid: false,
    reason,
    tiles: [],
    lineCost: 0,
    treeCost: 0,
    totalCost: 0
  });

  if (!terrain.isValidTile(startX, startY) || !terrain.isValidTile(endX, endY)) {
    return invalid('no_path');
  }

  const canPylonStand = (tx: number, ty: number): boolean => {
    if (powerGrid.hasSubstationAt(tx, ty)) return true;
    if (isBlockingBuildingAt(tx, ty)) return false;
    return true;
  };

  if (!canPylonStand(startX, startY) || !canPylonStand(endX, endY)) {
    return invalid('building');
  }
  if (terrain.isWaterTile(startX, startY) || terrain.isWaterTile(endX, endY)) {
    return invalid('water_too_wide');
  }

  if (startX === endX && startY === endY) {
    return {
      valid: true,
      tiles: [],
      lineCost: 0,
      treeCost: 0,
      totalCost: 0
    };
  }

  const w = terrain.width;
  const startWater = 0;
  const stateKey = (x: number, y: number, wr: number): number =>
    ((y * w + x) << 3) | wr;

  const open: SearchNode[] = [
    {
      tx: startX,
      ty: startY,
      waterRun: startWater,
      g: 0,
      f: Math.abs(endX - startX) + Math.abs(endY - startY)
    }
  ];
  const bestG = new Map<number, number>();
  const cameFrom = new Map<number, number>();
  const startKey = stateKey(startX, startY, 0);
  bestG.set(startKey, 0);

  let goalKey: number | null = null;
  let expansions = 0;
  let sawWideWater = false;

  while (open.length > 0 && expansions < MAX_SEARCH_NODES) {
    expansions++;
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    const curKey = stateKey(cur.tx, cur.ty, cur.waterRun);

    if (cur.tx === endX && cur.ty === endY) {
      goalKey = curKey;
      break;
    }

    for (const d of STEP_DIRS) {
      const nx = cur.tx + d.dx;
      const ny = cur.ty + d.dy;
      if (!terrain.isValidTile(nx, ny)) continue;
      if (!canPylonStand(nx, ny)) continue;

      const isWater = terrain.isWaterTile(nx, ny);
      const nextWaterRun = isWater ? cur.waterRun + 1 : 0;
      if (nextWaterRun > MAX_WATER_SPAN) {
        sawWideWater = true;
        continue;
      }

      const existing = powerGrid.hasAnyPowerAt(nx, ny);
      const corridorPenalty =
        !existing && !isWater && isTransportCorridorAt?.(nx, ny) ? 0.45 : 0;
      const stepCost = (existing ? 0.35 : isWater ? 2.1 : 1.0) + corridorPenalty;
      const tentativeG = cur.g + stepCost;
      const nKey = stateKey(nx, ny, nextWaterRun);

      if (tentativeG >= (bestG.get(nKey) ?? Infinity)) continue;
      bestG.set(nKey, tentativeG);
      cameFrom.set(nKey, curKey);
      const h = Math.abs(endX - nx) + Math.abs(endY - ny);
      open.push({ tx: nx, ty: ny, waterRun: nextWaterRun, g: tentativeG, f: tentativeG + h });
    }
  }

  if (goalKey === null) {
    return invalid(sawWideWater ? 'water_too_wide' : 'no_path');
  }

  const coords: Array<{ tx: number; ty: number }> = [];
  let trace: number | undefined = goalKey;
  while (trace !== undefined) {
    const tileIdx = trace >> 3;
    coords.push({ tx: tileIdx % w, ty: Math.floor(tileIdx / w) });
    trace = cameFrom.get(trace);
  }
  coords.reverse();

  const bitMap = new Map<number, number>();
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const step = STEP_DIRS.find((d) => a.tx + d.dx === b.tx && a.ty + d.dy === b.ty);
    if (!step) continue;
    const idxA = a.ty * w + a.tx;
    const idxB = b.ty * w + b.tx;
    bitMap.set(idxA, (bitMap.get(idxA) ?? 0) | step.outBit);
    bitMap.set(idxB, (bitMap.get(idxB) ?? 0) | step.inBit);
  }

  const tiles: PlannedPowerTile[] = [];
  let lineCost = 0;
  let treeCost = 0;

  for (const pt of coords) {
    const idx = pt.ty * w + pt.tx;
    const addBits = bitMap.get(idx) ?? 0;
    const currentBits = powerGrid.getBits(pt.tx, pt.ty);
    const isSub = powerGrid.hasSubstationAt(pt.tx, pt.ty);
    const alreadyHasLine = isSub || currentBits !== 0;
    const isWaterSpan = terrain.isWaterTile(pt.tx, pt.ty);

    tiles.push({
      tx: pt.tx,
      ty: pt.ty,
      addBits,
      isWaterSpan,
      alreadyHasLine
    });

    if (!alreadyHasLine) {
      lineCost += isWaterSpan
        ? ECONOMY.power.waterSpanTile
        : ECONOMY.power.lineTile;
      if (!isWaterSpan) {
        treeCost += trees.getClearCost(pt.tx, pt.ty);
      }
    }
  }

  return {
    valid: true,
    tiles,
    lineCost,
    treeCost,
    totalCost: lineCost + treeCost
  };
}

export function applyPowerLinePlan(
  plan: PowerLinePlan,
  powerGrid: PowerGrid,
  trees: TreeSystem
): void {
  if (!plan.valid) return;
  for (const t of plan.tiles) {
    if (!t.isWaterSpan && !powerGrid.hasSubstationAt(t.tx, t.ty)) {
      trees.clearTile(t.tx, t.ty);
    }
    powerGrid.addLineBits(t.tx, t.ty, t.addBits);
  }
  powerGrid.recomputeNetworks();
}
