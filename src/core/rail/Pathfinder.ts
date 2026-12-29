import { ECONOMY } from '../../data/economy';
import { BridgeGrid } from '../world/BridgeGrid';
import { TerrainGrid } from '../world/TerrainGrid';
import type { TunnelGrid } from '../world/TunnelGrid';
import {
  RailGrid,
  TRACK_NE,
  TRACK_NW,
  TRACK_SE,
  TRACK_SW,
  TRACK_X,
  TRACK_Y
} from './RailGrid';
import type { SignalGrid } from './SignalGrid';
import { StationGrid } from './StationGrid';

export type EdgeDir = 'N' | 'E' | 'S' | 'W';

export function oppositeEdge(dir: EdgeDir): EdgeDir {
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

export function edgeToOffset(dir: EdgeDir): [number, number] {
  switch (dir) {
    case 'N':
      return [0.5, 0];
    case 'S':
      return [0.5, 1];
    case 'E':
      return [1, 0.5];
    case 'W':
      return [0, 0.5];
  }
}

export function stepTile(tx: number, ty: number, exitEdge: EdgeDir): [number, number] {
  switch (exitEdge) {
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

export function sampleTrackElev(
  terrain: TerrainGrid,
  bridgeGrid: BridgeGrid,
  tx: number,
  ty: number,
  u: number,
  v: number,
  tunnelElevOverride?: number | null
): number {
  if (tunnelElevOverride !== undefined && tunnelElevOverride !== null) {
    return tunnelElevOverride;
  }
  const bridge = bridgeGrid.getSpanAt(tx, ty);
  if (bridge) {
    return bridge.elevation + 0.12;
  }
  if (!terrain.isValidTile(tx, ty)) return 0;
  const cu = Math.max(0, Math.min(1, u));
  const cv = Math.max(0, Math.min(1, v));
  const { nw, ne, se, sw } = terrain.getTileCorners(tx, ty);
  const top = nw * (1 - cu) + ne * cu;
  const bottom = sw * (1 - cu) + se * cu;
  return top * (1 - cv) + bottom * cv;
}

function edgeToCode(dir: EdgeDir): number {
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

export function canEnterDepot(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  stationGrid: StationGrid
): boolean {
  const depot = stationGrid.getDepotAt(tx, ty);
  return depot !== undefined && depot.dir === enterEdge;
}

export function getExitsFromEdge(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid?: StationGrid,
  tunnelGrid?: TunnelGrid
): EdgeDir[] {
  if (!railGrid.isValid(tx, ty)) return [];
  if (stationGrid?.getDepotAt(tx, ty)) return [];

  const portal = tunnelGrid?.getPortalAt(tx, ty);
  if (portal) {
    if (enterEdge === portal.outerEdge) return [portal.innerEdge];
    if (enterEdge === portal.innerEdge) return [portal.outerEdge];
    return [];
  }

  const exits: EdgeDir[] = [];
  const bridge = bridgeGrid.getSpanAt(tx, ty);

  if (bridge && bridge.mode === 'rail') {
    if (bridge.axis === 'x') {
      if (enterEdge === 'W') exits.push('E');
      if (enterEdge === 'E') exits.push('W');
    } else {
      if (enterEdge === 'N') exits.push('S');
      if (enterEdge === 'S') exits.push('N');
    }
  }

  const mask = railGrid.getBits(tx, ty);
  const addIf = (bit: number, a: EdgeDir, b: EdgeDir): void => {
    if ((mask & bit) === 0) return;
    if (enterEdge === a && !exits.includes(b)) exits.push(b);
    if (enterEdge === b && !exits.includes(a)) exits.push(a);
  };

  addIf(TRACK_X, 'W', 'E');
  addIf(TRACK_Y, 'N', 'S');
  addIf(TRACK_NW, 'N', 'W');
  addIf(TRACK_NE, 'N', 'E');
  addIf(TRACK_SE, 'S', 'E');
  addIf(TRACK_SW, 'S', 'W');

  return exits;
}

interface SearchNode {
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  cost: number;
}

function popLowestCost(queue: SearchNode[]): SearchNode | undefined {
  if (queue.length === 0) return undefined;
  let bestIdx = 0;
  for (let i = 1; i < queue.length; i++) {
    if (queue[i].cost < queue[bestIdx].cost) {
      bestIdx = i;
    }
  }
  const [best] = queue.splice(bestIdx, 1);
  return best;
}

function computeTileTraverseCost(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  exitEdge: EdgeDir,
  terrain: TerrainGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  targetStationId: number | null,
  signalGrid?: SignalGrid,
  ignoreTrainId?: number
): number {
  const isStraight = oppositeEdge(enterEdge) === exitEdge;
  let stepCost = isStraight ? 1.0 : 1.2;

  const [u0, v0] = edgeToOffset(enterEdge);
  const [u1, v1] = edgeToOffset(exitEdge);
  const elevDelta =
    sampleTrackElev(terrain, bridgeGrid, tx, ty, u1, v1) -
    sampleTrackElev(terrain, bridgeGrid, tx, ty, u0, v0);

  if (elevDelta > 0.1) {
    stepCost += elevDelta * ECONOMY.trainOperation.pathfinderUphillPenalty;
  } else if (elevDelta < -0.1) {
    stepCost = Math.max(0.65, stepCost - 0.12);
  }

  const st = stationGrid.getStationAt(tx, ty);
  if (st && st.id !== targetStationId) {
    stepCost += 0.8;
  }

  if (signalGrid) {
    const protectedBlock = signalGrid.getProtectedBlockForDirection(
      tx,
      ty,
      enterEdge,
      exitEdge
    );
    if (protectedBlock > 0 && signalGrid.isBlockOccupied(protectedBlock, ignoreTrainId)) {
      stepCost += ECONOMY.signals.occupiedBlockPathPenalty;
    }
  }

  return stepCost;
}

function findCostToGoal(
  startTx: number,
  startTy: number,
  startEnter: EdgeDir,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  isGoal: (tx: number, ty: number, enterEdge: EdgeDir) => boolean,
  targetStationId: number | null,
  signalGrid?: SignalGrid,
  ignoreTrainId?: number,
  tunnelGrid?: TunnelGrid
): number | null {
  if (!railGrid.isValid(startTx, startTy)) return null;
  if (isGoal(startTx, startTy, startEnter)) return 0;

  const width = railGrid.width;
  const bestCost = new Map<number, number>();
  const startKey = ((startTy * width + startTx) << 2) | edgeToCode(startEnter);
  bestCost.set(startKey, 0);

  const queue: SearchNode[] = [
    { tx: startTx, ty: startTy, enterEdge: startEnter, cost: 0 }
  ];

  let expansions = 0;
  const maxExpansions = 12000;

  while (queue.length > 0 && expansions < maxExpansions) {
    const cur = popLowestCost(queue)!;
    expansions++;

    const curKey = ((cur.ty * width + cur.tx) << 2) | edgeToCode(cur.enterEdge);
    const recorded = bestCost.get(curKey);
    if (recorded !== undefined && cur.cost > recorded) continue;

    if (isGoal(cur.tx, cur.ty, cur.enterEdge)) {
      return cur.cost;
    }

    // Tunnel portal entered from outside jumps cleanly through the underground bore
    const portal = tunnelGrid?.getPortalAt(cur.tx, cur.ty);
    if (portal && tunnelGrid && cur.enterEdge === portal.outerEdge) {
      const opp = tunnelGrid.getOppositePortal(portal.tunnel, cur.tx, cur.ty);
      const [nx, ny] = stepTile(opp.tx, opp.ty, opp.outerEdge);
      if (railGrid.isValid(nx, ny)) {
        const nEnter = oppositeEdge(opp.outerEdge);
        const spanCost = tunnelGrid.getSpanLength(portal.tunnel) * 1.0;
        const nextCost = cur.cost + spanCost;
        const nKey = ((ny * width + nx) << 2) | edgeToCode(nEnter);
        const prevBest = bestCost.get(nKey);
        if (prevBest === undefined || nextCost < prevBest) {
          bestCost.set(nKey, nextCost);
          queue.push({ tx: nx, ty: ny, enterEdge: nEnter, cost: nextCost });
        }
      }
      continue;
    }

    const exits = getExitsFromEdge(
      cur.tx,
      cur.ty,
      cur.enterEdge,
      railGrid,
      bridgeGrid,
      stationGrid,
      tunnelGrid
    );

    for (const exit of exits) {
      if (signalGrid && !signalGrid.allowsTravel(cur.tx, cur.ty, cur.enterEdge, exit)) {
        continue;
      }

      const stepCost = computeTileTraverseCost(
        cur.tx,
        cur.ty,
        cur.enterEdge,
        exit,
        terrain,
        bridgeGrid,
        stationGrid,
        targetStationId,
        signalGrid,
        ignoreTrainId
      );

      const [nx, ny] = stepTile(cur.tx, cur.ty, exit);
      if (!railGrid.isValid(nx, ny)) continue;

      const nEnter = oppositeEdge(exit);
      const nextCost = cur.cost + stepCost;
      const nKey = ((ny * width + nx) << 2) | edgeToCode(nEnter);
      const prevBest = bestCost.get(nKey);

      if (prevBest === undefined || nextCost < prevBest) {
        bestCost.set(nKey, nextCost);
        queue.push({ tx: nx, ty: ny, enterEdge: nEnter, cost: nextCost });
      }
    }
  }

  return null;
}

export function chooseExitToStation(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  exits: readonly EdgeDir[],
  targetStationId: number,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  signalGrid?: SignalGrid,
  ignoreTrainId?: number,
  tunnelGrid?: TunnelGrid
): EdgeDir {
  if (exits.length <= 1) return exits[0];

  const straightExit = oppositeEdge(enterEdge);
  if (stationGrid.getStationAt(tx, ty)?.id === targetStationId) {
    return exits.includes(straightExit) ? straightExit : exits[0];
  }

  let bestExit: EdgeDir | null = null;
  let bestScore = Infinity;

  for (const exit of exits) {
    if (signalGrid && !signalGrid.allowsTravel(tx, ty, enterEdge, exit)) continue;

    const [nx, ny] = stepTile(tx, ty, exit);
    const nEnter = oppositeEdge(exit);
    const localCost = computeTileTraverseCost(
      tx,
      ty,
      enterEdge,
      exit,
      terrain,
      bridgeGrid,
      stationGrid,
      targetStationId,
      signalGrid,
      ignoreTrainId
    );
    const remCost = findCostToGoal(
      nx,
      ny,
      nEnter,
      terrain,
      railGrid,
      bridgeGrid,
      stationGrid,
      (gx, gy) => stationGrid.getStationAt(gx, gy)?.id === targetStationId,
      targetStationId,
      signalGrid,
      ignoreTrainId,
      tunnelGrid
    );
    if (remCost !== null && localCost + remCost < bestScore) {
      bestScore = localCost + remCost;
      bestExit = exit;
    }
  }

  if (bestExit) return bestExit;
  return chooseFreeRoamExit(
    tx,
    ty,
    enterEdge,
    exits,
    railGrid,
    bridgeGrid,
    stationGrid,
    signalGrid,
    ignoreTrainId,
    tunnelGrid
  );
}

export function chooseExitToDepot(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  exits: readonly EdgeDir[],
  targetDepotId: number,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  signalGrid?: SignalGrid,
  ignoreTrainId?: number,
  tunnelGrid?: TunnelGrid
): EdgeDir {
  if (exits.length <= 1) return exits[0];

  let bestExit: EdgeDir | null = null;
  let bestScore = Infinity;

  for (const exit of exits) {
    if (signalGrid && !signalGrid.allowsTravel(tx, ty, enterEdge, exit)) continue;

    const [nx, ny] = stepTile(tx, ty, exit);
    const nEnter = oppositeEdge(exit);
    const localCost = computeTileTraverseCost(
      tx,
      ty,
      enterEdge,
      exit,
      terrain,
      bridgeGrid,
      stationGrid,
      null,
      signalGrid,
      ignoreTrainId
    );
    const remCost = findCostToGoal(
      nx,
      ny,
      nEnter,
      terrain,
      railGrid,
      bridgeGrid,
      stationGrid,
      (gx, gy, gEnter) => {
        const dep = stationGrid.getDepotAt(gx, gy);
        return dep !== undefined && dep.id === targetDepotId && dep.dir === gEnter;
      },
      null,
      signalGrid,
      ignoreTrainId,
      tunnelGrid
    );
    if (remCost !== null && localCost + remCost < bestScore) {
      bestScore = localCost + remCost;
      bestExit = exit;
    }
  }

  if (bestExit) return bestExit;
  return chooseFreeRoamExit(
    tx,
    ty,
    enterEdge,
    exits,
    railGrid,
    bridgeGrid,
    stationGrid,
    signalGrid,
    ignoreTrainId,
    tunnelGrid
  );
}

export function chooseFreeRoamExit(
  tx: number,
  ty: number,
  enterEdge: EdgeDir,
  exits: readonly EdgeDir[],
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  signalGrid?: SignalGrid,
  ignoreTrainId?: number,
  tunnelGrid?: TunnelGrid
): EdgeDir {
  if (exits.length <= 1) return exits[0];
  const straightExit = oppositeEdge(enterEdge);

  if (!signalGrid) {
    return exits.includes(straightExit) ? straightExit : exits[0];
  }

  let bestExit = exits.includes(straightExit) ? straightExit : exits[0];
  let bestPenalty = Infinity;

  for (const exit of exits) {
    if (!signalGrid.allowsTravel(tx, ty, enterEdge, exit)) continue;

    let penalty = exit === straightExit ? 0 : 0.25;
    const [nx, ny] = stepTile(tx, ty, exit);
    const nEnter = oppositeEdge(exit);
    const nExits = getExitsFromEdge(
      nx,
      ny,
      nEnter,
      railGrid,
      bridgeGrid,
      stationGrid,
      tunnelGrid
    );

    if (nExits.length > 0) {
      const allowedNext = nExits.filter((ne) =>
        signalGrid.allowsTravel(nx, ny, nEnter, ne)
      );
      if (allowedNext.length === 0) {
        penalty += 50;
      } else {
        const nextBlock = signalGrid.getProtectedBlockForDirection(
          nx,
          ny,
          nEnter,
          allowedNext[0]
        );
        const checkBlock =
          nextBlock > 0 ? nextBlock : signalGrid.getBlockAtTileEdge(nx, ny, nEnter);
        if (signalGrid.isBlockOccupied(checkBlock, ignoreTrainId)) {
          penalty += ECONOMY.signals.occupiedBlockPathPenalty;
        }
      }
    }

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestExit = exit;
    }
  }

  return bestExit;
}

export function canReachStation(
  fromTx: number,
  fromTy: number,
  exitEdge: EdgeDir,
  targetStationId: number,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  signalGrid?: SignalGrid,
  ignoreTrainId?: number,
  tunnelGrid?: TunnelGrid
): boolean {
  const [nx, ny] = stepTile(fromTx, fromTy, exitEdge);
  const nEnter = oppositeEdge(exitEdge);
  const cost = findCostToGoal(
    nx,
    ny,
    nEnter,
    terrain,
    railGrid,
    bridgeGrid,
    stationGrid,
    (gx, gy) => stationGrid.getStationAt(gx, gy)?.id === targetStationId,
    targetStationId,
    signalGrid,
    ignoreTrainId,
    tunnelGrid
  );
  return cost !== null;
}

export function findNearestReachableDepot(
  fwdTx: number,
  fwdTy: number,
  fwdExit: EdgeDir,
  revTx: number,
  revTy: number,
  revExit: EdgeDir,
  terrain: TerrainGrid,
  railGrid: RailGrid,
  bridgeGrid: BridgeGrid,
  stationGrid: StationGrid,
  signalGrid?: SignalGrid,
  ignoreTrainId?: number,
  tunnelGrid?: TunnelGrid
): { depotId: number; reverseImmediately: boolean } | null {
  const depots = stationGrid.getAllDepots();
  if (depots.length === 0) return null;

  let bestDepotId: number | null = null;
  let bestCost = Infinity;
  let bestReverse = false;

  const [fnx, fny] = stepTile(fwdTx, fwdTy, fwdExit);
  const fEnter = oppositeEdge(fwdExit);

  const [rnx, rny] = stepTile(revTx, revTy, revExit);
  const rEnter = oppositeEdge(revExit);

  for (const dep of depots) {
    const isThisDepot = (gx: number, gy: number, gEnter: EdgeDir): boolean =>
      gx === dep.tx && gy === dep.ty && gEnter === dep.dir;

    const fwdCost = findCostToGoal(
      fnx,
      fny,
      fEnter,
      terrain,
      railGrid,
      bridgeGrid,
      stationGrid,
      isThisDepot,
      null,
      signalGrid,
      ignoreTrainId,
      tunnelGrid
    );
    if (fwdCost !== null && fwdCost < bestCost) {
      bestCost = fwdCost;
      bestDepotId = dep.id;
      bestReverse = false;
    }

    const revCost = findCostToGoal(
      rnx,
      rny,
      rEnter,
      terrain,
      railGrid,
      bridgeGrid,
      stationGrid,
      isThisDepot,
      null,
      signalGrid,
      ignoreTrainId,
      tunnelGrid
    );
    if (revCost !== null && revCost + 0.5 < bestCost) {
      bestCost = revCost + 0.5;
      bestDepotId = dep.id;
      bestReverse = true;
    }
  }

  return bestDepotId !== null
    ? { depotId: bestDepotId, reverseImmediately: bestReverse }
    : null;
}
