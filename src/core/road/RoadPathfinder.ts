import { oppositeEdge, stepTile, type EdgeDir } from '../rail/Pathfinder';
import type { BridgeGrid } from '../world/BridgeGrid';
import type { TunnelGrid } from '../world/TunnelGrid';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W, type RoadGrid } from './RoadGrid';

const ALL_DIRS: readonly EdgeDir[] = ['N', 'E', 'S', 'W'];
const MAX_BFS_STEPS = 2400;

function dirToIndex(dir: EdgeDir): number {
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

function dirToRoadBit(dir: EdgeDir): number {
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

export function getRoadTileExits(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  roadGrid: RoadGrid,
  bridgeGrid: BridgeGrid,
  tunnelGrid: TunnelGrid
): EdgeDir[] {
  const portal = tunnelGrid.getPortalAt(tx, ty, 'road');
  if (portal) {
    if (enterEdge === portal.outerEdge) return [portal.innerEdge];
    if (enterEdge === portal.innerEdge) return [portal.outerEdge];
    return [];
  }

  const bridge = bridgeGrid.getSpanAt(tx, ty);
  if (bridge && bridge.mode === 'road') {
    if (bridge.axis === 'x') {
      if (enterEdge === 'W') return ['E'];
      if (enterEdge === 'E') return ['W'];
    } else {
      if (enterEdge === 'N') return ['S'];
      if (enterEdge === 'S') return ['N'];
    }
    return [];
  }

  const mask = roadGrid.getBits(tx, ty);
  if (mask === 0) return [];

  const exits: EdgeDir[] = [];
  for (const dir of ALL_DIRS) {
    if (dir === enterEdge) continue;
    if ((mask & dirToRoadBit(dir)) !== 0) {
      exits.push(dir);
    }
  }
  return exits;
}

interface BfsNode {
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  firstExit: EdgeDir;
  tunnelId: number | null;
}

/**
 * Finds the best exit direction from (startTx, startTy) entering from `startEnter`
 * to reach (targetTx, targetTy) via shortest road path (BFS).
 * Returns null if unreachable within MAX_BFS_STEPS.
 */
export function findBestRoadExit(
  startTx: number,
  startTy: number,
  startEnter: EdgeDir,
  initialExits: readonly EdgeDir[],
  targetTx: number,
  targetTy: number,
  roadGrid: RoadGrid,
  bridgeGrid: BridgeGrid,
  tunnelGrid: TunnelGrid
): EdgeDir | null {
  if (initialExits.length <= 1) return initialExits[0] ?? null;

  const width = roadGrid.width;
  const visited = new Set<number>();
  const queue: BfsNode[] = [];
  let head = 0;

  const makeKey = (tx: number, ty: number, enter: EdgeDir, tid: number | null): number =>
    ((ty * width + tx) * 4 + dirToIndex(enter)) * 2 + (tid !== null ? 1 : 0);

  for (const exit of initialExits) {
    const [nx, ny] = stepTile(startTx, startTy, exit);
    const nextEnter = oppositeEdge(exit);
    if (nx === targetTx && ny === targetTy) return exit;

    const portal = tunnelGrid.getPortalAt(nx, ny, 'road');
    const tid = portal && nextEnter === portal.outerEdge ? portal.tunnel.id : null;
    const key = makeKey(nx, ny, nextEnter, tid);
    if (!visited.has(key)) {
      visited.add(key);
      queue.push({ tx: nx, ty: ny, enterEdge: nextEnter, firstExit: exit, tunnelId: tid });
    }
  }

  let steps = 0;
  while (head < queue.length && steps < MAX_BFS_STEPS) {
    const cur = queue[head++];
    steps++;

    let nextExits: EdgeDir[];
    if (cur.tunnelId !== null) {
      const curPortal = tunnelGrid.getPortalAt(cur.tx, cur.ty, 'road');
      if (curPortal && curPortal.tunnel.id === cur.tunnelId && cur.enterEdge === curPortal.outerEdge) {
        nextExits = [curPortal.innerEdge];
      } else if (curPortal && curPortal.tunnel.id === cur.tunnelId && cur.enterEdge === curPortal.innerEdge) {
        nextExits = [curPortal.outerEdge];
      } else {
        nextExits = [oppositeEdge(cur.enterEdge)];
      }
    } else {
      nextExits = getRoadTileExits(
        cur.tx,
        cur.ty,
        cur.enterEdge,
        roadGrid,
        bridgeGrid,
        tunnelGrid
      );
    }

    for (const exit of nextExits) {
      const [nx, ny] = stepTile(cur.tx, cur.ty, exit);
      const nextEnter = oppositeEdge(exit);
      if (nx === targetTx && ny === targetTy) {
        return cur.firstExit;
      }

      let nextTid = cur.tunnelId;
      if (nextTid !== null) {
        const curPortal = tunnelGrid.getPortalAt(cur.tx, cur.ty, 'road');
        if (curPortal && curPortal.tunnel.id === nextTid && exit === curPortal.outerEdge) {
          nextTid = null;
        }
      } else {
        const enteringPortal = tunnelGrid.getPortalAt(nx, ny, 'road');
        if (enteringPortal && nextEnter === enteringPortal.outerEdge) {
          nextTid = enteringPortal.tunnel.id;
        }
      }

      const key = makeKey(nx, ny, nextEnter, nextTid);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({
          tx: nx,
          ty: ny,
          enterEdge: nextEnter,
          firstExit: cur.firstExit,
          tunnelId: nextTid
        });
      }
    }
  }

  return null;
}
