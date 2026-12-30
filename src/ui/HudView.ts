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
  } else if (c.pending
