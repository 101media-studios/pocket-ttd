import {
  clearPendingAll,
  commitBuilding,
  commitDemolish,
  commitRail,
  commitRoad,
  commitTerraform,
  previewBuilding
} from '../app/BuildController';
import {
  DEPOT_DIRS,
  MAP_SIZES,
  SPEEDS,
  type GameSession
} from '../app/GameSession';
import { SIGNAL_MODES } from '../core/rail/SignalGrid';
import { MAX_STATION_LENGTH, MIN_STATION_LENGTH } from '../core/rail/StationGrid';
import type { RoadVehicle } from '../core/vehicles/RoadVehicleSystem';
import type { Train } from '../core/vehicles/TrainSystem';
import { getLocale, setLocale } from '../i18n';
import { formatRoadVehicleLiveStatus } from './FleetModal';
import { buildHudHtml, type ToolMode } from './HudView';
import {
  wireDepotModal,
  wireEntityAndFinanceModals,
  wireFleetModal,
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
    s.financeModalOpen = false;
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
    s.financeModalOpen = false;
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
      townMenuOpen: s.townMenuOpen,
      activeTownStructId: s.activeTownStructId,
      selectedTile: s.selectedTile,
      finance: s.finance,
      terrainGrid: s.terrainGrid,
      treeSystem: s.treeSystem,
      railGrid: s.railGrid,
      roadGrid: s.roadGrid,
      roadStopGrid: s.roadStopGrid,
      tunnelGrid: s.tunnelGrid,
      stationGrid: s.stationGrid,
      signalGrid: s.signalGrid,
      townSystem: s.townSystem,
      stationCargo: s.stationCargo,
      trainSystem: s.trainSystem,
      roadVehicleSystem: s.roadVehicleSystem,
      selectedDepot: s.selectedDepot,
      selectedDepotTrainId: s.selectedDepotTrainId,
      depotTab: s.depotTab,
      selectedRoadDepot: s.selectedRoadDepot,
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
      selectedIndustry: s.selectedIndustry,
      selectedStation: s.selectedStation,
      selectedRoadStop: s.selectedRoadStop,
      selectedTown: s.selectedTown,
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
      pendingBuildTile: s.pendingBuildTile,
      pendingStationPlan: s.pendingStationPlan,
      pendingDepotValid: s.pendingDepotValid,
      pendingRoadDepotValid: s.pendingRoadDepotValid,
      pendingRoadStopValid: s.pendingRoadStopValid,
      pendingSignalPlan: s.pendingSignalPlan,
      pendingTunnelPlan: s.pendingTunnelPlan,
      pendingCrossingLight: s.pendingCrossingLight,
      pendingTownStructPlan: s.pendingTownStructPlan,
      pendingDemolish: s.pendingDemolish,
      pendingSignalDemolish: s.pendingSignalDemolish,
      pendingTunnelDemolish: s.pendingTunnelDemolish,
      pendingRoadDepotDemolish: s.pendingRoadDepotDemolish,
      pendingRoadStopDemolish: s.pendingRoadStopDemolish,
      pendingCrossingLightDemolish: s.pendingCrossingLightDemolish,
      pendingRoadDemolish: s.pendingRoadDemolish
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
      closeRoadDepot: () => {
        s.selectedRoadDepot = null;
      },
      renderHud: this.render
    });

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
        s.lastStationWaiting = -1;
      },
      (structId) => {
        s.activeTownStructId = structId;
        s.railMenuOpen = false;
        s.roadMenuOpen = false;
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
    const s = this.s;

    document.getElementById('btn-finance')?.addEventListener('click', () => {
      if (s.financeModalOpen) {
        s.financeModalOpen = false;
        this.render();
      } else {
        s.toolMode = 'inspect';
        s.railMenuOpen = false;
        s.roadMenuOpen = false;
        s.townMenuOpen = false;
        clearPendingAll(s);
        s.financeModalOpen = true;
        this.render();
      }
    });

    document.getElementById('btn-speed')?.addEventListener('click', () => {
      s.speedIndex = (s.speedIndex + 1) % SPEEDS.length;
      this.render();
    });

    document.getElementById('btn-fleet')?.addEventListener('click', () => {
      if (s.fleetModalOpen) {
        s.fleetModalOpen = false;
        this.render();
      } else {
        s.toolMode = 'inspect';
        s.railMenuOpen = false;
        s.roadMenuOpen = false;
        s.townMenuOpen = false;
        this.openFleetModal();
      }
    });

    document.getElementById('btn-lang')?.addEventListener('click', () => {
      setLocale(getLocale() === 'en' ? 'fi' : 'en');
    });

    document.getElementById('btn-rail-menu')?.addEventListener('click', () => {
      s.railMenuOpen = !s.railMenuOpen;
      if (s.railMenuOpen) {
        s.roadMenuOpen = false;
        s.townMenuOpen = false;
      }
      if (
        !s.railMenuOpen &&
        (s.toolMode === 'rail' ||
          s.toolMode === 'tunnel' ||
          s.toolMode === 'station' ||
          s.toolMode === 'depot' ||
          s.toolMode === 'signal')
      ) {
        s.toolMode = 'inspect';
        clearPendingAll(s);
      }
      this.render();
    });

    document.getElementById('btn-road-menu')?.addEventListener('click', () => {
      s.roadMenuOpen = !s.roadMenuOpen;
      if (s.roadMenuOpen) {
        s.railMenuOpen = false;
        s.townMenuOpen = false;
      }
      if (
        !s.roadMenuOpen &&
        (s.toolMode === 'road' ||
          s.toolMode === 'road_depot' ||
          s.toolMode === 'road_stop' ||
          s.toolMode === 'road_tunnel' ||
          s.toolMode === 'crossing_light')
      ) {
        s.toolMode = 'inspect';
        clearPendingAll(s);
      }
      this.render();
    });

    document.getElementById('btn-town-menu')?.addEventListener('click', () => {
      s.townMenuOpen = !s.townMenuOpen;
      if (s.townMenuOpen) {
        s.railMenuOpen = false;
        s.roadMenuOpen = false;
        s.toolMode = 'town_build';
      } else if (s.toolMode === 'town_build') {
        s.toolMode = 'inspect';
      }
      clearPendingAll(s);
      this.render();
    });

    this.uiRoot.querySelectorAll<HTMLButtonElement>('[data-town-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.townTool ?? 'park';
        if (s.toolMode === 'town_build' && s.activeTownStructId === id) {
          s.toolMode = 'inspect';
          clearPendingAll(s);
        } else {
          s.activeTownStructId = id;
          s.toolMode = 'town_build';
          clearPendingAll(s);
        }
        this.render();
      });
    });

    document.getElementById('btn-rail')?.addEventListener('click', () => this.setTool('rail'));
    document.getElementById('btn-tunnel')?.addEventListener('click', () => this.setTool('tunnel'));
    document
      .getElementById('btn-station')
      ?.addEventListener('click', () => this.setTool('station'));
    document.getElementById('btn-depot')?.addEventListener('click', () => this.setTool('depot'));
    document.getElementById('btn-signal')?.addEventListener('click', () => this.setTool('signal'));
    document.getElementById('btn-road')?.addEventListener('click', () => this.setTool('road'));
    document
      .getElementById('btn-road-stop')
      ?.addEventListener('click', () => this.setTool('road_stop'));
    document
      .getElementById('btn-road-depot')
      ?.addEventListener('click', () => this.setTool('road_depot'));
    document
      .getElementById('btn-road-tunnel')
      ?.addEventListener('click', () => this.setTool('road_tunnel'));
    document
      .getElementById('btn-crossing-light')
      ?.addEventListener('click', () => this.setTool('crossing_light'));
    document
      .getElementById('btn-demolish')
      ?.addEventListener('click', () => this.setTool('demolish'));
    document.getElementById('btn-raise')?.addEventListener('click', () => this.setTool('raise'));
    document.getElementById('btn-lower')?.addEventListener('click', () => this.setTool('lower'));

    document.getElementById('btn-stop-kind')?.addEventListener('click', () => {
      s.roadStopKind = s.roadStopKind === 'bus_stop' ? 'freight_bay' : 'bus_stop';
      if (s.pendingBuildTile) {
        previewBuilding(s, s.pendingBuildTile.tx, s.pendingBuildTile.ty);
      }
      this.render();
    });

    document.getElementById('btn-axis')?.addEventListener('click', () => {
      if (
        s.toolMode === 'depot' ||
        s.toolMode === 'road_depot' ||
        s.toolMode === 'road_stop'
      ) {
        s.depotDirIndex = (s.depotDirIndex + 1) % DEPOT_DIRS.length;
      } else if (s.toolMode === 'signal') {
        s.signalModeIndex = (s.signalModeIndex + 1) % SIGNAL_MODES.length;
      } else {
        s.buildAxis = s.buildAxis === 'x' ? 'y' : 'x';
      }
      if (s.pendingBuildTile) {
        previewBuilding(s, s.pendingBuildTile.tx, s.pendingBuildTile.ty);
      }
      this.render();
    });

    document.getElementById('btn-len')?.addEventListener('click', () => {
      s.stationLength =
        s.stationLength >= MAX_STATION_LENGTH ? MIN_STATION_LENGTH : s.stationLength + 1;
      if (s.pendingBuildTile) {
        previewBuilding(s, s.pendingBuildTile.tx, s.pendingBuildTile.ty);
      }
      this.render();
    });

    document.getElementById('btn-build')?.addEventListener('click', () => {
      if (
        s.toolMode === 'station' ||
        s.toolMode === 'depot' ||
        s.toolMode === 'road_depot' ||
        s.toolMode === 'road_stop' ||
        s.toolMode === 'signal' ||
        s.toolMode === 'tunnel' ||
        s.toolMode === 'road_tunnel' ||
        s.toolMode === 'crossing_light' ||
        s.toolMode === 'town_build'
      ) {
        commitBuilding(s, this.render);
      } else if (s.toolMode === 'demolish') {
        commitDemolish(s, this.render);
      } else if (s.toolMode === 'rail') {
        commitRail(s, this.render);
      } else if (s.toolMode === 'road') {
        commitRoad(s, this.render);
      } else {
        commitTerraform(s, this.render);
      }
    });

    document.getElementById('btn-cancel')?.addEventListener('click', () => {
      clearPendingAll(s);
      this.render();
    });

    document.getElementById('btn-rotate')?.addEventListener('click', () => {
      s.isoCamera.rotate90();
    });

    document.getElementById('btn-grid')?.addEventListener('click', () => {
      s.terrainMesh.setGridVisible(!s.terrainMesh.isGridVisible());
      this.render();
    });

    document.getElementById('btn-size')?.addEventListener('click', () => {
      s.mapSizeIndex = (s.mapSizeIndex + 1) % MAP_SIZES.length;
      s.rebuildMap(s.mapSeed, () => clearPendingAll(s));
      this.render();
    });

    document.getElementById('btn-newmap')?.addEventListener('click', () => {
      s.rebuildMap(Math.floor(Math.random() * 999999), () => clearPendingAll(s));
      this.render();
    });
  }
}
