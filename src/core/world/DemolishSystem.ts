import { RailGrid } from '../rail/RailGrid';
import { BridgeGrid } from './BridgeGrid';
import { TerrainGrid } from './TerrainGrid';
import { TreeSystem } from './TreeSystem';

export const RAIL_DEMOLISH_COST = 25;
export const BRIDGE_TILE_DEMOLISH_COST = 40;

export interface DemolishContext {
  terrain: TerrainGrid;
  trees: TreeSystem;
  railGrid: RailGrid;
  bridgeGrid: BridgeGrid;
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
    removeTrees: false,
    totalCost: 0
  };

  if (!ctx.terrain.isValidTile(tx, ty)) return empty;

  if (ctx.isProtectedTile?.(tx, ty)) {
    return { ...empty, reason: 'protected' };
  }

  let totalCost = 0;
  let removeBridgeId: number | null = null;
  let removeRail = false;
  let removeTrees = false;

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

  if (!removeBridgeId && !removeRail && !removeTrees) {
    return empty;
  }

  return {
    tx,
    ty,
    valid: true,
    removeRail,
    removeBridgeId,
    removeTrees,
    totalCost
  };
}

export function applyDemolishPlan(plan: DemolishPlan, ctx: DemolishContext): void {
  if (!plan.valid) return;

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
