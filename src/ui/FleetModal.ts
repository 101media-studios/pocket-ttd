import { CARGOS } from '../data/cargos';
import { getShipSpec, getVehicleDef } from '../data/vehicles';
import {
  TRANSPORT_CATEGORIES,
  type TransportCategory
} from '../core/economy/FinanceSystem';
import type { StationGrid } from '../core/rail/StationGrid';
import {
  getRoadVehicleSpec,
  type RoadVehicle
} from '../core/vehicles/RoadVehicleSystem';
import {
  getShipCargoTotal,
  getShipTotalCapacity,
  type Ship
} from '../core/vehicles/ShipSystem';
import type { Train } from '../core/vehicles/TrainSystem';
import { formatCurrency, t } from '../i18n';
import { formatShipLiveStatus } from './ShipModal';
import { formatTrainLiveStatus, isTrainDeadlocked } from './TrainModal';

export interface FleetModalState {
  activeTab: TransportCategory;
  trains: readonly Train[];
  roadVehicles: readonly RoadVehicle[];
  ships?: readonly Ship[];
  stationGrid: StationGrid;
}

function formatSignedMoney(value: number): string {
  const abs = formatCurrency(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

export function formatRoadVehicleLiveStatus(v: RoadVehicle): string {
  if (v.crashed) {
    return `💥 ${t('fleet.roadCrashed', { seconds: Math.max(1, Math.ceil(v.crashTimer)) })}`;
  }
  if (v.inDepot) {
    return `🏠 ${t('fleet.roadInDepot', { id: v.homeDepotId })}`;
  }
  if (v.stopped) {
    return `⏸ ${t('orders.statusStopped')}`;
  }
  if (v.waitingAtCrossing) {
    return `🚨 ${t('fleet.roadWaitingCrossing')}`;
  }
  return `▶ ${t('fleet.roadDriving', { speed: Math.round(v.speed * 32) })}`;
}

function getTabMeta(
  cat: TransportCategory,
  trainCount: number,
  roadCount: number,
  shipCount: number
): { icon: string; label: string; count: number } {
  switch (cat) {
    case 'rail':
      return { icon: '🚂', label: t('fleet.tabRail'), count: trainCount };
    case 'road':
      return { icon: '🚚', label: t('fleet.tabRoad'), count: roadCount };
    case 'ship':
      return { icon: '🚢', label: t('fleet.tabShip'), count: shipCount };
    case 'air':
      return { icon: '✈️', label: t('fleet.tabAir'), count: 0 };
  }
}

export function renderFleetSheetHtml(state: FleetModalState): string {
  const ships = state.ships ?? [];

  const tabsHtml = TRANSPORT_CATEGORIES.map((cat) => {
    const meta = getTabMeta(
      cat,
      state.trains.length,
      state.roadVehicles.length,
      ships.length
    );
    const active = cat === state.activeTab ? 'active' : '';
    return `<button class="hud-btn fleet-tab-btn ${active}" data-fleet-tab="${cat}">${meta.icon} ${meta.label} (${meta.count})</button>`;
  }).join('');

  let listHtml = '';

  if (state.activeTab === 'rail') {
    if (state.trains.length === 0) {
      listHtml = `<div class="depot-empty">${t('fleet.noTrains')}</div>`;
    } else {
      listHtml = state.trains
        .map((tr) => {
          const locoDef = getVehicleDef(tr.locoId);
          const locoName = locoDef ? t(locoDef.nameKey) : tr.locoId;
          const profitThisYear = tr.incomeThisYear - tr.runningCostThisYear;
          const profitLastYear = tr.incomeLastYear - tr.runningCostLastYear;
          const profitCls =
            profitThisYear > 0 ? 'fin-pos' : profitThisYear < 0 ? 'fin-neg' : 'fin-zero';
          const deadlocked = isTrainDeadlocked(tr);

          const cardStateClass =
            tr.crashed || tr.stalledOnHill
              ? 'stalled'
              : deadlocked
                ? 'deadlock'
                : '';

          const statusIcon = tr.crashed
            ? '💥'
            : tr.stalledOnHill || deadlocked
              ? '⚠️'
              : tr.waitingAtSignal
                ? '🚦'
                : tr.inDepot
                  ? '🏠'
                  : tr.stopped
                    ? '⏸'
                    : '🚂';

          return `
            <button class="fleet-card ${cardStateClass}" data-open-fleet-train="${tr.id}">
              <div class="fleet-card-top">
                <strong>${statusIcon} ${t('orders.windowTitle', { name: tr.name })} · ${locoName}</strong>
                <span class="${profitCls}">${formatSignedMoney(profitThisYear)}</span>
              </div>
              <div class="fleet-card-status" data-fleet-status="${tr.id}">
                ${formatTrainLiveStatus(tr, state.stationGrid)}
              </div>
              <div class="fleet-card-meta">
                <span>🚃 ${tr.wagons.length} · ⚖️ ${tr.totalWeightTons} t</span>
                <span>${t('orders.lastYear')}: ${formatSignedMoney(profitLastYear)}</span>
              </div>
            </button>
          `;
        })
        .join('');
    }
  } else if (state.activeTab === 'road') {
    if (state.roadVehicles.length === 0) {
      listHtml = `<div class="depot-empty">${t('fleet.noRoadVehicles')}</div>`;
    } else {
      listHtml = state.roadVehicles
        .map((v) => {
          const spec = getRoadVehicleSpec(v.specId);
          const name = spec ? t(spec.nameKey) : v.specId;
          const cargo = CARGOS[v.cargoType];
          const profitThisYear = v.incomeThisYear - v.runningCostThisYear;
          const profitLastYear = v.incomeLastYear - v.runningCostLastYear;
          const profitCls =
            profitThisYear > 0 ? 'fin-pos' : profitThisYear < 0 ? 'fin-neg' : 'fin-zero';
          const icon = v.crashed ? '💥' : v.kind === 'bus' ? '🚌' : '🚚';

          return `
            <button class="fleet-card ${v.crashed ? 'stalled' : ''}" data-open-fleet-road="${v.id}">
              <div class="fleet-card-top">
                <strong>${icon} ${v.name} · ${name}</strong>
                <span class="${profitCls}">${formatSignedMoney(profitThisYear)}</span>
              </div>
              <div class="fleet-card-status" data-fleet-road-status="${v.id}">
                ${formatRoadVehicleLiveStatus(v)}
              </div>
              <div class="fleet-card-meta">
                <span>${cargo.icon} ${v.cargoAmount}/${v.capacity} · 📦 ${v.totalCargoDelivered}</span>
                <span>${t('orders.lastYear')}: ${formatSignedMoney(profitLastYear)}</span>
              </div>
            </button>
          `;
        })
        .join('');
    }
  } else if (state.activeTab === 'ship') {
    if (ships.length === 0) {
      listHtml = `<div class="depot-empty">${t('water.noShips')}</div>`;
    } else {
      listHtml = ships
        .map((s) => {
          const spec = getShipSpec(s.specId);
          const name = spec ? t(spec.nameKey) : s.specId;
          const profitThisYear = s.incomeThisYear - s.runningCostThisYear;
          const profitLastYear = s.incomeLastYear - s.runningCostLastYear;
          const profitCls =
            profitThisYear > 0 ? 'fin-pos' : profitThisYear < 0 ? 'fin-neg' : 'fin-zero';
          const icons = s.holds.map((h) => CARGOS[h.cargoType].icon).join('');
          const leadIcon = s.overloaded || s.lostNotice ? '⚠️' : s.inDepot ? '🏠' : '🚢';

          return `
            <button class="fleet-card ${s.overloaded || s.lostNotice ? 'deadlock' : ''}" data-open-fleet-ship="${s.id}">
              <div class="fleet-card-top">
                <strong>${leadIcon} ${s.name} · ${name}</strong>
                <span class="${profitCls}">${formatSignedMoney(profitThisYear)}</span>
              </div>
              <div class="fleet-card-status" data-fleet-ship-status="${s.id}">
                ${formatShipLiveStatus(s)}
              </div>
              <div class="fleet-card-meta">
                <span>${icons} ${getShipCargoTotal(s)}/${getShipTotalCapacity(s)} · ⚖️ ${s.totalWeightTons} t</span>
                <span>${t('orders.lastYear')}: ${formatSignedMoney(profitLastYear)}</span>
              </div>
            </button>
          `;
        })
        .join('');
    }
  } else {
    listHtml = `<div class="depot-empty">${t('fleet.comingSoon')}</div>`;
  }

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🚦 ${t('fleet.title')}</strong>
        <button id="btn-close-fleet" class="hud-btn">✕</button>
      </div>

      <div class="depot-body">
        <div class="fleet-tabs-scroll">
          ${tabsHtml}
        </div>
        <div class="catalog-list">
          ${listHtml}
        </div>
      </div>
    </div>
  `;
}
