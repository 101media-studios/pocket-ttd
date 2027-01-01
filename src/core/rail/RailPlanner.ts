import { BridgeGrid, type BridgeSpan } from '../world/BridgeGrid';
import { TerrainGrid, WATER_LEVEL } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';
import type { TunnelGrid } from '../world/TunnelGrid';
import { ECONOMY } from '../../data/economy';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W, type RoadGrid } from '../road/RoadGrid';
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
const MAX_ASTAR_EXPANSIONS = 6500;

type EdgeDir = 'N' | 'E' | 'S' | 'W';
const ALL_DIRS: readonly EdgeDir[] = ['N', 'E', 'S', 'W'];

export interface PlannedTrackTile {
  tx: number;
  ty: number;
  bit: TrackBit;
  alreadyBuilt: boolean;
  replaceStubBit?: TrackBit;
}

export interface RailPlan {
  valid: boolean;
  reason?: 'water' | 'slope' | 'bridge' | 'building' | 'road';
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

function dirToCode(dir: EdgeDir): number {
  switch (dir) {
    case 'N':
      return 0;
    case 'E':
      return 1;
    case 'S':
      return 2;
    case 'W':
      return 3;
  }
}

function getConnectedEdges(
  tx: number,
  ty: number,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  tunnelGrid?: TunnelGrid
): EdgeDir[] {
  const portal = tunnelGrid?.getPortalAt(tx, ty);
  if (portal) {
    return [portal.outerEdge];
  }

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

  if (tunnelGrid?.getPortalAt(tx - 1, ty)?.outerEdge === 'E') edges.add('W');
  if (tunnelGrid?.getPortalAt(tx + 1, ty)?.outerEdge === 'W') edges.add('E');
  if (tunnelGrid?.getPortalAt(tx, ty - 1)?.outerEdge === 'S') edges.add('N');
  if (tunnelGrid?.getPortalAt(tx, ty + 1)?.outerEdge === 'N') edges.add('S');

  return Array.from(edges);
}

function getIncomingNeighborEdges(
  tx: number,
  ty: number,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  tunnelGrid?: TunnelGrid
): EdgeDir[] {
  const portal = tunnelGrid?.getPortalAt(tx, ty);
  if (portal) {
    return [portal.innerEdge];
  }

  const incoming: EdgeDir[] = [];
  if (
    getConnectedEdges(tx - 1, ty, railGrid, bridgeGrid, tunnelGrid).includes('E') ||
    bridgeGrid.getSpanAt(tx - 1, ty)?.axis === 'x'
  ) {
    incoming.push('W');
  }
  if (
    getConnectedEdges(tx + 1, ty, railGrid, bridgeGrid, tunnelGrid).includes('W') ||
    bridgeGrid.getSpanAt(tx + 1, ty)?.axis === 'x'
  ) {
    incoming.push('E');
  }
  if (
    getConnectedEdges(tx, ty - 1, railGrid, bridgeGrid, tunnelGrid).includes('S') ||
    bridgeGrid.getSpanAt(tx, ty - 1)?.axis === 'y'
  ) {
    incoming.push('N');
  }
  if (
    getConnectedEdges(tx, ty + 1, railGrid, bridgeGrid, tunnelGrid).includes('N') ||
    bridgeGrid.getSpanAt(tx, ty + 1)?.axis === 'y'
  ) {
    incoming.push('S');
  }
  return incoming;
}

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

function canPlaceTrackOnRoad(
  tx: number,
  ty: number,
  bit: TrackBit,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  roadGrid?: RoadGrid
): boolean {
  if (!roadGrid || !roadGrid.hasRoad(tx, ty)) return true;
  if (terrain.getSlopeMask(tx, ty) !== 0) return false;
  if (bit !== TRACK_X && bit !== TRACK_Y) return false;

  const existingRail = railGrid.getBits(tx, ty);
  if (existingRail !== 0 && existingRail !== bit) return false;

  const roadMask = roadGrid.getBits(tx, ty);
  if (bit === TRACK_X) {
    return (roadMask & (ROAD_E | ROAD_W)) === 0;
  }
  return (roadMask & (ROAD_N | ROAD_S)) === 0;
}

function isShoreOrWater(grid: TerrainGrid, tx: number, ty: number): boolean {
  return grid.getTileMinHeight(tx, ty) <= WATER_LEVEL;
}

function canUseDryTileBit(
  tx: number,
  ty: number,
  bit: TrackBit,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  isExternalBuildingAt?: (tx: number, ty: number) => boolean,
  tunnelGrid?: TunnelGrid,
  roadGrid?: RoadGrid
): boolean {
  if (!terrain.isValidTile(tx, ty)) return false;
  if (terrain.isWaterTile(tx, ty)) return false;

  const portal = tunnelGrid?.getPortalAt(tx, ty);
  if (portal) {
    if (portal.tunnel.mode !== 'rail') return false;
    const portalBit = portal.tunnel.axis === 'x' ? TRACK_X : TRACK_Y;
    return bit === portalBit;
  }

  if (!canPlaceTrackOnSlope(terrain, tx, ty, bit)) return false;
  if (!canPlaceTrackOnRoad(tx, ty, bit, terrain, railGrid, roadGrid)) return false;
  if (bridgeGrid.hasBridgeAt(tx, ty)) return false;
  if (stationGrid.hasStructureAt(tx, ty)) {
    const st = stationGrid.getStationAt(tx, ty);
    const dep = stationGrid.getDepotAt(tx, ty);
    const stationBit = st ? (st.axis === 'x' ? TRACK_X : TRACK_Y) : 0;
    const depotBit = dep ? (dep.dir === 'E' || dep.dir === 'W' ? TRACK_X : TRACK_Y) : 0;
    if ((st && bit !== stationBit) || (dep && bit !== depotBit)) return false;
  }
  if (isExternalBuildingAt?.(tx, ty)) return false;
  return true;
}

function pickConnectionEdge(
  existingEdges: EdgeDir[],
  travelDir: EdgeDir,
  currentMask: number,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  tx: number,
  ty: number,
  isExternalBuildingAt?: (tx: number, ty: number) => boolean,
  tunnelGrid?: TunnelGrid,
  roadGrid?: RoadGrid
): EdgeDir {
  const portal = tunnelGrid?.getPortalAt(tx, ty);
  if (portal) {
    return portal.innerEdge;
  }

  const straight = oppositeDir(travelDir);
  const candidates = existingEdges.filter((e) => e !== travelDir);

  const validExisting = candidates.filter((e) =>
    canUseDryTileBit(
      tx,
      ty,
      pairToTrackBit(e, travelDir),
      terrain,
      railGrid,
      bridgeGrid,
      stationGrid,
      isExternalBuildingAt,
      tunnelGrid,
      roadGrid
    )
  );

  if (validExisting.length > 0) {
    const unbuilt = validExisting.filter(
      (e) => (currentMask & pairToTrackBit(e, travelDir)) === 0
    );
    if (unbuilt.includes(straight)) return straight;
    if (unbuilt.length > 0) return unbuilt[0];
    if (validExisting.includes(straight)) return straight;
    return validExisting[0];
  }

  if (
    canUseDryTileBit(
      tx,
      ty,
      pairToTrackBit(straight, travelDir),
      terrain,
      railGrid,
      bridgeGrid,
      stationGrid,
      isExternalBuildingAt,
      tunnelGrid,
      roadGrid
    )
  ) {
    return straight;
  }

  const anyValid = ALL_DIRS.find(
    (e) =>
      e !== travelDir &&
      canUseDryTileBit(
        tx,
        ty,
        pairToTrackBit(e, travelDir),
        terrain,
        railGrid,
        bridgeGrid,
        stationGrid,
        isExternalBuildingAt,
        tunnelGrid,
        roadGrid
      )
  );
  return anyValid ?? straight;
}

function buildFallbackPath(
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

interface AStarNode {
  key: number;
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  g: number;
  f: number;
}

class MinHeap {
  private readonly data: AStarNode[] = [];

  public get length(): number {
    return this.data.length;
  }

  public push(node: AStarNode): void {
    this.data.push(node);
    let idx = this.data.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.data[parent].f <= this.data[idx].f) break;
      const tmp = this.data[parent];
      this.data[parent] = this.data[idx];
      this.data[idx] = tmp;
      idx = parent;
    }
  }

  public pop(): AStarNode | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      let idx = 0;
      const len = this.data.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && this.data[left].f < this.data[smallest].f) smallest = left;
        if (right < len && this.data[right].f < this.data[smallest].f) smallest = right;
        if (smallest === idx) break;
        const tmp = this.data[idx];
        this.data[idx] = this.data[smallest];
        this.data[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  }
}

interface AStarRouteResult {
  path: Array<{ tx: number; ty: number }>;
  startInDir: EdgeDir;
  endOutDir: EdgeDir;
}

function findSmartRailPath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  trees: TreeSystem,
  stationGrid: StationGrid,
  isExternalBuildingAt?: (tx: number, ty: number) => boolean,
  tunnelGrid?: TunnelGrid,
  roadGrid?: RoadGrid
): AStarRouteResult | null {
  if (terrain.isWaterTile(startX, startY) || terrain.isWaterTile(endX, endY)) {
    return null;
  }

  const width = terrain.width;
  const distTotal = Math.abs(endX - startX) + Math.abs(endY - startY);
  const margin = Math.min(22, Math.max(10, Math.floor(distTotal * 0.45) + 8));

  const minX = Math.max(0, Math.min(startX, endX) - margin);
  const maxX = Math.min(terrain.width - 1, Math.max(startX, endX) + margin);
  const minY = Math.max(0, Math.min(startY, endY) - margin);
  const maxY = Math.min(terrain.height - 1, Math.max(startY, endY) + margin);

  const stateKey = (tx: number, ty: number, dir: EdgeDir): number =>
    ((ty * width + tx) << 2) | dirToCode(dir);

  const bestG = new Map<number, number>();
  const parentMap = new Map<
    number,
    { prevKey: number; tx: number; ty: number; jumpDir: EdgeDir; jumpSteps: number }
  >();
  const startDirMap = new Map<number, EdgeDir>();
  const heap = new MinHeap();

  const startIncoming = getIncomingNeighborEdges(
    startX,
    startY,
    railGrid,
    bridgeGrid,
    tunnelGrid
  );
  const startExisting =
    startIncoming.length > 0
      ? startIncoming
      : getConnectedEdges(startX, startY, railGrid, bridgeGrid, tunnelGrid);

  const startPortal = tunnelGrid?.getPortalAt(startX, startY);
  const startDepot = stationGrid.getDepotAt(startX, startY);
  const startStation = stationGrid.getStationAt(startX, startY);

  const allowedStartEnters: EdgeDir[] = startPortal
    ? [startPortal.innerEdge]
    : startDepot
      ? [oppositeDir(startDepot.dir)]
      : startStation
        ? startStation.axis === 'x'
          ? ['W', 'E']
          : ['N', 'S']
        : [...ALL_DIRS];

  const hWeight = distTotal > 14 ? 1.04 : 1.0;

  for (const enterEdge of allowedStartEnters) {
    const startPenalty =
      startExisting.length === 0 || startExisting.includes(enterEdge) ? 0 : 0.45;
    const key = stateKey(startX, startY, enterEdge);
    bestG.set(key, startPenalty);
    startDirMap.set(key, enterEdge);
    heap.push({
      key,
      tx: startX,
      ty: startY,
      enterEdge,
      g: startPenalty,
      f: startPenalty + distTotal * hWeight
    });
  }

  const endIncoming = getIncomingNeighborEdges(
    endX,
    endY,
    railGrid,
    bridgeGrid,
    tunnelGrid
  );
  const endExisting =
    endIncoming.length > 0
      ? endIncoming
      : getConnectedEdges(endX, endY, railGrid, bridgeGrid, tunnelGrid);
  const endMask = railGrid.getBits(endX, endY);
  const endPortal = tunnelGrid?.getPortalAt(endX, endY);
  const endDepot = stationGrid.getDepotAt(endX, endY);
  const endStation = stationGrid.getStationAt(endX, endY);

  let expansions = 0;

  while (heap.length > 0 && expansions < MAX_ASTAR_EXPANSIONS) {
    const cur = heap.pop()!;
    expansions++;

    const recorded = bestG.get(cur.key);
    if (recorded !== undefined && cur.g > recorded + 1e-6) continue;

    if (cur.tx === endX && cur.ty === endY) {
      if (endPortal && cur.enterEdge !== endPortal.outerEdge) {
        continue;
      }
      if (endDepot && cur.enterEdge !== endDepot.dir) {
        continue;
      }
      if (endStation) {
        const validEnd =
          endStation.axis === 'x'
            ? cur.enterEdge === 'W' || cur.enterEdge === 'E'
            : cur.enterEdge === 'N' || cur.enterEdge === 'S';
        if (!validEnd) continue;
      }

      const endOutDir = endPortal
        ? endPortal.innerEdge
        : endDepot || endStation
          ? oppositeDir(cur.enterEdge)
          : pickConnectionEdge(
              endExisting,
              cur.enterEdge,
              endMask,
              terrain,
              railGrid,
              bridgeGrid,
              stationGrid,
              endX,
              endY,
              isExternalBuildingAt,
              tunnelGrid,
              roadGrid
            );

      const endBit = pairToTrackBit(cur.enterEdge, endOutDir);
      if (
        !canUseDryTileBit(
          endX,
          endY,
          endBit,
          terrain,
          railGrid,
          bridgeGrid,
          stationGrid,
          isExternalBuildingAt,
          tunnelGrid,
          roadGrid
        )
      ) {
        continue;
      }

      const reversed: Array<{ tx: number; ty: number }> = [{ tx: endX, ty: endY }];
      let walkKey = cur.key;
      let startInDir = cur.enterEdge;

      while (true) {
        const link = parentMap.get(walkKey);
        if (!link) {
          startInDir = startDirMap.get(walkKey) ?? startInDir;
          break;
        }
        let bx = link.tx;
        let by = link.ty;
        const segment: Array<{ tx: number; ty: number }> = [];
        for (let s = 1; s < link.jumpSteps; s++) {
          [bx, by] = stepTile(bx, by, link.jumpDir);
          segment.push({ tx: bx, ty: by });
        }
        for (let s = segment.length - 1; s >= 0; s--) {
          reversed.push(segment[s]);
        }
        reversed.push({ tx: link.tx, ty: link.ty });
        walkKey = link.prevKey;
      }

      reversed.reverse();
      return { path: reversed, startInDir, endOutDir };
    }

    const curPortal = tunnelGrid?.getPortalAt(cur.tx, cur.ty);

    for (const exitEdge of ALL_DIRS) {
      if (exitEdge === cur.enterEdge) continue;
      if (curPortal && exitEdge !== curPortal.outerEdge) continue;

      const curBit = pairToTrackBit(cur.enterEdge, exitEdge);
      if (
        !canUseDryTileBit(
          cur.tx,
          cur.ty,
          curBit,
          terrain,
          railGrid,
          bridgeGrid,
          stationGrid,
          isExternalBuildingAt,
          tunnelGrid,
          roadGrid
        )
      ) {
        continue;
      }

      const isCurve = exitEdge !== oppositeDir(cur.enterEdge);
      let tileStepCost: number;
      if (curPortal || railGrid.hasTrack(cur.tx, cur.ty, curBit)) {
        tileStepCost = 0.15;
      } else if (railGrid.hasTrack(cur.tx, cur.ty)) {
        tileStepCost = 0.65;
      } else {
        tileStepCost = 1.0 + (trees.getClearCost(cur.tx, cur.ty) > 0 ? 0.06 : 0);
      }
      if (roadGrid?.hasRoad(cur.tx, cur.ty)) {
        tileStepCost += 0.35;
      }
      if (isCurve) tileStepCost += 0.18;

      const [nx, ny] = stepTile(cur.tx, cur.ty, exitEdge);
      if (!terrain.isValidTile(nx, ny)) continue;

      if (!terrain.isWaterTile(nx, ny)) {
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        if (bridgeGrid.hasBridgeAt(nx, ny)) continue;
        if (isExternalBuildingAt?.(nx, ny)) continue;

        const nextPortal = tunnelGrid?.getPortalAt(nx, ny);
        if (nextPortal && (nx !== endX || ny !== endY)) continue;

        const nextEnter = oppositeDir(exitEdge);
        if (nextPortal && nextEnter !== nextPortal.outerEdge) continue;

        const nextKey = stateKey(nx, ny, nextEnter);
        const nextG = cur.g + tileStepCost;
        const prevBest = bestG.get(nextKey);

        if (prevBest === undefined || nextG < prevBest) {
          bestG.set(nextKey, nextG);
          parentMap.set(nextKey, {
            prevKey: cur.key,
            tx: cur.tx,
            ty: cur.ty,
            jumpDir: exitEdge,
            jumpSteps: 1
          });
          const h = (Math.abs(endX - nx) + Math.abs(endY - ny)) * hWeight;
          heap.push({
            key: nextKey,
            tx: nx,
            ty: ny,
            enterEdge: nextEnter,
            g: nextG,
            f: nextG + h
          });
        }
        continue;
      }

      const bridgeBit = exitEdge === 'E' || exitEdge === 'W' ? TRACK_X : TRACK_Y;
      if (isShoreOrWater(terrain, cur.tx, cur.ty) && curBit !== bridgeBit) {
        continue;
      }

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
        if (waterLen > MAX_BRIDGE_LENGTH) {
          blocked = true;
          break;
        }
        [wx, wy] = stepTile(wx, wy, exitEdge);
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
      if (waterLen + shoreExtra > MAX_BRIDGE_LENGTH) continue;

      const nextEnter = oppositeDir(exitEdge);
      const nextKey = stateKey(wx, wy, nextEnter);
      const nextG = cur.g + tileStepCost + waterLen * 2.4;
      const prevBest = bestG.get(nextKey);

      if (prevBest === undefined || nextG < prevBest) {
        bestG.set(nextKey, nextG);
        parentMap.set(nextKey, {
          prevKey: cur.key,
          tx: cur.tx,
          ty: cur.ty,
          jumpDir: exitEdge,
          jumpSteps: waterLen + 1
        });
        const h = (Math.abs(endX - wx) + Math.abs(endY - wy)) * hWeight;
        heap.push({
          key: nextKey,
          tx: wx,
          ty: wy,
          enterEdge: nextEnter,
          g: nextG,
          f: nextG + h
        });
      }
    }
  }

  return null;
}

function evaluatePath(
  rawPath: Array<{ tx: number; ty: number }>,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  trees: TreeSystem,
  stationGrid: StationGrid,
  isExternalBuildingAt?: (tx: number, ty: number) => boolean,
  explicitStartInDir?: EdgeDir,
  explicitEndOutDir?: EdgeDir,
  tunnelGrid?: TunnelGrid,
  roadGrid?: RoadGrid
): RailPlan {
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
      const candidateBits: readonly TrackBit[] = [
        TRACK_X,
        TRACK_Y,
        TRACK_NW,
        TRACK_NE,
        TRACK_SE,
        TRACK_SW
      ];
      bit =
        candidateBits.find((b) =>
          canUseDryTileBit(
            cur.tx,
            cur.ty,
            b,
            terrain,
            railGrid,
            bridgeGrid,
            stationGrid,
            isExternalBuildingAt,
            tunnelGrid,
            roadGrid
          )
        ) ?? TRACK_X;
    } else if (i === 0) {
      const next = rawPath[1];
      const outDir = stepDir(cur.tx, cur.ty, next.tx, next.ty);
      const incoming = getIncomingNeighborEdges(
        cur.tx,
        cur.ty,
        railGrid,
        bridgeGrid,
        tunnelGrid
      );
      const existing =
        incoming.length > 0
          ? incoming
          : getConnectedEdges(cur.tx, cur.ty, railGrid, bridgeGrid, tunnelGrid);
      const inDir =
        explicitStartInDir ??
        pickConnectionEdge(
          existing,
          outDir,
          railGrid.getBits(cur.tx, cur.ty),
          terrain,
          railGrid,
          bridgeGrid,
          stationGrid,
          cur.tx,
          cur.ty,
          isExternalBuildingAt,
          tunnelGrid,
          roadGrid
        );
      bit = pairToTrackBit(inDir, outDir);

      const currentMask = railGrid.getBits(cur.tx, cur.ty);
      if (
        incoming.length === 1 &&
        (currentMask === TRACK_X || currentMask === TRACK_Y) &&
        currentMask !== bit &&
        !stationGrid.hasStructureAt(cur.tx, cur.ty) &&
        !tunnelGrid?.hasPortalAt(cur.tx, cur.ty)
      ) {
        replaceStubBit = currentMask as TrackBit;
      }
    } else if (i === rawPath.length - 1) {
      const prev = rawPath[i - 1];
      const inDir = oppositeDir(stepDir(prev.tx, prev.ty, cur.tx, cur.ty));
      const incoming = getIncomingNeighborEdges(
        cur.tx,
        cur.ty,
        railGrid,
        bridgeGrid,
        tunnelGrid
      );
      const existing =
        incoming.length > 0
          ? incoming
          : getConnectedEdges(cur.tx, cur.ty, railGrid, bridgeGrid, tunnelGrid);
      const outDir =
        explicitEndOutDir ??
        pickConnectionEdge(
          existing,
          inDir,
          railGrid.getBits(cur.tx, cur.ty),
          terrain,
          railGrid,
          bridgeGrid,
          stationGrid,
          cur.tx,
          cur.ty,
          isExternalBuildingAt,
          tunnelGrid,
          roadGrid
        );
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
      start > 1 &&
      items[start - 1].bit === bit &&
      isShoreOrWater(terrain, items[start - 1].tx, items[start - 1].ty) &&
      !bridgeGrid.hasBridgeAt(items[start - 1].tx, items[start - 1].ty) &&
      !tunnelGrid?.hasPortalAt(items[start - 1].tx, items[start - 1].ty) &&
      !stationGrid.hasStructureAt(items[start - 1].tx, items[start - 1].ty)
    ) {
      start--;
    }
    while (
      end < items.length - 2 &&
      items[end + 1].bit === bit &&
      isShoreOrWater(terrain, items[end + 1].tx, items[end + 1].ty) &&
      !bridgeGrid.hasBridgeAt(items[end + 1].tx, items[end + 1].ty) &&
      !tunnelGrid?.hasPortalAt(items[end + 1].tx, items[end + 1].ty) &&
      !stationGrid.hasStructureAt(items[end + 1].tx, items[end + 1].ty)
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
        if (
          bridgeGrid.hasBridgeAt(items[k].tx, items[k].ty) ||
          tunnelGrid?.hasPortalAt(items[k].tx, items[k].ty)
        ) {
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
    const portal = tunnelGrid?.getPortalAt(item.tx, item.ty);
    if (portal) {
      const isEndpoint = i === 0 || i === items.length - 1;
      const portalBit = portal.tunnel.axis === 'x' ? TRACK_X : TRACK_Y;
      if (!isEndpoint || item.bit !== portalBit) {
        valid = false;
        reason = 'bridge';
      }
      tracks.push({
        tx: item.tx,
        ty: item.ty,
        bit: item.bit,
        alreadyBuilt: true
      });
      i++;
      continue;
    }

    if (!canPlaceTrackOnSlope(terrain, item.tx, item.ty, item.bit)) {
      valid = false;
      reason = 'slope';
    } else if (!canPlaceTrackOnRoad(item.tx, item.ty, item.bit, terrain, railGrid, roadGrid)) {
      valid = false;
      reason = 'road';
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
  isExternalBuildingAt?: (tx: number, ty: number) => boolean,
  tunnelGrid?: TunnelGrid,
  roadGrid?: RoadGrid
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

  if (dx === 0 && dy === 0) {
    return evaluatePath(
      [{ tx: startX, ty: startY }],
      terrain,
      railGrid,
      bridgeGrid,
      trees,
      stationGrid,
      isExternalBuildingAt,
      undefined,
      undefined,
      tunnelGrid,
      roadGrid
    );
  }

  if (
    dx + dy === 1 &&
    !tunnelGrid?.hasPortalAt(startX, startY) &&
    !tunnelGrid?.hasPortalAt(endX, endY)
  ) {
    const directPlan = evaluatePath(
      [
        { tx: startX, ty: startY },
        { tx: endX, ty: endY }
      ],
      terrain,
      railGrid,
      bridgeGrid,
      trees,
      stationGrid,
      isExternalBuildingAt,
      undefined,
      undefined,
      tunnelGrid,
      roadGrid
    );
    if (directPlan.valid) {
      return directPlan;
    }
  }

  const smart = findSmartRailPath(
    startX,
    startY,
    endX,
    endY,
    terrain,
    railGrid,
    bridgeGrid,
    trees,
    stationGrid,
    isExternalBuildingAt,
    tunnelGrid,
    roadGrid
  );

  if (smart) {
    const smartPlan = evaluatePath(
      smart.path,
      terrain,
      railGrid,
      bridgeGrid,
      trees,
      stationGrid,
      isExternalBuildingAt,
      smart.startInDir,
      smart.endOutDir,
      tunnelGrid,
      roadGrid
    );
    if (smartPlan.valid) {
      return smartPlan;
    }
  }

  const stepXDir: EdgeDir = endX >= startX ? 'E' : 'W';
  const stepYDir: EdgeDir = endY >= startY ? 'S' : 'N';
  const startIncoming = getIncomingNeighborEdges(
    startX,
    startY,
    railGrid,
    bridgeGrid,
    tunnelGrid
  );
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

  const fallbackPath = buildFallbackPath(
    startX,
    startY,
    endX,
    endY,
    preferStraightFirst,
    preferXFirst
  );

  return evaluatePath(
    fallbackPath,
    terrain,
    railGrid,
    bridgeGrid,
    trees,
    stationGrid,
    isExternalBuildingAt,
    undefined,
    undefined,
    tunnelGrid,
    roadGrid
  );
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
