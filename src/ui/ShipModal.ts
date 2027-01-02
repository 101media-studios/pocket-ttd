import { CARGOS } from '../data/cargos';
import { getIndustryDef } from '../data/industries';
import { getShipSpec } from '../data/vehicles';
import type { IndustryInstance } from '../core/economy/IndustrySystem';
import {
  isMarineSiteRef,
  isWaterBuoyRef,
  isWaterDockRef,
  MARINE_SITE_REF_OFFSET,
  WATER_BUOY_REF_OFFSET,
  WATER_DOCK_REF_OFFSET
} from '../core/economy/TerminalRegistry';
import {
  getShipCargoTotal,
  getShipTotalCapacity,
  type Ship
} from '../core/vehicles/ShipSystem';
import type { Buoy, Dock } from '../core/water/WaterStructureGrid';
import { formatCurrency, t } from '../i18n';
import { formatOrderActionLabel } from './TrainModal';

export interface ShipModalState {
  ships: readonly Ship[];
  selectedShip: Ship | null;
  docks: readonly Dock[];
  buoys: readonly Buoy[];
  marineSites?: readonly IndustryInstance[];
  orderPickMode: boolean;
}

function formatSignedMoney(value: number): string {
  const abs = formatCurrency(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

export function resolveWaterStopLabel(
  stopRefId: number,
  docks: readonly Dock[],
  buoys: readonly Buoy[],
  marineSites: readonly IndustryInstance[] = []
): string {
  if (isWaterDockRef(stopRefId)) {
    const id = stopRefId - WATER_DOCK_REF_OFFSET;
    const dock = docks.find((d) => d.id === id);
    return dock ? `⚓ ${dock.name}` : `⚓ Dock #${id}`;
  }
  if (isWaterBuoyRef(stopRefId)) {
    const id = stopRefId - WATER_BUOY_REF_OFFSET;
    const buoy = buoys.find((b) => b.id === id);
    return buoy ? `🛟 ${buoy.name}` : `🛟 Buoy #${id}`;
  }
  if (isMarineSiteRef(stopRefId)) {
    const id = stopRefId - MARINE_SITE_REF_OFFSET;
    const ind = marineSites.find((m) => m.id === id);
    const icon = ind ? (getIndustryDef(ind.defId)?.icon ?? '🐟') : '🐟';
    return ind ? `${icon} ${ind.name}` : `${icon} #${id}`;
  }
  return `#${stopRefId}`;
}

export function formatShipLiveStatus(
  ship: Ship,
  docks?: readonly Dock[],
  buoys?: readonly Buoy[],
  marineSites?: readonly IndustryInstance[]
): string {
  if (ship.inDepot) {
    return `🏠 ${t('water.statusInDepot', { id: ship.homeDepotId })}`;
  }
  if (ship.stopped) {
    return `⏸ ${t('orders.statusStopped')}`;
  }
  if (ship.lostNotice) {
    return `⚠️ ${t('water.statusNoRoute')}`;
  }
  if (ship.loadingTimer > 0) {
    const stopRef = ship.orders[ship.currentOrderIndex]?.stopRefId ?? 0;
    const label =
      docks && buoys
        ? resolveWaterStopLabel(stopRef, docks, buoys, marineSites ?? [])
        : `#${stopRef}`;
    return `📦 ${t('orders.statusLoading', { station: label })}`;
  }
  const knots = Math.round(ship.speed * 18);
  if (ship.overloaded) {
    return `⚠️ ${t('water.statusOverloaded', { speed: knots })}`;
  }
  return `▶ ${t('water.statusSailing', { speed: knots })}`;
}

export function renderShipSheetHtml(state: ShipModalState): string {
  const s = state.selectedShip;
  const marineSites = state.marineSites ?? [];

  if (!s) {
    return `
      <div class="depot-sheet">
        <div class="depot-header">
          <strong>🚢 ${t('fleet.tabShip')}</strong>
          <button id="btn-close-ship" class="hud-btn">✕</button>
        </div>
        <div class="depot-body">
          <div class="depot-empty">${t('water.noShips')}</div>
        </div>
      </div>
    `;
  }

  const spec = getShipSpec(s.specId);
  const profitThisYear = s.incomeThisYear - s.runningCostThisYear;
  const profitLastYear = s.incomeLastYear - s.runningCostLastYear;
  const profitCls =
    profitThisYear > 0 ? 'fin-pos' : profitThisYear < 0 ? 'fin-neg' : 'fin-zero';

  const holdChips = s.holds
    .map((h) => {
      const c = CARGOS[h.cargoType];
      return `<span class="consist-chip">${c.icon}<small>${h.cargoAmount}/${h.capacity}</small></span>`;
    })
    .join('');

  const ordersHtml =
    s.orders.length === 0
      ? `<div class="depot-empty">${t('orders.noOrders')}</div>`
      : s.orders
          .map((ord, idx) => {
            const active = idx === s.currentOrderIndex ? 'current' : '';
            const isBuoy = isWaterBuoyRef(ord.stopRefId);
            const actBtn = isBuoy
              ? `<span class="depot-hint">${t('water.waypointTag')}</span>`
              : `<button class="hud-btn order-mini-btn" data-cycle-ship-order="${idx}">${formatOrderActionLabel(ord.action)}</button>`;
            return `
              <div class="order-row ${active}">
                <span class="order-title">${idx + 1}. ${resolveWaterStopLabel(ord.stopRefId, state.docks, state.buoys, marineSites)}</span>
                <div class="order-actions">
                  ${actBtn}
                  <button class="hud-btn cancel order-mini-btn" data-del-ship-order="${idx}">✕</button>
                </div>
              </div>
            `;
          })
          .join('');

  const supportedCargos = new Set(s.holds.map((h) => h.cargoType));
  const compatibleMarineSites = marineSites.filter((ind) => {
    const def = getIndustryDef(ind.defId);
    return def?.produces.some((c) => supportedCargos.has(c)) ?? false;
  });

  const addStopButtons = [
    ...compatibleMarineSites.map((ind) => {
      const icon = getIndustryDef(ind.defId)?.icon ?? '🐟';
      return `<button class="hud-btn order-mini-btn" data-add-ship-order="${MARINE_SITE_REF_OFFSET + ind.id}">+ ${icon} ${ind.name}</button>`;
    }),
    ...state.docks.map(
      (d) =>
        `<button class="hud-btn order-mini-btn" data-add-ship-order="${WATER_DOCK_REF_OFFSET + d.id}">+ ⚓ ${d.name}</button>`
    ),
    ...state.buoys.map(
      (b) =>
        `<button class="hud-btn order-mini-btn" data-add-ship-order="${WATER_BUOY_REF_OFFSET + b.id}">+ 🛟 ${b.name}</button>`
    )
  ].join('');

  const bannerCls = s.overloaded || s.lostNotice ? 'stalled' : '';

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🚢 ${s.name} · ${spec ? t(spec.nameKey) : s.specId}</strong>
        <div class="order-actions">
          <button id="btn-back-fleet-ship" class="hud-btn order-mini-btn">🚦 ${t('fleet.backToFleet')}</button>
          <button id="btn-close-ship" class="hud-btn">✕</button>
        </div>
      </div>
      <div class="depot-body">
        <div class="train-status-banner ${bannerCls}" id="ship-live-status">
          ${formatShipLiveStatus(s, state.docks, state.buoys, marineSites)}
        </div>
        <div class="consist-strip">
          ${holdChips}
          <span class="depot-hint">⚖️ ${s.totalWeightTons} t · ${s.powerHp} hp</span>
        </div>
        <div class="train-finance-box">
          <div class="train-finance-row">
            <span>${t('orders.thisYear')}</span>
            <span>+${formatCurrency(s.incomeThisYear)}</span>
            <span>-${formatCurrency(s.runningCostThisYear)}</span>
            <strong class="${profitCls}">${formatSignedMoney(profitThisYear)}</strong>
          </div>
          <div class="train-finance-row">
            <span>${t('orders.lastYear')}</span>
            <span>📦 ${getShipCargoTotal(s)}/${getShipTotalCapacity(s)}</span>
            <span>∑ ${s.totalCargoDelivered}</span>
            <strong>${formatSignedMoney(profitLastYear)}</strong>
          </div>
        </div>
        <div class="depot-train-actions">
          ${
            s.inDepot
              ? `
                <button class="hud-btn build order-mini-btn" data-ship-launch="${s.id}">▶ ${t('orders.run')}</button>
                <button class="hud-btn order-mini-btn" data-open-ship-depot="${s.homeDepotId}">🏠 ${t('orders.openDepot')}</button>
              `
              : `
                <button class="hud-btn order-mini-btn" data-ship-toggle-stop="${s.id}">${s.stopped ? '▶ ' + t('orders.run') : '⏸ ' + t('orders.stop')}</button>
                <button class="hud-btn order-mini-btn" data-ship-skip="${s.id}">⏭</button>
                <button class="hud-btn order-mini-btn" data-ship-depot="${s.id}">🏭 ${t('orders.goToDepot')}</button>
                <button class="hud-btn order-mini-btn" data-open-ship-depot="${s.homeDepotId}">🏠 ${t('orders.openDepot')}</button>
              `
          }
        </div>
        <div class="orders-header-row">
          <span class="depot-section-label">${t('orders.ordersTitle')}</span>
          <button id="btn-ship-order-pick" class="hud-btn order-mini-btn ${state.orderPickMode ? 'active' : ''}">
            🎯 ${state.orderPickMode ? t('orders.donePicking') : t('orders.pickOnMap')}
          </button>
        </div>
        <div class="orders-list">${ordersHtml}</div>
        <div class="station-quick-strip">${addStopButtons}</div>
      </div>
    </div>
  `;
}
