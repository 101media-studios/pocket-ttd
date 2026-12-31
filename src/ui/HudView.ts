import { ECONOMY } from '../data/economy';
import { getAvailableTownStructures, getPlayerTownStructureDef } from '../data/towns';
import type { FinanceSystem, TransportCategory } from '../core/economy/FinanceSystem';
import type { IndustryInstance } from '../core/economy/IndustrySystem';
import type { StationCargoSystem } from '../core/economy/StationCargoSystem';
import type { Town, TownStructurePlan, TownSystem } from '../core/economy/TownSystem';
import type { RailGrid } from '../core/rail/RailGrid';
import type { RailPlan } from '../core/rail/RailPlanner';
import {
  formatSignalDirectionLabel,
  SIGNAL_MODES,
  type Signal,
  type SignalGrid,
  type SignalMode,
  type SignalPlan
} from '../core/rail/SignalGrid';
import type {
  BuildingAxis,
  Depot,
  DepotDir,
  Station,
  StationGrid,
  StationPlan
} from '../core/rail/StationGrid';
import type { RoadDepot } from '../core/road/RoadDepotGrid';
import type { RoadGrid } from '../core/road/RoadGrid';
import type { RoadPlan } from '../core/road/RoadPlanner';
import type {
  RoadStop,
  RoadStopGrid,
  RoadStopKind
} from '../core/road/RoadStopGrid';
import type { RoadVehicleSystem } from '../core/vehicles/RoadVehicleSystem';
import type { TrainSystem } from '../core/vehicles/TrainSystem';
import type { DemolishPlan } from '../core/world/DemolishSystem';
import type { TerraformPlan, TerrainGrid } from '../core/world/TerrainGrid';
import type { TreeSystem } from '../core/world/TreeSystem';
import type { TunnelGrid, TunnelPlan, TunnelSpan } from '../core/world/TunnelGrid';
import { formatCurrency, formatGameDate, getLocale, t } from '../i18n';
import { renderDepotSheetHtml, type DepotCatalogTab } from './DepotModal';
import {
  renderIndustrySheetHtml,
  renderRoadStopSheetHtml,
  renderStationSheetHtml,
  renderTownSheetHtml
} from './EntityInfoModal';
import { renderFinanceSheetHtml } from './FinanceModal';
import { renderFleetSheetHtml } from './FleetModal';
import { renderRoadDepotSheetHtml } from './RoadDepotModal';
import { renderRoadVehicleSheetHtml } from './RoadVehicleModal';
import { renderTrainSheetHtml } from './TrainModal';

export type ToolMode =
  | 'inspect'
  | 'rail'
  | 'station'
  | 'depot'
  | 'signal'
  | 'tunnel'
  | 'road'
  | 'road_depot'
  | 'road_stop'
  | 'road_tunnel'
  | 'crossing_light'
  | 'town_build'
  | 'demolish'
  | 'raise'
  | 'lower';

export interface HudRenderContext {
  toolMode: ToolMode;
  currentYear: number;
  currentMonth: number;
  currentSize: number;
  speed: number;
  gridActive: boolean;
  buildAxis: BuildingAxis;
  depotDir: DepotDir;
  roadStopKind: RoadStopKind;
  signalModeIndex: number;
  stationLength: number;
  railMenuOpen: boolean;
  roadMenuOpen: boolean;
  townMenuOpen: boolean;
  activeTownStructId: string;
  selectedTile: { tx: number; ty: number } | null;

  finance: FinanceSystem;
  terrainGrid: TerrainGrid;
  treeSystem: TreeSystem;
  railGrid: RailGrid;
  roadGrid: RoadGrid;
  roadStopGrid: RoadStopGrid;
  tunnelGrid: TunnelGrid;
  stationGrid: StationGrid;
  signalGrid: SignalGrid;
  townSystem: TownSystem;
  stationCargo: StationCargoSystem;
  trainSystem: TrainSystem;
  roadVehicleSystem: RoadVehicleSystem;

  selectedDepot: Depot | null;
  selectedDepotTrainId: number | null;
  depotTab: DepotCatalogTab;
  selectedRoadDepot: RoadDepot | null;
  fleetModalOpen: boolean;
  fleetTab: TransportCategory;
  trainModalOpen: boolean;
  selectedTrainId: number | null;
  orderPickMode: boolean;
  trainNotice: string | null;
  roadVehicleModalOpen: boolean;
  selectedRoadVehicleId: number | null;
  roadOrderPickMode: boolean;
  financeModalOpen: boolean;
  selectedIndustry: IndustryInstance | null;
  selectedStation: Station | null;
  selectedRoadStop: RoadStop | null;
  selectedTown: Town | null;

  crashToastText: string | null;
  revenueToastText: string | null;

  pendingCorner: { cx: number; cy: number } | null;
  pendingTerraform: TerraformPlan | null;
  pendingTerraformCost: number;
  pendingTerraformBlockReason: 'track' | 'building' | 'tunnel' | null;
  railStartTile: { tx: number; ty: number } | null;
  pendingRailPlan: RailPlan | null;
  roadStartTile: { tx: number; ty: number } | null;
  pendingRoadPlan: RoadPlan | null;
  pendingBuildTile: { tx: number; ty: number } | null;
  pendingStationPlan: StationPlan | null;
  pendingDepotValid: boolean;
  pendingRoadDepotValid: boolean;
  pendingRoadStopValid: boolean;
  pendingSignalPlan: SignalPlan | null;
  pendingTunnelPlan: TunnelPlan | null;
  pendingCrossingLight: {
    tx: number;
    ty: number;
    valid: boolean;
    reason?: 'not_crossing' | 'exists';
  } | null;
  pendingTownStructPlan: TownStructurePlan | null;
  pendingDemolish: DemolishPlan | null;
  pendingSignalDemolish: Signal | null;
  pendingTunnelDemolish: TunnelSpan | null;
  pendingRoadDepotDemolish: RoadDepot | null;
  pendingRoadStopDemolish: RoadStop | null;
  pendingCrossingLightDemolish: { tx: number; ty: number } | null;
  pendingRoadDemolish: { tx: number; ty: number } | null;
}

function formatSignalModeButtonLabel(mode: SignalMode, plan: SignalPlan | null): string {
  if (plan && plan.valid) {
    return formatSignalDirectionLabel(plan.edgeA, plan.edgeB, mode);
  }
  switch (mode) {
    case 'twoway':
      return t('signals.modeTwoWay');
    case 'ab':
      return t('signals.modeOneWayA');
    case 'ba':
      return t('signals.modeOneWayB');
  }
}

export function buildHudHtml(c: HudRenderContext): string {
  const locale = getLocale();
  const cash = c.finance.getCash();
  const speedLabel = c.speed === 0 ? `⏸ ${t('hud.pause')}` : `${c.speed}x`;
  const allTrains = c.trainSystem.getAllTrains();
  const allRoadVehicles = c.roadVehicleSystem.getAllVehicles();
  const totalFleetCount = allTrains.length + allRoadVehicles.length;

  let badgeText = '';
  let badgeClass = 'tile-badge hidden';
  let showConfirmBar = false;
  let canConfirm = false;
  let confirmLabel = `✓ ${t('hud.build')}`;

  if (
    (c.trainModalOpen && c.orderPickMode) ||
    (c.roadVehicleModalOpen && c.roadOrderPickMode)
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
      badgeText = isFreight
        ? t('hud.blockedFlat')
        : locale === 'fi'
          ? 'Aseta suoralle tieruudulle'
          : 'Place on a straight road tile';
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
    if (!c.finance.canAfford(ECONOMY.demolish.depot)) {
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
      badgeClass = 'tile-badge cost';
      badgeText = t('hud.selectEndTile');
    }
  } else if (c.pendingTerraform && c.pendingCorner) {
    showConfirmBar = true;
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
    !c.fleetModalOpen &&
    !c.trainModalOpen &&
    !c.roadVehicleModalOpen &&
    !c.financeModalOpen &&
    !c.selectedIndustry &&
    !c.selectedStation &&
    !c.selectedRoadStop &&
    !c.selectedTown &&
    c.selectedTile &&
    c.terrainGrid.isValidTile(c.selectedTile.tx, c.selectedTile.ty)
  ) {
    const { tx, ty } = c.selectedTile;
    const inspectedPortal = c.tunnelGrid.getPortalAt(tx, ty);
    const inspectedSignal = c.signalGrid.getSignalAt(tx, ty);
    const inspectedStop = c.roadStopGrid.getStopAt(tx, ty);
    if (inspectedPortal) {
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

  const showStopKindBtn = c.toolMode === 'road_stop';
  const showAxisBtn =
    c.toolMode === 'station' ||
    c.toolMode === 'depot' ||
    c.toolMode === 'road_depot' ||
    (c.toolMode === 'road_stop' && c.roadStopKind === 'freight_bay') ||
    c.toolMode === 'signal';
  const showLenBtn = c.toolMode === 'station';
  const axisLabel =
    c.toolMode === 'depot' ||
    c.toolMode === 'road_depot' ||
    c.toolMode === 'road_stop'
      ? c.depotDir
      : c.toolMode === 'signal'
        ? formatSignalModeButtonLabel(
            SIGNAL_MODES[c.signalModeIndex],
            c.pendingSignalPlan
          )
        : c.buildAxis.toUpperCase();

  const stopKindLabel =
    c.roadStopKind === 'bus_stop'
      ? locale === 'fi'
        ? '🚌 Bussi'
        : '🚌 Bus'
      : locale === 'fi'
        ? '📦 Rahti'
        : '📦 Cargo';

  const activeSelectedTrain =
    (c.selectedTrainId !== null
      ? c.trainSystem.getTrainById(c.selectedTrainId)
      : undefined) ??
    allTrains[0] ??
    null;

  const activeSelectedRoadVehicle =
    (c.selectedRoadVehicleId !== null
      ? c.roadVehicleSystem.getVehicleById(c.selectedRoadVehicleId)
      : undefined) ??
    allRoadVehicles[0] ??
    null;

  const depotSheetHtml =
    c.toolMode === 'inspect' && c.selectedDepot
      ? renderDepotSheetHtml({
          depot: c.selectedDepot,
          year: c.currentYear,
          cash,
          parkedTrains: c.trainSystem.getTrainsInDepot(c.selectedDepot.id),
          activeTrains: c.trainSystem.getActiveTrainsForDepot(c.selectedDepot.id),
          selectedTrainId: c.selectedDepotTrainId,
          tab: c.depotTab
        })
      : '';

  const roadDepotSheetHtml =
    c.toolMode === 'inspect' && c.selectedRoadDepot
      ? renderRoadDepotSheetHtml({
          depot: c.selectedRoadDepot,
          cash,
          parked: c.roadVehicleSystem.getVehiclesInDepot(c.selectedRoadDepot.id),
          active: c.roadVehicleSystem.getActiveVehiclesForDepot(c.selectedRoadDepot.id)
        })
      : '';

  const fleetSheetHtml =
    c.toolMode === 'inspect' && c.fleetModalOpen
      ? renderFleetSheetHtml({
          activeTab: c.fleetTab,
          trains: allTrains,
          roadVehicles: allRoadVehicles,
          stationGrid: c.stationGrid
        })
      : '';

  const trainSheetHtml =
    c.toolMode === 'inspect' && c.trainModalOpen
      ? renderTrainSheetHtml({
          trains: allTrains,
          selectedTrain: activeSelectedTrain,
          stations: c.stationGrid.getAllStations(),
          stationGrid: c.stationGrid,
          orderPickMode: c.orderPickMode,
          notice: c.trainNotice
        })
      : '';

  const roadVehicleSheetHtml =
    c.toolMode === 'inspect' && c.roadVehicleModalOpen
      ? renderRoadVehicleSheetHtml({
          vehicles: allRoadVehicles,
          selectedVehicle: activeSelectedRoadVehicle,
          stations: c.stationGrid.getAllStations(),
          stops: c.roadStopGrid.getAllStops(),
          orderPickMode: c.roadOrderPickMode
        })
      : '';

  const financeSheetHtml =
    c.toolMode === 'inspect' && c.financeModalOpen
      ? renderFinanceSheetHtml(c.finance)
      : '';

  const entitySheetHtml =
    c.toolMode === 'inspect' && c.selectedIndustry
      ? renderIndustrySheetHtml(c.selectedIndustry)
      : c.toolMode === 'inspect' && c.selectedStation
        ? renderStationSheetHtml(
            c.selectedStation,
            c.stationCargo.getPool(c.selectedStation.id),
            c.stationCargo.isMultimodal(c.selectedStation.id)
          )
        : c.toolMode === 'inspect' && c.selectedRoadStop
          ? renderRoadStopSheetHtml(
              c.selectedRoadStop,
              c.stationCargo.getPool(-c.selectedRoadStop.id),
              c.stationCargo.isMultimodal(-c.selectedRoadStop.id)
            )
          : c.toolMode === 'inspect' && c.selectedTown
            ? renderTownSheetHtml(
                c.selectedTown,
                c.townSystem.getStructuresForTown(c.selectedTown.id),
                c.currentYear,
                null
              )
            : '';

  const townStructures = getAvailableTownStructures(c.currentYear);

  return `
    <div class="hud-top">
      <div class="hud-row">
        <div class="hud-pill grow">
          <button id="btn-finance" class="hud-cash-btn ${c.financeModalOpen ? 'active' : ''}">💰 ${formatCurrency(cash)}</button>
          <span>${formatGameDate(c.currentYear, c.currentMonth)}</span>
          <button id="btn-speed" class="hud-btn" style="min-height:32px;padding:0 10px;">${speedLabel}</button>
        </div>
        <button id="btn-fleet" class="hud-btn ${c.fleetModalOpen || c.trainModalOpen || c.roadVehicleModalOpen ? 'active' : ''}">🚦 ${totalFleetCount}</button>
        <button id="btn-lang" class="hud-btn">${locale.toUpperCase()}</button>
      </div>
      <div class="version-badge">v${__APP_VERSION__}</div>
    </div>

    <div id="crash-toast" class="crash-toast ${c.crashToastText ? '' : 'hidden'}">
      ${c.crashToastText ?? ''}
    </div>
    <div id="revenue-toast" class="revenue-toast ${c.revenueToastText ? '' : 'hidden'}">
      ${c.revenueToastText ?? ''}
    </div>

    <div class="bottom-stack">
      ${depotSheetHtml}
      ${roadDepotSheetHtml}
      ${fleetSheetHtml}
      ${trainSheetHtml}
      ${roadVehicleSheetHtml}
      ${financeSheetHtml}
      ${entitySheetHtml}
      <div class="${badgeClass}">${badgeText}</div>
      ${
        showConfirmBar || showAxisBtn || showStopKindBtn
          ? `<div class="hud-row">
              ${showStopKindBtn ? `<button id="btn-stop-kind" class="hud-btn">${stopKindLabel}</button>` : ''}
              ${showAxisBtn ? `<button id="btn-axis" class="hud-btn">⇄ ${axisLabel}</button>` : ''}
              ${showLenBtn ? `<button id="btn-len" class="hud-btn">📏 ${c.stationLength}</button>` : ''}
              ${
                showConfirmBar
                  ? `<button id="btn-build" class="hud-btn ${c.toolMode === 'demolish' ? 'cancel' : 'build'}" ${canConfirm ? '' : 'disabled'}>${confirmLabel}</button>
                     <button id="btn-cancel" class="hud-btn">✕</button>`
                  : ''
              }
            </div>`
          : ''
      }
      ${
        c.railMenuOpen
          ? `<div class="hud-row">
              <button id="btn-rail" class="hud-btn ${c.toolMode === 'rail' ? 'active' : ''}">🛤 ${t('tools.track')}</button>
              <button id="btn-tunnel" class="hud-btn ${c.toolMode === 'tunnel' ? 'active' : ''}">🚇 ${t('tools.tunnel')}</button>
              <button id="btn-station" class="hud-btn ${c.toolMode === 'station' ? 'active' : ''}">🏛 ${t('tools.station')}</button>
              <button id="btn-depot" class="hud-btn ${c.toolMode === 'depot' ? 'active' : ''}">🏭 ${t('tools.depot')}</button>
              <button id="btn-signal" class="hud-btn ${c.toolMode === 'signal' ? 'active' : ''}">🚦 ${t('tools.signal')}</button>
            </div>`
          : ''
      }
      ${
        c.roadMenuOpen
          ? `<div class="hud-row">
              <button id="btn-road" class="hud-btn ${c.toolMode === 'road' ? 'active' : ''}">🛣 ${t('tools.road')}</button>
              <button id="btn-road-stop" class="hud-btn ${c.toolMode === 'road_stop' ? 'active' : ''}">🚏 ${t('tools.station')}</button>
              <button id="btn-road-depot" class="hud-btn ${c.toolMode === 'road_depot' ? 'active' : ''}">🏭 ${t('tools.depot')}</button>
              <button id="btn-road-tunnel" class="hud-btn ${c.toolMode === 'road_tunnel' ? 'active' : ''}">🚇 ${t('tools.tunnel')}</button>
              <button id="btn-crossing-light" class="hud-btn ${c.toolMode === 'crossing_light' ? 'active' : ''}">🚨 ${t('tools.crossingLight')}</button>
            </div>`
          : ''
      }
      ${
        c.townMenuOpen
          ? `<div class="hud-row">
              ${townStructures
                .map(
                  (s) =>
                    `<button class="hud-btn ${c.toolMode === 'town_build' && c.activeTownStructId === s.id ? 'active' : ''}" data-town-tool="${s.id}">${s.icon} ${t(s.nameKey)}</button>`
                )
                .join('')}
            </div>`
          : ''
      }
      <div class="toolbar-scroll">
        <button id="btn-rail-menu" class="hud-btn ${c.railMenuOpen ? 'active' : ''}">🛤 ${t('tools.rail')}</button>
        <button id="btn-road-menu" class="hud-btn ${c.roadMenuOpen ? 'active' : ''}">🛣 ${t('tools.road')}</button>
        <button id="btn-town-menu" class="hud-btn ${c.townMenuOpen ? 'active' : ''}">🏙 ${t('tools.town')}</button>
        <button id="btn-demolish" class="hud-btn ${c.toolMode === 'demolish' ? 'active' : ''}">💣</button>
        <button id="btn-raise" class="hud-btn ${c.toolMode === 'raise' ? 'active' : ''}">▲</button>
        <button id="btn-lower" class="hud-btn ${c.toolMode === 'lower' ? 'active' : ''}">▼</button>
        <button id="btn-rotate" class="hud-btn">↻</button>
        <button id="btn-grid" class="hud-btn ${c.gridActive ? 'active' : ''}">#</button>
        <button id="btn-size" class="hud-btn">${c.currentSize}</button>
        <button id="btn-newmap" class="hud-btn">🗺</button>
      </div>
    </div>
  `;
}
