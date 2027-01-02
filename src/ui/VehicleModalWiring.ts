import type { TransportCategory } from '../core/economy/FinanceSystem';
import type { RailGrid } from '../core/rail/RailGrid';
import type { SignalGrid } from '../core/rail/SignalGrid';
import type { Depot, StationGrid } from '../core/rail/StationGrid';
import type { RoadDepot, RoadDepotGrid } from '../core/road/RoadDepotGrid';
import type { RoadVehicleSystem } from '../core/vehicles/RoadVehicleSystem';
import type { ShipSystem } from '../core/vehicles/ShipSystem';
import type { TrainSystem } from '../core/vehicles/TrainSystem';
import type { ShipDepot, WaterStructureGrid } from '../core/water/WaterStructureGrid';
import type { BridgeGrid } from '../core/world/BridgeGrid';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import type { TunnelGrid } from '../core/world/TunnelGrid';
import { t } from '../i18n';

export function wireFleetModal(
  uiRoot: HTMLElement,
  isOpen: boolean,
  closeFleet: () => void,
  setTab: (tab: TransportCategory) => void,
  openTrainModal: (id: number) => void,
  openRoadVehicleModal: (id: number) => void,
  openShipModal: (id: number) => void,
  renderHud: () => void
): void {
  if (!isOpen) return;

  document.getElementById('btn-close-fleet')?.addEventListener('click', () => {
    closeFleet();
    renderHud();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-fleet-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.fleetTab as TransportCategory | undefined;
      if (tab) {
        setTab(tab);
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-fleet-train]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openTrainModal(Number(btn.dataset.openFleetTrain));
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-fleet-road]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openRoadVehicleModal(Number(btn.dataset.openFleetRoad));
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-fleet-ship]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openShipModal(Number(btn.dataset.openFleetShip));
    });
  });
}

export interface ShipModalWiringDeps {
  uiRoot: HTMLElement;
  isOpen: boolean;
  selectedShipId: number | null;
  shipSystem: ShipSystem;
  waterGrid: WaterStructureGrid;
  terrainGrid: TerrainGrid;
  backToFleet: () => void;
  closeModal: () => void;
  openShipDepotFromShip: (depot: ShipDepot) => void;
  toggleOrderPickMode: () => void;
  renderHud: () => void;
}

export function wireShipModal(d: ShipModalWiringDeps): void {
  if (!d.isOpen) return;

  document.getElementById('btn-back-fleet-ship')?.addEventListener('click', () => {
    d.backToFleet();
    d.renderHud();
  });

  document.getElementById('btn-close-ship')?.addEventListener('click', () => {
    d.closeModal();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-ship-launch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.shipLaunch);
      const sh = d.shipSystem.getShipById(id);
      const dep = sh ? d.waterGrid.getShipDepotById(sh.homeDepotId) : undefined;
      if (sh && dep && d.shipSystem.launchFromDepot(id, dep, d.terrainGrid)) {
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-ship-depot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dep = d.waterGrid.getShipDepotById(Number(btn.dataset.openShipDepot));
      if (dep) {
        d.openShipDepotFromShip(dep);
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-ship-toggle-stop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.shipSystem.toggleStopped(Number(btn.dataset.shipToggleStop));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-ship-skip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.shipSystem.skipToNextOrder(Number(btn.dataset.shipSkip));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-ship-depot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.shipSystem.sendToDepot(Number(btn.dataset.shipDepot));
      d.renderHud();
    });
  });

  document.getElementById('btn-ship-order-pick')?.addEventListener('click', () => {
    d.toggleOrderPickMode();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-add-ship-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedShipId === null) return;
      d.shipSystem.addOrder(d.selectedShipId, Number(btn.dataset.addShipOrder));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-cycle-ship-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedShipId === null) return;
      d.shipSystem.cycleOrderAction(
        d.selectedShipId,
        Number(btn.dataset.cycleShipOrder)
      );
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-del-ship-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedShipId === null) return;
      d.shipSystem.removeOrder(d.selectedShipId, Number(btn.dataset.delShipOrder));
      d.renderHud();
    });
  });
}

export interface RoadVehicleModalWiringDeps {
  uiRoot: HTMLElement;
  isOpen: boolean;
  selectedRoadVehicleId: number | null;
  roadVehicleSystem: RoadVehicleSystem;
  roadDepotGrid: RoadDepotGrid;
  terrainGrid: TerrainGrid;
  bridgeGrid: BridgeGrid;
  backToFleet: () => void;
  closeModal: () => void;
  openRoadDepotFromVehicle: (depot: RoadDepot) => void;
  toggleOrderPickMode: () => void;
  renderHud: () => void;
}

export function wireRoadVehicleModal(d: RoadVehicleModalWiringDeps): void {
  if (!d.isOpen) return;

  document.getElementById('btn-back-fleet-road')?.addEventListener('click', () => {
    d.backToFleet();
    d.renderHud();
  });

  document.getElementById('btn-close-road-vehicle')?.addEventListener('click', () => {
    d.closeModal();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-road-launch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.roadLaunch);
      const v = d.roadVehicleSystem.getVehicleById(id);
      const dep = v ? d.roadDepotGrid.getDepotById(v.homeDepotId) : undefined;
      if (
        v &&
        dep &&
        d.roadVehicleSystem.launchFromDepot(id, dep, d.terrainGrid, d.bridgeGrid)
      ) {
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-road-depot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dep = d.roadDepotGrid.getDepotById(Number(btn.dataset.openRoadDepot));
      if (dep) {
        d.openRoadDepotFromVehicle(dep);
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-road-toggle-stop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.roadVehicleSystem.toggleStopped(Number(btn.dataset.roadToggleStop));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-road-reverse]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.roadVehicleSystem.reverseManual(Number(btn.dataset.roadReverse));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-road-depot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.roadVehicleSystem.sendToDepot(Number(btn.dataset.roadDepot));
      d.renderHud();
    });
  });

  document.getElementById('btn-road-order-pick')?.addEventListener('click', () => {
    d.toggleOrderPickMode();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-add-road-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedRoadVehicleId === null) return;
      d.roadVehicleSystem.addOrder(
        d.selectedRoadVehicleId,
        Number(btn.dataset.addRoadOrder)
      );
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-cycle-road-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedRoadVehicleId === null) return;
      d.roadVehicleSystem.cycleOrderAction(
        d.selectedRoadVehicleId,
        Number(btn.dataset.cycleRoadOrder)
      );
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-del-road-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedRoadVehicleId === null) return;
      d.roadVehicleSystem.removeOrder(
        d.selectedRoadVehicleId,
        Number(btn.dataset.delRoadOrder)
      );
      d.renderHud();
    });
  });
}

export interface TrainModalWiringDeps {
  uiRoot: HTMLElement;
  isOpen: boolean;
  selectedTrainId: number | null;
  trainSystem: TrainSystem;
  stationGrid: StationGrid;
  terrainGrid: TerrainGrid;
  railGrid: RailGrid;
  bridgeGrid: BridgeGrid;
  signalGrid: SignalGrid;
  tunnelGrid: TunnelGrid;
  backToFleet: () => void;
  closeTrainModal: () => void;
  openDepotFromTrain: (depot: Depot) => void;
  toggleOrderPickMode: () => void;
  setTrainNotice: (msg: string | null) => void;
  renderHud: () => void;
}

export function wireTrainModal(d: TrainModalWiringDeps): void {
  if (!d.isOpen) return;

  document.getElementById('btn-back-fleet')?.addEventListener('click', () => {
    d.backToFleet();
    d.renderHud();
  });

  document.getElementById('btn-close-train')?.addEventListener('click', () => {
    d.closeTrainModal();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-train-launch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.trainLaunch);
      const tr = d.trainSystem.getTrainById(id);
      const dep = tr ? d.stationGrid.getDepotById(tr.homeDepotId) : undefined;
      if (
        tr &&
        dep &&
        d.trainSystem.launchFromDepot(id, dep, d.terrainGrid, d.bridgeGrid)
      ) {
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-train-depot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dep = d.stationGrid.getDepotById(Number(btn.dataset.openTrainDepot));
      if (dep) {
        d.openDepotFromTrain(dep);
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-train-toggle-stop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.trainSystem.toggleTrainStopped(Number(btn.dataset.trainToggleStop));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-train-reverse]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.trainSystem.reverseTrainManual(
        Number(btn.dataset.trainReverse),
        d.terrainGrid,
        d.bridgeGrid,
        d.tunnelGrid
      );
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-train-depot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = d.trainSystem.sendTrainToDepot(
        Number(btn.dataset.trainDepot),
        d.terrainGrid,
        d.railGrid,
        d.bridgeGrid,
        d.stationGrid,
        d.signalGrid,
        d.tunnelGrid
      );
      d.setTrainNotice(res === 'unreachable' ? t('orders.noDepotFound') : null);
      d.renderHud();
    });
  });

  document.getElementById('btn-order-pick-map')?.addEventListener('click', () => {
    d.toggleOrderPickMode();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-add-order-station]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedTrainId === null) return;
      d.trainSystem.addOrder(d.selectedTrainId, Number(btn.dataset.addOrderStation));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-cycle-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedTrainId === null) return;
      d.trainSystem.cycleOrderAction(d.selectedTrainId, Number(btn.dataset.cycleOrder));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-del-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (d.selectedTrainId === null) return;
      d.trainSystem.removeOrder(d.selectedTrainId, Number(btn.dataset.delOrder));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-skip-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      d.trainSystem.skipToNextOrder(Number(btn.dataset.skipOrder));
      d.renderHud();
    });
  });
}