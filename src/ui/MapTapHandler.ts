import { planAreaDemolish } from '../app/AreaDemolish';
import {
  applyImmediateTerraform,
  clearPendingAll,
  previewBuilding
} from '../app/BuildController';
import type { GameSession } from '../app/GameSession';
import { getIndustryDef } from '../data/industries';
import {
  MARINE_SITE_REF_OFFSET,
  WATER_BUOY_REF_OFFSET,
  WATER_DOCK_REF_OFFSET
} from '../core/economy/TerminalRegistry';
import { planPowerLineRoute } from '../core/power/PowerPlanner';
import { stepTile } from '../core/rail/Pathfinder';
import { planRailRoute } from '../core/rail/RailPlanner';
import { SIGNAL_MODES } from '../core/rail/SignalGrid';
import { planRoadRoute } from '../core/road/RoadPlanner';
import { planDemolishTile } from '../core/world/DemolishSystem';
import type { HudController } from './HudController';

function clearSingleDemolishTargets(s: GameSession): void {
  s.pendingWaterDemolish = null;
  s.pendingTunnelDemolish = null;
  s.pendingSignalDemolish = null;
  s.pendingSubstationDemolish = null;
  s.pendingPowerLineDemolish = null;
  s.pendingRoadStopDemolish = null;
  s.pendingRoadDepotDemolish = null;
  s.pendingCrossingLightDemolish = null;
  s.pendingRoadDemolish = null;
  s.pendingDemolish = null;
}

export function handleMapTap(
  s: GameSession,
  hud: HudController,
  tx: number,
  ty: number,
  wx: number,
  wz: number
): void {
  if (s.toolMode === 'signal') {
    if (!s.terrainGrid.isValidTile(tx, ty)) return;
    if (
      s.pendingBuildTile &&
      s.pendingBuildTile.tx === tx &&
      s.pendingBuildTile.ty === ty &&
      s.pendingSignalPlan?.valid
    ) {
      s.signalModeIndex = (s.signalModeIndex + 1) % SIGNAL_MODES.length;
    } else {
      const existingSig = s.signalGrid.getSignalAt(tx, ty);
      if (existingSig) {
        const curIdx = SIGNAL_MODES.indexOf(existingSig.mode);
        s.signalModeIndex = (curIdx + 1) % SIGNAL_MODES.length;
      }
    }
    previewBuilding(s, tx, ty);
    hud.render();
    return;
  }

  if (
    s.toolMode === 'station' ||
    s.toolMode === 'depot' ||
    s.toolMode === 'road_depot' ||
    s.toolMode === 'road_stop' ||
    s.toolMode === 'dock' ||
    s.toolMode === 'ship_depot' ||
    s.toolMode === 'buoy' ||
    s.toolMode === 'substation' ||
    s.toolMode === 'tunnel' ||
    s.toolMode === 'road_tunnel' ||
    s.toolMode === 'crossing_light' ||
    s.toolMode === 'town_build'
  ) {
    if (!s.terrainGrid.isValidTile(tx, ty)) return;
    previewBuilding(s, tx, ty);
    hud.render();
    return;
  }

  if (s.toolMode === 'demolish') {
    if (!s.terrainGrid.isValidTile(tx, ty)) return;

    if (
      s.demolishStartTile &&
      !s.pendingAreaDemolish &&
      (s.demolishStartTile.tx !== tx || s.demolishStartTile.ty !== ty)
    ) {
      clearSingleDemolishTargets(s);
      s.pendingAreaDemolish = planAreaDemolish(
        s,
        s.demolishStartTile.tx,
        s.demolishStartTile.ty,
        tx,
        ty
      );
      s.terrainMesh.highlightArea(
        s.pendingAreaDemolish.minX,
        s.pendingAreaDemolish.minY,
        s.pendingAreaDemolish.maxX,
        s.pendingAreaDemolish.maxY,
        s.pendingAreaDemolish.valid ? 0xf87171 : 0x94a3b8
      );
      hud.render();
      return;
    }

    s.demolishStartTile = { tx, ty };
    s.pendingAreaDemolish = null;
    clearSingleDemolishTargets(s);
    s.terrainMesh.highlightTile(tx, ty);

    const existingDock = s.waterGrid.getDockAt(tx, ty);
    const existingShipDepot = s.waterGrid.getShipDepotAt(tx, ty);
    const existingBuoy = s.waterGrid.getBuoyAt(tx, ty);
    const existingPortal = s.tunnelGrid.getPortalAt(tx, ty);
    const existingSignal = s.signalGrid.getSignalAt(tx, ty);
    const existingSubstation = s.powerGrid.getSubstationAt(tx, ty);
    const existingRoadStop = s.roadStopGrid.getStopAt(tx, ty);
    const existingRoadDepot = s.roadDepotGrid.getDepotAt(tx, ty);

    if (existingDock) {
      s.pendingWaterDemolish = {
        kind: 'dock',
        id: existingDock.id,
        tx: existingDock.shoreX,
        ty: existingDock.shoreY,
        label: existingDock.name
      };
    } else if (existingShipDepot) {
      s.pendingWaterDemolish = {
        kind: 'ship_depot',
        id: existingShipDepot.id,
        tx,
        ty,
        label: `#${existingShipDepot.id}`
      };
    } else if (existingBuoy) {
      s.pendingWaterDemolish = {
        kind: 'buoy',
        id: existingBuoy.id,
        tx,
        ty,
        label: existingBuoy.name
      };
    } else if (existingPortal) {
      s.pendingTunnelDemolish = existingPortal.tunnel;
    } else if (existingSignal) {
      s.pendingSignalDemolish = existingSignal;
    } else if (existingSubstation) {
      s.pendingSubstationDemolish = existingSubstation;
    } else if (s.powerGrid.hasLine(tx, ty)) {
      s.pendingPowerLineDemolish = { tx, ty };
    } else if (existingRoadStop) {
      s.pendingRoadStopDemolish = existingRoadStop;
    } else if (existingRoadDepot) {
      s.pendingRoadDepotDemolish = existingRoadDepot;
    } else if (s.roadGrid.hasCrossingLight(tx, ty)) {
      s.pendingCrossingLightDemolish = { tx, ty };
    } else if (s.roadGrid.hasRoad(tx, ty)) {
      s.pendingRoadDemolish = { tx, ty };
    } else {
      s.pendingDemolish = planDemolishTile(tx, ty, {
        terrain: s.terrainGrid,
        trees: s.treeSystem,
        railGrid: s.railGrid,
        bridgeGrid: s.bridgeGrid,
        stationGrid: s.stationGrid,
        industrySystem: s.industrySystem,
        townSystem: s.townSystem
      });
    }
    hud.render();
    return;
  }

  if (s.toolMode === 'road') {
    if (!s.terrainGrid.isValidTile(tx, ty)) return;

    let roadTx = tx;
    let roadTy = ty;
    const tappedRoadDepot = s.roadDepotGrid.getDepotAt(tx, ty);
    const tappedRoadStop = s.roadStopGrid.getStopAt(tx, ty);
    if (tappedRoadDepot) {
      [roadTx, roadTy] = stepTile(
        tappedRoadDepot.tx,
        tappedRoadDepot.ty,
        tappedRoadDepot.dir
      );
    } else if (tappedRoadStop && tappedRoadStop.kind === 'freight_bay') {
      [roadTx, roadTy] = stepTile(
        tappedRoadStop.tx,
        tappedRoadStop.ty,
        tappedRoadStop.dir
      );
    }
    if (!s.terrainGrid.isValidTile(roadTx, roadTy)) return;

    if (!s.roadStartTile) {
      s.roadStartTile = { tx: roadTx, ty: roadTy };
      s.pendingRoadPlan = null;
      s.roadMesh.setGhostPlan(s.terrainGrid, null, s.roadStartTile, true);
    } else {
      s.pendingRoadPlan = planRoadRoute(
        s.roadStartTile.tx,
        s.roadStartTile.ty,
        roadTx,
        roadTy,
        s.terrainGrid,
        s.roadGrid,
        s.railGrid,
        s.bridgeGrid,
        s.treeSystem,
        s.stationGrid,
        (sx, sy) => s.signalGrid.hasSignalAt(sx, sy),
        s.isBlockingBuildingAt,
        s.tunnelGrid
      );
      s.roadMesh.setGhostPlan(
        s.terrainGrid,
        s.pendingRoadPlan,
        s.roadStartTile,
        s.finance.canAfford(s.pendingRoadPlan.totalCost)
      );
    }
    hud.render();
    return;
  }

  if (s.toolMode === 'rail') {
    if (!s.terrainGrid.isValidTile(tx, ty)) return;
    if (!s.railStartTile) {
      s.railStartTile = { tx, ty };
      s.pendingRailPlan = null;
      s.railMesh.setGhostPlan(s.terrainGrid, null, s.railStartTile, true);
    } else {
      s.pendingRailPlan = planRailRoute(
        s.railStartTile.tx,
        s.railStartTile.ty,
        tx,
        ty,
        s.terrainGrid,
        s.railGrid,
        s.bridgeGrid,
        s.treeSystem,
        s.stationGrid,
        s.isBlockingBuildingAt,
        s.tunnelGrid,
        s.roadGrid
      );
      s.railMesh.setGhostPlan(
        s.terrainGrid,
        s.pendingRailPlan,
        s.railStartTile,
        s.finance.canAfford(s.pendingRailPlan.totalCost)
      );
    }
    hud.render();
    return;
  }

  if (s.toolMode === 'power_line') {
    if (!s.terrainGrid.isValidTile(tx, ty)) return;
    if (!s.powerStartTile) {
      if (s.terrainGrid.isWaterTile(tx, ty)) return;
      s.powerStartTile = { tx, ty };
      s.pendingPowerPlan = null;
      s.powerMesh.setGhostLinePlan(
        s.terrainGrid,
        null,
        s.powerStartTile,
        true,
        s.railGrid,
        s.roadGrid
      );
    } else {
      s.pendingPowerPlan = planPowerLineRoute(
        s.powerStartTile.tx,
        s.powerStartTile.ty,
        tx,
        ty,
        s.terrainGrid,
        s.powerGrid,
        s.treeSystem,
        (bx, by) =>
          s.isExternalBuildingAt(bx, by) ||
          s.stationGrid.hasStructureAt(bx, by) ||
          s.roadDepotGrid.hasDepotAt(bx, by) ||
          s.roadStopGrid.getStopAt(bx, by)?.kind === 'freight_bay' ||
          s.waterGrid.hasStructureAt(bx, by),
        (cx, cy) => s.railGrid.hasTrack(cx, cy) || s.roadGrid.hasRoad(cx, cy)
      );
      s.powerMesh.setGhostLinePlan(
        s.terrainGrid,
        s.pendingPowerPlan,
        s.powerStartTile,
        s.finance.canAfford(s.pendingPowerPlan.totalCost),
        s.railGrid,
        s.roadGrid
      );
    }
    hud.render();
    return;
  }

  if (s.toolMode === 'raise' || s.toolMode === 'lower') {
    const cx = Math.round(wx);
    const cy = Math.round(wz);
    if (!s.terrainGrid.isValidCorner(cx, cy)) return;
    applyImmediateTerraform(s, cx, cy, hud.render);
    return;
  }

  if (!s.terrainGrid.isValidTile(tx, ty)) return;

  if (s.trainModalOpen && s.orderPickMode && s.selectedTrainId !== null) {
    const tappedStation = s.stationGrid.getStationAt(tx, ty);
    if (tappedStation) {
      s.trainSystem.addOrder(s.selectedTrainId, tappedStation.id);
      s.terrainMesh.highlightTile(tx, ty);
      hud.render();
    }
    return;
  }

  if (s.roadVehicleModalOpen && s.roadOrderPickMode && s.selectedRoadVehicleId !== null) {
    const tappedStop = s.roadStopGrid.getStopAt(tx, ty);
    const tappedStation = s.stationGrid.getStationAt(tx, ty);
    if (tappedStop) {
      s.roadVehicleSystem.addOrder(s.selectedRoadVehicleId, -tappedStop.id);
      s.terrainMesh.highlightTile(tx, ty);
      hud.render();
    } else if (tappedStation) {
      s.roadVehicleSystem.addOrder(s.selectedRoadVehicleId, tappedStation.id);
      s.terrainMesh.highlightTile(tx, ty);
      hud.render();
    }
    return;
  }

  if (s.shipModalOpen && s.shipOrderPickMode && s.selectedShipId !== null) {
    const tappedInd = s.industrySystem.getIndustryAt(tx, ty);
    if (tappedInd && getIndustryDef(tappedInd.defId)?.placementOnWater) {
      s.shipSystem.addOrder(s.selectedShipId, MARINE_SITE_REF_OFFSET + tappedInd.id);
      s.terrainMesh.highlightTile(tappedInd.tx, tappedInd.ty);
      hud.render();
      return;
    }
    const tappedDock = s.waterGrid.getDockAt(tx, ty);
    const tappedBuoy = s.waterGrid.getBuoyAt(tx, ty);
    if (tappedDock) {
      s.shipSystem.addOrder(s.selectedShipId, WATER_DOCK_REF_OFFSET + tappedDock.id);
      s.terrainMesh.highlightTile(tappedDock.shoreX, tappedDock.shoreY);
      hud.render();
    } else if (tappedBuoy) {
      s.shipSystem.addOrder(s.selectedShipId, WATER_BUOY_REF_OFFSET + tappedBuoy.id);
      s.terrainMesh.highlightTile(tx, ty);
      hud.render();
    }
    return;
  }

  const hitTrain = s.trainSystem.findTrainNearWorldPoint(wx, wz, 0.8, s.tunnelGrid);
  if (hitTrain) {
    hud.openTrainModal(hitTrain.id);
    return;
  }

  const hitRoadVeh = s.roadVehicleSystem.findVehicleNearWorldPoint(
    wx,
    wz,
    0.75,
    s.tunnelGrid
  );
  if (hitRoadVeh) {
    hud.openRoadVehicleModal(hitRoadVeh.id);
    return;
  }

  const hitShip = s.shipSystem.findShipNearWorldPoint(wx, wz, 0.85);
  if (hitShip) {
    hud.openShipModal(hitShip.id);
    return;
  }

  s.selectedTile = { tx, ty };
  const tappedDepot = s.stationGrid.getDepotAt(tx, ty) ?? null;
  const tappedRoadDepot = s.roadDepotGrid.getDepotAt(tx, ty) ?? null;
  const tappedShipDepot = s.waterGrid.getShipDepotAt(tx, ty) ?? null;
  const tappedDock = s.waterGrid.getDockAt(tx, ty) ?? null;
  const tappedSubstation = s.powerGrid.getSubstationAt(tx, ty) ?? null;
  const tappedRoadStop = s.roadStopGrid.getStopAt(tx, ty) ?? null;
  const tappedStation = s.stationGrid.getStationAt(tx, ty) ?? null;
  const tappedIndustry = s.industrySystem.getIndustryAt(tx, ty) ?? null;
  const tappedHouse = s.townSystem.getHouseAt(tx, ty);
  const tappedStruct = s.townSystem.getPlayerStructureAt(tx, ty);
  const tappedTown =
    tappedHouse !== undefined
      ? s.townSystem.getTownById(tappedHouse.townId) ?? null
      : tappedStruct !== undefined
        ? s.townSystem.getTownById(tappedStruct.townId) ?? null
        : null;
  const tappedDeposit = s.depositSystem.getDepositAt(tx, ty) ?? null;

  if (tappedDepot) {
    clearPendingAll(s);
    s.selectedDepot = tappedDepot;
    s.depotTab = 'engines';
  } else if (tappedRoadDepot) {
    clearPendingAll(s);
    s.selectedRoadDepot = tappedRoadDepot;
  } else if (tappedShipDepot) {
    clearPendingAll(s);
    s.selectedShipDepot = tappedShipDepot;
  } else if (tappedDock) {
    clearPendingAll(s);
    s.selectedDock = tappedDock;
    s.lastStationWaiting = -1;
  } else if (tappedSubstation) {
    clearPendingAll(s);
    s.selectedSubstation = tappedSubstation;
  } else if (tappedRoadStop) {
    clearPendingAll(s);
    s.selectedRoadStop = tappedRoadStop;
    s.lastStationWaiting = -1;
  } else if (tappedStation) {
    clearPendingAll(s);
    s.selectedStation = tappedStation;
    s.lastStationWaiting = -1;
  } else if (tappedIndustry) {
    clearPendingAll(s);
    s.selectedIndustry = tappedIndustry;
  } else if (tappedTown) {
    clearPendingAll(s);
    s.selectedTown = tappedTown;
  } else if (tappedDeposit) {
    clearPendingAll(s);
    s.selectedDeposit = tappedDeposit;
  } else {
    s.selectedDepot = null;
    s.selectedRoadDepot = null;
    s.selectedShipDepot = null;
    s.selectedDock = null;
    s.selectedSubstation = null;
    s.selectedRoadStop = null;
    s.selectedStation = null;
    s.selectedIndustry = null;
    s.selectedTown = null;
    s.selectedDeposit = null;
    s.fleetModalOpen = false;
    s.financeModalOpen = false;
    s.notificationsModalOpen = false;
    s.lastStationWaiting = -1;
  }

  s.terrainMesh.highlightTile(tx, ty);
  hud.render();
}
