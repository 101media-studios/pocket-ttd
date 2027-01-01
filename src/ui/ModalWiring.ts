import { getActiveGameSession } from '../app/GameSession';
import type { NotificationLog } from '../app/NotificationLog';
import { getSellRefund, getVehicleCost } from '../data/economy';
import { getVehicleDef } from '../data/vehicles';
import type { FinanceSystem } from '../core/economy/FinanceSystem';
import type { Depot } from '../core/rail/StationGrid';
import type { RoadDepot } from '../core/road/RoadDepotGrid';
import type { RoadVehicleSystem } from '../core/vehicles/RoadVehicleSystem';
import type { ShipSystem } from '../core/vehicles/ShipSystem';
import type { TrainSystem } from '../core/vehicles/TrainSystem';
import type { ShipDepot } from '../core/water/WaterStructureGrid';
import type { BridgeGrid } from '../core/world/BridgeGrid';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import type { DepotCatalogTab } from './DepotModal';
import type { RoadDepotCatalogTab } from './RoadDepotModal';
import type { ShipDepotCatalogTab } from './ShipDepotModal';

export {
  wireFleetModal,
  wireRoadVehicleModal,
  wireShipModal,
  wireTrainModal,
  type RoadVehicleModalWiringDeps,
  type ShipModalWiringDeps,
  type TrainModalWiringDeps
} from './VehicleModalWiring';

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
  setRoadDepotTab: (tab: RoadDepotCatalogTab) => void;
  closeRoadDepot: () => void;
  openRoadVehicleModal: (vehicleId: number) => void;
  renderHud: () => void;
}

export function wireRoadDepotModal(d: RoadDepotWiringDeps): void {
  if (!d.depot) return;
  const depot = d.depot;

  document.getElementById('btn-close-road-depot')?.addEventListener('click', () => {
    d.closeRoadDepot();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLElement>('[data-road-depot-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      const raw = el.dataset.roadDepotTab;
      const next: RoadDepotCatalogTab =
        raw === 'bus' ? 'bus' : raw === 'truck' ? 'truck' : 'all';
      d.setRoadDepotTab(next);
      d.renderHud();
    });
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
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const id = Number(btn.dataset.launchRoad);
      if (d.roadVehicleSystem.launchFromDepot(id, depot, d.terrainGrid, d.bridgeGrid)) {
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-road-orders]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      d.openRoadVehicleModal(Number(btn.dataset.openRoadOrders));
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
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const removed = d.roadVehicleSystem.sellVehicleInDepot(Number(btn.dataset.sellRoad));
      if (removed) {
        d.finance.recordVehicleSale(getSellRefund(getVehicleCost(removed.specId)));
        d.renderHud();
      }
    });
  });
}

export interface ShipDepotWiringDeps {
  uiRoot: HTMLElement;
  depot: ShipDepot | null;
  finance: FinanceSystem;
  shipSystem: ShipSystem;
  terrainGrid: TerrainGrid;
  setShipDepotTab: (tab: ShipDepotCatalogTab) => void;
  closeShipDepot: () => void;
  openShipModal: (shipId: number) => void;
  renderHud: () => void;
}

export function wireShipDepotModal(d: ShipDepotWiringDeps): void {
  if (!d.depot) return;
  const depot = d.depot;

  document.getElementById('btn-close-ship-depot')?.addEventListener('click', () => {
    d.closeShipDepot();
    d.renderHud();
  });

  d.uiRoot.querySelectorAll<HTMLElement>('[data-ship-depot-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      const raw = el.dataset.shipDepotTab;
      const next: ShipDepotCatalogTab =
        raw === 'ferry' || raw === 'cargo' || raw === 'fishing' || raw === 'tanker'
          ? raw
          : 'all';
      d.setShipDepotTab(next);
      d.renderHud();
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-buy-ship]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const specId = btn.dataset.buyShip ?? '';
      const cost = getVehicleCost(specId);
      if (!d.finance.canAfford(cost)) return;
      if (d.shipSystem.buyShipInDepot(depot, specId)) {
        d.finance.recordVehiclePurchase(cost);
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-launch-ship]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const id = Number(btn.dataset.launchShip);
      if (d.shipSystem.launchFromDepot(id, depot, d.terrainGrid)) {
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-open-ship-orders]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      d.openShipModal(Number(btn.dataset.openShipOrders));
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-recall-ship]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.recallShip);
      if (d.shipSystem.recallToDepot(id, depot)) {
        d.renderHud();
      }
    });
  });

  d.uiRoot.querySelectorAll<HTMLButtonElement>('[data-sell-ship]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const removed = d.shipSystem.sellShipInDepot(Number(btn.dataset.sellShip));
      if (removed) {
        d.finance.recordVehicleSale(getSellRefund(getVehicleCost(removed.specId)));
        d.renderHud();
      }
    });
  });
}

export function wireNotificationModal(
  isOpen: boolean,
  log: NotificationLog,
  closeModal: () => void,
  renderHud: () => void
): void {
  if (!isOpen) return;

  document.getElementById('btn-close-notifications')?.addEventListener('click', () => {
    closeModal();
    renderHud();
  });

  document.getElementById('btn-notif-read')?.addEventListener('click', () => {
    log.markAllRead();
    renderHud();
  });

  document.getElementById('btn-notif-clear')?.addEventListener('click', () => {
    log.clear();
    renderHud();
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

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-donate-town]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const session = getActiveGameSession();
      if (!session) return;
      const [townStr, amtStr] = (btn.dataset.donateTown ?? '').split(':');
      if (session.donateToTown(Number(townStr), Number(amtStr))) {
        renderHud();
      }
    });
  });

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-subsidize-industry]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const session = getActiveGameSession();
      if (!session) return;
      const indId = Number(btn.dataset.subsidizeIndustry);
      if (session.subsidizeFactory(indId)) {
        renderHud();
      }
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
