import { CARGOS } from '../data/cargos';
import { getVehicleDef } from '../data/vehicles';
import type { Station, StationGrid } from '../core/rail/StationGrid';
import type { OrderAction } from '../core/vehicles/Orders';
import type { Train } from '../core/vehicles/TrainSystem';
import { formatCurrency, t } from '../i18n';

export interface TrainModalState {
  trains: readonly Train[];
  selectedTrain: Train | null;
  stations: readonly Station[];
  stationGrid: StationGrid;
  orderPickMode: boolean;
  notice: string | null;
}

function formatSlopeBadge(train: Train): string {
  if (train.currentSlope === 1) return ` · ⛰️ ${t('orders.slopeUphill')}`;
  if (train.currentSlope === -1) return ` · 📉 ${t('orders.slopeDownhill')}`;
  return '';
}

export function formatTrainLiveStatus(train: Train, stationGrid: StationGrid): string {
  if (train.inDepot) {
    return t('orders.statusInDepot', { id: train.homeDepotId });
  }
  if (train.stopped) {
    return `⏸ ${t('orders.statusStopped')}`;
  }
  const kmh = Math.round(train.speed * 28);
  const slopeTag = formatSlopeBadge(train);
  if (train.returnToDepot) {
    return `🏠 ${t('orders.statusHeadingDepot', { id: train.targetDepotId ?? train.homeDepotId, speed: kmh })}${slopeTag}`;
  }
  if (train.state === 'loading') {
    const st = stationGrid.getStationAt(train.tx, train.ty);
    return `⏳ ${t('orders.statusLoading', { station: st?.name ?? '?' })}`;
  }
  if (train.orders.length > 0) {
    const ord = train.orders[train.currentOrderIndex];
    const st = ord ? stationGrid.getStationById(ord.stationId) : undefined;
    return `▶ ${t('orders.statusRunningTo', { station: st?.name ?? '?', speed: kmh })}${slopeTag}`;
  }
  return `🚂 ${t('orders.statusFreeRoam', { speed: kmh })}${slopeTag}`;
}

export function formatTrainLiveUpkeep(train: Train): string {
  if (train.inDepot) return '';
  return `🔥 ${t('orders.liveUpkeep', {
    cost: formatCurrency(train.liveAnnualRunningCost),
    mult: train.runningCostMultiplier.toFixed(2)
  })}`;
}

function formatOrderActionLabel(action: OrderAction): string {
  switch (action) {
    case 'normal':
      return `⇅ ${t('orders.actionNormal')}`;
    case 'full_load':
      return `⏳ ${t('orders.actionFullLoad')}`;
    case 'unload_only':
      return `📤 ${t('orders.actionUnload')}`;
  }
}

export function renderTrainSheetHtml(state: TrainModalState): string {
  if (state.trains.length === 0 || !state.selectedTrain) {
    return `
      <div class="depot-sheet">
        <div class="depot-header">
          <strong>🚂 ${t('orders.fleetBtn')}</strong>
          <button id="btn-close-train" class="hud-btn">✕</button>
        </div>
        <div class="depot-body">
          <div class="depot-empty">${t('orders.noTrains')}</div>
        </div>
      </div>
    `;
  }

  const train = state.selectedTrain;
  const locoDef = getVehicleDef(train.locoId);
  const locoName = locoDef ? t(locoDef.nameKey) : train.locoId;

  const fleetPills = state.trains
    .map((tr) => {
      const active = tr.id === train.id ? 'active' : '';
      const icon = tr.inDepot ? '🏠' : tr.stopped ? '⏸' : '🚂';
      return `<button class="hud-btn fleet-pill ${active}" data-pick-train="${tr.id}">${icon} ${tr.name}</button>`;
    })
    .join('');

  const consistChips = train.wagons
    .map((w) => {
      const cargo = CARGOS[w.cargoType];
      return `<span class="consist-chip" title="${t(cargo.nameKey)}">${cargo.icon}<small>${w.cargoAmount}/${w.capacity}</small></span>`;
    })
    .join('');

  const controlButtons = train.inDepot
    ? `<button class="hud-btn build" data-open-train-depot="${train.homeDepotId}">🏭 ${t('orders.openDepot')}</button>`
    : `
      <button class="hud-btn ${train.stopped ? 'build' : ''}" data-train-toggle-stop="${train.id}">
        ${train.stopped ? `▶ ${t('orders.run')}` : `⏸ ${t('orders.stop')}`}
      </button>
      <button class="hud-btn" data-train-reverse="${train.id}">⇄ ${t('orders.reverse')}</button>
      <button class="hud-btn ${train.returnToDepot ? 'active' : ''}" data-train-depot="${train.id}">
        🏠 ${train.returnToDepot ? t('orders.cancelDepot') : t('orders.goToDepot')}
      </button>
    `;

  const ordersRows =
    train.orders.length === 0
      ? `<div class="depot-empty">${t('orders.noOrders')}</div>`
      : train.orders
          .map((ord, idx) => {
            const st = state.stationGrid.getStationById(ord.stationId);
            const isCurrent = idx === train.currentOrderIndex;
            const stName = st ? st.name : `#${ord.stationId}`;
            return `
              <div class="order-row ${isCurrent ? 'current' : ''}">
                <span class="order-title">${isCurrent ? '▶' : `${idx + 1}.`} 🏛 ${stName}</span>
                <div class="order-actions">
                  <button class="hud-btn order-mini-btn" data-cycle-order="${ord.uid}">
                    ${formatOrderActionLabel(ord.action)}
                  </button>
                  <button class="hud-btn order-mini-btn cancel" data-del-order="${ord.uid}">✕</button>
                </div>
              </div>
            `;
          })
          .join('');

  const stationQuickAdd =
    state.stations.length === 0
      ? `<div class="depot-empty">${t('orders.noStationsBuilt')}</div>`
      : `
        <div class="station-quick-strip">
          <button class="hud-btn ${state.orderPickMode ? 'active' : ''}" id="btn-order-pick-map">
            🎯 ${state.orderPickMode ? t('orders.donePicking') : t('orders.pickOnMap')}
          </button>
          ${state.stations
            .map(
              (st) =>
                `<button class="hud-btn" data-add-order-station="${st.id}">+ 🏛 ${st.name}</button>`
            )
            .join('')}
        </div>
      `;

  const liveUpkeep = formatTrainLiveUpkeep(train);

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🚂 ${t('orders.windowTitle', { name: train.name })} · ${locoName}</strong>
        <button id="btn-close-train" class="hud-btn">✕</button>
      </div>

      <div class="depot-body">
        ${state.trains.length > 1 ? `<div class="fleet-strip">${fleetPills}</div>` : ''}

        <div id="train-live-status" class="train-status-banner">
          ${formatTrainLiveStatus(train, state.stationGrid)}
        </div>

        ${liveUpkeep ? `<div id="train-live-upkeep" class="depot-hint">${liveUpkeep}</div>` : ''}
        ${state.notice ? `<div class="train-notice">${state.notice}</div>` : ''}

        <div class="consist-strip">
          <span class="consist-chip engine">🚂</span>
          ${consistChips}
        </div>

        <div class="depot-train-actions">
          ${controlButtons}
        </div>

        <div class="orders-header-row">
          <span class="depot-section-label">📋 ${t('orders.ordersTitle')}</span>
          ${
            train.orders.length > 1
              ? `<button class="hud-btn order-mini-btn" data-skip-order="${train.id}">⏭ ${t('orders.skipOrder')}</button>`
              : ''
          }
        </div>

        <div class="orders-list">
          ${ordersRows}
        </div>

        ${stationQuickAdd}
      </div>
    </div>
  `;
}
