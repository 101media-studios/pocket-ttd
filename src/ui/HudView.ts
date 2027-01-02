import type { AreaDemolishPlan } from '../app/AreaDemolish';
import {
  getActiveGameSession,
  type WaterDemolishTarget
} from '../app/GameSession';
import type { FinanceSystem, TransportCategory } from '../core/economy/FinanceSystem';
import type { IndustryInstance } from '../core/economy/IndustrySystem';
import type {
  ResourceDeposit,
  ResourceDepositSystem
} from '../core/economy/ResourceDepositSystem';
import type { StationCargoSystem } from '../core/economy/StationCargoSystem';
import { WATER_DOCK_REF_OFFSET } from '../core/economy/TerminalRegistry';
import type { Town, TownStructurePlan, TownSystem } from '../core/economy/TownSystem';
import type { PowerGrid, Substation } from '../core/power/PowerGrid';
import type { PowerLinePlan } from '../core/power/PowerPlanner';
import type { RailGrid } from '../core/rail/RailGrid';
import type { RailPlan } from '../core/rail/RailPlanner';
import type { Signal, SignalGrid, SignalPlan } from '../core/rail/SignalGrid';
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
import type { ShipSystem } from '../core/vehicles/ShipSystem';
import type { TrainSystem } from '../core/vehicles/TrainSystem';
import type {
  Dock,
  DockPlan,
  ShipDepot,
  WaterStructureGrid
} from '../core/water/WaterStructureGrid';
import type { DemolishPlan } from '../core/world/DemolishSystem';
import type { TerraformPlan, TerrainGrid } from '../core/world/TerrainGrid';
import type { TreeSystem } from '../core/world/TreeSystem';
import type { TunnelGrid, TunnelPlan, TunnelSpan } from '../core/world/TunnelGrid';
import { formatCurrency, formatGameDate, getLocale, getLocaleLabel, t } from '../i18n';
import { renderDepotSheetHtml, type DepotCatalogTab } from './DepotModal';
import {
  renderDepositSheetHtml,
  renderDockSheetHtml,
  renderIndustrySheetHtml,
  renderRoadStopSheetHtml,
  renderStationSheetHtml,
  renderSubstationSheetHtml,
  renderTownSheetHtml
} from './EntityInfoModal';
import { renderFinanceSheetHtml } from './FinanceModal';
import { renderFleetSheetHtml } from './FleetModal';
import { buildHudBadgeState } from './HudBadgeBuilder';
import { buildHudToolbarsHtml } from './HudToolbarBuilder';
import { renderNotificationSheetHtml } from './NotificationModal';
import {
  renderRoadDepotSheetHtml,
  type RoadDepotCatalogTab
} from './RoadDepotModal';
import { renderRoadVehicleSheetHtml } from './RoadVehicleModal';
import {
  renderShipDepotSheetHtml,
  type ShipDepotCatalogTab
} from './ShipDepotModal';
import { renderShipSheetHtml } from './ShipModal';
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
  | 'dock'
  | 'ship_depot'
  | 'buoy'
  | 'power_line'
  | 'substation'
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
  waterMenuOpen?: boolean;
  powerMenuOpen?: boolean;
  townMenuOpen: boolean;
  activeTownStructId: string;
  selectedTile: { tx: number; ty: number } | null;

  finance: FinanceSystem;
  terrainGrid: TerrainGrid;
  treeSystem: TreeSystem;
  railGrid: RailGrid;
  roadGrid: RoadGrid;
  roadStopGrid: RoadStopGrid;
  waterGrid?: WaterStructureGrid;
  powerGrid?: PowerGrid;
  tunnelGrid: TunnelGrid;
  stationGrid: StationGrid;
  signalGrid: SignalGrid;
  townSystem: TownSystem;
  depositSystem?: ResourceDepositSystem;
  stationCargo: StationCargoSystem;
  trainSystem: TrainSystem;
  roadVehicleSystem: RoadVehicleSystem;
  shipSystem?: ShipSystem;

  selectedDepot: Depot | null;
  selectedDepotTrainId: number | null;
  depotTab: DepotCatalogTab;
  selectedRoadDepot: RoadDepot | null;
  roadDepotTab?: RoadDepotCatalogTab;
  selectedShipDepot?: ShipDepot | null;
  shipDepotTab?: ShipDepotCatalogTab;
  fleetModalOpen: boolean;
  fleetTab: TransportCategory;
  trainModalOpen: boolean;
  selectedTrainId: number | null;
  orderPickMode: boolean;
  trainNotice: string | null;
  roadVehicleModalOpen: boolean;
  selectedRoadVehicleId: number | null;
  roadOrderPickMode: boolean;
  shipModalOpen?: boolean;
  selectedShipId?: number | null;
  shipOrderPickMode?: boolean;
  financeModalOpen: boolean;
  notificationsModalOpen?: boolean;
  selectedIndustry: IndustryInstance | null;
  selectedStation: Station | null;
  selectedRoadStop: RoadStop | null;
  selectedDock?: Dock | null;
  selectedTown: Town | null;
  selectedDeposit?: ResourceDeposit | null;
  selectedSubstation?: Substation | null;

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
  powerStartTile?: { tx: number; ty: number } | null;
  pendingPowerPlan?: PowerLinePlan | null;
  pendingBuildTile: { tx: number; ty: number } | null;
  pendingStationPlan: StationPlan | null;
  pendingDepotValid: boolean;
  pendingRoadDepotValid: boolean;
  pendingRoadStopValid: boolean;
  pendingSubstationValid?: boolean;
  pendingDockPlan?: DockPlan | null;
  pendingShipDepotValid?: boolean;
  pendingBuoyValid?: boolean;
  pendingSignalPlan: SignalPlan | null;
  pendingTunnelPlan: TunnelPlan | null;
  pendingCrossingLight: {
    tx: number;
    ty: number;
    valid: boolean;
    reason?: 'not_crossing' | 'exists';
  } | null;
  pendingTownStructPlan: TownStructurePlan | null;
  pendingAreaDemolish?: AreaDemolishPlan | null;
  pendingWaterDemolish?: WaterDemolishTarget | null;
  pendingDemolish: DemolishPlan | null;
  pendingSignalDemolish: Signal | null;
  pendingTunnelDemolish: TunnelSpan | null;
  pendingRoadDepotDemolish: RoadDepot | null;
  pendingRoadStopDemolish: RoadStop | null;
  pendingCrossingLightDemolish: { tx: number; ty: number } | null;
  pendingRoadDemolish: { tx: number; ty: number } | null;
  pendingSubstationDemolish?: Substation | null;
  pendingPowerLineDemolish?: { tx: number; ty: number } | null;
}

function renderOrderPickBarHtml(label: string, orderCount: number): string {
  return `
    <div class="order-pick-bar">
      <div class="order-pick-info">
        <strong>🎯 ${label} (${orderCount})</strong>
        <span>${t('trains.tapStationToAdd')}</span>
      </div>
      <button id="btn-pick-orders-done" class="hud-btn build">${t('trains.done')}</button>
    </div>
  `;
}

export function buildHudHtml(rawCtx: HudRenderContext): string {
  const session = getActiveGameSession();
  const c: HudRenderContext = {
    ...rawCtx,
    waterMenuOpen: rawCtx.waterMenuOpen ?? session?.waterMenuOpen ?? false,
    waterGrid: rawCtx.waterGrid ?? session?.waterGrid,
    shipSystem: rawCtx.shipSystem ?? session?.shipSystem,
    powerMenuOpen: rawCtx.powerMenuOpen ?? session?.powerMenuOpen ?? false,
    powerGrid: rawCtx.powerGrid ?? session?.powerGrid,
    depositSystem: rawCtx.depositSystem ?? session?.depositSystem,
    roadDepotTab: rawCtx.roadDepotTab ?? session?.roadDepotTab ?? 'all',
    selectedShipDepot:
      rawCtx.selectedShipDepot !== undefined
        ? rawCtx.selectedShipDepot
        : (session?.selectedShipDepot ?? null),
    shipDepotTab: rawCtx.shipDepotTab ?? session?.shipDepotTab ?? 'all',
    shipModalOpen: rawCtx.shipModalOpen ?? session?.shipModalOpen ?? false,
    selectedShipId:
      rawCtx.selectedShipId !== undefined
        ? rawCtx.selectedShipId
        : (session?.selectedShipId ?? null),
    shipOrderPickMode:
      rawCtx.shipOrderPickMode ?? session?.shipOrderPickMode ?? false,
    selectedDock:
      rawCtx.selectedDock !== undefined
        ? rawCtx.selectedDock
        : (session?.selectedDock ?? null),
    notificationsModalOpen:
      rawCtx.notificationsModalOpen ?? session?.notificationsModalOpen ?? false,
    selectedDeposit:
      rawCtx.selectedDeposit !== undefined
        ? rawCtx.selectedDeposit
        : (session?.selectedDeposit ?? null),
    selectedSubstation:
      rawCtx.selectedSubstation !== undefined
        ? rawCtx.selectedSubstation
        : (session?.selectedSubstation ?? null),
    powerStartTile:
      rawCtx.powerStartTile !== undefined
        ? rawCtx.powerStartTile
        : (session?.powerStartTile ?? null),
    pendingPowerPlan:
      rawCtx.pendingPowerPlan !== undefined
        ? rawCtx.pendingPowerPlan
        : (session?.pendingPowerPlan ?? null),
    pendingSubstationValid:
      rawCtx.pendingSubstationValid ?? session?.pendingSubstationValid ?? false,
    pendingDockPlan:
      rawCtx.pendingDockPlan !== undefined
        ? rawCtx.pendingDockPlan
        : (session?.pendingDockPlan ?? null),
    pendingShipDepotValid:
      rawCtx.pendingShipDepotValid ?? session?.pendingShipDepotValid ?? false,
    pendingBuoyValid:
      rawCtx.pendingBuoyValid ?? session?.pendingBuoyValid ?? false,
    pendingAreaDemolish:
      rawCtx.pendingAreaDemolish !== undefined
        ? rawCtx.pendingAreaDemolish
        : (session?.pendingAreaDemolish ?? null),
    pendingWaterDemolish:
      rawCtx.pendingWaterDemolish !== undefined
        ? rawCtx.pendingWaterDemolish
        : (session?.pendingWaterDemolish ?? null),
    pendingSubstationDemolish:
      rawCtx.pendingSubstationDemolish !== undefined
        ? rawCtx.pendingSubstationDemolish
        : (session?.pendingSubstationDemolish ?? null),
    pendingPowerLineDemolish:
      rawCtx.pendingPowerLineDemolish !== undefined
        ? rawCtx.pendingPowerLineDemolish
        : (session?.pendingPowerLineDemolish ?? null)
  };

  const locale = getLocale();
  const cash = c.finance.getCash();
  const speedLabel = c.speed === 0 ? '⏸' : `${c.speed}x`;
  const allTrains = c.trainSystem.getAllTrains();
  const allRoadVehicles = c.roadVehicleSystem.getAllVehicles();
  const allShips = c.shipSystem?.getAllShips() ?? [];
  const totalFleetCount = allTrains.length + allRoadVehicles.length + allShips.length;

  const unreadCount = session?.notifications.getUnreadCount() ?? 0;
  const unreadBadgeHtml =
    unreadCount > 0
      ? `<span class="notif-badge">${unreadCount > 99 ? '99+' : unreadCount}</span>`
      : '';

  const badgeState = buildHudBadgeState(c);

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

  const activeSelectedShip =
    (c.selectedShipId !== null && c.selectedShipId !== undefined
      ? c.shipSystem?.getShipById(c.selectedShipId)
      : undefined) ??
    allShips[0] ??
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
          active: c.roadVehicleSystem.getActiveVehiclesForDepot(c.selectedRoadDepot.id),
          tab: c.roadDepotTab ?? 'all'
        })
      : '';

  const shipDepotSheetHtml =
    c.toolMode === 'inspect' && c.selectedShipDepot && c.shipSystem
      ? renderShipDepotSheetHtml({
          depot: c.selectedShipDepot,
          year: c.currentYear,
          cash,
          parked: c.shipSystem.getShipsInDepot(c.selectedShipDepot.id),
          active: c.shipSystem.getActiveShipsForDepot(c.selectedShipDepot.id),
          tab: c.shipDepotTab ?? 'all'
        })
      : '';

  const fleetSheetHtml =
    c.toolMode === 'inspect' && c.fleetModalOpen
      ? renderFleetSheetHtml({
          activeTab: c.fleetTab,
          trains: allTrains,
          roadVehicles: allRoadVehicles,
          ships: allShips,
          stationGrid: c.stationGrid
        })
      : '';

  const trainSheetHtml =
    c.toolMode === 'inspect' && c.trainModalOpen
      ? c.orderPickMode && activeSelectedTrain
        ? renderOrderPickBarHtml(
            `🚂 #${activeSelectedTrain.id}`,
            activeSelectedTrain.orders.length
          )
        : renderTrainSheetHtml({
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
      ? c.roadOrderPickMode && activeSelectedRoadVehicle
        ? renderOrderPickBarHtml(
            `🚚 #${activeSelectedRoadVehicle.id}`,
            activeSelectedRoadVehicle.orders.length
          )
        : renderRoadVehicleSheetHtml({
            vehicles: allRoadVehicles,
            selectedVehicle: activeSelectedRoadVehicle,
            stations: c.stationGrid.getAllStations(),
            stops: c.roadStopGrid.getAllStops(),
            orderPickMode: c.roadOrderPickMode
          })
      : '';

  const shipSheetHtml =
    c.toolMode === 'inspect' && c.shipModalOpen && c.waterGrid
      ? c.shipOrderPickMode && activeSelectedShip
        ? renderOrderPickBarHtml(
            `🚢 #${activeSelectedShip.id}`,
            activeSelectedShip.orders.length
          )
        : renderShipSheetHtml({
            ships: allShips,
            selectedShip: activeSelectedShip,
            docks: c.waterGrid.getAllDocks(),
            buoys: c.waterGrid.getAllBuoys(),
            marineSites: session?.industrySystem.getMarineIndustries() ?? [],
            orderPickMode: c.shipOrderPickMode ?? false
          })
      : '';

  const financeSheetHtml =
    c.toolMode === 'inspect' && c.financeModalOpen
      ? renderFinanceSheetHtml(c.finance)
      : '';

  const notificationSheetHtml =
    c.toolMode === 'inspect' && c.notificationsModalOpen && session
      ? renderNotificationSheetHtml(session.notifications.getAll())
      : '';

  let entitySheetHtml = '';
  if (c.toolMode === 'inspect') {
    if (c.selectedIndustry) {
      const ownerTownName =
        c.selectedIndustry.ownerTownId !== null
          ? c.townSystem.getTownById(c.selectedIndustry.ownerTownId)?.name
          : undefined;
      entitySheetHtml = renderIndustrySheetHtml(c.selectedIndustry, ownerTownName);
    } else if (c.selectedStation) {
      entitySheetHtml = renderStationSheetHtml(
        c.selectedStation,
        c.stationCargo.getPool(c.selectedStation.id),
        c.stationCargo.isMultimodal(c.selectedStation.id)
      );
    } else if (c.selectedRoadStop) {
      entitySheetHtml = renderRoadStopSheetHtml(
        c.selectedRoadStop,
        c.stationCargo.getPool(-c.selectedRoadStop.id),
        c.stationCargo.isMultimodal(-c.selectedRoadStop.id)
      );
    } else if (c.selectedDock) {
      const refId = WATER_DOCK_REF_OFFSET + c.selectedDock.id;
      entitySheetHtml = renderDockSheetHtml(
        c.selectedDock,
        c.stationCargo.getPool(refId),
        c.stationCargo.isMultimodal(refId)
      );
    } else if (c.selectedTown) {
      entitySheetHtml = renderTownSheetHtml(
        c.selectedTown,
        c.townSystem.getStructuresForTown(c.selectedTown.id),
        c.currentYear,
        null,
        session?.townTreasury.getTownFiscalSummary(c.selectedTown.id)
      );
    } else if (c.selectedDeposit) {
      entitySheetHtml = renderDepositSheetHtml(c.selectedDeposit, c.currentYear);
    } else if (c.selectedSubstation && c.powerGrid) {
      entitySheetHtml = renderSubstationSheetHtml(c.selectedSubstation, c.powerGrid);
    }
  }

  const fleetActive =
    c.fleetModalOpen || c.trainModalOpen || c.roadVehicleModalOpen || c.shipModalOpen;

  return `
    <div class="hud-top">
      <div class="hud-row">
        <div class="hud-pill grow">
          <button id="btn-finance" class="hud-cash-btn ${c.financeModalOpen ? 'active' : ''}">💰 ${formatCurrency(cash)}</button>
          <span class="hud-date">${formatGameDate(c.currentYear, c.currentMonth)}</span>
          <button id="btn-speed" class="hud-btn hud-speed-btn">${speedLabel}</button>
        </div>
        <button id="btn-notifications" class="hud-btn notif-btn ${c.notificationsModalOpen ? 'active' : ''}">🔔${unreadBadgeHtml}</button>
        <button id="btn-fleet" class="hud-btn ${fleetActive ? 'active' : ''}">🚦 ${totalFleetCount}</button>
        <button id="btn-lang" class="hud-btn">${getLocaleLabel(locale)}</button>
      </div>
      <div class="hud-subrow">
        <button id="btn-labels" class="hud-mini-toggle ${(session?.labelsVisible ?? true) ? 'active' : ''}">🏷️ ${t('hud.labels')}</button>
        <div class="version-badge">v${__APP_VERSION__}</div>
      </div>
      <div class="toast-stack">
        <div id="crash-toast" class="crash-toast ${c.crashToastText ? '' : 'hidden'}">
          ${c.crashToastText ?? ''}
        </div>
        <div id="revenue-toast" class="revenue-toast ${c.revenueToastText ? '' : 'hidden'}">
          ${c.revenueToastText ?? ''}
        </div>
      </div>
    </div>

    <div class="bottom-stack">
      ${depotSheetHtml}
      ${roadDepotSheetHtml}
      ${shipDepotSheetHtml}
      ${fleetSheetHtml}
      ${trainSheetHtml}
      ${roadVehicleSheetHtml}
      ${shipSheetHtml}
      ${financeSheetHtml}
      ${notificationSheetHtml}
      ${entitySheetHtml}
      ${buildHudToolbarsHtml(c, badgeState)}
    </div>
  `;
}