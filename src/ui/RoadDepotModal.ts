import { CARGOS } from '../data/cargos';
import {
  getSellRefund,
  getVehicleCost,
  getVehicleRunningCost
} from '../data/economy';
import type { RoadDepot } from '../core/road/RoadDepotGrid';
import {
  getRoadVehicleSpec,
  ROAD_VEHICLE_CATALOG,
  type RoadVehicle
} from '../core/vehicles/RoadVehicleSystem';
import { formatCurrency, t } from '../i18n';

export type RoadDepotCatalogTab = 'all' | 'bus' | 'truck';

export interface RoadDepotModalState {
  depot: RoadDepot;
  cash: number;
  parked: readonly RoadVehicle[];
  active: readonly RoadVehicle[];
  tab: RoadDepotCatalogTab;
}

export function renderRoadDepotSheetHtml(state: RoadDepotModalState): string {
  const parkedHtml =
    state.parked.length === 0
      ? `<div class="depot-empty">${t('roadDepot.empty')}</div>`
      : state.parked
          .map((v) => {
            const spec = getRoadVehicleSpec(v.specId);
            const cargo = spec ? CARGOS[spec.cargoType] : null;
            const icon = v.kind === 'bus' ? '🚌' : '🚚';
            const name = spec ? t(spec.nameKey) : v.specId;
            const refund = getSellRefund(getVehicleCost(v.specId));
            return `
              <div class="depot-train-card">
                <div class="depot-train-top">
                  <strong>${icon} ${v.name} · ${name}</strong>
                  <span>${cargo ? `${cargo.icon} ${spec?.capacity ?? 0}` : ''}</span>
                </div>
                <div class="depot-train-actions">
                  <button class="hud-btn build" data-launch-road="${v.id}">▶ ${t('roadDepot.launch')}</button>
                  <button class="hud-btn" data-open-road-orders="${v.id}">📋 ${t('depot.editOrders')} (${v.orders.length})</button>
                  <button class="hud-btn cancel" data-sell-road="${v.id}">💰 +${formatCurrency(refund)}</button>
                </div>
              </div>
            `;
          })
          .join('');

  const activeHtml =
    state.active.length === 0
      ? ''
      : `<div class="depot-section-label">${t('roadDepot.onRoad')}</div>` +
        state.active
          .map((v) => {
            const spec = getRoadVehicleSpec(v.specId);
            const icon = v.kind === 'bus' ? '🚌' : '🚚';
            const name = spec ? t(spec.nameKey) : v.specId;
            return `
              <div class="depot-active-row">
                <span>${icon} ${v.name} · ${name}</span>
                <div class="order-actions">
                  <button class="hud-btn order-mini-btn" data-open-road-orders="${v.id}">📋 ${t('depot.editOrders')}</button>
                  <button class="hud-btn order-mini-btn" data-recall-road="${v.id}">🏠 ${t('roadDepot.recall')}</button>
                </div>
              </div>
            `;
          })
          .join('');

  const filteredCatalog = ROAD_VEHICLE_CATALOG.filter((spec) =>
    state.tab === 'all' ? true : spec.kind === state.tab
  );

  const catalogHtml = filteredCatalog
    .map((spec) => {
      const cost = getVehicleCost(spec.id);
      const upkeep = getVehicleRunningCost(spec.id);
      const cargo = CARGOS[spec.cargoType];
      const icon = spec.kind === 'bus' ? '🚌' : '🚚';
      const disabled = state.cash < cost ? 'disabled' : '';
      return `
        <div class="catalog-row">
          <div class="catalog-info">
            <strong>${icon} ${t(spec.nameKey)}</strong>
            <span>${cargo.icon} ${spec.capacity} ${t(cargo.nameKey)} · ${Math.round(spec.maxSpeed * 32)} km/h · ${formatCurrency(upkeep)}/yr</span>
          </div>
          <button class="hud-btn build" data-buy-road="${spec.id}" ${disabled}>
            ${formatCurrency(cost)}
          </button>
        </div>
      `;
    })
    .join('');

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🏭 ${t('roadDepot.title')} #${state.depot.id} (${state.depot.dir})</strong>
        <button id="btn-close-road-depot" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        ${parkedHtml}
        ${activeHtml}

        <div class="depot-tabs">
          <button class="hud-btn ${state.tab === 'all' ? 'active' : ''}" data-road-depot-tab="all">
            ${t('roadDepot.tabAll')}
          </button>
          <button class="hud-btn ${state.tab === 'bus' ? 'active' : ''}" data-road-depot-tab="bus">
            🚌 ${t('roadDepot.tabBuses')}
          </button>
          <button class="hud-btn ${state.tab === 'truck' ? 'active' : ''}" data-road-depot-tab="truck">
            🚚 ${t('roadDepot.tabTrucks')}
          </button>
        </div>

        <div class="catalog-list">${catalogHtml}</div>
      </div>
    </div>
  `;
}
