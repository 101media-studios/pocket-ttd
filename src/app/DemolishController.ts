import { ECONOMY } from '../data/economy';
import {
  WATER_BUOY_REF_OFFSET,
  WATER_DOCK_REF_OFFSET
} from '../core/economy/TerminalRegistry';
import { applyDemolishPlan } from '../core/world/DemolishSystem';
import { commitAreaDemolish } from './AreaDemolish';
import type { GameSession } from './GameSession';

export function commitDemolish(s: GameSession, renderHud: () => void): void {
  if (s.pendingAreaDemolish) {
    if (!commitAreaDemolish(s, s.pendingAreaDemolish)) {
      renderHud();
      return;
    }
    s.pendingAreaDemolish = null;
    s.demolishStartTile = null;
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingWaterDemolish) {
    const w = s.pendingWaterDemolish;
    if (
      w.kind === 'ship_depot' &&
      s.shipSystem.getShipsInDepot(w.id).length > 0
    ) {
      renderHud();
      return;
    }

    const cost =
      w.kind === 'dock'
        ? ECONOMY.demolish.dock
        : w.kind === 'ship_depot'
          ? ECONOMY.demolish.shipDepot
          : ECONOMY.demolish.buoy;
    if (!s.finance.recordConstruction(cost)) return;
    s.spawnCostPopup(w.tx, w.ty, cost);

    if (w.kind === 'dock') {
      const removed = s.waterGrid.removeDock(w.id);
      if (removed) {
        const refId = WATER_DOCK_REF_OFFSET + removed.id;
        s.shipSystem.onWaterStopRemoved(refId);
        s.stationCargo.removeStation(refId);
        if (s.selectedDock?.id === removed.id) {
          s.selectedDock = null;
          s.lastStationWaiting = -1;
        }
        s.refreshNamesAndCatchments();
      }
    } else if (w.kind === 'ship_depot') {
      s.waterGrid.removeShipDepot(w.id);
      if (s.selectedShipDepot?.id === w.id) {
        s.selectedShipDepot = null;
      }
    } else {
      const removed = s.waterGrid.removeBuoy(w.id);
      if (removed) {
        s.shipSystem.onWaterStopRemoved(WATER_BUOY_REF_OFFSET + removed.id);
      }
    }

    s.pendingWaterDemolish = null;
    s.demolishStartTile = null;
    s.waterMesh.rebuild(s.waterGrid);
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingTunnelDemolish) {
    if (
      s.pendingTunnelDemolish.mode === 'rail' &&
      s.trainSystem.isTunnelOccupied(s.pendingTunnelDemolish.id, s.tunnelGrid)
    ) {
      renderHud();
      return;
    }
    const len = s.tunnelGrid.getSpanLength(s.pendingTunnelDemolish);
    const cost = len * ECONOMY.demolish.tunnelTile;
    if (!s.finance.recordConstruction(cost)) return;
    s.spawnCostPopup(
      (s.pendingTunnelDemolish.startX + s.pendingTunnelDemolish.endX) * 0.5,
      (s.pendingTunnelDemolish.startY + s.pendingTunnelDemolish.endY) * 0.5,
      cost
    );
    s.tunnelGrid.removeTunnel(s.pendingTunnelDemolish.id);
    s.pendingTunnelDemolish = null;
    s.demolishStartTile = null;
    s.tunnelMesh.rebuild(s.tunnelGrid);
    s.refreshSignals();
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingSignalDemolish) {
    if (!s.finance.recordConstruction(ECONOMY.demolish.signal)) return;
    s.spawnCostPopup(
      s.pendingSignalDemolish.tx,
      s.pendingSignalDemolish.ty,
      ECONOMY.demolish.signal
    );
    s.signalGrid.removeSignalAt(
      s.pendingSignalDemolish.tx,
      s.pendingSignalDemolish.ty
    );
    s.pendingSignalDemolish = null;
    s.demolishStartTile = null;
    s.refreshSignals();
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingSubstationDemolish) {
    if (!s.finance.recordConstruction(ECONOMY.demolish.substation)) return;
    s.spawnCostPopup(
      s.pendingSubstationDemolish.tx,
      s.pendingSubstationDemolish.ty,
      ECONOMY.demolish.substation
    );
    const removedId = s.pendingSubstationDemolish.id;
    s.powerGrid.removePowerAt(
      s.pendingSubstationDemolish.tx,
      s.pendingSubstationDemolish.ty
    );
    if (s.selectedSubstation?.id === removedId) {
      s.selectedSubstation = null;
    }
    s.pendingSubstationDemolish = null;
    s.demolishStartTile = null;
    s.refreshPowerPreviewState();
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingPowerLineDemolish) {
    if (!s.finance.recordConstruction(ECONOMY.demolish.powerLineTile)) return;
    s.spawnCostPopup(
      s.pendingPowerLineDemolish.tx,
      s.pendingPowerLineDemolish.ty,
      ECONOMY.demolish.powerLineTile
    );
    s.powerGrid.removePowerAt(
      s.pendingPowerLineDemolish.tx,
      s.pendingPowerLineDemolish.ty
    );
    s.pendingPowerLineDemolish = null;
    s.demolishStartTile = null;
    s.refreshPowerPreviewState();
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingRoadStopDemolish) {
    if (!s.finance.recordConstruction(ECONOMY.demolish.station)) return;
    s.spawnCostPopup(
      s.pendingRoadStopDemolish.tx,
      s.pendingRoadStopDemolish.ty,
      ECONOMY.demolish.station
    );
    const removed = s.roadStopGrid.removeStopAt(
      s.pendingRoadStopDemolish.tx,
      s.pendingRoadStopDemolish.ty,
      s.roadGrid
    );
    if (removed) {
      s.roadVehicleSystem.onStopRemoved(-removed.id);
      s.stationCargo.removeStation(-removed.id);
      if (s.selectedRoadStop?.id === removed.id) {
        s.selectedRoadStop = null;
        s.lastStationWaiting = -1;
      }
      s.refreshNamesAndCatchments();
    }
    s.pendingRoadStopDemolish = null;
    s.demolishStartTile = null;
    s.roadStopMesh.rebuild(s.roadStopGrid);
    s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
    s.refreshPowerPreviewState();
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingRoadDepotDemolish) {
    const parkedInDepot = s.roadVehicleSystem.getVehiclesInDepot(
      s.pendingRoadDepotDemolish.id
    );
    if (parkedInDepot.length > 0) {
      renderHud();
      return;
    }
    if (!s.finance.recordConstruction(ECONOMY.demolish.depot)) return;
    s.spawnCostPopup(
      s.pendingRoadDepotDemolish.tx,
      s.pendingRoadDepotDemolish.ty,
      ECONOMY.demolish.depot
    );
    const removedId = s.pendingRoadDepotDemolish.id;
    s.roadDepotGrid.removeDepotAt(
      s.pendingRoadDepotDemolish.tx,
      s.pendingRoadDepotDemolish.ty,
      s.roadGrid
    );
    if (s.selectedRoadDepot?.id === removedId) {
      s.selectedRoadDepot = null;
    }
    s.pendingRoadDepotDemolish = null;
    s.demolishStartTile = null;
    s.roadVehicleMesh.rebuildDepots(s.roadDepotGrid);
    s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
    s.refreshPowerPreviewState();
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingCrossingLightDemolish) {
    if (!s.finance.recordConstruction(ECONOMY.demolish.crossingLight)) return;
    s.spawnCostPopup(
      s.pendingCrossingLightDemolish.tx,
      s.pendingCrossingLightDemolish.ty,
      ECONOMY.demolish.crossingLight
    );
    s.roadGrid.removeCrossingLight(
      s.pendingCrossingLightDemolish.tx,
      s.pendingCrossingLightDemolish.ty
    );
    s.pendingCrossingLightDemolish = null;
    s.demolishStartTile = null;
    s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (s.pendingRoadDemolish) {
    if (!s.finance.recordConstruction(ECONOMY.demolish.roadTile)) return;
    s.spawnCostPopup(
      s.pendingRoadDemolish.tx,
      s.pendingRoadDemolish.ty,
      ECONOMY.demolish.roadTile
    );
    s.roadGrid.removeRoad(s.pendingRoadDemolish.tx, s.pendingRoadDemolish.ty);
    s.pendingRoadDemolish = null;
    s.demolishStartTile = null;
    s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
    s.refreshPowerPreviewState();
    s.terrainMesh.clearTileHighlight();
    renderHud();
    return;
  }

  if (!s.pendingDemolish || !s.pendingDemolish.valid) return;
  if (!s.finance.recordConstruction(s.pendingDemolish.totalCost)) return;
  s.spawnCostPopup(
    s.pendingDemolish.tx,
    s.pendingDemolish.ty,
    s.pendingDemolish.totalCost
  );

  const removedStationId = s.pendingDemolish.removeStationId;
  const removedTownBuilding =
    s.pendingDemolish.removeHouseId !== null ||
    s.pendingDemolish.removeTownStructId !== null;

  applyDemolishPlan(s.pendingDemolish, {
    terrain: s.terrainGrid,
    trees: s.treeSystem,
    railGrid: s.railGrid,
    bridgeGrid: s.bridgeGrid,
    stationGrid: s.stationGrid,
    industrySystem: s.industrySystem,
    townSystem: s.townSystem
  });

  if (removedStationId !== null) {
    s.trainSystem.onStationRemoved(removedStationId);
    s.roadVehicleSystem.onStopRemoved(removedStationId);
    s.stationCargo.removeStation(removedStationId);
    if (s.selectedStation?.id === removedStationId) {
      s.selectedStation = null;
      s.lastStationWaiting = -1;
    }
    s.refreshNamesAndCatchments();
  }
  if (removedTownBuilding) {
    s.refreshNamesAndCatchments();
    s.townMesh.rebuild(s.townSystem);
  }

  s.roadGrid.pruneInvalidCrossingLights(s.railGrid);
  s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
  s.railMesh.rebuild(s.terrainGrid, s.railGrid, s.bridgeGrid);
  s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
  s.stationMesh.rebuild(s.stationGrid);
  s.refreshPowerPreviewState();
  s.refreshSignals();

  s.pendingDemolish = null;
  s.demolishStartTile = null;
  s.terrainMesh.clearTileHighlight();
  renderHud();
}
