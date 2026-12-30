import { getSellRefund, getVehicleCost } from '../data/economy';
import { getVehicleDef } from '../data/vehicles';
import type { FinanceSystem, TransportCategory } from '../core/economy/FinanceSystem';
import type { RailGrid } from '../core/rail/RailGrid';
import type { SignalGrid } from '../core/rail/SignalGrid';
import type { Depot, StationGrid } from '../core/rail/StationGrid';
import type { RoadDepot, RoadDepotGrid } from '../core/road/RoadDepotGrid';
import type { RoadVehicleSystem } from '../core/vehicles/RoadVehicleSystem';
import type { TrainSystem } from '../core/vehicles/TrainSystem';
import type { BridgeGrid } from '../core/world/BridgeGrid';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import type { TunnelGrid } from '../core/world/TunnelGrid';
import { t } from '../i18n';
import type { DepotCatalogTab } from './DepotModal';

export interface DepotWiringDeps {
  uiRoot: HTMLElement;
  depot: Depot | null;
  finance: FinanceSystem;
  trainSystem: TrainSystem;
  terrainGrid: TerrainGrid;
  bridgeGrid: BridgeGrid;
  getSelectedDepotTrainId: () => number | null;
  setSelectedDepotTrainId: (id: number | null) => void;
  getSelectedTrainId: () => number | null;
  setSelectedTrainId: (id: number | null) => void;
  setDepotTab: (tab: DepotCatalogTab) => void;
  closeDepot: () => void;
  openTrainModal: (trainId: number) => void;
  renderHud: () => void;
}

export function wireDepotModal(d: DepotWiringDeps): void {
  if (!d.depot) return;
  const depot = d.depot;

  document.getElementById('btn-close-depot')?.addEventListener('click', () => {
    d.closeDepot();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLElement>('[data-depot-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      d.setDepotTab(el.dataset.depotTab === 'wagons' ? 'wagons' : 'engines');
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLElement>('[data-select-train]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('button')) return;
      d.setSelectedDepotTrainId(Number(el.dataset.selectTrain));
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-buy-engine]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const locoId = btn.dataset.buyEngine ?? '';
      const def = getVehicleDef(locoId);
      const cost = getVehicleCost(locoId);
      if (!def || !d.finance.canAfford(cost)) return;
      const train = d.trainSystem.createLocomotiveInDepot(depot, locoId);
      if (train) {
        d.finance.recordVehiclePurchase(cost);
        d.setSelectedDepotTrainId(train.id);
        d.setDepotTab('wagons');
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-buy-wagon]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wagonId = btn.dataset.buyWagon ?? '';
      const def = getVehicleDef(wagonId);
      const cost = getVehicleCost(wagonId);
      if (!def || !d.finance.canAfford(cost)) return;
      const parked = d.trainSystem.getTrainsInDepot(depot.id);
      const selId = d.getSelectedDepotTrainId();
      const target = parked.find((tr) => tr.id === selId) ?? parked[0] ?? null;
      if (!target) return;
      if (d.trainSystem.attachWagon(target.id, wagonId)) {
        d.finance.recordVehiclePurchase(cost);
        d.setSelectedDepotTrainId(target.id);
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-sell-wagon]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const [trainStr, uidStr] = (btn.dataset.sellWagon ?? '').split(':');
      const removed = d.trainSystem.removeWagon(Number(trainStr), Number(uidStr));
      if (removed) {
        d.finance.recordVehicleSale(getSellRefund(getVehicleCost(removed.defId)));
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-sell-train]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const removed = d.trainSystem.sellTrainInDepot(Number(btn.dataset.sellTrain));
      if (removed) {
        let refund = getSellRefund(getVehicleCost(removed.locoId));
        for (const w of removed.wagons) {
          refund += getSellRefund(getVehicleCost(w.defId));
        }
        d.finance.recordVehicleSale(refund);
        if (d.getSelectedDepotTrainId() === removed.id) d.setSelectedDepotTrainId(null);
        if (d.getSelectedTrainId() === removed.id) d.setSelectedTrainId(null);
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-launch-train]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const id = Number(btn.dataset.launchTrain);
      if (d.trainSystem.launchFromDepot(id, depot, d.terrainGrid, d.bridgeGrid)) {
        if (d.getSelectedDepotTrainId() === id) d.setSelectedDepotTrainId(null);
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-orders]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      d.openTrainModal(Number(btn.dataset.openOrders));
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-recall-train]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.recallTrain);
      if (d.trainSystem.recallToDepot(id, depot)) {
        d.setSelectedDepotTrainId(id);
        d.renderHud();
      }
    });
  });
}

export interface RoadDepotWiringDeps {
  uiRoot: HTMLElement;
  depot: RoadDepot | null;
  finance: FinanceSystem;
  roadVehicleSystem: RoadVehicleSystem;
  terrainGrid: TerrainGrid;
  bridgeGrid: BridgeGrid;
  closeRoadDepot: () => void;
  renderHud: () => void;
}

export function wireRoadDepotModal(d: RoadDepotWiringDeps): void {
  if (!d.depot) return;
  const depot = d.depot;

  document.getElementById('btn-close-road-depot')?.addEventListener('click', () => {
    d.closeRoadDepot();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-buy-road]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const specId = btn.dataset.buyRoad ?? '';
      const cost = getVehicleCost(specId);
      if (!d.finance.canAfford(cost)) return;
      if (d.roadVehicleSystem.buyVehicleInDepot(depot, specId)) {
        d.finance.recordVehiclePurchase(cost);
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-launch-road]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.launchRoad);
      if (d.roadVehicleSystem.launchFromDepot(id, depot, d.terrainGrid, d.bridgeGrid)) {
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-recall-road]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.recallRoad);
      if (d.roadVehicleSystem.recallToDepot(id, depot)) {
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-sell-road]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const removed = d.roadVehicleSystem.sellVehicleInDepot(Number(btn.dataset.sellRoad));
      if (removed) {
        d.finance.recordVehicleSale(getSellRefund(getVehicleCost(removed.specId)));
        d.renderHud();
      }
    });
  });
}

export function wireFleetModal(
  uiRoot: HTMLElement,
  isOpen: boolean,
  closeFleet: () => void,
  setTab: (tab: TransportCategory) => void,
  openTrainModal: (id: number) => void,
  openRoadVehicleModal: (id: number) => void,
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
}

export interface RoadVehicleModalWiringDeps {
  uiRoot: HTMLElement;
  isOpen: boolean;
  selectedRoadVehicleId: number | null;
  roadVehicleSystem: RoadVehicleSystem;
  roadDepotGrid: RoadDepotGrid;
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

export function wireEntityAndFinanceModals(
  uiRoot: HTMLElement,
  financeModalOpen: boolean,
  finance: FinanceSystem,
  closeEntity: () => void,
  pickTownStruct: (structId: string) => void,
  closeFinance: () => void,
  renderHud: () => void
): void {
  document.getElementById('btn-close-entity')?.addEventListener('click', () => {
    closeEntity();
    renderHud();
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-pick-town-struct]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pickTownStruct(btn.dataset.pickTownStruct ?? 'park');
      renderHud();
    });
  });

  if (!financeModalOpen) return;

  document.getElementById('btn-close-finance')?.addEventListener('click', () => {
    closeFinance();
    renderHud();
  });

  document.getElementById('btn-loan-borrow')?.addEventListener('click', () => {
    if (finance.borrow() > 0) renderHud();
  });

  document.getElementById('btn-loan-repay')?.addEventListener('click', () => {
    if (finance.repay() > 0) renderHud();
  });
}
