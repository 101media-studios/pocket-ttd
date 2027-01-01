import { ECONOMY } from '../../data/economy';
import { IndustrySystem } from '../economy/IndustrySystem';
import { TownSystem } from '../economy/TownSystem';
import { RailGrid } from '../rail/RailGrid';
import { StationGrid } from '../rail/StationGrid';
import { BridgeGrid } from './BridgeGrid';
import { TerrainGrid } from './TerrainGrid';
import { TreeSystem } from './TreeSystem';

export interface DemolishContext {
  terrain: TerrainGrid;
  trees: TreeSystem;
  railGrid: RailGrid;
  bridgeGrid: BridgeGrid;
  stationGrid: StationGrid;
  industrySystem: IndustrySystem;
  townSystem: TownSystem;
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
  removeHouseId: number | null;
  removeTownStructId: number | null;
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
    removeHouseId: null,
    removeTownStructId: null,
    removeTrees: false,
    totalCost: 0
  };

  if (!ctx.terrain.isValidTile(tx, ty)) return empty;

  // Map industries are indestructible!
  if (ctx.industrySystem.hasIndustryAt(tx, ty)) {
    return { ...empty, reason: 'protected' };
  }

  let totalCost = 0;
  let removeBridgeId: number | null = null;
  let removeStationId: number | null = null;
  let removeDepotId: number | null = null;
  let removeHouseId: number | null = null;
  let removeTownStructId: number | null = null;
  let removeRail = false;
  let removeTrees = false;

  const house = ctx.townSystem.getHouseAt(tx, ty);
  if (house) {
    removeHouseId = house.id;
    totalCost += ECONOMY.demolish.townHouse;
  }

  const townStruct = ctx.townSystem.getPlayerStructureAt(tx, ty);
  if (townStruct) {
    removeTownStructId = townStruct.id;
    totalCost += ECONOMY.demolish.playerTownStructure;
  }

  const station = ctx.stationGrid.getStationAt(tx, ty);
  if (station) {
    removeStationId = station.id;
    totalCost += ECONOMY.demolish.station;
  }

  const depot = ctx.stationGrid.getDepotAt(tx, ty);
  if (depot) {
    removeDepotId = depot.id;
    totalCost += ECONOMY.demolish.depot;
  }

  const span = ctx.bridgeGrid.getSpanAt(tx, ty);
  if (span) {
    removeBridgeId = span.id;
    const len =
      span.axis === 'x'
        ? Math.abs(span.endX - span.startX) + 1
        : Math.abs(span.endY - span.startY) + 1;
    totalCost += len * ECONOMY.demolish.bridgeTile;
  }

  if (ctx.railGrid.hasTrack(tx, ty)) {
    removeRail = true;
    totalCost += ECONOMY.demolish.railTile;
  }

  const treeCost = ctx.trees.getClearCost(tx, ty);
  if (treeCost > 0) {
    removeTrees = true;
    totalCost += treeCost;
  }

  if (
    removeHouseId === null &&
    removeTownStructId === null &&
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
    removeHouseId,
    removeTownStructId,
    removeTrees,
    totalCost
  };
}

export function applyDemolishPlan(plan: DemolishPlan, ctx: DemolishContext): void {
  if (!plan.valid) return;

  if (plan.removeHouseId !== null) {
    ctx.townSystem.removeHouse(plan.removeHouseId);
  }
  if (plan.removeTownStructId !== null) {
    ctx.townSystem.removePlayerStructure(plan.removeTownStructId);
  }
  if (plan.removeStationId !== null) {
    const station = ctx.stationGrid.getStationById(plan.removeStationId);
    if (station) {
      const w = station.axis === 'x' ? station.length : station.platforms;
      const h = station.axis === 'y' ? station.length : station.platforms;
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          ctx.railGrid.removeTrack(station.startX + dx, station.startY + dy);
        }
      }
    }
    ctx.stationGrid.removeStation(plan.removeStationId);
  }
  if (plan.removeDepotId !== null) {
    const depot = ctx.stationGrid.getDepotById(plan.removeDepotId);
    if (depot) {
      ctx.railGrid.removeTrack(depot.tx, depot.ty);
    }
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
