import { BridgeGrid, type BridgeSpan } from '../world/BridgeGrid';
import { TerrainGrid, WATER_LEVEL } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';
import {
  RailGrid,
  TRACK_NE,
  TRACK_NW,
  TRACK_SE,
  TRACK_SW,
  TRACK_X,
  TRACK_Y,
  type TrackBit
} from './RailGrid';

export const TRACK_TILE_COST = 60;
export const WOOD_BRIDGE_TILE_COST = 180;
const MAX_BRIDGE_LENGTH = 18;

type EdgeDir = 'N' | 'E' | 'S' | 'W';

export interface PlannedTrackTile {
  tx: number;
  ty: number;
  bit: TrackBit;
  alreadyBuilt: boolean;
}

export interface RailPlan {
  valid: boolean;
  reason?: 'water' | 'slope' | 'bridge';
  tracks: PlannedTrackTile[];
  bridges: Array<Omit<BridgeSpan, 'id'>>;
  trackCost: number;
  bridgeCost: number;
  treeCost: number;
  totalCost: number;
}

function pairToTrackBit(a: EdgeDir, b: EdgeDir): TrackBit {
  const pair = [a, b].sort().join('');
  switch (pair) {
    case 'EW':
      return TRACK_X;
    case 'NS':
      return TRACK_Y;
    case 'NW':
      return TRACK_NW;
    case 'EN':
      return TRACK_NE;
    case 'ES':
      return TRACK_SE;
    case 'SW':
      return TRACK_SW;
    default:
      return TRACK_X;
  }
}

function stepDir(fromX: number, fromY: number, toX: number, toY: number): EdgeDir {
  if (toX > fromX) return 'E';
  if (toX < fromX) return 'W';
  if (toY > fromY) return 'S';
  return 'N';
}

function oppositeDir(dir: EdgeDir): EdgeDir {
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

function getConnectedEdges(
  tx: number,
  ty: number,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid
): EdgeDir[] {
  const edges = new Set<EdgeDir>();
  const mask = railGrid.getBits(tx, ty);

  if (mask & TRACK_X) {
    edges.add('E');
    edges.add('W');
  }
  if (mask & TRACK_Y) {
    edges.add('N');
    edges.add('S');
  }
  if (mask & TRACK_NW) {
    edges.add('N');
    edges.add('W');
  }
  if (mask & TRACK_NE) {
    edges.add('N');
    edges.add('E');
  }
  if (mask & TRACK_SE) {
    edges.add('S');
    edges.add('E');
  }
  if (mask & TRACK_SW) {
    edges.add('S');
    edges.add('W');
  }

  // Also detect adjacent bridge ends connecting into this tile
  if (bridgeGrid.getSpanAt(tx - 1, ty)?.axis === 'x') edges.add('W');
  if (bridgeGrid.getSpanAt(tx + 1, ty)?.axis === 'x') edges.add('E');
  if (bridgeGrid.getSpanAt(tx, ty - 1)?.axis === 'y') edges.add('N');
  if (bridgeGrid.getSpanAt(tx, ty + 1)?.axis === 'y') edges.add('S');

  return Array.from(edges);
}

function pickConnectionEdge(existingEdges: EdgeDir[], travelDir: EdgeDir): EdgeDir {
  const straight = oppositeDir(travelDir);
  if (existingEdges.includes(straight)) {
    return straight;
  }
  const turn = existingEdges.find((e) => e !== travelDir);
  return turn ?? straight;
}

function buildDiagonalPath(
  sx: number,
  sy: number,
  ex: number,
  ey: number
): Array<{ tx: number; ty: number }> {
  const path: Array<{ tx: number; ty: number }> = [{ tx: sx, ty: sy }];
  let cx = sx;
  let cy = sy;

  const dx = Math.abs(ex - sx);
  const dy = Math.abs(ey - sy);
  const stepX = sx < ex ? 1 : -1;
  const stepY = sy < ey ? 1 : -1;

  // Alternate X and Y steps for true 45-degree TTD diagonal tracks
  let remX = dx;
  let remY = dy;
  let err = dx - dy;

  while (remX > 0 || remY > 0) {
    if (remX > 0 && (remY === 0 || err >= 0)) {
      cx += stepX;
      remX--;
      err -= dy;
    } else {
      cy += stepY;
      remY--;
      err += dx;
    }
    path.push({ tx: cx, ty: cy });
  }

  return path;
}

function isSteepTile(grid: TerrainGrid, tx: number, ty: number): boolean {
  const { nw, ne, se, sw } = grid.getTileCorners(tx, ty);
  return Math.max(nw, ne, se, sw) - Math.min(nw, ne, se, sw) >= 2;
}

function isShoreOrWater(grid: TerrainGrid, tx: number, ty: number): boolean {
  return grid.getTileMinHeight(tx, ty) <= WATER_LEVEL;
}

export function planRailRoute(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  trees: TreeSystem
): RailPlan {
  const empty: RailPlan = {
    valid: false,
    tracks: [],
    bridges: [],
    trackCost: 0,
    bridgeCost: 0,
    treeCost: 0,
    totalCost: 0
  };

  if (!terrain.isValidTile(startX, startY) || !terrain.isValidTile(endX, endY)) {
    return empty;
  }

  const rawPath = buildDiagonalPath(startX, startY, endX, endY);
  const items: Array<{ tx: number; ty: number; bit: TrackBit; isWater: boolean }> = [];

  for (let i = 0; i < rawPath.length; i++) {
    const cur = rawPath[i];
    let bit: TrackBit = TRACK_X;

    if (rawPath.length === 1) {
      bit = TRACK_X;
    } else if (i === 0) {
      const next = rawPath[1];
      const outDir = stepDir(cur.tx, cur.ty, next.tx, next.ty);
      const existing = getConnectedEdges(cur.tx, cur.ty, railGrid, bridgeGrid);
      const inDir = pickConnectionEdge(existing, outDir);
      bit = pairToTrackBit(inDir, outDir);
    } else if (i === rawPath.length - 1) {
      const prev = rawPath[i - 1];
      const inDir = oppositeDir(stepDir(prev.tx, prev.ty, cur.tx, cur.ty));
      const existing = getConnectedEdges(cur.tx, cur.ty, railGrid, bridgeGrid);
      const outDir = pickConnectionEdge(existing, inDir);
      bit = pairToTrackBit(inDir, outDir);
    } else {
      const prev = rawPath[i - 1];
      const next = rawPath[i + 1];
      const inDir = oppositeDir(stepDir(prev.tx, prev.ty, cur.tx, cur.ty));
      const outDir = stepDir(cur.tx, cur.ty, next.tx, next.ty);
      bit = pairToTrackBit(inDir, outDir);
    }

    items.push({
      tx: cur.tx,
      ty: cur.ty,
      bit,
      isWater: terrain.isWaterTile(cur.tx, cur.ty)
    });
  }

  // Pre-detect bridge spans, expanding over coastal slopes so bridges land flush on dry ground
  const bridgeRanges: Array<{ start: number; end: number; bit: TrackBit }> = [];
  let idx = 0;
  while (idx < items.length) {
    if (!items[idx].isWater) {
      idx++;
      continue;
    }
    const bit = items[idx].bit;
    let start = idx;
    while (idx < items.length && items[idx].isWater && items[idx].bit === bit) {
      idx++;
    }
    let end = idx - 1;

    while (
      start > 0 &&
      items[start - 1].bit === bit &&
      isShoreOrWater(terrain, items[start - 1].tx, items[start - 1].ty)
    ) {
      start--;
    }
    while (
      end < items.length - 1 &&
      items[end + 1].bit === bit &&
      isShoreOrWater(terrain, items[end + 1].tx, items[end + 1].ty)
    ) {
      end++;
    }

    bridgeRanges.push({ start, end, bit });
    idx = Math.max(idx, end + 1);
  }

  const tracks: PlannedTrackTile[] = [];
  const bridges: Array<Omit<BridgeSpan, 'id'>> = [];
  let trackCost = 0;
  let bridgeCost = 0;
  let treeCost = 0;
  let valid = true;
  let reason: RailPlan['reason'];

  const rangeByStart = new Map(bridgeRanges.map((r) => [r.start, r]));

  let i = 0;
  while (i < items.length) {
    const range = rangeByStart.get(i);
    if (range) {
      const spanLen = range.end - range.start + 1;
      const isStraight = range.bit === TRACK_X || range.bit === TRACK_Y;
      const hasValidAnchors =
        isStraight &&
        spanLen <= MAX_BRIDGE_LENGTH &&
        range.start > 0 &&
        range.end < items.length - 1;

      if (!hasValidAnchors) {
        valid = false;
        reason = 'water';
        i = range.end + 1;
        continue;
      }

      const beforeTile = items[range.start - 1];
      const afterTile = items[range.end + 1];
      const elevBefore = terrain.getTileMinHeight(beforeTile.tx, beforeTile.ty);
      const elevAfter = terrain.getTileMinHeight(afterTile.tx, afterTile.ty);

      let bridgeBlocked = false;
      for (let k = range.start; k <= range.end; k++) {
        if (bridgeGrid.hasBridgeAt(items[k].tx, items[k].ty)) {
          bridgeBlocked = true;
          break;
        }
      }

      if (bridgeBlocked) {
        valid = false;
        reason = 'bridge';
        i = range.end + 1;
        continue;
      }

      bridges.push({
        mode: 'rail',
        axis: range.bit === TRACK_X ? 'x' : 'y',
        era: 'wood',
        startX: items[range.start].tx,
        startY: items[range.start].ty,
        endX: items[range.end].tx,
        endY: items[range.end].ty,
        elevation: Math.max(2, Math.min(elevBefore, elevAfter))
      });
      bridgeCost += spanLen * WOOD_BRIDGE_TILE_COST;
      i = range.end + 1;
      continue;
    }

    const item = items[i];
    if (isSteepTile(terrain, item.tx, item.ty)) {
      valid = false;
      reason = 'slope';
    } else if (bridgeGrid.hasBridgeAt(item.tx, item.ty)) {
      valid = false;
      reason = 'bridge';
    }

    const alreadyBuilt = railGrid.hasTrack(item.tx, item.ty, item.bit);
    tracks.push({
      tx: item.tx,
      ty: item.ty,
      bit: item.bit,
      alreadyBuilt
    });

    if (!alreadyBuilt) {
      trackCost += TRACK_TILE_COST;
      treeCost += trees.getClearCost(item.tx, item.ty);
    }
    i++;
  }

  return {
    valid,
    reason,
    tracks,
    bridges,
    trackCost,
    bridgeCost,
    treeCost,
    totalCost: trackCost + bridgeCost + treeCost
  };
}

export function applyRailPlan(
  plan: RailPlan,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  trees: TreeSystem
): void {
  if (!plan.valid) return;

  for (const t of plan.tracks) {
    if (!t.alreadyBuilt) {
      trees.clearTile(t.tx, t.ty);
      railGrid.addTrack(t.tx, t.ty, t.bit);
    }
  }
  for (const b of plan.bridges) {
    bridgeGrid.addSpan(b);
  }
}
