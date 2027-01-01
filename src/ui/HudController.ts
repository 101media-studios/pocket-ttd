import { clearPendingAll } from '../app/BuildController';
import {
  DEPOT_DIRS,
  SPEEDS,
  type GameSession
} from '../app/GameSession';
import type { RoadVehicle } from '../core/vehicles/RoadVehicleSystem';
import type { Train } from '../core/vehicles/TrainSystem';
import { formatRoadVehicleLiveStatus } from './FleetModal';
import { wireHudToolbarButtons } from './HudToolbarWiring';
import { buildHudHtml, type ToolMode } from './HudView';
import {
  wireDepotModal,
  wireEntityAndFinanceModals,
  wireFleetModal,
  wireNotificationModal,
  wireRoadDepotModal,
  wireRoadVehicleModal,
  wireTrainModal
} from './ModalWiring';
import {
  formatTrainLiveStatus,
  formatTrainLiveUpkeep,
  isTrainDeadlocked
} from './TrainModal';

export class HudController {
  private readonly s: GameSession;
  private readonly uiRoot: HTMLElement;
  private uiStatusTimer = 0;

  constructor(session: GameSession, uiRoot: HTMLElement) {
    this.s = session;
    this.uiRoot = uiRoot;
  }

  public readonly openFleetModal = (): void => {
    clearPendingAll(this.s);
    this.s.fleetModalOpen = true;
    this.render();
  };

  public readonly openTrainModal = (trainId?: number): void => {
    const s = this.s;
    s.selectedDepot = null;
    s.selectedDepotTrainId = null;
    s.selectedRoadDepot = null;
    s.selectedIndustry = null;
    s.selectedStation = null;
    s.selectedRoadStop = null;
    s.selectedTown = null;
    s.selectedDeposit = null;
    s.selectedSubstation = null;
    s.financeModalOpen = false;
    s.notificationsModalOpen = false;
    s.fleetModalOpen = false;
    s.roadVehicleModalOpen = false;
    s.roadOrderPickMode = false;
    s.lastStationWaiting = -1;
    s.trainModalOpen = true;
    s.orderPickMode = false;
    s.trainNotice = null;

    const all = s.trainSystem.getAllTrains();
    if (trainId !== undefined && s.trainSystem.getTrainById(trainId)) {
      s.selectedTrainId = trainId;
    } else if (s.selectedTrainId === null || !s.trainSystem.getTrainById(s.selectedTrainId)) {
      s.selectedTrainId = all[0]?.id ?? null;
    }
    this.render();
  };

  public readonly openRoadVehicleModal = (vehicleId?: number): void => {
    const s = this.s;
    s.selectedDepot = null;
    s.selectedDepotTrainId = null;
    s.selectedRoadDepot = null;
    s.selectedIndustry = null;
    s.selectedStation = null;
    s.selectedRoadStop = null;
    s.selectedTown = null;
    s.selectedDeposit = null;
    s.selectedSubstation = null;
    s.financeModalOpen = false;
    s.notificationsModalOpen = false;
    s.fleetModalOpen = false;
    s.trainModalOpen = false;
    s.orderPickMode = false;
    s.lastStationWaiting = -1;
    s.roadVehicleModalOpen = true;
    s.roadOrderPickMode = false;

    const all = s.roadVehicleSystem.getAllVehicles();
    if (vehicleId !== undefined && s.roadVehicleSystem.getVehicleById(vehicleId)) {
      s.selectedRoadVehicleId = vehicleId;
    } else if (
      s.selectedRoadVehicleId === null ||
      !s.roadVehicleSystem.getVehicleById(s.selectedRoadVehicleId)
    ) {
      s.selectedRoadVehicleId = all[0]?.id ?? null;
    }
    this.render();
  };

  public setTool(next: ToolMode): void {
    const s = this.s;
    s.toolMode = s.toolMode === next ? 'inspect' : next;
    if (
      s.toolMode !== 'rail' &&
      s.toolMode !== 'station' &&
      s.toolMode !== 'depot' &&
      s.toolMode !== 'signal' &&
      s.toolMode !== 'tunnel'
    ) {
      s.railMenuOpen = false;
    }
    if (
      s.toolMode !== 'road' &&
      s.toolMode !== 'road_depot' &&
      s.toolMode !== 'road_stop' &&
      s.toolMode !== 'road_tunnel' &&
      s.toolMode !== 'crossing_light'
    ) {
      s.roadMenuOpen = false;
    }
    if (
      s.toolMode !== 'dock' &&
      s.toolMode !== 'ship_depot' &&
      s.toolMode !== 'buoy'
    ) {
      s.waterMenuOpen = false;
    }
    if (s.toolMode !== 'power_line' && s.toolMode !== 'substation') {
      s.powerMenuOpen = false;
    }
    if (s.toolMode !== 'town_build') {
      s.townMenuOpen = false;
    }
    clearPendingAll(s);
    this.render();
  }

  public readonly render = (): void => {
    const s = this.s;
    const allTrains = s.trainSystem.getAllTrains();
    const allRoadVehicles = s.roadVehicleSystem.getAllVehicles();
    s.lastObservedTrainCount = allTrains.length;
    s.lastObservedRoadCount = allRoadVehicles.length;

    if (s.selectedTrainId !== null && !s.trainSystem.getTrainById(s.selectedTrainId)) {
      s.selectedTrainId = allTrains[0]?.id ?? null;
      if (s.selectedTrainId === null) s.orderPickMode = false;
    }

    if (
      s.selectedRoadVehicleId !== null &&
      !s.roadVehicleSystem.getVehicleById(s.selectedRoadVehicleId)
    ) {
      s.selectedRoadVehicleId = allRoadVehicles[0]?.id ?? null;
      if (s.selectedRoadVehicleId === null) s.roadOrderPickMode = false;
    }

    this.uiRoot.innerHTML = buildHudHtml({
      toolMode: s.toolMode,
      currentYear: s.currentYear,
      currentMonth: s.currentMonth,
      currentSize: s.currentSize,
      speed: SPEEDS[s.speedIndex],
      gridActive: s.terrainMesh.isGridVisible(),
      buildAxis: s.buildAxis,
      depotDir: DEPOT_DIRS[s.depotDirIndex],
      roadStopKind: s.roadStopKind,
      signalModeIndex: s.signalModeIndex,
      stationLength: s.stationLength,
      railMenuOpen: s.railMenuOpen,
      roadMenuOpen: s.roadMenuOpen,
      waterMenuOpen: s.waterMenuOpen,
      powerMenuOpen: s.powerMenuOpen,
      townMenuOpen: s.townMenuOpen,
      activeTownStructId: s.activeTownStructId,
      selectedTile: s.selectedTile,
      finance: s.finance,
      terrainGrid: s.terrainGrid,
      treeSystem: s.treeSystem,
      railGrid: s.railGrid,
      roadGrid: s.roadGrid,
      roadStopGrid: s.roadStopGrid,
      waterGrid: s.waterGrid,
      powerGrid: s.powerGrid,
      tunnelGrid: s.tunnelGrid,
      stationGrid: s.stationGrid,
      signalGrid: s.signalGrid,
      townSystem: s.townSystem,
      depositSystem: s.depositSystem,
      stationCargo: s.stationCargo,
      trainSystem: s.trainSystem,
      roadVehicleSystem: s.roadVehicleSystem,
      selectedDepot: s.selectedDepot,
      selectedDepotTrainId: s.selectedDepotTrainId,
      depotTab: s.depotTab,
      selectedRoadDepot: s.selectedRoadDepot,
      roadDepotTab: s.roadDepotTab,
      fleetModalOpen: s.fleetModalOpen,
      fleetTab: s.fleetTab,
      trainModalOpen: s.trainModalOpen,
      selectedTrainId: s.selectedTrainId,
      orderPickMode: s.orderPickMode,
      trainNotice: s.trainNotice,
      roadVehicleModalOpen: s.roadVehicleModalOpen,
      selectedRoadVehicleId: s.selectedRoadVehicleId,
      roadOrderPickMode: s.roadOrderPickMode,
      financeModalOpen: s.financeModalOpen,
      notificationsModalOpen: s.notificationsModalOpen,
      selectedIndustry: s.selectedIndustry,
      selectedStation: s.selectedStation,
      selectedRoadStop: s.selectedRoadStop,
      selectedTown: s.selectedTown,
      selectedDeposit: s.selectedDeposit,
      selectedSubstation: s.selectedSubstation,
      crashToastText: s.crashToastText,
      revenueToastText: s.revenueToastText,
      pendingCorner: s.pendingCorner,
      pendingTerraform: s.pendingTerraform,
      pendingTerraformCost: s.pendingTerraformCost,
      pendingTerraformBlockReason: s.pendingTerraformBlockReason,
      railStartTile: s.railStartTile,
      pendingRailPlan: s.pendingRailPlan,
      roadStartTile: s.roadStartTile,
      pendingRoadPlan: s.pendingRoadPlan,
      powerStartTile: s.powerStartTile,
      pendingPowerPlan: s.pendingPowerPlan,
      pendingBuildTile: s.pendingBuildTile,
      pendingStationPlan: s.pendingStationPlan,
      pendingDepotValid: s.pendingDepotValid,
      pendingRoadDepotValid: s.pendingRoadDepotValid,
      pendingRoadStopValid: s.pendingRoadStopValid,
      pendingSubstationValid: s.pendingSubstationValid,
      pendingDockPlan: s.pendingDockPlan,
      pendingShipDepotValid: s.pendingShipDepotValid,
      pendingBuoyValid: s.pendingBuoyValid,
      pendingSignalPlan: s.pendingSignalPlan,
      pendingTunnelPlan: s.pendingTunnelPlan,
      pendingCrossingLight: s.pendingCrossingLight,
      pendingTownStructPlan: s.pendingTownStructPlan,
      pendingAreaDemolish: s.pendingAreaDemolish,
      pendingWaterDemolish: s.pendingWaterDemolish,
      pendingDemolish: s.pendingDemolish,
      pendingSignalDemolish: s.pendingSignalDemolish,
      pendingTunnelDemolish: s.pendingTunnelDemolish,
      pendingRoadDepotDemolish: s.pendingRoadDepotDemolish,
      pendingRoadStopDemolish: s.pendingRoadStopDemolish,
      pendingCrossingLightDemolish: s.pendingCrossingLightDemolish,
      pendingRoadDemolish: s.pendingRoadDemolish,
      pendingSubstationDemolish: s.pendingSubstationDemolish,
      pendingPowerLineDemolish: s.pendingPowerLineDemolish
    });

    this.wireModals();
    this.wireToolbarButtons();
  };

  public updateLiveDom(
    dt: number,
    currentTrains: readonly Train[],
    currentRoadVehicles: readonly RoadVehicle[],
    signalAspectsChanged: boolean
  ): void {
    const s = this.s;

    if (
      signalAspectsChanged &&
      s.toolMode === 'inspect' &&
      s.selectedTile &&
      s.signalGrid.hasSignalAt(s.selectedTile.tx, s.selectedTile.ty)
    ) {
      this.render();
    }

    if ((s.selectedStation || s.selectedRoadStop) && s.toolMode === 'inspect') {
      const refId = s.selectedStation
        ? s.selectedStation.id
        : -(s.selectedRoadStop?.id ?? 0);
      const pool = s.stationCargo.getPool(refId);
      const waitingTotal = Object.values(pool.waiting).reduce(
        (sum, v) => sum + (v ?? 0),
        0
      );
      if (waitingTotal !== s.lastStationWaiting) {
        s.lastStationWaiting = waitingTotal;
        this.render();
      }
    }

    if (s.fleetModalOpen) {
      this.uiStatusTimer += dt;
      if (this.uiStatusTimer >= 0.35) {
        this.uiStatusTimer = 0;
        for (const tr of currentTrains) {
          const el = this.uiRoot.querySelector<HTMLElement>(
            `[data-fleet-status="${tr.id}"]`
          );
          if (el) el.textContent = formatTrainLiveStatus(tr, s.stationGrid);
        }
        for (const v of currentRoadVehicles) {
          const el = this.uiRoot.querySelector<HTMLElement>(
            `[data-fleet-road-status="${v.id}"]`
          );
          if (el) el.textContent = formatRoadVehicleLiveStatus(v);
        }
      }
    } else if (s.roadVehicleModalOpen && s.selectedRoadVehicleId !== null) {
      const v = s.roadVehicleSystem.getVehicleById(s.selectedRoadVehicleId);
      if (v) {
        if (
          v.currentOrderIndex !== s.lastObservedOrderIdx ||
          v.inDepot !== s.lastObservedInDepot ||
          v.cargoAmount !== s.lastObservedCargoTotal ||
          v.crashed !== s.lastObservedCrashed
        ) {
          s.lastObservedOrderIdx = v.currentOrderIndex;
          s.lastObservedInDepot = v.inDepot;
          s.lastObservedCargoTotal = v.cargoAmount;
          s.lastObservedCrashed = v.crashed;
          this.render();
        } else {
          this.uiStatusTimer += dt;
          if (this.uiStatusTimer >= 0.25) {
            this.uiStatusTimer = 0;
            const statusEl = document.getElementById('road-live-status');
            if (statusEl) statusEl.textContent = formatRoadVehicleLiveStatus(v);
          }
        }
      }
    } else if (s.trainModalOpen && s.selectedTrainId !== null) {
      const tr = s.trainSystem.getTrainById(s.selectedTrainId);
      if (tr) {
        const cargoTotal = tr.wagons.reduce((sum, w) => sum + w.cargoAmount, 0);
        const deadlocked = isTrainDeadlocked(tr);
        if (
          tr.currentOrderIndex !== s.lastObservedOrderIdx ||
          tr.inDepot !== s.lastObservedInDepot ||
          cargoTotal !== s.lastObservedCargoTotal ||
          tr.stalledOnHill !== s.lastObservedStalled ||
          tr.waitingAtSignal !== s.lastObservedWaitingSignal ||
          deadlocked !== s.lastObservedDeadlock ||
          tr.crashed !== s.lastObservedCrashed
        ) {
          s.lastObservedOrderIdx = tr.currentOrderIndex;
          s.lastObservedInDepot = tr.inDepot;
          s.lastObservedCargoTotal = cargoTotal;
          s.lastObservedStalled = tr.stalledOnHill;
          s.lastObservedWaitingSignal = tr.waitingAtSignal;
          s.lastObservedDeadlock = deadlocked;
          s.lastObservedCrashed = tr.crashed;
          this.render();
        } else {
          this.uiStatusTimer += dt;
          if (this.uiStatusTimer >= 0.25) {
            this.uiStatusTimer = 0;
            const statusEl = document.getElementById('train-live-status');
            if (statusEl) {
              statusEl.textContent = formatTrainLiveStatus(tr, s.stationGrid);
            }
            const upkeepEl = document.getElementById('train-live-upkeep');
            if (upkeepEl) {
              upkeepEl.textContent = formatTrainLiveUpkeep(tr);
            }
          }
        }
      }
    }
  }

  private wireModals(): void {
    const s = this.s;

    wireDepotModal({
      uiRoot: this.uiRoot,
      depot: s.selectedDepot,
      finance: s.finance,
      trainSystem: s.trainSystem,
      terrainGrid: s.terrainGrid,
      bridgeGrid: s.bridgeGrid,
      getSelectedDepotTrainId: () => s.selectedDepotTrainId,
      setSelectedDepotTrainId: (id) => {
        s.selectedDepotTrainId = id;
      },
      getSelectedTrainId: () => s.selectedTrainId,
      setSelectedTrainId: (id) => {
        s.selectedTrainId = id;
      },
      setDepotTab: (tab) => {
        s.depotTab = tab;
      },
      closeDepot: () => {
        s.selectedDepot = null;
        s.selectedDepotTrainId = null;
      },
      openTrainModal: this.openTrainModal,
      renderHud: this.render
    });

    wireRoadDepotModal({
      uiRoot: this.uiRoot,
      depot: s.selectedRoadDepot,
      finance: s.finance,
      roadVehicleSystem: s.roadVehicleSystem,
      terrainGrid: s.terrainGrid,
      bridgeGrid: s.bridgeGrid,
      setRoadDepotTab: (tab) => {
        s.roadDepotTab = tab;
      },
      closeRoadDepot: () => {
        s.selectedRoadDepot = null;
      },
      openRoadVehicleModal: this.openRoadVehicleModal,
      renderHud: this.render
    });

    wireNotificationModal(
      s.notificationsModalOpen,
      s.notifications,
      () => {
        s.notificationsModalOpen = false;
      },
      this.render
    );

    wireFleetModal(
      this.uiRoot,
      s.fleetModalOpen,
      () => {
        s.fleetModalOpen = false;
      },
      (tab) => {
        s.fleetTab = tab;
      },
      this.openTrainModal,
      this.openRoadVehicleModal,
      this.render
    );

    wireRoadVehicleModal({
      uiRoot: this.uiRoot,
      isOpen: s.roadVehicleModalOpen,
      selectedRoadVehicleId: s.selectedRoadVehicleId,
      roadVehicleSystem: s.roadVehicleSystem,
      roadDepotGrid: s.roadDepotGrid,
      backToFleet: () => {
        s.roadVehicleModalOpen = false;
        s.roadOrderPickMode = false;
        s.fleetModalOpen = true;
        s.fleetTab = 'road';
      },
      closeModal: () => {
        s.roadVehicleModalOpen = false;
        s.roadOrderPickMode = false;
      },
      openRoadDepotFromVehicle: (dep) => {
        s.roadVehicleModalOpen = false;
        s.roadOrderPickMode = false;
        s.selectedRoadDepot = dep;
      },
      toggleOrderPickMode: () => {
        s.roadOrderPickMode = !s.roadOrderPickMode;
      },
      renderHud: this.render
    });

    wireTrainModal({
      uiRoot: this.uiRoot,
      isOpen: s.trainModalOpen,
      selectedTrainId: s.selectedTrainId,
      trainSystem: s.trainSystem,
      stationGrid: s.stationGrid,
      terrainGrid: s.terrainGrid,
      railGrid: s.railGrid,
      bridgeGrid: s.bridgeGrid,
      signalGrid: s.signalGrid,
      tunnelGrid: s.tunnelGrid,
      backToFleet: () => {
        s.trainModalOpen = false;
        s.orderPickMode = false;
        s.trainNotice = null;
        s.fleetModalOpen = true;
      },
      closeTrainModal: () => {
        s.trainModalOpen = false;
        s.orderPickMode = false;
        s.trainNotice = null;
      },
      openDepotFromTrain: (dep) => {
        s.trainModalOpen = false;
        s.orderPickMode = false;
        s.selectedDepot = dep;
        s.selectedDepotTrainId = s.selectedTrainId;
        s.depotTab = 'wagons';
      },
      toggleOrderPickMode: () => {
        s.orderPickMode = !s.orderPickMode;
      },
      setTrainNotice: (msg) => {
        s.trainNotice = msg;
      },
      renderHud: this.render
    });

    wireEntityAndFinanceModals(
      this.uiRoot,
      s.financeModalOpen,
      s.finance,
      () => {
        s.selectedIndustry = null;
        s.selectedStation = null;
        s.selectedRoadStop = null;
        s.selectedTown = null;
        s.selectedDeposit = null;
        s.selectedSubstation = null;
        s.lastStationWaiting = -1;
      },
      (structId) => {
        s.activeTownStructId = structId;
        s.railMenuOpen = false;
        s.roadMenuOpen = false;
        s.waterMenuOpen = false;
        s.powerMenuOpen = false;
        s.townMenuOpen = true;
        s.toolMode = 'town_build';
        clearPendingAll(s);
      },
      () => {
        s.financeModalOpen = false;
      },
      this.render
    );
  }

  private wireToolbarButtons(): void {
    wireHudToolbarButtons(
      this.uiRoot,
      this.s,
      (tool) => this.setTool(tool),
      this.openFleetModal,
      this.render
    );
  }
}
