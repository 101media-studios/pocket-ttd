import { CARGOS } from '../data/cargos';
import { ECONOMY } from '../data/economy';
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

function formatSignedMoney(value: number): string {
  const abs = formatCurrency(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

function formatSlopeBadge(train: Train): string {
  if (train.currentSlope === 1) return ` · ⛰️ ${t('orders.slopeUphill')}`;
  if (train.currentSlope === -1) return ` · 📉 ${t('orders.slopeDownhill')}`;
  return '';
}

export function isTrainDeadlocked(train: Train): boolean {
  return (
    !train.crashed &&
    train.waitingAtSignal &&
    train.signalWaitElapsed >= ECONOMY.signals.deadlockWarningSeconds
  );
}

export function formatTrainLiveStatus(train: Train, stationGrid: StationGrid): string {
  if (train.crashed) {
    return `💥 ${t('orders.statusCrashed', {
      seconds: Math.max(1, Math.ceil(train.crashTimer))
    })}`;
  }
  if (train.inDepot) {
    return t('orders.statusInDepot', { id: train.homeDepotId });
  }
  if (train.stopped) {
    return `⏸ ${t('orders.statusStopped')}`;
  }
  if (train.stalledOnHill) {
    return `⚠️ ${t('orders.statusStalled')}`;
  }
  if (train.waitingAtSignal) {
    const icon = isTrainDeadlocked(train) ? '⚠️' : '🚦';
    return `${icon} ${t('orders.statusWaitingSignal', {
      seconds: Math.floor(train.signalWaitElapsed)
    })}`;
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
  const loco = getVehicleDef(train.locoId);
  const hp = loco?.powerHp ?? 0;
  const massText = `⚖️ ${t('orders.massAndPower', { tons: train.totalWeightTons, hp })}`;
  if (train.inDepot || train.crashed) return massText;
  return `${massText} · 🔥 ${t('orders.liveUpkeep', {
    cost: formatCurrency(train.liveAnnualRunningCost),
    mult: train.runningCostMultiplier.toFixed(2)
  })}`;
}

export function formatOrderActionLabel(action: OrderAction): string {
  switch (action) {
    case 'normal':
      return `⇅ ${t('orders.actionNormal')}`;
    case 'full_load':
      return `⏳ ${t('orders.actionFullLoad')}`;
    case 'unload_only':
      return `📤 ${t('orders.actionUnload')}`;
    case 'transfer':
      return `🔄 ${t('orders.actionTransfer')}`;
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
  const deadlocked = isTrainDeadlocked(train);

  const profitThisYear = train.incomeThisYear - train.runningCostThisYear;
  const profitLastYear = train.incomeLastYear - train.runningCostLastYear;
  const clsThis = profitThisYear > 0 ? 'fin-pos' : profitThisYear < 0 ? 'fin-neg' : 'fin-zero';
  const clsLast = profitLastYear > 0 ? 'fin-pos' : profitLastYear < 0 ? 'fin-neg' : 'fin-zero';

  const bannerClass =
    train.crashed || train.stalledOnHill
      ? 'stalled'
      : deadlocked
        ? 'deadlock'
        : '';

  const consistChips = train.wagons
    .map((w) => {
      const cargo = CARGOS[w.cargoType];
      return `<span class="consist-chip" title="${t(cargo.nameKey)}">${cargo.icon}<small>${w.cargoAmount}/${w.capacity}</small></span>`;
    })
    .join('');

  const controlButtons = train.crashed
    ? ''
    : train.inDepot
      ? `
        <button class="hud-btn build" data-train-launch="${train.id}">▶ ${t('orders.run')}</button>
        <button class="hud-btn" data-open-train-depot="${train.homeDepotId}">🏠 ${t('orders.openDepot')}</button>
      `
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
                  <button class="hud-btn order-mini-btn" data-cycle-order="${ord.uid}" ${train.crashed ? 'disabled' : ''}>
                    ${formatOrderActionLabel(ord.action)}
                  </button>
                  <button class="hud-btn order-mini-btn cancel" data-del-order="${ord.uid}" ${train.crashed ? 'disabled' : ''}>✕</button>
                </div>
              </div>
            `;
          })
          .join('');

  const stationQuickAdd = train.crashed
    ? ''
    : state.stations.length === 0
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

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <div class="order-actions">
          <button id="btn-back-fleet" class="hud-btn order-mini-btn">← ${t('fleet.backToFleet')}</button>
          <strong>${train.crashed ? '💥' : '🚂'} ${t('orders.windowTitle', { name: train.name })} · ${locoName}</strong>
        </div>
        <button id="btn-close-train" class="hud-btn">✕</button>
      </div>

      <div class="depot-body">
        <div id="train-live-status" class="train-status-banner ${bannerClass}">
          ${formatTrainLiveStatus(train, state.stationGrid)}
        </div>

        <div id="train-live-upkeep" class="depot-hint">
          ${formatTrainLiveUpkeep(train)}
        </div>

        ${train.crashed ? `<div class="train-notice">💥 ${t('orders.crashedWarning')}</div>` : ''}
        ${!train.crashed && train.stalledOnHill ? `<div class="train-notice">⚠️ ${t('orders.stalledWarning')}</div>` : ''}
        ${deadlocked ? `<div class="train-notice">⚠️ ${t('orders.deadlockWarning')}</div>` : ''}
        ${state.notice ? `<div class="train-notice">${state.notice}</div>` : ''}

        <div class="train-finance-box">
          <div class="train-finance-row">
            <span>${t('orders.thisYear')}</span>
            <span class="fin-pos">${t('orders.incomeShort')} +${formatCurrency(train.incomeThisYear)}</span>
            <span class="fin-neg">${t('orders.costShort')} -${formatCurrency(train.runningCostThisYear)}</span>
            <strong class="${clsThis}">${formatSignedMoney(profitThisYear)}</strong>
          </div>
          <div class="train-finance-row">
            <span>${t('orders.lastYear')}</span>
            <span class="fin-pos">${t('orders.incomeShort')} +${formatCurrency(train.incomeLastYear)}</span>
            <span class="fin-neg">${t('orders.costShort')} -${formatCurrency(train.runningCostLastYear)}</span>
            <strong class="${clsLast}">${formatSignedMoney(profitLastYear)}</strong>
          </div>
        </div>

        <div class="consist-strip">
          <span class="consist-chip engine">${train.crashed ? '💥' : '🚂'}</span>
          ${consistChips}
        </div>

        ${controlButtons ? `<div class="depot-train-actions">${controlButtons}</div>` : ''}

        <div class="orders-header-row">
          <span class="depot-section-label">📋 ${t('orders.ordersTitle')}</span>
          ${
            !train.crashed && train.orders.length > 1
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
