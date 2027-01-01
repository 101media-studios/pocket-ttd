import { getDepositDef } from '../data/deposits';
import { ECONOMY, getEstimatedDepositReserves } from '../data/economy';
import { getPlayerTownStructureDef } from '../data/towns';
import { formatSignalDirectionLabel } from '../core/rail/SignalGrid';
import { formatCurrency, t } from '../i18n';
import type { HudRenderContext } from './HudView';

export interface HudBadgeState {
  badgeText: string;
  badgeClass: string;
  showConfirmBar: boolean;
  canConfirm: boolean;
  confirmLabel: string;
}

export function buildHudBadgeState(c: HudRenderContext): HudBadgeState {
  let badgeText = '';
  let badgeClass = 'tile-badge hidden';
  let showConfirmBar = false;
  let canConfirm = false;
  let confirmLabel = `✓ ${t('hud.build')}`;

  if (
    (c.trainModalOpen && c.orderPickMode) ||
    (c.roadVehicleModalOpen && c.roadOrderPickMode) ||
    (c.shipModalOpen && c.shipOrderPickMode)
  ) {
    badgeClass = 'tile-badge cost';
    badgeText = `🎯 ${t('orders.pickingHint')}`;
  } else if (c.toolMode === 'town_build' && c.pendingTownStructPlan) {
    showConfirmBar = true;
    const def = getPlayerTownStructureDef(c.pendingTownStructPlan.defId);
    if (!c.pendingTownStructPlan.valid) {
      badgeClass = 'tile-badge error';
      const key =
        c.pendingTownStructPlan.reason === 'outside_town'
          ? 'hud.blockedOutsideTown'
          : c.pendingTownStructPlan.reason === 'limit_reached'
            ? 'hud.blockedTownLimit'
            : 'hud.blockedFlat';
      badgeText = t(key);
    } else if (!c.finance.canAfford(c.pendingTownStructPlan.cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(c.pendingTownStructPlan.cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `${def?.icon ?? '🏛'} ${def ? t(def.nameKey) : ''} (${c.pendingTownStructPlan.townName}) · ${formatCurrency(c.pendingTownStructPlan.cost)}`;
    }
  } else if (c.toolMode === 'station' && c.pendingStationPlan) {
    showConfirmBar = true;
    if (!c.pendingStationPlan.valid) {
      badgeClass = 'tile-badge error';
      badgeText = t('hud.blockedFlat');
    } else if (!c.finance.canAfford(c.pendingStationPlan.totalCost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(c.pendingStationPlan.totalCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      const dims = `${c.pendingStationPlan.platforms}×${c.pendingStationPlan.length}`;
      badgeText = `🏛 ${t('tools.station')} (${dims}) · ${formatCurrency(c.pendingStationPlan.totalCost)}`;
    }
  } else if (c.toolMode === 'depot' && c.pendingBuildTile) {
    showConfirmBar = true;
    if (!c.pendingDepotValid) {
      badgeClass = 'tile-badge error';
      badgeText = t('hud.blockedFlat');
    } else if (!c.finance.canAfford(ECONOMY.rail.depot)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.rail.depot)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `🏭 ${t('tools.depot')} (${c.depotDir}) · ${formatCurrency(ECONOMY.rail.depot)}`;
    }
  } else if (c.toolMode === 'dock' && c.pendingDockPlan) {
    showConfirmBar = true;
    if (!c.pendingDockPlan.valid) {
      badgeClass = 'tile-badge error';
      badgeText =
        c.pendingDockPlan.reason === 'blocked'
          ? t('hud.blockedBuilding')
          : t('water.needShore');
    } else if (!c.finance.canAfford(ECONOMY.water.dock)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.water.dock)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `⚓ ${t('water.dockTool')} (${c.pendingDockPlan.dir}) · ${formatCurrency(ECONOMY.water.dock)}`;
    }
  } else if (c.toolMode === 'ship_depot' && c.pendingBuildTile) {
    showConfirmBar = true;
    if (!c.pendingShipDepotValid) {
      badgeClass = 'tile-badge error';
      badgeText = t('water.needWater');
    } else if (!c.finance.canAfford(ECONOMY.water.depot)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.water.depot)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `🏭 ${t('water.depotTool')} (${c.depotDir}) · ${formatCurrency(ECONOMY.water.depot)}`;
    }
  } else if (c.toolMode === 'buoy' && c.pendingBuildTile) {
    showConfirmBar = true;
    if (!c.pendingBuoyValid) {
      badgeClass = 'tile-badge error';
      badgeText = t('water.needWater');
    } else if (!c.finance.canAfford(ECONOMY.water.buoy)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.water.buoy)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `🛟 ${t('water.buoyTool')} · ${formatCurrency(ECONOMY.water.buoy)}`;
    }
  } else if (c.toolMode === 'substation' && c.pendingBuildTile) {
    showConfirmBar = true;
    if (!c.pendingSubstationValid) {
      badgeClass = 'tile-badge error';
      badgeText = t('hud.blockedFlat');
    } else if (!c.finance.canAfford(ECONOMY.power.substation)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.power.substation)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `🔌 ${t('power.substationTool')} · ${formatCurrency(ECONOMY.power.substation)}`;
    }
  } else if (c.toolMode === 'power_line') {
    if (c.pendingPowerPlan) {
      showConfirmBar = true;
      if (!c.pendingPowerPlan.valid) {
        badgeClass = 'tile-badge error';
        const key =
          c.pendingPowerPlan.reason === 'water_too_wide'
            ? 'power.waterTooWide'
            : 'hud.blockedBuilding';
        badgeText = t(key);
      } else if (!c.finance.canAfford(c.pendingPowerPlan.totalCost)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(c.pendingPowerPlan.totalCost)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `⚡ ${t('power.lineTool')} (${c.pendingPowerPlan.tiles.length}) · ${formatCurrency(c.pendingPowerPlan.totalCost)}`;
      }
    } else if (c.powerStartTile) {
      showConfirmBar = true;
      badgeClass = 'tile-badge cost';
      badgeText = t('power.selectEndTile');
    }
  } else if (c.toolMode === 'road_depot' && c.pendingBuildTile) {
    showConfirmBar = true;
    if (!c.pendingRoadDepotValid) {
      badgeClass = 'tile-badge error';
      badgeText = t('hud.blockedFlat');
    } else if (!c.finance.canAfford(ECONOMY.road.depot)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.road.depot)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `🏭 ${t('roads.depot')} (${c.depotDir}) · ${formatCurrency(ECONOMY.road.depot)}`;
    }
  } else if (c.toolMode === 'road_stop' && c.pendingBuildTile) {
    showConfirmBar = true;
    const isFreight = c.roadStopKind === 'freight_bay';
    if (!c.pendingRoadStopValid) {
      badgeClass = 'tile-badge error';
      badgeText = isFreight ? t('hud.blockedFlat') : t('roads.placeOnStraightRoad');
    } else if (!c.finance.canAfford(ECONOMY.road.stationTile)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.road.stationTile)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = isFreight
        ? `📦 ${t('tools.station')} (${c.depotDir}) · ${formatCurrency(ECONOMY.road.stationTile)}`
        : `🚌 ${t('tools.station')} · ${formatCurrency(ECONOMY.road.stationTile)}`;
    }
  } else if (c.toolMode === 'crossing_light') {
    if (c.pendingCrossingLight) {
      showConfirmBar = true;
      if (!c.pendingCrossingLight.valid) {
        badgeClass = 'tile-badge error';
        badgeText =
          c.pendingCrossingLight.reason === 'exists'
            ? t('roads.alreadyHasLights')
            : t('roads.needCrossing');
      } else if (!c.finance.canAfford(ECONOMY.road.crossingLight)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(ECONOMY.road.crossingLight)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `🚨 ${t('tools.crossingLight')} · ${formatCurrency(ECONOMY.road.crossingLight)}`;
      }
    } else {
      badgeClass = 'tile-badge cost';
      badgeText = `🚨 ${t('roads.needCrossing')}`;
    }
  } else if (c.toolMode === 'tunnel' || c.toolMode === 'road_tunnel') {
    if (c.pendingTunnelPlan) {
      showConfirmBar = true;
      const treeCost = c.pendingTunnelPlan.valid
        ? c.treeSystem.getClearCost(c.pendingTunnelPlan.startX, c.pendingTunnelPlan.startY) +
          c.treeSystem.getClearCost(c.pendingTunnelPlan.endX, c.pendingTunnelPlan.endY)
        : 0;
      const fullCost = c.pendingTunnelPlan.totalCost + treeCost;

      if (!c.pendingTunnelPlan.valid) {
        badgeClass = 'tile-badge error';
        const reasonKey =
          c.pendingTunnelPlan.reason === 'no_exit'
            ? 'tunnels.noExit'
            : c.pendingTunnelPlan.reason === 'too_long'
              ? 'tunnels.tooLong'
              : c.pendingTunnelPlan.reason === 'water'
                ? 'hud.blockedWater'
                : c.pendingTunnelPlan.reason === 'blocked_portal' ||
                    c.pendingTunnelPlan.reason === 'blocked_exit'
                  ? 'tunnels.blockedPortal'
                  : c.pendingTunnelPlan.reason === 'tunnel_conflict'
                    ? 'tunnels.conflict'
                    : 'tunnels.needSlope';
        badgeText = t(reasonKey);
      } else if (!c.finance.canAfford(fullCost)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(fullCost)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `🚇 ${t('tools.tunnel')} (${c.pendingTunnelPlan.length}) · ${formatCurrency(fullCost)}`;
      }
    } else {
      badgeClass = 'tile-badge cost';
      badgeText = `🚇 ${t('tunnels.needSlope')}`;
    }
  } else if (c.toolMode === 'signal' && c.pendingSignalPlan) {
    showConfirmBar = true;
    if (c.pendingSignalPlan.isModifyExisting) {
      confirmLabel = `✓ ${t('signals.applyDir')}`;
    }
    if (!c.pendingSignalPlan.valid) {
      badgeClass = 'tile-badge error';
      const reasonKey =
        c.pendingSignalPlan.reason === 'junction'
          ? 'signals.noJunction'
          : c.pendingSignalPlan.reason === 'bridge'
            ? 'hud.blockedBridge'
            : c.pendingSignalPlan.reason === 'structure'
              ? 'signals.noStationDepot'
              : 'signals.needTrack';
      badgeText = t(reasonKey);
    } else if (!c.finance.canAfford(c.pendingSignalPlan.cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(c.pendingSignalPlan.cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      const dirLabel = formatSignalDirectionLabel(
        c.pendingSignalPlan.edgeA,
        c.pendingSignalPlan.edgeB,
        c.pendingSignalPlan.mode
      );
      badgeText = c.pendingSignalPlan.isModifyExisting
        ? `🚦 ${t('tools.signal')} (${dirLabel})`
        : `🚦 ${t('tools.signal')} (${dirLabel}) · ${formatCurrency(c.pendingSignalPlan.cost)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingAreaDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    const plan = c.pendingAreaDemolish;
    if (!plan.valid) {
      badgeClass = 'tile-badge error';
      badgeText = t('hud.nothingToDemolish');
    } else if (!c.finance.canAfford(plan.totalCost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(plan.totalCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      const w = plan.maxX - plan.minX + 1;
      const h = plan.maxY - plan.minY + 1;
      badgeText = `💣 ${t('hud.demolishArea', { w, h, count: plan.itemCount })} · ${formatCurrency(plan.totalCost)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingWaterDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    const w = c.pendingWaterDemolish;
    const cost =
      w.kind === 'dock'
        ? ECONOMY.demolish.dock
        : w.kind === 'ship_depot'
          ? ECONOMY.demolish.shipDepot
          : ECONOMY.demolish.buoy;
    const labelKey =
      w.kind === 'dock'
        ? 'water.demolishDock'
        : w.kind === 'ship_depot'
          ? 'water.demolishDepot'
          : 'water.demolishBuoy';
    const mooredCount =
      w.kind === 'ship_depot'
        ? (c.shipSystem?.getShipsInDepot(w.id).length ?? 0)
        : 0;
    if (mooredCount > 0) {
      badgeClass = 'tile-badge error';
      badgeText = `⚓ ${t('water.depotHasShips', { count: mooredCount })}`;
    } else if (!c.finance.canAfford(cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t(labelKey)} · ${formatCurrency(cost)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingTunnelDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    const len = c.tunnelGrid.getSpanLength(c.pendingTunnelDemolish);
    const cost = len * ECONOMY.demolish.tunnelTile;
    if (
      c.pendingTunnelDemolish.mode === 'rail' &&
      c.trainSystem.isTunnelOccupied(c.pendingTunnelDemolish.id, c.tunnelGrid)
    ) {
      badgeClass = 'tile-badge error';
      badgeText = `🚇 ${t('tunnels.trainInside')}`;
    } else if (!c.finance.canAfford(cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('tunnels.demolishTunnel', { len })} · ${formatCurrency(cost)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingSignalDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!c.finance.canAfford(ECONOMY.demolish.signal)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.demolish.signal)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('signals.demolishSignal')} · ${formatCurrency(ECONOMY.demolish.signal)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingSubstationDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    const cost = ECONOMY.demolish.substation;
    if (!c.finance.canAfford(cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('power.substationTool')} · ${formatCurrency(cost)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingPowerLineDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    const cost = ECONOMY.demolish.powerLineTile;
    if (!c.finance.canAfford(cost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(cost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('power.lineTool')} · ${formatCurrency(cost)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingRoadStopDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!c.finance.canAfford(ECONOMY.demolish.station)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.demolish.station)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${c.pendingRoadStopDemolish.name} · ${formatCurrency(ECONOMY.demolish.station)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingRoadDepotDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    const parkedCount = c.roadVehicleSystem.getVehiclesInDepot(
      c.pendingRoadDepotDemolish.id
    ).length;
    if (parkedCount > 0) {
      badgeClass = 'tile-badge error';
      badgeText = `🏭 ${t('roads.depotHasVehicles', { count: parkedCount })}`;
    } else if (!c.finance.canAfford(ECONOMY.demolish.depot)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.demolish.depot)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('roads.demolishDepot')} · ${formatCurrency(ECONOMY.demolish.depot)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingCrossingLightDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!c.finance.canAfford(ECONOMY.demolish.crossingLight)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.demolish.crossingLight)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('roads.demolishLights')} · ${formatCurrency(ECONOMY.demolish.crossingLight)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingRoadDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!c.finance.canAfford(ECONOMY.demolish.roadTile)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(ECONOMY.demolish.roadTile)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('roads.demolishRoad')} · ${formatCurrency(ECONOMY.demolish.roadTile)}`;
    }
  } else if (c.toolMode === 'demolish' && c.pendingDemolish) {
    showConfirmBar = true;
    confirmLabel = `💣 ${t('hud.demolish')}`;
    if (!c.pendingDemolish.valid) {
      badgeClass = 'tile-badge error';
      badgeText =
        c.pendingDemolish.reason === 'protected'
          ? t('hud.protectedStructure')
          : t('hud.nothingToDemolish');
    } else if (!c.finance.canAfford(c.pendingDemolish.totalCost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(c.pendingDemolish.totalCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `💣 ${t('tools.demolish')} · ${formatCurrency(c.pendingDemolish.totalCost)}`;
    }
  } else if (c.toolMode === 'road') {
    if (c.pendingRoadPlan) {
      showConfirmBar = true;
      if (!c.pendingRoadPlan.valid) {
        badgeClass = 'tile-badge error';
        const reasonKey =
          c.pendingRoadPlan.reason === 'slope'
            ? 'hud.blockedSlope'
            : c.pendingRoadPlan.reason === 'bridge'
              ? 'hud.blockedBridge'
              : c.pendingRoadPlan.reason === 'building'
                ? 'hud.blockedBuilding'
                : c.pendingRoadPlan.reason === 'rail'
                  ? 'hud.blockedRail'
                  : 'hud.blockedWater';
        badgeText = t(reasonKey);
      } else if (!c.finance.canAfford(c.pendingRoadPlan.totalCost)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(c.pendingRoadPlan.totalCost)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `🛣 ${t('tools.road')} · ${formatCurrency(c.pendingRoadPlan.totalCost)}`;
      }
    } else if (c.roadStartTile) {
      showConfirmBar = true;
      badgeClass = 'tile-badge cost';
      badgeText = t('hud.selectRoadEndTile');
    }
  } else if (c.toolMode === 'rail') {
    if (c.pendingRailPlan) {
      showConfirmBar = true;
      if (!c.pendingRailPlan.valid) {
        badgeClass = 'tile-badge error';
        const reasonKey =
          c.pendingRailPlan.reason === 'slope'
            ? 'hud.blockedSlope'
            : c.pendingRailPlan.reason === 'bridge'
              ? 'hud.blockedBridge'
              : c.pendingRailPlan.reason === 'building'
                ? 'hud.blockedBuilding'
                : c.pendingRailPlan.reason === 'road'
                  ? 'hud.blockedRoad'
                  : 'hud.blockedWater';
        badgeText = t(reasonKey);
      } else if (!c.finance.canAfford(c.pendingRailPlan.totalCost)) {
        badgeClass = 'tile-badge error';
        badgeText = `${formatCurrency(c.pendingRailPlan.totalCost)} · ${t('hud.notEnoughCash')}`;
      } else {
        canConfirm = true;
        badgeClass = 'tile-badge cost';
        badgeText = `🛤 ${t('tools.rail')} · ${formatCurrency(c.pendingRailPlan.totalCost)}`;
      }
    } else if (c.railStartTile) {
      showConfirmBar = true;
      badgeClass = 'tile-badge cost';
      badgeText = t('hud.selectEndTile');
    }
  } else if (c.pendingTerraform && c.pendingCorner) {
    showConfirmBar = false;
    if (!c.pendingTerraform.valid) {
      badgeClass = 'tile-badge error';
      badgeText =
        c.pendingTerraformBlockReason === 'tunnel'
          ? t('hud.blockedTunnel')
          : c.pendingTerraformBlockReason === 'track'
            ? t('hud.blockedTrack')
            : c.pendingTerraformBlockReason === 'building'
              ? t('hud.blockedBuilding')
              : `${c.toolMode === 'raise' ? t('hud.raise') : t('hud.lower')} · —`;
    } else if (!c.finance.canAfford(c.pendingTerraformCost)) {
      badgeClass = 'tile-badge error';
      badgeText = `${formatCurrency(c.pendingTerraformCost)} · ${t('hud.notEnoughCash')}`;
    } else {
      canConfirm = true;
      badgeClass = 'tile-badge cost';
      badgeText = `${c.toolMode === 'raise' ? '▲ ' + t('hud.raise') : '▼ ' + t('hud.lower')} · ${formatCurrency(c.pendingTerraformCost)}`;
    }
  } else if (
    !c.selectedDepot &&
    !c.selectedRoadDepot &&
    !c.selectedShipDepot &&
    !c.fleetModalOpen &&
    !c.trainModalOpen &&
    !c.roadVehicleModalOpen &&
    !c.shipModalOpen &&
    !c.financeModalOpen &&
    !c.notificationsModalOpen &&
    !c.selectedIndustry &&
    !c.selectedStation &&
    !c.selectedRoadStop &&
    !c.selectedDock &&
    !c.selectedTown &&
    !c.selectedDeposit &&
    !c.selectedSubstation &&
    c.selectedTile &&
    c.terrainGrid.isValidTile(c.selectedTile.tx, c.selectedTile.ty)
  ) {
    const { tx, ty } = c.selectedTile;
    const inspectedDock = c.waterGrid?.getDockAt(tx, ty);
    const inspectedShipDepot = c.waterGrid?.getShipDepotAt(tx, ty);
    const inspectedBuoy = c.waterGrid?.getBuoyAt(tx, ty);
    const inspectedPortal = c.tunnelGrid.getPortalAt(tx, ty);
    const inspectedSignal = c.signalGrid.getSignalAt(tx, ty);
    const inspectedStop = c.roadStopGrid.getStopAt(tx, ty);
    const inspectedDeposit = c.depositSystem?.getDepositAt(tx, ty, true);
    const inspectedPowerLine = c.powerGrid?.hasLine(tx, ty) ?? false;

    if (inspectedDock) {
      badgeClass = 'tile-badge';
      badgeText = `⚓ ${inspectedDock.name} (${inspectedDock.dir})`;
    } else if (inspectedShipDepot) {
      badgeClass = 'tile-badge';
      badgeText = `🏭 ${t('water.depotTool')} #${inspectedShipDepot.id} (${inspectedShipDepot.dir})`;
    } else if (inspectedBuoy) {
      badgeClass = 'tile-badge';
      badgeText = `🛟 ${inspectedBuoy.name}`;
    } else if (inspectedPortal) {
      const len = c.tunnelGrid.getSpanLength(inspectedPortal.tunnel);
      const key =
        inspectedPortal.tunnel.mode === 'road'
          ? 'tunnels.inspectRoadInfo'
          : 'tunnels.inspectInfo';
      badgeClass = 'tile-badge';
      badgeText = `🚇 ${t(key, { len, h: inspectedPortal.tunnel.elevation })}`;
    } else if (inspectedStop) {
      badgeClass = 'tile-badge';
      badgeText = `${inspectedStop.kind === 'bus_stop' ? '🚌' : '📦'} ${inspectedStop.name}`;
    } else if (c.roadGrid.isLevelCrossing(tx, ty, c.railGrid)) {
      const lightsText = c.roadGrid.hasCrossingLight(tx, ty)
        ? t('roads.lightsInstalled')
        : t('roads.lightsNone');
      badgeClass = 'tile-badge';
      badgeText = `🚨 ${t('roads.inspectCrossing', { lights: lightsText })}`;
    } else if (inspectedSignal) {
      const dirLabel = formatSignalDirectionLabel(
        inspectedSignal.edgeA,
        inspectedSignal.edgeB,
        inspectedSignal.mode
      );
      const isOccupied =
        inspectedSignal.mode === 'ab'
          ? inspectedSignal.redAB
          : inspectedSignal.mode === 'ba'
            ? inspectedSignal.redBA
            : inspectedSignal.redAB || inspectedSignal.redBA;
      const stateText = isOccupied ? t('signals.stateOccupied') : t('signals.stateClear');
      badgeClass = 'tile-badge';
      badgeText = `🚦 ${t('signals.inspectInfo', {
        dir: dirLabel,
        a: inspectedSignal.blockA,
        b: inspectedSignal.blockB,
        state: stateText
      })}`;
    } else if (inspectedDeposit) {
      const depDef = getDepositDef(inspectedDeposit.kind);
      const est = getEstimatedDepositReserves(inspectedDeposit.kind);
      badgeClass = 'tile-badge';
      badgeText = `${depDef.icon} ${t(depDef.nameKey)} · ~${est.typical} t`;
    } else if (inspectedPowerLine) {
      badgeClass = 'tile-badge';
      badgeText = `⚡ ${t('power.lineTool')} · ${t('hud.tileInfo', {
        x: tx,
        y: ty,
        h: c.terrainGrid.getTileMinHeight(tx, ty)
      })}`;
    } else {
      const elev = c.terrainGrid.getTileMinHeight(tx, ty);
      const kind = c.terrainGrid.isWaterTile(tx, ty)
        ? t('terrain.water')
        : c.terrainGrid.getSlopeMask(tx, ty) === 0
          ? t('terrain.flat')
          : t('terrain.slope');
      badgeClass = 'tile-badge';
      badgeText = `${t('hud.tileInfo', { x: tx, y: ty, h: elev })} · ${kind}`;
    }
  }

  return {
    badgeText,
    badgeClass,
    showConfirmBar,
    canConfirm,
    confirmLabel
  };
}
