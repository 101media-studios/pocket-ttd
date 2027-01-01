import { CARGOS } from '../data/cargos';
import {
  getSellRefund,
  getVehicleCost,
  getVehicleRunningCost
} from '../data/economy';
import {
  getAvailableShips,
  getShipSpec,
  type ShipCategory
} from '../data/vehicles';
import {
  getShipTotalCapacity,
  type Ship
} from '../core/vehicles/ShipSystem';
import type { ShipDepot } from '../core/water/WaterStructureGrid';
import { formatCurrency, t } from '../i18n';

export type ShipDepotCatalogTab = 'all' | ShipCategory;

export interface ShipDepotModalState {
  depot: ShipDepot;
  year: number;
  cash: number;
  parked: readonly Ship[];
  active: readonly Ship[];
  tab: ShipDepotCatalogTab;
}

function shipCategoryIcon(cat: ShipCategory): string {
  switch (cat) {
    case 'ferry':
      return '⛴️';
    case 'fishing':
      return '🎣';
    case 'tanker':
      return '🛢️';
    default:
      return '🚢';
  }
}

export function renderShipDepotSheetHtml(state: ShipDepotModalState): string {
  const parkedHtml =
    state.parked.length === 0
      ? `<div class="depot-empty">${t('water.depotEmpty')}</div>`
      : state.parked
          .map((s) => {
            const spec = getShipSpec(s.specId);
            const icon = shipCategoryIcon(s.category);
            const name = spec ? t(spec.nameKey) : s.specId;
            const cargoIcons = s.holds.map((h) => CARGOS[h.cargoType].icon).join('');
            const refund = getSellRefund(getVehicleCost(s.specId));
            return `
              <div class="depot-train-card">
                <div class="depot-train-top">
                  <strong>${icon} ${s.name} · ${name}</strong>
                  <span>${cargoIcons} ${getShipTotalCapacity(s)}</span>
                </div>
                <div class="depot-train-actions">
                  <button class="hud-btn build" data-launch-ship="${s.id}">▶ ${t('depot.launch')}</button>
                  <button class="hud-btn" data-open-ship-orders="${s.id}">📋 ${t('depot.editOrders')} (${s.orders.length})</button>
                  <button class="hud-btn cancel" data-sell-ship="${s.id}">💰 +${formatCurrency(refund)}</button>
                </div>
              </div>
            `;
          })
          .join('');

  const activeHtml =
    state.active.length === 0
      ? ''
      : `<div class="depot-section-label">${t('water.atSea')}</div>` +
        state.active
          .map((s) => {
            const spec = getShipSpec(s.specId);
            const icon = shipCategoryIcon(s.category);
            const name = spec ? t(spec.nameKey) : s.specId;
            return `
              <div class="depot-active-row">
                <span>${icon} ${s.name} · ${name}</span>
                <div class="order-actions">
                  <button class="hud-btn order-mini-btn" data-open-ship-orders="${s.id}">📋 ${t('depot.editOrders')}</button>
                  <button class="hud-btn order-mini-btn" data-recall-ship="${s.id}">🏠 ${t('depot.recall')}</button>
                </div>
              </div>
            `;
          })
          .join('');

  const allAvailable = getAvailableShips(state.year);
  const hasTankers = allAvailable.some((spec) => spec.shipCategory === 'tanker');
  const available = allAvailable.filter((spec) =>
    state.tab === 'all' ? true : spec.shipCategory === state.tab
  );

  const catalogHtml = available
    .map((spec) => {
      const cost = getVehicleCost(spec.id);
      const upkeep = getVehicleRunningCost(spec.id);
      const icon = shipCategoryIcon(spec.shipCategory);
      const cargosText = spec.holdCargos
        .map((c) => `${CARGOS[c].icon} ${t(CARGOS[c].nameKey)}`)
        .join(' + ');
      const knots = Math.round(spec.maxSpeed * 18);
      const disabled = state.cash < cost ? 'disabled' : '';
      return `
        <div class="catalog-row">
          <div class="catalog-info">
            <strong>${icon} ${t(spec.nameKey)}</strong>
            <span>${cargosText} (${spec.capacity}) · ${spec.powerHp} hp · ${knots} kn · ${formatCurrency(upkeep)}/yr</span>
          </div>
          <button class="hud-btn build" data-buy-ship="${spec.id}" ${disabled}>
            ${formatCurrency(cost)}
          </button>
        </div>
      `;
    })
    .join('');

  const tankerTabHtml = hasTankers
    ? `<button class="hud-btn ${state.tab === 'tanker' ? 'active' : ''}" data-ship-depot-tab="tanker">🛢️ ${t('cargos.crudeOil')}</button>`
    : '';

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>⚓ ${t('water.depotTool')} #${state.depot.id} (${state.depot.dir})</strong>
        <button id="btn-close-ship-depot" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        ${parkedHtml}
        ${activeHtml}

        <div class="depot-tabs">
          <button class="hud-btn ${state.tab === 'all' ? 'active' : ''}" data-ship-depot-tab="all">
            ${t('roadDepot.tabAll')}
          </button>
          <button class="hud-btn ${state.tab === 'ferry' ? 'active' : ''}" data-ship-depot-tab="ferry">
            ⛴️ ${t('water.tabFerries')}
          </button>
          <button class="hud-btn ${state.tab === 'cargo' ? 'active' : ''}" data-ship-depot-tab="cargo">
            🚢 ${t('water.tabCargo')}
          </button>
          <button class="hud-btn ${state.tab === 'fishing' ? 'active' : ''}" data-ship-depot-tab="fishing">
            🎣 ${t('water.tabFishing')}
          </button>
          ${tankerTabHtml}
        </div>

        <div class="catalog-list">${catalogHtml}</div>
      </div>
    </div>
  `;
}
