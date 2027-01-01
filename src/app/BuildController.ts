import { ECONOMY } from '../data/economy';
import { applyPowerLinePlan } from '../core/power/PowerPlanner';
import { stepTile, type EdgeDir } from '../core/rail/Pathfinder';
import { applyRailPlan } from '../core/rail/RailPlanner';
import { SIGNAL_MODES } from '../core/rail/SignalGrid';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W } from '../core/road/RoadGrid';
import { applyRoadPlan } from '../core/road/RoadPlanner';
import { DEPOT_DIRS, type GameSession } from './GameSession';

export { commitDemolish } from './DemolishController';

function oppositeRoadBit(dir: EdgeDir): number {
  switch (dir) {
    case 'N':
      return ROAD_S;
    case 'E':
      return ROAD_W;
    case 'S':
      return ROAD_N;
    case 'W':
      return ROAD_E;
  }
}

function sharedEdgeMatchesElevation(
  s: GameSession,
  nx: number,
  ny: number,
  dirFromBuilding: EdgeDir,
  buildingElev: number
): boolean {
  if (!s.terrainGrid.isValidTile(nx, ny)) return false;
  const c = s.terrainGrid.getTileCorners(nx, ny);
  switch (dirFromBuilding) {
    case 'N':
      return c.sw === buildingElev && c.se === buildingElev;
    case 'S':
      return c.nw === buildingElev && c.ne === buildingElev;
    case 'E':
      return c.nw === buildingElev && c.sw === buildingElev;
    case 'W':
      return c.ne === buildingElev && c.se === buildingElev;
  }
}

function connectDoorToFrontRoad(
  s: GameSession,
  bx: number,
  by: number,
  dir: EdgeDir,
  elevation: number
): void {
  const [nx, ny] = stepTile(bx, by, dir);
  if (!s.terrainGrid.isValidTile(nx, ny)) return;
  if (!s.roadGrid.hasRoad(nx, ny)) return;
  if (s.bridgeGrid.hasBridgeAt(nx, ny) || s.tunnelGrid.hasPortalAt(nx, ny)) return;
  if (!sharedEdgeMatchesElevation(s, nx, ny, dir, elevation)) return;

  const axisMask = dir === 'N' || dir === 'S' ? ROAD_N | ROAD_S : ROAD_E | ROAD_W;
  if (s.railGrid.hasTrack(nx, ny) && (s.roadGrid.getBits(nx, ny) & ~axisMask) !== 0) {
    return;
  }

  s.roadGrid.addRoad(nx, ny, oppositeRoadBit(dir));
}

function syncRoadConnections(s: GameSession): void {
  for (const dep of s.roadDepotGrid.getAllDepots()) {
    connectDoorToFrontRoad(s, dep.tx, dep.ty, dep.dir, dep.elevation);
  }
  for (const stop of s.roadStopGrid.getAllStops()) {
    if (stop.kind !== 'freight_bay') continue;
    connectDoorToFrontRoad(s, stop.tx, stop.ty, stop.dir, stop.elevation);
  }
}

export function clearPendingAll(s: GameSession): void {
  s.pendingCorner = null;
  s.pendingTerraform = null;
  s.pendingTerraformCost = 0;
  s.pendingTerraformBlockReason = null;
  s.terrainMesh.clearCornerHighlight();

  s.railStartTile = null;
  s.pendingRailPlan = null;
  s.railMesh.setGhostPlan(s.terrainGrid, null, null, true);

  s.roadStartTile = null;
  s.pendingRoadPlan = null;
  s.roadMesh.clearGhost();

  s.powerStartTile = null;
  s.pendingPowerPlan = null;
  s.pendingSubstationValid = false;
  s.powerMesh.clearGhost();

  s.pendingDockPlan = null;
  s.pendingShipDepotValid = false;
  s.pendingBuoyValid = false;
  s.pendingWaterDemolish = null;
  s.waterMesh.clearGhost();

  s.pendingBuildTile = null;
  s.pendingStationPlan = null;
  s.pendingDepotValid = false;
  s.pendingRoadDepotValid = false;
  s.pendingRoadStopValid = false;
  s.stationMesh.clearGhost();
  s.roadVehicleMesh.clearGhost();
  s.roadStopMesh.clearGhost();

  s.pendingSignalPlan = null;
  s.signalMesh.clearGhost();

  s.pendingTunnelPlan = null;
  s.tunnelMesh.clearGhost();

  s.pendingCrossingLight = null;
  s.pendingTownStructPlan = null;
  s.townMesh.clearGhost();

  s.demolishStartTile = null;
  s.pendingAreaDemolish = null;
  s.pendingDemolish = null;
  s.pendingSignalDemolish = null;
  s.pendingTunnelDemolish = null;
  s.pendingRoadDepotDemolish = null;
  s.pendingRoadStopDemolish = null;
  s.pendingCrossingLightDemolish = null;
  s.pendingRoadDemolish = null;
  s.pendingSubstationDemolish = null;
  s.pendingPowerLineDemolish = null;

  s.selectedDepot = null;
  s.selectedDepotTrainId = null;
  s.selectedRoadDepot = null;
  s.selectedShipDepot = null;
  s.selectedIndustry = null;
  s.selectedStation = null;
  s.selectedRoadStop = null;
  s.selectedDock = null;
  s.selectedTown = null;
  s.selectedDeposit = null;
  s.selectedSubstation = null;
  s.lastStationWaiting = -1;

  s.fleetModalOpen = false;
  s.trainModalOpen = false;
  s.orderPickMode = false;
  s.trainNotice = null;
  s.roadVehicleModalOpen = false;
  s.roadOrderPickMode = false;
  s.shipModalOpen = false;
  s.shipOrderPickMode = false;
  s.financeModalOpen = false;
  s.notificationsModalOpen = false;
  s.terrainMesh.clearTileHighlight();
}

export function previewBuilding(s: GameSession, tx: number, ty: number): void {
  s.pendingBuildTile = { tx, ty };
  if (s.toolMode === 'station') {
    s.pendingStationPlan = s.stationGrid.planStationPlacement(
      tx,
      ty,
      s.buildAxis,
      s.stationLength,
      s.terrainGrid,
      s.bridgeGrid,
      s.isSurfaceBuildingOrPortalAt
    );
    s.stationMesh.setGhostStation(
      s.terrainGrid,
      s.pendingStationPlan,
      s.pendingStationPlan.valid && s.finance.canAfford(s.pendingStationPlan.totalCost)
    );
  } else if (s.toolMode === 'depot') {
    s.pendingDepotValid = s.stationGrid.canPlaceDepot(
      tx,
      ty,
      s.terrainGrid,
      s.bridgeGrid,
      s.isSurfaceBuildingOrPortalAt
    );
    s.stationMesh.setGhostDepot(
      s.terrainGrid,
      tx,
      ty,
      DEPOT_DIRS[s.depotDirIndex],
      s.pendingDepotValid && s.finance.canAfford(ECONOMY.rail.depot)
    );
  } else if (s.toolMode === 'road_depot') {
    s.pendingRoadDepotValid = s.roadDepotGrid.canPlaceDepot(
      tx,
      ty,
      s.terrainGrid,
      s.railGrid,
      s.roadGrid,
      s.bridgeGrid,
      s.stationGrid,
      s.tunnelGrid,
      (x, y) =>
        s.isExternalBuildingAt(x, y) ||
        s.roadStopGrid.hasStopAt(x, y) ||
        s.powerGrid.hasSubstationAt(x, y) ||
        s.waterGrid.hasStructureAt(x, y)
    );
    s.roadVehicleMesh.setGhostDepot(
      s.terrainGrid,
      tx,
      ty,
      DEPOT_DIRS[s.depotDirIndex],
      s.pendingRoadDepotValid && s.finance.canAfford(ECONOMY.road.depot)
    );
  } else if (s.toolMode === 'road_stop') {
    s.pendingRoadStopValid = s.roadStopGrid.canPlaceStop(
      tx,
      ty,
      s.roadStopKind,
      s.terrainGrid,
      s.railGrid,
      s.roadGrid,
      s.roadDepotGrid,
      s.bridgeGrid,
      s.stationGrid,
      s.tunnelGrid,
      (x, y) =>
        s.isExternalBuildingAt(x, y) ||
        s.powerGrid.hasSubstationAt(x, y) ||
        s.waterGrid.hasStructureAt(x, y)
    );
    s.terrainMesh.highlightTile(tx, ty);
    s.roadStopMesh.setGhostStop(
      s.terrainGrid,
      tx,
      ty,
      s.roadStopKind,
      DEPOT_DIRS[s.depotDirIndex],
      s.pendingRoadStopValid && s.finance.canAfford(ECONOMY.road.stationTile)
    );
  } else if (s.toolMode === 'dock') {
    s.pendingDockPlan = s.waterGrid.planDockPlacement(
      tx,
      ty,
      DEPOT_DIRS[s.depotDirIndex],
      s.terrainGrid,
      s.bridgeGrid,
      (x, y) =>
        s.isSurfaceBuildingOrPortalAt(x, y) ||
        s.railGrid.hasTrack(x, y) ||
        s.stationGrid.hasStructureAt(x, y)
    );
    s.terrainMesh.highlightTile(s.pendingDockPlan.shoreX, s.pendingDockPlan.shoreY);
    s.waterMesh.setGhostDock(
      s.pendingDockPlan,
      s.pendingDockPlan.valid && s.finance.canAfford(ECONOMY.water.dock)
    );
  } else if (s.toolMode === 'ship_depot') {
    s.pendingShipDepotValid = s.waterGrid.canPlaceShipDepot(
      tx,
      ty,
      DEPOT_DIRS[s.depotDirIndex],
      s.terrainGrid,
      s.bridgeGrid
    );
    s.terrainMesh.highlightTile(tx, ty);
    s.waterMesh.setGhostShipDepot(
      s.terrainGrid,
      tx,
      ty,
      DEPOT_DIRS[s.depotDirIndex],
      s.pendingShipDepotValid && s.finance.canAfford(ECONOMY.water.depot)
    );
  } else if (s.toolMode === 'buoy') {
    s.pendingBuoyValid = s.waterGrid.canPlaceBuoy(
      tx,
      ty,
      s.terrainGrid,
      s.bridgeGrid
    );
    s.terrainMesh.highlightTile(tx, ty);
    s.waterMesh.setGhostBuoy(
      s.terrainGrid,
      tx,
      ty,
      s.pendingBuoyValid && s.finance.canAfford(ECONOMY.water.buoy)
    );
  } else if (s.toolMode === 'substation') {
    s.pendingSubstationValid = s.powerGrid.canPlaceSubstation(
      tx,
      ty,
      s.terrainGrid,
      (x, y) =>
        s.isSurfaceBuildingOrPortalAt(x, y) ||
        s.railGrid.hasTrack(x, y) ||
        s.bridgeGrid.hasBridgeAt(x, y) ||
        s.stationGrid.hasStructureAt(x, y)
    );
    s.terrainMesh.highlightTile(tx, ty);
    s.powerMesh.setGhostSubstation(
      s.terrainGrid,
      tx,
      ty,
      s.pendingSubstationValid && s.finance.canAfford(ECONOMY.power.substation)
    );
  } else if (s.toolMode === 'signal') {
    s.pendingSignalPlan = s.signalGrid.planSignalPlacement(
      tx,
      ty,
      SIGNAL_MODES[s.signalModeIndex],
      s.railGrid,
      s.bridgeGrid,
      s.stationGrid,
      s.tunnelGrid
    );
    s.terrainMesh.highlightTile(tx, ty);
    s.signalMesh.setGhostSignal(
      s.terrainGrid,
      s.pendingSignalPlan,
      s.pendingSignalPlan.valid && s.finance.canAfford(s.pendingSignalPlan.cost),
      s.terrainMesh.terrainSurface
    );
  } else if (s.toolMode === 'tunnel' || s.toolMode === 'road_tunnel') {
    const mode = s.toolMode === 'road_tunnel' ? 'road' : 'rail';
    s.pendingTunnelPlan = s.tunnelGrid.planTunnelFromEntrance(
      tx,
      ty,
      s.terrainGrid,
      s.railGrid,
      s.bridgeGrid,
      s.stationGrid,
      (sx, sy) => s.signalGrid.hasSignalAt(sx, sy),
      s.isBlockingBuildingAt,
      mode,
      s.roadGrid
    );
    s.terrainMesh.highlightTile(tx, ty);
    s.tunnelMesh.setGhostTunnel(
      s.terrainGrid,
      s.pendingTunnelPlan,
      s.pendingTunnelPlan.valid && s.finance.canAfford(s.pendingTunnelPlan.totalCost)
    );
  } else if (s.toolMode === 'crossing_light') {
    s.terrainMesh.highlightTile(tx, ty);
    if (!s.roadGrid.isLevelCrossing(tx, ty, s.railGrid)) {
      s.pendingCrossingLight = { tx, ty, valid: false, reason: 'not_crossing' };
    } else if (s.roadGrid.hasCrossingLight(tx, ty)) {
      s.pendingCrossingLight = { tx, ty, valid: false, reason: 'exists' };
    } else {
      s.pendingCrossingLight = { tx, ty, valid: true };
    }
  } else if (s.toolMode === 'town_build') {
    s.pendingTownStructPlan = s.townSystem.planPlayerStructure(
      s.activeTownStructId,
      tx,
      ty,
      s.terrainGrid,
      s.isBlockedForWorldGrowth
    );
    s.townMesh.setGhostStructure(
      s.terrainGrid,
      tx,
      ty,
      s.pendingTownStructPlan.valid && s.finance.canAfford(s.pendingTownStructPlan.cost)
    );
  }
}

export function commitBuilding(s: GameSession, renderHud: () => void): void {
  if (!s.pendingBuildTile) return;

  if (s.toolMode === 'station') {
    if (!s.pendingStationPlan || !s.pendingStationPlan.valid) return;
    if (!s.finance.recordConstruction(s.pendingStationPlan.totalCost)) return;
    s.spawnCostPopup(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      s.pendingStationPlan.totalCost
    );
    s.stationGrid.applyStationPlan(s.pendingStationPlan, s.railGrid, s.treeSystem);
    const sw =
      s.pendingStationPlan.axis === 'x'
        ? s.pendingStationPlan.length
        : s.pendingStationPlan.platforms;
    const sh =
      s.pendingStationPlan.axis === 'y'
        ? s.pendingStationPlan.length
        : s.pendingStationPlan.platforms;
    s.industrySystem.notifyTransportBuiltNear(
      s.pendingStationPlan.startX,
      s.pendingStationPlan.startY,
      sw,
      sh
    );
    s.refreshNamesAndCatchments();
    s.railMesh.rebuild(s.terrainGrid, s.railGrid, s.bridgeGrid);
    s.stationMesh.rebuild(s.stationGrid);
    s.stationMesh.clearGhost();
    s.refreshSignals();
  } else if (s.toolMode === 'depot') {
    if (!s.pendingDepotValid || !s.finance.recordConstruction(ECONOMY.rail.depot)) return;
    s.spawnCostPopup(s.pendingBuildTile.tx, s.pendingBuildTile.ty, ECONOMY.rail.depot);
    s.stationGrid.placeDepot(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      DEPOT_DIRS[s.depotDirIndex],
      s.terrainGrid,
      s.railGrid,
      s.treeSystem
    );
    s.industrySystem.notifyTransportBuiltNear(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty
    );
    s.railMesh.rebuild(s.terrainGrid, s.railGrid, s.bridgeGrid);
    s.stationMesh.rebuild(s.stationGrid);
    s.stationMesh.clearGhost();
    s.refreshSignals();
  } else if (s.toolMode === 'road_depot') {
    if (!s.pendingRoadDepotValid || !s.finance.recordConstruction(ECONOMY.road.depot)) {
      return;
    }
    s.spawnCostPopup(s.pendingBuildTile.tx, s.pendingBuildTile.ty, ECONOMY.road.depot);
    s.roadDepotGrid.placeDepot(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      DEPOT_DIRS[s.depotDirIndex],
      s.terrainGrid,
      s.roadGrid,
      s.treeSystem
    );
    s.industrySystem.notifyTransportBuiltNear(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty
    );
    syncRoadConnections(s);
    s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
    s.roadVehicleMesh.rebuildDepots(s.roadDepotGrid);
    s.roadVehicleMesh.clearGhost();
  } else if (s.toolMode === 'road_stop') {
    if (
      !s.pendingRoadStopValid ||
      !s.finance.recordConstruction(ECONOMY.road.stationTile)
    ) {
      return;
    }
    s.spawnCostPopup(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      ECONOMY.road.stationTile
    );
    s.roadStopGrid.placeStop(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      s.roadStopKind,
      DEPOT_DIRS[s.depotDirIndex],
      s.terrainGrid,
      s.roadGrid,
      s.treeSystem
    );
    s.industrySystem.notifyTransportBuiltNear(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty
    );
    syncRoadConnections(s);
    s.refreshNamesAndCatchments();
    s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
    s.roadStopMesh.rebuild(s.roadStopGrid);
    s.roadStopMesh.clearGhost();
    s.terrainMesh.clearTileHighlight();
  } else if (s.toolMode === 'dock') {
    if (!s.pendingDockPlan || !s.pendingDockPlan.valid) return;
    if (!s.finance.recordConstruction(ECONOMY.water.dock)) return;
    s.spawnCostPopup(
      s.pendingDockPlan.shoreX,
      s.pendingDockPlan.shoreY,
      ECONOMY.water.dock
    );
    s.waterGrid.placeDock(s.pendingDockPlan, s.treeSystem);
    s.industrySystem.notifyTransportBuiltNear(
      s.pendingDockPlan.shoreX,
      s.pendingDockPlan.shoreY
    );
    s.refreshNamesAndCatchments();
    s.waterMesh.rebuild(s.waterGrid);
    s.waterMesh.clearGhost();
    s.terrainMesh.clearTileHighlight();
  } else if (s.toolMode === 'ship_depot') {
    if (!s.pendingShipDepotValid || !s.finance.recordConstruction(ECONOMY.water.depot)) {
      return;
    }
    s.spawnCostPopup(s.pendingBuildTile.tx, s.pendingBuildTile.ty, ECONOMY.water.depot);
    s.waterGrid.placeShipDepot(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      DEPOT_DIRS[s.depotDirIndex]
    );
    s.waterMesh.rebuild(s.waterGrid);
    s.waterMesh.clearGhost();
    s.terrainMesh.clearTileHighlight();
  } else if (s.toolMode === 'buoy') {
    if (!s.pendingBuoyValid || !s.finance.recordConstruction(ECONOMY.water.buoy)) {
      return;
    }
    s.spawnCostPopup(s.pendingBuildTile.tx, s.pendingBuildTile.ty, ECONOMY.water.buoy);
    s.waterGrid.placeBuoy(s.pendingBuildTile.tx, s.pendingBuildTile.ty);
    s.waterMesh.rebuild(s.waterGrid);
    s.waterMesh.clearGhost();
    s.terrainMesh.clearTileHighlight();
  } else if (s.toolMode === 'substation') {
    if (!s.pendingSubstationValid || !s.finance.recordConstruction(ECONOMY.power.substation)) {
      return;
    }
    s.spawnCostPopup(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      ECONOMY.power.substation
    );
    s.powerGrid.placeSubstation(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      s.terrainGrid,
      s.treeSystem
    );
    s.powerMesh.clearGhost();
    s.terrainMesh.clearTileHighlight();
    s.refreshPowerPreviewState();
  } else if (s.toolMode === 'signal') {
    if (!s.pendingSignalPlan || !s.pendingSignalPlan.valid) return;
    if (!s.finance.recordConstruction(s.pendingSignalPlan.cost)) return;
    s.spawnCostPopup(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      s.pendingSignalPlan.cost
    );
    s.signalGrid.applySignalPlan(s.pendingSignalPlan);
    s.signalMesh.clearGhost();
    s.terrainMesh.clearTileHighlight();
    s.refreshSignals();
  } else if (s.toolMode === 'tunnel' || s.toolMode === 'road_tunnel') {
    if (!s.pendingTunnelPlan || !s.pendingTunnelPlan.valid) return;
    const treeCost =
      s.treeSystem.getClearCost(s.pendingTunnelPlan.startX, s.pendingTunnelPlan.startY) +
      s.treeSystem.getClearCost(s.pendingTunnelPlan.endX, s.pendingTunnelPlan.endY);
    const totalCost = s.pendingTunnelPlan.totalCost + treeCost;
    if (!s.finance.recordConstruction(totalCost)) return;
    s.spawnCostPopup(
      s.pendingTunnelPlan.startX,
      s.pendingTunnelPlan.startY,
      totalCost
    );

    s.treeSystem.clearTile(s.pendingTunnelPlan.startX, s.pendingTunnelPlan.startY);
    s.treeSystem.clearTile(s.pendingTunnelPlan.endX, s.pendingTunnelPlan.endY);
    s.tunnelGrid.applyTunnelPlan(s.pendingTunnelPlan);
    s.tunnelMesh.rebuild(s.tunnelGrid);
    s.tunnelMesh.clearGhost();
    s.terrainMesh.clearTileHighlight();
    s.refreshSignals();
  } else if (s.toolMode === 'crossing_light') {
    if (!s.pendingCrossingLight || !s.pendingCrossingLight.valid) return;
    if (!s.finance.recordConstruction(ECONOMY.road.crossingLight)) return;
    s.spawnCostPopup(
      s.pendingCrossingLight.tx,
      s.pendingCrossingLight.ty,
      ECONOMY.road.crossingLight
    );
    s.roadGrid.addCrossingLight(
      s.pendingCrossingLight.tx,
      s.pendingCrossingLight.ty,
      s.railGrid
    );
    s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
    s.terrainMesh.clearTileHighlight();
  } else if (s.toolMode === 'town_build') {
    if (!s.pendingTownStructPlan || !s.pendingTownStructPlan.valid) return;
    if (!s.finance.recordConstruction(s.pendingTownStructPlan.cost)) return;
    s.spawnCostPopup(
      s.pendingBuildTile.tx,
      s.pendingBuildTile.ty,
      s.pendingTownStructPlan.cost
    );
    s.townSystem.applyPlayerStructurePlan(
      s.pendingTownStructPlan,
      s.terrainGrid,
      s.treeSystem
    );
    s.refreshNamesAndCatchments();
    s.townMesh.rebuild(s.townSystem);
    s.townMesh.clearGhost();
  }

  s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
  s.pendingBuildTile = null;
  s.pendingStationPlan = null;
  s.pendingDepotValid = false;
  s.pendingRoadDepotValid = false;
  s.pendingRoadStopValid = false;
  s.pendingSubstationValid = false;
  s.pendingDockPlan = null;
  s.pendingShipDepotValid = false;
  s.pendingBuoyValid = false;
  s.pendingSignalPlan = null;
  s.pendingTunnelPlan = null;
  s.pendingCrossingLight = null;
  s.pendingTownStructPlan = null;
  renderHud();
}

export function previewCorner(s: GameSession, cx: number, cy: number): void {
  if (s.toolMode !== 'raise' && s.toolMode !== 'lower') return;
  const delta: 1 | -1 = s.toolMode === 'raise' ? 1 : -1;
  const plan = s.terrainGrid.planTerraformCorner(cx, cy, delta);

  const changedCorners = new Set<number>();
  const cornerStride = s.terrainGrid.width + 1;
  for (const ch of plan.changes) {
    changedCorners.add(ch.cy * cornerStride + ch.cx);
  }
  const getPlannedCorner = (x: number, y: number, currentH: number): number =>
    changedCorners.has(y * cornerStride + x) ? currentH + delta : currentH;

  let blockReason: 'track' | 'building' | 'tunnel' | null = null;
  let treeCost = 0;
  for (const tile of plan.affectedTiles) {
    const cur = s.terrainGrid.getTileCorners(tile.tx, tile.ty);
    const nw = getPlannedCorner(tile.tx, tile.ty, cur.nw);
    const ne = getPlannedCorner(tile.tx + 1, tile.ty, cur.ne);
    const se = getPlannedCorner(tile.tx + 1, tile.ty + 1, cur.se);
    const sw = getPlannedCorner(tile.tx, tile.ty + 1, cur.sw);
    const newMinH = Math.min(nw, ne, se, sw);

    if (!s.tunnelGrid.allowsTileTerraform(tile.tx, tile.ty, newMinH)) {
      blockReason = 'tunnel';
    } else if (
      blockReason === null &&
      (s.railGrid.hasTrack(tile.tx, tile.ty) ||
        s.roadGrid.hasRoad(tile.tx, tile.ty) ||
        s.bridgeGrid.hasBridgeAt(tile.tx, tile.ty) ||
        s.powerGrid.hasLine(tile.tx, tile.ty))
    ) {
      blockReason = 'track';
    } else if (
      blockReason === null &&
      (s.isExternalBuildingAt(tile.tx, tile.ty) ||
        s.stationGrid.hasStructureAt(tile.tx, tile.ty) ||
        s.roadDepotGrid.hasDepotAt(tile.tx, tile.ty) ||
        s.roadStopGrid.hasStopAt(tile.tx, tile.ty) ||
        s.powerGrid.hasSubstationAt(tile.tx, tile.ty) ||
        s.waterGrid.hasStructureAt(tile.tx, tile.ty))
    ) {
      blockReason = 'building';
    }
    treeCost += s.treeSystem.getClearCost(tile.tx, tile.ty);
  }

  s.pendingCorner = { cx, cy };
  s.pendingTerraformBlockReason = blockReason;
  s.pendingTerraform = blockReason !== null ? { ...plan, valid: false } : plan;
  s.pendingTerraformCost = plan.earthCost + treeCost;
  s.terrainMesh.highlightCorner(
    cx,
    cy,
    s.pendingTerraform.valid && s.finance.canAfford(s.pendingTerraformCost)
  );
}

export function applyImmediateTerraform(
  s: GameSession,
  cx: number,
  cy: number,
  renderHud: () => void
): void {
  previewCorner(s, cx, cy);
  if (
    s.pendingTerraform &&
    s.pendingTerraform.valid &&
    s.finance.canAfford(s.pendingTerraformCost)
  ) {
    commitTerraform(s, renderHud);
    return;
  }
  renderHud();
}

export function commitTerraform(s: GameSession, renderHud: () => void): void {
  if (!s.pendingTerraform || !s.pendingTerraform.valid || !s.pendingCorner) return;
  const cost = s.pendingTerraformCost;
  if (!s.finance.recordConstruction(cost)) return;

  const { cx, cy } = s.pendingCorner;
  for (const tile of s.pendingTerraform.affectedTiles) {
    s.treeSystem.clearTile(tile.tx, tile.ty);
  }
  s.terrainGrid.applyTerraformPlan(s.pendingTerraform);
  s.spawnCostPopup(cx - 0.5, cy - 0.5, cost);
  s.terrainMesh.rebuild(s.terrainGrid);
  s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
  s.railMesh.rebuild(s.terrainGrid, s.railGrid, s.bridgeGrid);
  s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
  s.powerMesh.rebuild(s.terrainGrid, s.powerGrid, s.railGrid, s.roadGrid);
  s.signalMesh.rebuild(
    s.terrainGrid,
    s.signalGrid,
    s.terrainMesh.terrainSurface
  );

  s.pendingTerraform = null;
  s.pendingTerraformCost = 0;
  s.pendingTerraformBlockReason = null;
  s.terrainMesh.highlightCorner(cx, cy, true);
  renderHud();
}

export function commitRail(s: GameSession, renderHud: () => void): void {
  if (!s.pendingRailPlan || !s.pendingRailPlan.valid) return;
  const cost = s.pendingRailPlan.totalCost;
  if (!s.finance.recordConstruction(cost)) return;

  applyRailPlan(s.pendingRailPlan, s.railGrid, s.bridgeGrid, s.treeSystem);
  s.roadGrid.pruneInvalidCrossingLights(s.railGrid);
  s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
  s.railMesh.rebuild(s.terrainGrid, s.railGrid, s.bridgeGrid);
  s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
  s.powerMesh.rebuild(s.terrainGrid, s.powerGrid, s.railGrid, s.roadGrid);
  s.refreshSignals();

  const lastTrack = s.pendingRailPlan.tracks[s.pendingRailPlan.tracks.length - 1];
  if (lastTrack) {
    s.spawnCostPopup(lastTrack.tx, lastTrack.ty, cost);
  }
  s.pendingRailPlan = null;
  s.railStartTile = lastTrack ? { tx: lastTrack.tx, ty: lastTrack.ty } : null;
  s.railMesh.setGhostPlan(s.terrainGrid, null, s.railStartTile, true);
  renderHud();
}

export function commitRoad(s: GameSession, renderHud: () => void): void {
  if (!s.pendingRoadPlan || !s.pendingRoadPlan.valid) return;
  const cost = s.pendingRoadPlan.totalCost;
  if (!s.finance.recordConstruction(cost)) return;

  applyRoadPlan(s.pendingRoadPlan, s.roadGrid, s.bridgeGrid, s.treeSystem);
  syncRoadConnections(s);
  s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
  s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
  s.refreshPowerPreviewState();

  const lastTile = s.pendingRoadPlan.tiles[s.pendingRoadPlan.tiles.length - 1];
  if (lastTile) {
    s.spawnCostPopup(lastTile.tx, lastTile.ty, cost);
  }
  s.pendingRoadPlan = null;
  s.roadStartTile = lastTile ? { tx: lastTile.tx, ty: lastTile.ty } : null;
  s.roadMesh.setGhostPlan(s.terrainGrid, null, s.roadStartTile, true);
  renderHud();
}

export function commitPowerLine(s: GameSession, renderHud: () => void): void {
  if (!s.pendingPowerPlan || !s.pendingPowerPlan.valid) return;
  const cost = s.pendingPowerPlan.totalCost;
  if (!s.finance.recordConstruction(cost)) return;

  applyPowerLinePlan(s.pendingPowerPlan, s.powerGrid, s.treeSystem);
  const lastTile = s.pendingPowerPlan.tiles[s.pendingPowerPlan.tiles.length - 1];
  if (lastTile) {
    s.spawnCostPopup(lastTile.tx, lastTile.ty, cost);
  }
  s.pendingPowerPlan = null;
  s.powerStartTile = lastTile ? { tx: lastTile.tx, ty: lastTile.ty } : null;
  s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
  s.refreshPowerPreviewState();
  s.powerMesh.setGhostLinePlan(
    s.terrainGrid,
    null,
    s.powerStartTile,
    true,
    s.railGrid,
    s.roadGrid
  );
  renderHud();
}
