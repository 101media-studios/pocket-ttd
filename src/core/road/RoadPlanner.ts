import { ECONOMY } from '../../data/economy';
import { RailGrid, TRACK_X, TRACK_Y } from '../rail/RailGrid';
import { StationGrid } from '../rail/StationGrid';
import { BridgeGrid, type BridgeSpan } from '../world/BridgeGrid';
import { TerrainGrid, WATER_LEVEL } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';
import type { TunnelGrid } from '../world/TunnelGrid';
import { ROAD_E, ROAD_EW, ROAD_N, ROAD_NS, ROAD_S, ROAD_W, RoadGrid } from './RoadGrid';

const MAX_ROAD_BRIDGE_LENGTH = 18;
const MAX_ASTAR_EXPANSIONS = 5500;

type EdgeDir = 'N' | 'E' | 'S' | 'W';
const ALL_DIRS: readonly EdgeDir[] = ['N', 'E', 'S', 'W'];

export interface PlannedRoadTile {
  tx: number;
  ty: number;
  mask: number;
  alreadyBuilt: boolean;
}

export interface RoadPlan {
  valid: boolean;
  reason?: 'water' | 'slope' | 'bridge' | 'building' | 'rail';
  tiles: PlannedRoadTile[];
  bridges: Array<Omit<BridgeSpan, 'id'>>;
  roadCost: number;
  bridgeCost: number;
  treeCost: number;
  totalCost: number;
}

function dirToBit(dir: EdgeDir): number {
  switch (dir) {
    case 'N':
      return ROAD_N;
    case 'E':
      return ROAD_E;
    case 'S':
      return ROAD_S;
    case 'W':
      return ROAD_W;
  }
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

function stepTile(tx: number, ty: number, dir: EdgeDir): [number, number] {
  switch (dir) {
    case 'N':
      return [tx, ty - 1];
    case 'S':
      return [tx, ty + 1];
    case 'E':
      return [tx + 1, ty];
    case 'W':
      return [tx - 1, ty];
  }
}

function stepDir(fromX: number, fromY: number, toX: number, toY: number): EdgeDir {
  if (toX > fromX) return 'E';
  if (toX < fromX) return 'W';
  if (toY > fromY) return 'S';
  return 'N';
}

function isShoreOrWater(terrain: TerrainGrid, tx: number, ty: number): boolean {
  return terrain.getTileMinHeight(tx, ty) <= WATER_LEVEL;
}

/**
 * Straight roads (N-S or E-W) can climb clean 1-level slopes aligned with their axis.
 * 90-degree corners, T-junctions, and 4-way crossroads require flat terrain.
 */
export function canPlaceRoadOnSlope(
  terrain: TerrainGrid,
  tx: number,
  ty: number,
  mask: number
): boolean {
  const { nw, ne, se, sw } = terrain.getTileCorners(tx, ty);
  const minH = Math.min(nw, ne, se, sw);
  const maxH = Math.max(nw, ne, se, sw);

  if (maxH === minH) return true;
  if (maxH - minH >= 2) return false;

  const onlyEW = (mask & ~ROAD_EW) === 0;
  const onlyNS = (mask & ~ROAD_NS) === 0;
  if (onlyEW) return nw === sw && ne === se;
  if (onlyNS) return nw === ne && sw === se;
  return false;
}

/**
 * Validates whether a road tile with `combinedMask` can exist at (tx, ty),
 * including perpendicular level crossings over straight rail tracks.
 */
function checkDryRoadTile(
  tx: number,
  ty: number,
  combinedMask: number,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  hasSignalAt?: (x: number, y: number) => boolean,
  isExternalBuildingAt?: (x: number, y: number) => boolean,
  tunnelGrid?: TunnelGrid
): RoadPlan['reason'] | null {
  if (!terrain.isValidTile(tx, ty) || terrain.isWaterTile(tx, ty)) return 'water';
  if (bridgeGrid.hasBridgeAt(tx, ty)) return 'bridge';

  const portal = tunnelGrid?.getPortalAt(tx, ty);
  if (portal) {
    if (portal.tunnel.mode !== 'road') return 'bridge';
    const expected = portal.tunnel.axis === 'x' ? ROAD_EW : ROAD_NS;
    return (combinedMask & ~expected) === 0 ? null : 'bridge';
  }

  if (stationGrid.hasStructureAt(tx, ty) || isExternalBuildingAt?.(tx, ty)) {
    return 'building';
  }

  const railMask = railGrid.getBits(tx, ty);
  if (railMask !== 0) {
    if (hasSignalAt?.(tx, ty)) return 'rail';
    // Level crossings allowed ONLY on flat straight rail perpendicular to straight road
    if (terrain.getSlopeMask(tx, ty) !== 0) return 'slope';
    if (railMask === TRACK_X && (combinedMask & ~ROAD_NS) === 0) return null;
    if (railMask === TRACK_Y && (combinedMask & ~ROAD_EW) === 0) return null;
    return 'rail';
  }

  if (!canPlaceRoadOnSlope(terrain, tx, ty, combinedMask)) return 'slope';
  return null;
}

interface SearchNode {
  tx: number;
  ty: number;
  g: number;
  f: number;
}

function popBest(list: SearchNode[]): SearchNode | undefined {
  if (list.length === 0) return undefined;
  let bestIdx = 0;
  for (let i = 1; i < list.length; i++) {
    if (list[i].f < list[bestIdx].f) bestIdx = i;
  }
  const [item] = list.splice(bestIdx, 1);
  return item;
}

function findSmartRoadPath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  terrain: TerrainGrid,
  roadGrid: RoadGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  trees: TreeSystem,
  stationGrid: StationGrid,
  hasSignalAt?: (x: number, y: number) => boolean,
  isExternalBuildingAt?: (x: number, y: number) => boolean,
  tunnelGrid?: TunnelGrid
): Array<{ tx: number; ty: number }> | null {
  if (terrain.isWaterTile(startX, startY) || terrain.isWaterTile(endX, endY)) {
    return null;
  }

  const width = terrain.width;
  const distTotal = Math.abs(endX - startX) + Math.abs(endY - startY);
  const margin = Math.min(20, Math.max(8, Math.floor(distTotal * 0.45) + 6));
  const minX = Math.max(0, Math.min(startX, endX) - margin);
  const maxX = Math.min(terrain.width - 1, Math.max(startX, endX) + margin);
  const minY = Math.max(0, Math.min(startY, endY) - margin);
  const maxY = Math.min(terrain.height - 1, Math.max(startY, endY) + margin);

  const keyOf = (x: number, y: number): number => y * width + x;
  const bestG = new Map<number, number>();
  const parent = new Map<
    number,
    { prevX: number; prevY: number; dir: EdgeDir; steps: number }
  >();
  const open: SearchNode[] = [{ tx: startX, ty: startY, g: 0, f: distTotal }];
  bestG.set(keyOf(startX, startY), 0);

  let expansions = 0;
  while (open.length > 0 && expansions < MAX_ASTAR_EXPANSIONS) {
    const cur = popBest(open)!;
    expansions++;

    const curKey = keyOf(cur.tx, cur.ty);
    if (cur.g > (bestG.get(curKey) ?? Infinity) + 1e-6) continue;

    if (cur.tx === endX && cur.ty === endY) {
      const rev: Array<{ tx: number; ty: number }> = [{ tx: endX, ty: endY }];
      let wx = endX;
      let wy = endY;
      while (wx !== startX || wy !== startY) {
        const link = parent.get(keyOf(wx, wy));
        if (!link) break;
        const seg: Array<{ tx: number; ty: number }> = [];
        let bx = link.prevX;
        let by = link.prevY;
        for (let s = 1; s < link.steps; s++) {
          [bx, by] = stepTile(bx, by, link.dir);
          seg.push({ tx: bx, ty: by });
        }
        for (let s = seg.length - 1; s >= 0; s--) rev.push(seg[s]);
        rev.push({ tx: link.prevX, ty: link.prevY });
        wx = link.prevX;
        wy = link.prevY;
      }
      rev.reverse();
      return rev;
    }

    const curPortal = tunnelGrid?.getPortalAt(cur.tx, cur.ty);

    for (const dir of ALL_DIRS) {
      if (curPortal && (curPortal.tunnel.mode !== 'road' || dir !== curPortal.outerEdge)) {
        continue;
      }

      const [nx, ny] = stepTile(cur.tx, cur.ty, dir);
      if (!terrain.isValidTile(nx, ny)) continue;

      if (!terrain.isWaterTile(nx, ny)) {
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        const nPortal = tunnelGrid?.getPortalAt(nx, ny);
        if (nPortal && (nx !== endX || ny !== endY || nPortal.tunnel.mode !== 'road')) {
          continue;
        }
        if (nPortal && oppositeDir(dir) !== nPortal.outerEdge) continue;

        const testMask = roadGrid.getBits(nx, ny) | dirToBit(oppositeDir(dir));
        if (
          checkDryRoadTile(
            nx,
            ny,
            testMask,
            terrain,
            railGrid,
            bridgeGrid,
            stationGrid,
            hasSignalAt,
            isExternalBuildingAt,
            tunnelGrid
          ) !== null
        ) {
          continue;
        }

        const stepCost =
          roadGrid.hasRoad(nx, ny)
            ? 0.35
            : 1.0 +
              (railGrid.hasTrack(nx, ny) ? 0.45 : 0) +
              (trees.getClearCost(nx, ny) > 0 ? 0.05 : 0);

        const nKey = keyOf(nx, ny);
        const nextG = cur.g + stepCost;
        if (nextG < (bestG.get(nKey) ?? Infinity)) {
          bestG.set(nKey, nextG);
          parent.set(nKey, { prevX: cur.tx, prevY: cur.ty, dir, steps: 1 });
          open.push({
            tx: nx,
            ty: ny,
            g: nextG,
            f: nextG + Math.abs(endX - nx) + Math.abs(endY - ny)
          });
        }
        continue;
      }

      // Bridge jump straight across water
      let wx = nx;
      let wy = ny;
      let waterLen = 0;
      let blocked = false;
      while (terrain.isValidTile(wx, wy) && terrain.isWaterTile(wx, wy)) {
        if (bridgeGrid.hasBridgeAt(wx, wy)) {
          blocked = true;
          break;
        }
        waterLen++;
        if (waterLen > MAX_ROAD_BRIDGE_LENGTH) {
          blocked = true;
          break;
        }
        [wx, wy] = stepTile(wx, wy, dir);
      }

      if (blocked || !terrain.isValidTile(wx, wy) || terrain.isWaterTile(wx, wy)) {
        continue;
      }
      if (wx < minX || wx > maxX || wy < minY || wy > maxY) continue;
      if (
        bridgeGrid.hasBridgeAt(wx, wy) ||
        tunnelGrid?.hasPortalAt(wx, wy) ||
        isExternalBuildingAt?.(wx, wy)
      ) {
        continue;
      }

      const shoreExtra =
        (isShoreOrWater(terrain, cur.tx, cur.ty) ? 1 : 0) +
        (isShoreOrWater(terrain, wx, wy) ? 1 : 0);
      if (waterLen + shoreExtra > MAX_ROAD_BRIDGE_LENGTH) continue;

      const nKey = keyOf(wx, wy);
      const nextG = cur.g + 1.0 + waterLen * 2.2;
      if (nextG < (bestG.get(nKey) ?? Infinity)) {
        bestG.set(nKey, nextG);
        parent.set(nKey, { prevX: cur.tx, prevY: cur.ty, dir, steps: waterLen + 1 });
        open.push({
          tx: wx,
          ty: wy,
          g: nextG,
          f: nextG + Math.abs(endX - wx) + Math.abs(endY - wy)
        });
      }
    }
  }

  return null;
}

function buildLPath(
  sx: number,
  sy: number,
  ex: number,
  ey: number
): Array<{ tx: number; ty: number }> {
  const path: Array<{ tx: number; ty: number }> = [{ tx: sx, ty: sy }];
  let cx = sx;
  let cy = sy;
  const stepX = sx < ex ? 1 : -1;
  const stepY = sy < ey ? 1 : -1;
  while (cx !== ex) {
    cx += stepX;
    path.push({ tx: cx, ty: cy });
  }
  while (cy !== ey) {
    cy += stepY;
    path.push({ tx: cx, ty: cy });
  }
  return path;
}

function evaluateRoadPath(
  rawPath: Array<{ tx: number; ty: number }>,
  terrain: TerrainGrid,
  roadGrid: RoadGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  trees: TreeSystem,
  stationGrid: StationGrid,
  hasSignalAt?: (x: number, y: number) => boolean,
  isExternalBuildingAt?: (x: number, y: number) => boolean,
  tunnelGrid?: TunnelGrid
): RoadPlan {
  const items: Array<{ tx: number; ty: number; mask: number; isWater: boolean }> = [];

  for (let i = 0; i < rawPath.length; i++) {
    const cur = rawPath[i];
    let mask = 0;

    if (rawPath.length === 1) {
      // Single-tile click: connect to any adjacent road, or default E-W
      if (roadGrid.hasRoad(cur.tx, cur.ty - 1)) mask |= ROAD_N;
      if (roadGrid.hasRoad(cur.tx + 1, cur.ty)) mask |= ROAD_E;
      if (roadGrid.hasRoad(cur.tx, cur.ty + 1)) mask |= ROAD_S;
      if (roadGrid.hasRoad(cur.tx - 1, cur.ty)) mask |= ROAD_W;
      if (mask === 0) {
        const railMask = railGrid.getBits(cur.tx, cur.ty);
        mask = railMask === TRACK_X ? ROAD_NS : ROAD_EW;
      }
    } else {
      if (i > 0) {
        const prev = rawPath[i - 1];
        mask |= dirToBit(oppositeDir(stepDir(prev.tx, prev.ty, cur.tx, cur.ty)));
      }
      if (i < rawPath.length - 1) {
        const next = rawPath[i + 1];
        mask |= dirToBit(stepDir(cur.tx, cur.ty, next.tx, next.ty));
      }
    }

    items.push({
      tx: cur.tx,
      ty: cur.ty,
      mask,
      isWater: terrain.isWaterTile(cur.tx, cur.ty)
    });
  }

  // Group contiguous water spans into road bridges
  const bridgeRanges: Array<{ start: number; end: number; axis: 'x' | 'y' }> = [];
  let idx = 0;
  while (idx < items.length) {
    if (!items[idx].isWater) {
      idx++;
      continue;
    }
    const isEW = items[idx].mask === ROAD_EW;
    const isNS = items[idx].mask === ROAD_NS;
    const axis: 'x' | 'y' = isEW ? 'x' : 'y';
    const expectedMask = isEW ? ROAD_EW : ROAD_NS;

    let start = idx;
    while (
      idx < items.length &&
      items[idx].isWater &&
      (isEW || isNS) &&
      items[idx].mask === expectedMask
    ) {
      idx++;
    }
    let end = Math.max(start, idx - 1);

    while (
      start > 1 &&
      items[start - 1].mask === expectedMask &&
      isShoreOrWater(terrain, items[start - 1].tx, items[start - 1].ty) &&
      !bridgeGrid.hasBridgeAt(items[start - 1].tx, items[start - 1].ty) &&
      !tunnelGrid?.hasPortalAt(items[start - 1].tx, items[start - 1].ty) &&
      !stationGrid.hasStructureAt(items[start - 1].tx, items[start - 1].ty)
    ) {
      start--;
    }
    while (
      end < items.length - 2 &&
      items[end + 1].mask === expectedMask &&
      isShoreOrWater(terrain, items[end + 1].tx, items[end + 1].ty) &&
      !bridgeGrid.hasBridgeAt(items[end + 1].tx, items[end + 1].ty) &&
      !tunnelGrid?.hasPortalAt(items[end + 1].tx, items[end + 1].ty) &&
      !stationGrid.hasStructureAt(items[end + 1].tx, items[end + 1].ty)
    ) {
      end++;
    }

    bridgeRanges.push({ start, end, axis });
    idx = Math.max(idx, end + 1);
  }

  const tiles: PlannedRoadTile[] = [];
  const bridges: Array<Omit<BridgeSpan, 'id'>> = [];
  let roadCost = 0;
  let bridgeCost = 0;
  let treeCost = 0;
  let valid = true;
  let reason: RoadPlan['reason'];

  const rangeByStart = new Map(bridgeRanges.map((r) => [r.start, r]));
  let i = 0;
  while (i < items.length) {
    const range = rangeByStart.get(i);
    if (range) {
      const spanLen = range.end - range.start + 1;
      const expectedMask = range.axis === 'x' ? ROAD_EW : ROAD_NS;
      const straightWater = items[range.start].mask === expectedMask;
      const hasAnchors =
        straightWater &&
        spanLen <= MAX_ROAD_BRIDGE_LENGTH &&
        range.start > 0 &&
        range.end < items.length - 1;

      if (!hasAnchors) {
        valid = false;
        reason = 'water';
        i = range.end + 1;
        continue;
      }

      let blocked = false;
      for (let k = range.start; k <= range.end; k++) {
        if (
          bridgeGrid.hasBridgeAt(items[k].tx, items[k].ty) ||
          tunnelGrid?.hasPortalAt(items[k].tx, items[k].ty)
        ) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        valid = false;
        reason = 'bridge';
        i = range.end + 1;
        continue;
      }

      const beforeTile = items[range.start - 1];
      const afterTile = items[range.end + 1];
      const elevBefore = terrain.getTileMinHeight(beforeTile.tx, beforeTile.ty);
      const elevAfter = terrain.getTileMinHeight(afterTile.tx, afterTile.ty);

      bridges.push({
        mode: 'road',
        axis: range.axis,
        era: 'wood',
        startX: items[range.start].tx,
        startY: items[range.start].ty,
        endX: items[range.end].tx,
        endY: items[range.end].ty,
        elevation: Math.max(2, Math.min(elevBefore, elevAfter))
      });
      bridgeCost += spanLen * ECONOMY.road.bridges.wood;
      i = range.end + 1;
      continue;
    }

    const item = items[i];
    const existingBits = roadGrid.getBits(item.tx, item.ty);
    const combinedMask = existingBits | item.mask;

    const portal = tunnelGrid?.getPortalAt(item.tx, item.ty);
    if (portal) {
      const isEndpoint = i === 0 || i === items.length - 1;
      if (portal.tunnel.mode !== 'road' || !isEndpoint) {
        valid = false;
        reason = 'bridge';
      }
      tiles.push({
        tx: item.tx,
        ty: item.ty,
        mask: item.mask,
        alreadyBuilt: true
      });
      i++;
      continue;
    }

    const err = checkDryRoadTile(
      item.tx,
      item.ty,
      combinedMask,
      terrain,
      railGrid,
      bridgeGrid,
      stationGrid,
      hasSignalAt,
      isExternalBuildingAt,
      tunnelGrid
    );
    if (err !== null) {
      valid = false;
      reason = err;
    }

    const alreadyBuilt = roadGrid.hasRoad(item.tx, item.ty, item.mask);
    tiles.push({
      tx: item.tx,
      ty: item.ty,
      mask: item.mask,
      alreadyBuilt
    });

    if (!alreadyBuilt) {
      roadCost += ECONOMY.road.roadTile;
      treeCost += trees.getClearCost(item.tx, item.ty);
    }
    i++;
  }

  return {
    valid,
    reason,
    tiles,
    bridges,
    roadCost,
    bridgeCost,
    treeCost,
    totalCost: roadCost + bridgeCost + treeCost
  };
}

export function planRoadRoute(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  terrain: TerrainGrid,
  roadGrid: RoadGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  trees: TreeSystem,
  stationGrid: StationGrid,
  hasSignalAt?: (x: number, y: number) => boolean,
  isExternalBuildingAt?: (x: number, y: number) => boolean,
  tunnelGrid?: TunnelGrid
): RoadPlan {
  const empty: RoadPlan = {
    valid: false,
    tiles: [],
    bridges: [],
    roadCost: 0,
    bridgeCost: 0,
    treeCost: 0,
    totalCost: 0
  };

  if (!terrain.isValidTile(startX, startY) || !terrain.isValidTile(endX, endY)) {
    return empty;
  }

  if (startX === endX && startY === endY) {
    return evaluateRoadPath(
      [{ tx: startX, ty: startY }],
      terrain,
      roadGrid,
      railGrid,
      bridgeGrid,
      trees,
      stationGrid,
      hasSignalAt,
      isExternalBuildingAt,
      tunnelGrid
    );
  }

  const smart = findSmartRoadPath(
    startX,
    startY,
    endX,
    endY,
    terrain,
    roadGrid,
    railGrid,
    bridgeGrid,
    trees,
    stationGrid,
    hasSignalAt,
    isExternalBuildingAt,
    tunnelGrid
  );

  if (smart) {
    const plan = evaluateRoadPath(
      smart,
      terrain,
      roadGrid,
      railGrid,
      bridgeGrid,
      trees,
      stationGrid,
      hasSignalAt,
      isExternalBuildingAt,
      tunnelGrid
    );
    if (plan.valid) return plan;
  }

  return evaluateRoadPath(
    buildLPath(startX, startY, endX, endY),
    terrain,
    roadGrid,
    railGrid,
    bridgeGrid,
    trees,
    stationGrid,
    hasSignalAt,
    isExternalBuildingAt,
    tunnelGrid
  );
}

export function applyRoadPlan(
  plan: RoadPlan,
  roadGrid: RoadGrid,
  bridgeGrid: BridgeGrid,
  trees: TreeSystem
): void {
  if (!plan.valid) return;
  for (const tile of plan.tiles) {
    if (!tile.alreadyBuilt) {
      trees.clearTile(tile.tx, tile.ty);
      roadGrid.addRoad(tile.tx, tile.ty, tile.mask);
    }
  }
  for (const b of plan.bridges) {
    bridgeGrid.addSpan(b);
  }
}
