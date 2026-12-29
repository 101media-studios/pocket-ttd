import { BridgeGrid, type BridgeSpan } from '../world/BridgeGrid';
import { TerrainGrid, WATER_LEVEL } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';
import { ECONOMY } from '../../data/economy';
import { StationGrid } from './StationGrid';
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

const MAX_BRIDGE_LENGTH = 18;

type EdgeDir = 'N' | 'E' | 'S' | 'W';

export interface PlannedTrackTile {
  tx: number;
  ty: number;
  bit: TrackBit;
  alreadyBuilt: boolean;
  replaceStubBit?: TrackBit;
}

export interface RailPlan {
  valid: boolean;
  reason?: 'water' | 'slope' | 'bridge' | 'building';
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

  if (bridgeGrid.getSpanAt(tx - 1, ty)?.axis === 'x') edges.add('W');
  if (bridgeGrid.getSpanAt(tx + 1, ty)?.axis === 'x') edges.add('E');
  if (bridgeGrid.getSpanAt(tx, ty - 1)?.axis === 'y') edges.add('N');
  if (bridgeGrid.getSpanAt(tx, ty + 1)?.axis === 'y') edges.add('S');

  return Array.from(edges);
}

/**
 * Finds which neighbor tiles actually connect into (tx, ty) via existing rail or bridge.
 * Used to detect a dead-end stub so turning replaces it cleanly instead of leaving a spike.
 */
function getIncomingNeighborEdges(
  tx: number,
  ty: number,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid
): EdgeDir[] {
  const incoming: EdgeDir[] = [];
  if (
    getConnectedEdges(tx - 1, ty, railGrid, bridgeGrid).includes('E') ||
    bridgeGrid.getSpanAt(tx - 1, ty)?.axis === 'x'
  ) {
    incoming.push('W');
  }
  if (
    getConnectedEdges(tx + 1, ty, railGrid, bridgeGrid).includes('W') ||
    bridgeGrid.getSpanAt(tx + 1, ty)?.axis === 'x'
  ) {
    incoming.push('E');
  }
  if (
    getConnectedEdges(tx, ty - 1, railGrid, bridgeGrid).includes('S') ||
    bridgeGrid.getSpanAt(tx, ty - 1)?.axis === 'y'
  ) {
    incoming.push('N');
  }
  if (
    getConnectedEdges(tx, ty + 1, railGrid, bridgeGrid).includes('N') ||
    bridgeGrid.getSpanAt(tx, ty + 1)?.axis === 'y'
  ) {
    incoming.push('S');
  }
  return incoming;
}

function pickConnectionEdge(existingEdges: EdgeDir[], travelDir: EdgeDir): EdgeDir {
  const straight = oppositeDir(travelDir);
  if (existingEdges.includes(straight)) {
    return straight;
  }
  const turn = existingEdges.find((e) => e !== travelDir);
  return turn ?? straight;
}

function buildTTDPath(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  preferStraightFirst: boolean,
  preferXFirst: boolean
): Array<{ tx: number; ty: number }> {
  const path: Array<{ tx: number; ty: number }> = [{ tx: sx, ty: sy }];
  let cx = sx;
  let cy = sy;

  const dx = Math.abs(ex - sx);
  const dy = Math.abs(ey - sy);
  const stepX = sx < ex ? 1 : -1;
  const stepY = sy < ey ? 1 : -1;

  const diagSteps = Math.min(dx, dy);
  const straightX = dx - diagSteps;
  const straightY = dy - diagSteps;

  const pushStraight = (): void => {
    for (let i = 0; i < straightX; i++) {
      cx += stepX;
      path.push({ tx: cx, ty: cy });
    }
    for (let i = 0; i < straightY; i++) {
      cy += stepY;
      path.push({ tx: cx, ty: cy });
    }
  };

  const pushDiagonal = (): void => {
    for (let i = 0; i < diagSteps; i++) {
      if (preferXFirst) {
        cx += stepX;
        path.push({ tx: cx, ty: cy });
        cy += stepY;
        path.push({ tx: cx, ty: cy });
      } else {
        cy += stepY;
        path.push({ tx: cx, ty: cy });
        cx += stepX;
        path.push({ tx: cx, ty: cy });
      }
    }
  };

  if (preferStraightFirst) {
    pushStraight();
    pushDiagonal();
  } else {
    pushDiagonal();
    pushStraight();
  }

  return path;
}

/**
 * TTD slope rule:
 * - Flat tile: all 6 track bits allowed.
 * - Straight X/Y on 1-level slope: allowed only when aligned straight with the slope.
 * - Diagonal corner cuts (NW/NE/SE/SW) on 1-level slope: allowed ONLY on the flat triangle half.
 */
function canPlaceTrackOnSlope(grid: TerrainGrid, tx: number, ty: number, bit: TrackBit): boolean {
  const { nw, ne, se, sw } = grid.getTileCorners(tx, ty);
  const minH = Math.min(nw, ne, se, sw);
  const maxH = Math.max(nw, ne, se, sw);

  if (maxH === minH) return true;
  if (maxH - minH >= 2) return false;

  switch (bit) {
    case TRACK_X:
      return nw === sw && ne === se;
    case TRACK_Y:
      return nw === ne && sw === se;
    case TRACK_NW:
      return nw === ne && nw === sw;
    case TRACK_NE:
      return ne === nw && ne === se;
    case TRACK_SE:
      return se === sw && se === ne;
    case TRACK_SW:
      return sw === se && sw === nw;
    default:
      return false;
  }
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
  trees: TreeSystem,
  stationGrid: StationGrid,
  isExternalBuildingAt?: (tx: number, ty: number) => boolean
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

  const dx = Math.abs(endX - startX);
  const dy = Math.abs(endY - startY);
  const stepXDir: EdgeDir = endX >= startX ? 'E' : 'W';
  const stepYDir: EdgeDir = endY >= startY ? 'S' : 'N';

  // Choose path order that continues smoothly from any existing track at startTile
  const startIncoming = getIncomingNeighborEdges(startX, startY, railGrid, bridgeGrid);
  let preferStraightFirst = false;
  let preferXFirst = dx >= dy;

  if (startIncoming.length === 1) {
    const forwardDir = oppositeDir(startIncoming[0]);
    if (forwardDir === stepXDir && dx > dy) {
      preferStraightFirst = true;
      preferXFirst = true;
    } else if (forwardDir === stepYDir && dy > dx) {
      preferStraightFirst = true;
      preferXFirst = false;
    } else if (forwardDir === stepXDir) {
      preferXFirst = true;
    } else if (forwardDir === stepYDir) {
      preferXFirst = false;
    }
  }

  const rawPath = buildTTDPath(
    startX,
    startY,
    endX,
    endY,
    preferStraightFirst,
    preferXFirst
  );

  const items: Array<{
    tx: number;
    ty: number;
    bit: TrackBit;
    isWater: boolean;
    replaceStubBit?: TrackBit;
  }> = [];

  for (let i = 0; i < rawPath.length; i++) {
    const cur = rawPath[i];
    let bit: TrackBit = TRACK_X;
    let replaceStubBit: TrackBit | undefined;

    if (rawPath.length === 1) {
      bit = TRACK_X;
    } else if (i === 0) {
      const next = rawPath[1];
      const outDir = stepDir(cur.tx, cur.ty, next.tx, next.ty);
      const incoming = getIncomingNeighborEdges(cur.tx, cur.ty, railGrid, bridgeGrid);
      const existing = incoming.length > 0
        ? incoming
        : getConnectedEdges(cur.tx, cur.ty, railGrid, bridgeGrid);
      const inDir = pickConnectionEdge(existing, outDir);
      bit = pairToTrackBit(inDir, outDir);

      // If start tile is a single dead-end straight stub, replace it cleanly with the turn
      const currentMask = railGrid.getBits(cur.tx, cur.ty);
      if (
        incoming.length === 1 &&
        (currentMask === TRACK_X || currentMask === TRACK_Y) &&
        currentMask !== bit
      ) {
        replaceStubBit = currentMask as TrackBit;
      }
    } else if (i === rawPath.length - 1) {
      const prev = rawPath[i - 1];
      const inDir = oppositeDir(stepDir(prev.tx, prev.ty, cur.tx, cur.ty));
      const incoming = getIncomingNeighborEdges(cur.tx, cur.ty, railGrid, bridgeGrid);
      const existing = incoming.length > 0
        ? incoming
        : getConnectedEdges(cur.tx, cur.ty, railGrid, bridgeGrid);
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
      isWater: terrain.isWaterTile(cur.tx, cur.ty),
      replaceStubBit
    });
  }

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
      bridgeCost += spanLen * ECONOMY.rail.bridges.wood;
      i = range.end + 1;
      continue;
    }

    const item = items[i];
    if (!canPlaceTrackOnSlope(terrain, item.tx, item.ty, item.bit)) {
      valid = false;
      reason = 'slope';
    } else if (bridgeGrid.hasBridgeAt(item.tx, item.ty)) {
      valid = false;
      reason = 'bridge';
    } else if (stationGrid.hasStructureAt(item.tx, item.ty)) {
      const st = stationGrid.getStationAt(item.tx, item.ty);
      const dep = stationGrid.getDepotAt(item.tx, item.ty);
      const stationBit = st ? (st.axis === 'x' ? TRACK_X : TRACK_Y) : 0;
      const depotBit = dep ? (dep.dir === 'E' || dep.dir === 'W' ? TRACK_X : TRACK_Y) : 0;
      if ((st && item.bit !== stationBit) || (dep && item.bit !== depotBit)) {
        valid = false;
        reason = 'building';
      }
    } else if (isExternalBuildingAt?.(item.tx, item.ty)) {
      valid = false;
      reason = 'building';
    }

    const alreadyBuilt = railGrid.hasTrack(item.tx, item.ty, item.bit);
    tracks.push({
      tx: item.tx,
      ty: item.ty,
      bit: item.bit,
      alreadyBuilt,
      replaceStubBit: item.replaceStubBit
    });

    if (!alreadyBuilt) {
      trackCost += ECONOMY.rail.trackTile;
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
    if (t.replaceStubBit !== undefined) {
      railGrid.removeTrack(t.tx, t.ty, t.replaceStubBit);
    }
    if (!t.alreadyBuilt) {
      trees.clearTile(t.tx, t.ty);
      railGrid.addTrack(t.tx, t.ty, t.bit);
    }
  }
  for (const b of plan.bridges) {
    bridgeGrid.addSpan(b);
  }
}
