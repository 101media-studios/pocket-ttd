import { ECONOMY } from '../data/economy';
import {
  WATER_BUOY_REF_OFFSET,
  WATER_DOCK_REF_OFFSET
} from '../core/economy/TerminalRegistry';
import {
  applyDemolishPlan,
  planDemolishTile,
  type DemolishPlan
} from '../core/world/DemolishSystem';
import type { GameSession } from './GameSession';

export interface AreaDemolishPlan {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  tileCount: number;
  itemCount: number;
  skippedBlockedCount: number;
  totalCost: number;
  valid: boolean;
  dockIds: Array<{ id: number; tx: number; ty: number }>;
  shipDepotIds: Array<{ id: number; tx: number; ty: number }>;
  buoyIds: Array<{ id: number; tx: number; ty: number }>;
  tunnelIds: number[];
  signalTiles: Array<{ tx: number; ty: number }>;
  substationIds: Array<{ id: number; tx: number; ty: number }>;
  powerLineTiles: Array<{ tx: number; ty: number }>;
  roadStopTiles: Array<{ id: number; tx: number; ty: number }>;
  roadDepotTiles: Array<{ id: number; tx: number; ty: number }>;
  crossingLightTiles: Array<{ tx: number; ty: number }>;
  roadTiles: Array<{ tx: number; ty: number }>;
  surfacePlans: DemolishPlan[];
}

export function planAreaDemolish(
  s: GameSession,
  ax: number,
  ay: number,
  bx: number,
  by: number
): AreaDemolishPlan {
  const minX = Math.max(0, Math.min(ax, bx));
  const maxX = Math.min(s.terrainGrid.width - 1, Math.max(ax, bx));
  const minY = Math.max(0, Math.min(ay, by));
  const maxY = Math.min(s.terrainGrid.height - 1, Math.max(ay, by));

  const seenDocks = new Set<number>();
  const seenShipDepots = new Set<number>();
  const seenBuoys = new Set<number>();
  const seenTunnels = new Set<number>();
  const seenSubstations = new Set<number>();
  const seenRoadStops = new Set<number>();
  const seenRoadDepots = new Set<number>();
  const seenStations = new Set<number>();
  const seenDepots = new Set<number>();
  const seenBridges = new Set<number>();
  const seenHouses = new Set<number>();
  const seenTownStructs = new Set<number>();

  const dockIds: Array<{ id: number; tx: number; ty: number }> = [];
  const shipDepotIds: Array<{ id: number; tx: number; ty: number }> = [];
  const buoyIds: Array<{ id: number; tx: number; ty: number }> = [];
  const tunnelIds: number[] = [];
  const signalTiles: Array<{ tx: number; ty: number }> = [];
  const substationIds: Array<{ id: number; tx: number; ty: number }> = [];
  const powerLineTiles: Array<{ tx: number; ty: number }> = [];
  const roadStopTiles: Array<{ id: number; tx: number; ty: number }> = [];
  const roadDepotTiles: Array<{ id: number; tx: number; ty: number }> = [];
  const crossingLightTiles: Array<{ tx: number; ty: number }> = [];
  const roadTiles: Array<{ tx: number; ty: number }> = [];
  const surfacePlans: DemolishPlan[] = [];

  let totalCost = 0;
  let itemCount = 0;
  let skippedBlockedCount = 0;

  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const dock = s.waterGrid.getDockAt(tx, ty);
      if (dock && !seenDocks.has(dock.id)) {
        seenDocks.add(dock.id);
        dockIds.push({ id: dock.id, tx: dock.shoreX, ty: dock.shoreY });
        totalCost += ECONOMY.demolish.dock;
        itemCount++;
      }

      const shipDep = s.waterGrid.getShipDepotAt(tx, ty);
      if (shipDep && !seenShipDepots.has(shipDep.id)) {
        seenShipDepots.add(shipDep.id);
        if (s.shipSystem.getShipsInDepot(shipDep.id).length > 0) {
          skippedBlockedCount++;
        } else {
          shipDepotIds.push({ id: shipDep.id, tx: shipDep.tx, ty: shipDep.ty });
          totalCost += ECONOMY.demolish.shipDepot;
          itemCount++;
        }
      }

      const buoy = s.waterGrid.getBuoyAt(tx, ty);
      if (buoy && !seenBuoys.has(buoy.id)) {
        seenBuoys.add(buoy.id);
        buoyIds.push({ id: buoy.id, tx: buoy.tx, ty: buoy.ty });
        totalCost += ECONOMY.demolish.buoy;
        itemCount++;
      }

      const portal = s.tunnelGrid.getPortalAt(tx, ty);
      if (portal && !seenTunnels.has(portal.tunnel.id)) {
        seenTunnels.add(portal.tunnel.id);
        if (
          portal.tunnel.mode === 'rail' &&
          s.trainSystem.isTunnelOccupied(portal.tunnel.id, s.tunnelGrid)
        ) {
          skippedBlockedCount++;
        } else {
          tunnelIds.push(portal.tunnel.id);
          totalCost += s.tunnelGrid.getSpanLength(portal.tunnel) * ECONOMY.demolish.tunnelTile;
          itemCount++;
        }
      }

      if (s.signalGrid.hasSignalAt(tx, ty)) {
        signalTiles.push({ tx, ty });
        totalCost += ECONOMY.demolish.signal;
        itemCount++;
      }

      const sub = s.powerGrid.getSubstationAt(tx, ty);
      if (sub) {
        if (!seenSubstations.has(sub.id)) {
          seenSubstations.add(sub.id);
          substationIds.push({ id: sub.id, tx: sub.tx, ty: sub.ty });
          totalCost += ECONOMY.demolish.substation;
          itemCount++;
        }
      } else if (s.powerGrid.hasLine(tx, ty)) {
        powerLineTiles.push({ tx, ty });
        totalCost += ECONOMY.demolish.powerLineTile;
        itemCount++;
      }

      const stop = s.roadStopGrid.getStopAt(tx, ty);
      if (stop && !seenRoadStops.has(stop.id)) {
        seenRoadStops.add(stop.id);
        roadStopTiles.push({ id: stop.id, tx: stop.tx, ty: stop.ty });
        totalCost += ECONOMY.demolish.station;
        itemCount++;
      }

      const roadDep = s.roadDepotGrid.getDepotAt(tx, ty);
      if (roadDep && !seenRoadDepots.has(roadDep.id)) {
        seenRoadDepots.add(roadDep.id);
        if (s.roadVehicleSystem.getVehiclesInDepot(roadDep.id).length > 0) {
          skippedBlockedCount++;
        } else {
          roadDepotTiles.push({ id: roadDep.id, tx: roadDep.tx, ty: roadDep.ty });
          totalCost += ECONOMY.demolish.depot;
          itemCount++;
        }
      }

      if (s.roadGrid.hasCrossingLight(tx, ty)) {
        crossingLightTiles.push({ tx, ty });
        totalCost += ECONOMY.demolish.crossingLight;
        itemCount++;
      }

      if (s.roadGrid.hasRoad(tx, ty) && !roadDep && !stop) {
        roadTiles.push({ tx, ty });
        totalCost += ECONOMY.demolish.roadTile;
        itemCount++;
      }

      const plan = planDemolishTile(tx, ty, {
        terrain: s.terrainGrid,
        trees: s.treeSystem,
        railGrid: s.railGrid,
        bridgeGrid: s.bridgeGrid,
        stationGrid: s.stationGrid,
        industrySystem: s.industrySystem,
        townSystem: s.townSystem
      });

      if (plan.valid) {
        let adjustedCost = plan.totalCost;
        const deduped: DemolishPlan = { ...plan };

        if (deduped.removeStationId !== null) {
          if (seenStations.has(deduped.removeStationId)) {
            deduped.removeStationId = null;
            adjustedCost -= ECONOMY.demolish.station;
          } else {
            seenStations.add(deduped.removeStationId);
          }
        }
        if (deduped.removeDepotId !== null) {
          if (seenDepots.has(deduped.removeDepotId)) {
            deduped.removeDepotId = null;
            adjustedCost -= ECONOMY.demolish.depot;
          } else {
            seenDepots.add(deduped.removeDepotId);
          }
        }
        if (deduped.removeBridgeId !== null) {
          if (seenBridges.has(deduped.removeBridgeId)) {
            const span = s.bridgeGrid.getSpanAt(tx, ty);
            const len = span
              ? span.axis === 'x'
                ? Math.abs(span.endX - span.startX) + 1
                : Math.abs(span.endY - span.startY) + 1
              : 1;
            deduped.removeBridgeId = null;
            adjustedCost -= len * ECONOMY.demolish.bridgeTile;
          } else {
            seenBridges.add(deduped.removeBridgeId);
          }
        }
        if (deduped.removeHouseId !== null) {
          if (seenHouses.has(deduped.removeHouseId)) {
            deduped.removeHouseId = null;
            adjustedCost -= ECONOMY.demolish.townHouse;
          } else {
            seenHouses.add(deduped.removeHouseId);
          }
        }
        if (deduped.removeTownStructId !== null) {
          if (seenTownStructs.has(deduped.removeTownStructId)) {
            deduped.removeTownStructId = null;
            adjustedCost -= ECONOMY.demolish.playerTownStructure;
          } else {
            seenTownStructs.add(deduped.removeTownStructId);
          }
        }

        const hasAnyWork =
          deduped.removeStationId !== null ||
          deduped.removeDepotId !== null ||
          deduped.removeBridgeId !== null ||
          deduped.removeHouseId !== null ||
          deduped.removeTownStructId !== null ||
          deduped.removeRail ||
          deduped.removeTrees;

        if (hasAnyWork) {
          deduped.totalCost = Math.max(0, adjustedCost);
          surfacePlans.push(deduped);
          totalCost += deduped.totalCost;
          itemCount++;
        }
      }
    }
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    tileCount: (maxX - minX + 1) * (maxY - minY + 1),
    itemCount,
    skippedBlockedCount,
    totalCost,
    valid: itemCount > 0,
    dockIds,
    shipDepotIds,
    buoyIds,
    tunnelIds,
    signalTiles,
    substationIds,
    powerLineTiles,
    roadStopTiles,
    roadDepotTiles,
    crossingLightTiles,
    roadTiles,
    surfacePlans
  };
}

export function commitAreaDemolish(s: GameSession, plan: AreaDemolishPlan): boolean {
  if (!plan.valid || !s.finance.recordConstruction(plan.totalCost)) {
    return false;
  }

  s.spawnCostPopup(
    (plan.minX + plan.maxX) * 0.5,
    (plan.minY + plan.maxY) * 0.5,
    plan.totalCost
  );

  let needsCatchmentRefresh = false;
  let needsTownRebuild = false;
  let needsWaterRebuild = false;

  for (const d of plan.dockIds) {
    const removed = s.waterGrid.removeDock(d.id);
    if (removed) {
      const refId = WATER_DOCK_REF_OFFSET + removed.id;
      s.shipSystem.onWaterStopRemoved(refId);
      s.stationCargo.removeStation(refId);
      if (s.selectedDock?.id === removed.id) {
        s.selectedDock = null;
        s.lastStationWaiting = -1;
      }
      needsCatchmentRefresh = true;
      needsWaterRebuild = true;
    }
  }
  for (const dep of plan.shipDepotIds) {
    if (s.waterGrid.removeShipDepot(dep.id)) {
      if (s.selectedShipDepot?.id === dep.id) {
        s.selectedShipDepot = null;
      }
      needsWaterRebuild = true;
    }
  }
  for (const b of plan.buoyIds) {
    const removed = s.waterGrid.removeBuoy(b.id);
    if (removed) {
      s.shipSystem.onWaterStopRemoved(WATER_BUOY_REF_OFFSET + removed.id);
      needsWaterRebuild = true;
    }
  }

  for (const id of plan.tunnelIds) {
    s.tunnelGrid.removeTunnel(id);
  }
  for (const sig of plan.signalTiles) {
    s.signalGrid.removeSignalAt(sig.tx, sig.ty);
  }
  for (const sub of plan.substationIds) {
    s.powerGrid.removePowerAt(sub.tx, sub.ty);
    if (s.selectedSubstation?.id === sub.id) {
      s.selectedSubstation = null;
    }
  }
  for (const pl of plan.powerLineTiles) {
    s.powerGrid.removePowerAt(pl.tx, pl.ty);
  }
  for (const st of plan.roadStopTiles) {
    const removed = s.roadStopGrid.removeStopAt(st.tx, st.ty, s.roadGrid);
    if (removed) {
      s.roadVehicleSystem.onStopRemoved(-removed.id);
      s.stationCargo.removeStation(-removed.id);
      if (s.selectedRoadStop?.id === removed.id) {
        s.selectedRoadStop = null;
        s.lastStationWaiting = -1;
      }
      needsCatchmentRefresh = true;
    }
  }
  for (const dep of plan.roadDepotTiles) {
    s.roadDepotGrid.removeDepotAt(dep.tx, dep.ty, s.roadGrid);
    if (s.selectedRoadDepot?.id === dep.id) {
      s.selectedRoadDepot = null;
    }
  }
  for (const cl of plan.crossingLightTiles) {
    s.roadGrid.removeCrossingLight(cl.tx, cl.ty);
  }
  for (const rd of plan.roadTiles) {
    s.roadGrid.removeRoad(rd.tx, rd.ty);
  }

  for (const sp of plan.surfacePlans) {
    const removedStationId = sp.removeStationId;
    if (sp.removeHouseId !== null || sp.removeTownStructId !== null) {
      needsTownRebuild = true;
      needsCatchmentRefresh = true;
    }
    applyDemolishPlan(sp, {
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
      needsCatchmentRefresh = true;
    }
  }

  if (needsCatchmentRefresh) {
    s.refreshNamesAndCatchments();
  }
  if (needsTownRebuild) {
    s.townMesh.rebuild(s.townSystem);
  }
  if (needsWaterRebuild) {
    s.waterMesh.rebuild(s.waterGrid);
  }

  s.roadGrid.pruneInvalidCrossingLights(s.railGrid);
  s.tunnelMesh.rebuild(s.tunnelGrid);
  s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
  s.railMesh.rebuild(s.terrainGrid, s.railGrid, s.bridgeGrid);
  s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
  s.roadStopMesh.rebuild(s.roadStopGrid);
  s.roadVehicleMesh.rebuildDepots(s.roadDepotGrid);
  s.stationMesh.rebuild(s.stationGrid);
  s.refreshPowerPreviewState();
  s.refreshSignals();
  return true;
}
