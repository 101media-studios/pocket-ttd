import { getVehicleDef } from '../data/vehicles';
import {
  TRANSPORT_CATEGORIES,
  type TransportCategory
} from '../core/economy/FinanceSystem';
import type { StationGrid } from '../core/rail/StationGrid';
import type { Train } from '../core/vehicles/TrainSystem';
import { formatCurrency, t } from '../i18n';
import { formatTrainLiveStatus, isTrainDeadlocked } from './TrainModal';

export interface FleetModalState {
  activeTab: TransportCategory;
  trains: readonly Train[];
  stationGrid: StationGrid;
}

function formatSignedMoney(value: number): string {
  const abs = formatCurrency(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

function getTabMeta(
  cat: TransportCategory,
  trainCount: number
): { icon: string; label: string; count: number } {
  switch (cat) {
    case 'rail':
      return { icon: '🚂', label: t('fleet.tabRail'), count: trainCount };
    case 'road':
      return { icon: '🚚', label: t('fleet.tabRoad'), count: 0 };
    case 'ship':
      return { icon: '🚢', label: t('fleet.tabShip'), count: 0 };
    case 'air':
      return { icon: '✈️', label: t('fleet.tabAir'), count: 0 };
  }
}

export function renderFleetSheetHtml(state: FleetModalState): string {
  const tabsHtml = TRANSPORT_CATEGORIES.map((cat) => {
    const meta = getTabMeta(cat, state.trains.length);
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
