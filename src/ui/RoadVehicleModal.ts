import { CARGOS } from '../data/cargos';
import type { Station } from '../core/rail/StationGrid';
import type { RoadStop } from '../core/road/RoadStopGrid';
import {
  getRoadVehicleSpec,
  type RoadVehicle
} from '../core/vehicles/RoadVehicleSystem';
import { formatCurrency, t } from '../i18n';
import { formatOrderActionLabel } from './TrainModal';

export interface RoadVehicleModalState {
  vehicles: readonly RoadVehicle[];
  selectedVehicle: RoadVehicle | null;
  stations: readonly Station[];
  stops: readonly RoadStop[];
  orderPickMode: boolean;
}

function formatSignedMoney(value: number): string {
  const abs = formatCurrency(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

function resolveStopLabel(
  stopRefId: number,
  stations: readonly Station[],
  stops: readonly RoadStop[]
): string {
  if (stopRefId > 0) {
    return stations.find((st) => st.id === stopRefId)?.name ?? `Station #${stopRefId}`;
  }
  const stop = stops.find((sp) => sp.id === -stopRefId);
  return stop ? stop.name : `Stop #${-stopRefId}`;
}

export function renderRoadVehicleSheetHtml(state: RoadVehicleModalState): string {
  const v = state.selectedVehicle;
  if (!v) {
    return `
      <div class="depot-sheet">
        <div class="depot-header">
          <strong>🚚 ${t('fleet.tabRoad')}</strong>
          <button id="btn-close-road-vehicle" class="hud-btn">✕</button>
        </div>
        <div class="depot-body">
          <div class="depot-empty">${t('fleet.noRoadVehicles')}</div>
        </div>
      </div>
    `;
  }

  const spec = getRoadVehicleSpec(v.specId);
  const cargo = CARGOS[v.cargoType];
  const profitThisYear = v.incomeThisYear - v.runningCostThisYear;
  const profitLastYear = v.incomeLastYear - v.runningCostLastYear;
  const profitCls =
    profitThisYear > 0 ? 'fin-pos' : profitThisYear < 0 ? 'fin-neg' : 'fin-zero';

  const statusText = v.crashed
    ? `💥 ${t('fleet.roadCrashed', { seconds: Math.max(1, Math.ceil(v.crashTimer)) })}`
    : v.inDepot
      ? `🏠 ${t('fleet.roadInDepot', { id: v.homeDepotId })}`
      : v.loadingTimer > 0
        ? `📦 ${t('orders.statusLoading', {
            station: resolveStopLabel(
              v.orders[v.currentOrderIndex]?.stopRefId ?? 0,
              state.stations,
              state.stops
            )
          })}`
        : v.waitingAtCrossing
          ? `🚨 ${t('fleet.roadWaitingCrossing')}`
          : `▶ ${t('fleet.roadDriving', { speed: Math.round(v.speed * 32) })}`;

  const ordersHtml =
    v.orders.length === 0
      ? `<div class="depot-empty">${t('orders.noOrders')}</div>`
      : v.orders
          .map((ord, idx) => {
            const active = idx === v.currentOrderIndex ? 'active-order' : '';
            const actLabel = formatOrderActionLabel(ord.action);
            return `
              <div class="order-row ${active}">
                <span class="order-label">${idx + 1}. ${resolveStopLabel(ord.stopRefId, state.stations, state.stops)}</span>
                <div class="order-actions">
                  <button class="hud-btn order-mini-btn" data-cycle-road-order="${idx}">${actLabel}</button>
                  <button class="hud-btn cancel order-mini-btn" data-del-road-order="${idx}">✕</button>
                </div>
              </div>
            `;
          })
          .join('');

  const addStopButtons = [
    ...state.stops.map(
      (sp) =>
        `<button class="hud-btn order-mini-btn" data-add-road-order="${-sp.id}">+ ${sp.name}</button>`
    ),
    ...state.stations.map(
      (st) =>
        `<button class="hud-btn order-mini-btn" data-add-road-order="${st.id}">+ ${st.name}</button>`
    )
  ].join('');

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🚚 ${v.name} · ${spec ? t(spec.nameKey) : v.specId}</strong>
        <div class="order-actions">
          <button id="btn-back-fleet-road" class="hud-btn order-mini-btn">🚦 ${t('fleet.backToFleet')}</button>
          <button id="btn-close-road-vehicle" class="hud-btn">✕</button>
        </div>
      </div>
      <div class="depot-body">
        <div class="train-status-line" id="road-live-status">${statusText}</div>
        <div class="train-finance-grid">
          <div class="train-fin-box">
            <small>${t('orders.thisYear')}</small>
            <strong class="${profitCls}">${formatSignedMoney(profitThisYear)}</strong>
            <small>${t('orders.incomeShort')} ${formatCurrency(v.incomeThisYear)} · ${t('orders.costShort')} ${formatCurrency(v.runningCostThisYear)}</small>
          </div>
          <div class="train-fin-box">
            <small>${t('orders.lastYear')}</small>
            <strong>${formatSignedMoney(profitLastYear)}</strong>
            <small>${cargo.icon} ${v.cargoAmount}/${v.capacity} · 📦 ${v.totalCargoDelivered}</small>
          </div>
        </div>
        <div class="train-actions-row">
          ${
            v.inDepot
              ? `
                <button class="hud-btn build order-mini-btn" data-road-launch="${v.id}">▶ ${t('orders.run')}</button>
                <button class="hud-btn order-mini-btn" data-open-road-depot="${v.homeDepotId}">🏠 ${t('orders.openDepot')}</button>
              `
              : `
                <button class="hud-btn order-mini-btn" data-road-toggle-stop="${v.id}">${v.stopped ? '▶ ' + t('orders.run') : '⏸ ' + t('orders.stop')}</button>
                <button class="hud-btn order-mini-btn" data-road-reverse="${v.id}">⇄ ${t('orders.reverse')}</button>
                <button class="hud-btn order-mini-btn" data-road-depot="${v.id}">🏭 ${t('orders.goToDepot')}</button>
                <button class="hud-btn order-mini-btn" data-open-road-depot="${v.homeDepotId}">🏠 ${t('orders.openDepot')}</button>
              `
          }
        </div>
        <div class="depot-section-label">${t('orders.ordersTitle')}</div>
        <div class="order-list">${ordersHtml}</div>
        <div class="order-add-row">
          <button id="btn-road-order-pick" class="hud-btn order-mini-btn ${state.orderPickMode ? 'active' : ''}">
            🎯 ${state.orderPickMode ? t('orders.donePicking') : t('orders.pickOnMap')}
          </button>
          ${addStopButtons}
        </div>
      </div>
    </div>
  `;
}
