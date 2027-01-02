import { clearPendingAll } from '../app/BuildController';
import {
  DEPOT_DIRS,
  SPEEDS,
  type GameSession
} from '../app/GameSession';
import { WATER_DOCK_REF_OFFSET } from '../core/economy/TerminalRegistry';
import type { RoadVehicle } from '../core/vehicles/RoadVehicleSystem';
import { getShipCargoTotal, type Ship } from '../core/vehicles/ShipSystem';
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
  wireShipDepotModal,
  wireShipModal,
  wireTrainModal
} from './ModalWiring';
import { formatShipLiveStatus } from './ShipModal';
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

  private resetEntityAndVehicleModals(): void {
    const s = this.s;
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
    s.financeModalOpen = false;
    s.notificationsModalOpen = false;
    s.fleetModalOpen = false;
    s.trainModalOpen = false;
    s.orderPickMode = false;
    s.trainNotice = null;
    s.roadVehicleModalOpen = false;
    s.roadOrderPickMode = false;
    s.shipModalOpen = false;
    s.shipOrderPickMode = false;
    s.lastStationWaiting = -1;
  }

  public readonly openFleetModal = (): void => {
    clearPendingAll(this.s);
    this.s.fleetModalOpen = true;
    this.render();
  };

  public readonly openTrainModal = (trainId?: number): void => {
    const s = this.s;
    this.resetEntityAndVehicleModals();
    s.trainModalOpen = true;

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
    this.resetEntityAndVehicleModals();
    s.roadVehicleModalOpen = true;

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

  public readonly openShipModal = (shipId?: number): void => {
    const s = this.s;
    this.resetEntityAndVehicleModals();
    s.shipModalOpen = true;

    const all = s.shipSystem.getAllShips();
    if (shipId !== undefined && s.shipSystem.getShipById(shipId)) {
      s.selectedShipId = shipId;
    } else if (s.selectedShipId === null || !s.shipSystem.getShipById(s.selectedShipId)) {
      s.selectedShipId = all[0]?.id ?? null;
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
    const prevSheetBody = this.uiRoot.querySelector<HTMLElement>('.depot-body');
    const prevScrollTop = prevSheetBody ? prevSheetBody.scrollTop : 0;

    const allTrains = s.trainSystem.getAllTrains();
    const allRoadVehicles = s.roadVehicleSystem.getAllVehicles();
    const allShips = s.shipSystem.getAllShips();
    s.lastObservedTrainCount = allTrains.length;
    s.lastObservedRoadCount = allRoadVehicles.length;
    s.lastObservedShipCount = allShips.length;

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

    if (s.selectedShipId !== null && !s.shipSystem.getShipById(s.selectedShipId)) {
      s.selectedShipId = allShips[0]?.id ?? null;
      if (s.selectedShipId === null) s.shipOrderPickMode = false;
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
      shipSystem: s.shipSystem,
      selectedDepot: s.selectedDepot,
      selectedDepotTrainId: s.selectedDepotTrainId,
      depotTab: s.depotTab,
      selectedRoadDepot: s.selectedRoadDepot,
      roadDepotTab: s.roadDepotTab,
      selectedShipDepot: s.selectedShipDepot,
      shipDepotTab: s.shipDepotTab,
      fleetModalOpen: s.fleetModalOpen,
      fleetTab: s.fleetTab,
      trainModalOpen: s.trainModalOpen,
      selectedTrainId: s.selectedTrainId,
      orderPickMode: s.orderPickMode,
      trainNotice: s.trainNotice,
      roadVehicleModalOpen: s.roadVehicleModalOpen,
      selectedRoadVehicleId: s.selectedRoadVehicleId,
      roadOrderPickMode: s.roadOrderPickMode,
      shipModalOpen: s.shipModalOpen,
      selectedShipId: s.selectedShipId,
      shipOrderPickMode: s.shipOrderPickMode,
      financeModalOpen: s.financeModalOpen,
      notificationsModalOpen: s.notificationsModalOpen,
      selectedIndustry: s.selectedIndustry,
      selectedStation: s.selectedStation,
      selectedRoadStop: s.selectedRoadStop,
      selectedDock: s.selectedDock,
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

    if (prevScrollTop > 0) {
      const nextSheetBody = this.uiRoot.querySelector<HTMLElement>('.depot-body');
      if (nextSheetBody) nextSheetBody.scrollTop = prevScrollTop;
    }

    this.wireModals();
    this.wireToolbarButtons();
  };

  public updateLiveDom(
    dt: number,
    currentTrains: readonly Train[],
    currentRoadVehicles: readonly RoadVehicle[],
    currentShips: readonly Ship[],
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

    if (
      (s.selectedStation || s.selectedRoadStop || s.selectedDock) &&
      s.toolMode === 'inspect'
    ) {
      const refId = s.selectedStation
        ? s.selectedStation.id
        : s.selectedRoadStop
          ? -s.selectedRoadStop.id
          : WATER_DOCK_REF_OFFSET + (s.selectedDock?.id ?? 0);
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
        const marineSites = s.industrySystem.getMarineIndustries();
        for (const sh of currentShips) {
          const el = this.uiRoot.querySelector<HTMLElement>(
            `[data-fleet-ship-status="${sh.id}"]`
          );
          if (el) {
            el.textContent = formatShipLiveStatus(
              sh,
              s.waterGrid.getAllDocks(),
              s.waterGrid.getAllBuoys(),
              marineSites
            );
          }
        }
      }
    } else if (s.shipModalOpen && s.selectedShipId !== null) {
      const sh = s.shipSystem.getShipById(s.selectedShipId);
      if (sh) {
        const cargoTotal = getShipCargoTotal(sh);
        if (
          sh.currentOrderIndex !== s.lastObservedOrderIdx ||
          sh.inDepot !== s.lastObservedInDepot ||
          cargoTotal !== s.lastObservedCargoTotal ||
          sh.overloaded !== s.lastObservedStalled
        ) {
          s.lastObservedOrderIdx = sh.currentOrderIndex;
          s.lastObservedInDepot = sh.inDepot;
          s.lastObservedCargoTotal = cargoTotal;
          s.lastObservedStalled = sh.overloaded;
          this.render();
        } else {
          this.uiStatusTimer += dt;
          if (this.uiStatusTimer >= 0.25) {
            this.uiStatusTimer = 0;
            const statusEl = document.getElementById('ship-live-status');
            if (statusEl) {
              statusEl.textContent = formatShipLiveStatus(
                sh,
                s.waterGrid.getAllDocks(),
                s.waterGrid.getAllBuoys(),
                s.industrySystem.getMarineIndustries()
              );
            }
          }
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

    document.getElementById('btn-pick-orders-done')?.addEventListener('click', () => {
      s.orderPickMode = false;
      s.roadOrderPickMode = false;
      s.shipOrderPickMode = false;
      this.render();
    });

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

    wireShipDepotModal({
      uiRoot: this.uiRoot,
      depot: s.selectedShipDepot,
      finance: s.finance,
      shipSystem: s.shipSystem,
      terrainGrid: s.terrainGrid,
      setShipDepotTab: (tab) => {
        s.shipDepotTab = tab;
      },
      closeShipDepot: () => {
        s.selectedShipDepot = null;
      },
      openShipModal: this.openShipModal,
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
      this.openShipModal,
      this.render
    );

    wireShipModal({
      uiRoot: this.uiRoot,
      isOpen: s.shipModalOpen,
      selectedShipId: s.selectedShipId,
      shipSystem: s.shipSystem,
      waterGrid: s.waterGrid,
      terrainGrid: s.terrainGrid,
      backToFleet: () => {
        s.shipModalOpen = false;
        s.shipOrderPickMode = false;
        s.fleetModalOpen = true;
        s.fleetTab = 'ship';
      },
      closeModal: () => {
        s.shipModalOpen = false;
        s.shipOrderPickMode = false;
      },
      openShipDepotFromShip: (dep) => {
        s.shipModalOpen = false;
        s.shipOrderPickMode = false;
        s.selectedShipDepot = dep;
      },
      toggleOrderPickMode: () => {
        s.shipOrderPickMode = !s.shipOrderPickMode;
      },
      renderHud: this.render
    });

    wireRoadVehicleModal({
      uiRoot: this.uiRoot,
      isOpen: s.roadVehicleModalOpen,
      selectedRoadVehicleId: s.selectedRoadVehicleId,
      roadVehicleSystem: s.roadVehicleSystem,
      roadDepotGrid: s.roadDepotGrid,
      terrainGrid: s.terrainGrid,
      bridgeGrid: s.bridgeGrid,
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
        s.selectedDock = null;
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