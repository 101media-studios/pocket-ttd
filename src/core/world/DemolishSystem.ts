import { RailGrid } from '../rail/RailGrid';
import { StationGrid } from '../rail/StationGrid';
import { BridgeGrid } from './BridgeGrid';
import { TerrainGrid } from './TerrainGrid';
import { TreeSystem } from './TreeSystem';

export const RAIL_DEMOLISH_COST = 25;
export const BRIDGE_TILE_DEMOLISH_COST = 40;
export const STATION_DEMOLISH_COST = 120;
export const DEPOT_DEMOLISH_COST = 90;

export interface DemolishContext {
  terrain: TerrainGrid;
  trees: TreeSystem;
  railGrid: RailGrid;
  bridgeGrid: BridgeGrid;
  stationGrid: StationGrid;
  /** Future hook: returns true if tile contains an indestructible industry/factory */
  isProtectedTile?: (tx: number, ty: number) => boolean;
}

export interface DemolishPlan {
  tx: number;
  ty: number;
  valid: boolean;
  reason?: 'empty' | 'protected';
  removeRail: boolean;
  removeBridgeId: number | null;
  removeStationId: number | null;
  removeDepotId: number | null;
  removeTrees: boolean;
  totalCost: number;
}

export function planDemolishTile(tx: number, ty: number, ctx: DemolishContext): DemolishPlan {
  const empty: DemolishPlan = {
    tx,
    ty,
    valid: false,
    reason: 'empty',
    removeRail: false,
    removeBridgeId: null,
    removeStationId: null,
    removeDepotId: null,
    removeTrees: false,
    totalCost: 0
  };

  if (!ctx.terrain.isValidTile(tx, ty)) return empty;

  if (ctx.isProtectedTile?.(tx, ty)) {
    return { ...empty, reason: 'protected' };
  }

  let totalCost = 0;
  let removeBridgeId: number | null = null;
  let removeStationId: number | null = null;
  let removeDepotId: number | null = null;
  let removeRail = false;
  let removeTrees = false;

  const station = ctx.stationGrid.getStationAt(tx, ty);
  if (station) {
    removeStationId = station.id;
    totalCost += STATION_DEMOLISH_COST;
  }

  const depot = ctx.stationGrid.getDepotAt(tx, ty);
  if (depot) {
    removeDepotId = depot.id;
    totalCost += DEPOT_DEMOLISH_COST;
  }

  const span = ctx.bridgeGrid.getSpanAt(tx, ty);
  if (span) {
    removeBridgeId = span.id;
    const len =
      span.axis === 'x'
        ? Math.abs(span.endX - span.startX) + 1
        : Math.abs(span.endY - span.startY) + 1;
    totalCost += len * BRIDGE_TILE_DEMOLISH_COST;
  }

  if (ctx.railGrid.hasTrack(tx, ty)) {
    removeRail = true;
    totalCost += RAIL_DEMOLISH_COST;
  }

  const treeCost = ctx.trees.getClearCost(tx, ty);
  if (treeCost > 0) {
    removeTrees = true;
    totalCost += treeCost;
  }

  if (
    removeStationId === null &&
    removeDepotId === null &&
    removeBridgeId === null &&
    !removeRail &&
    !removeTrees
  ) {
    return empty;
  }

  return {
    tx,
    ty,
    valid: true,
    removeRail,
    removeBridgeId,
    removeStationId,
    removeDepotId,
    removeTrees,
    totalCost
  };
}

export function applyDemolishPlan(plan: DemolishPlan, ctx: DemolishContext): void {
  if (!plan.valid) return;

  if (plan.removeStationId !== null) {
    ctx.stationGrid.removeStation(plan.removeStationId);
  }
  if (plan.removeDepotId !== null) {
    ctx.stationGrid.removeDepot(plan.removeDepotId);
  }
  if (plan.removeBridgeId !== null) {
    ctx.bridgeGrid.removeSpan(plan.removeBridgeId);
  }
  if (plan.removeRail) {
    ctx.railGrid.removeTrack(plan.tx, plan.ty);
  }
  if (plan.removeTrees) {
    ctx.trees.clearTile(plan.tx, plan.ty);
  }
}
