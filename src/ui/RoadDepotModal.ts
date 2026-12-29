import { CARGOS } from '../data/cargos';
import { getVehicleCost, getVehicleRunningCost } from '../data/economy';
import type { RoadDepot } from '../core/road/RoadDepotGrid';
import {
  getRoadVehicleSpec,
  ROAD_VEHICLE_CATALOG,
  type RoadVehicle
} from '../core/vehicles/RoadVehicleSystem';
import { formatCurrency, t } from '../i18n';

export interface RoadDepotModalState {
  depot: RoadDepot;
  cash: number;
  parked: readonly RoadVehicle[];
  active: readonly RoadVehicle[];
}

export function renderRoadDepotSheetHtml(state: RoadDepotModalState): string {
  const parkedHtml =
    state.parked.length === 0
      ? `<div class="depot-empty">${t('roadDepot.empty')}</div>`
      : state.parked
          .map((v) => {
            const spec = getRoadVehicleSpec(v.specId);
            const icon = v.kind === 'bus' ? '🚌' : '🚚';
            const name = spec ? t(spec.nameKey) : v.specId;
            return `
              <div class="depot-train-card">
                <div class="depot-train-top">
                  <strong>${icon} ${v.name} · ${name}</strong>
                  <div class="order-actions">
                    <button class="hud-btn build order-mini-btn" data-launch-road="${v.id}">▶ ${t('roadDepot.launch')}</button>
                    <button class="hud-btn cancel order-mini-btn" data-sell-road="${v.id}">✕</button>
                  </div>
                </div>
              </div>
            `;
          })
          .join('');

  const activeHtml =
    state.active.length === 0
      ? ''
      : `
        <div class="depot-section-label">${t('roadDepot.onRoad')}</div>
        <div class="catalog-list">
          ${state.active
            .map((v) => {
              const spec = getRoadVehicleSpec(v.specId);
              const icon = v.kind === 'bus' ? '🚌' : '🚚';
              const name = spec ? t(spec.nameKey) : v.specId;
              return `
                <div class="depot-train-card">
                  <div class="depot-train-top">
                    <span>${icon} ${v.name} · ${name}</span>
                    <button class="hud-btn order-mini-btn" data-recall-road="${v.id}">🏠 ${t('roadDepot.recall')}</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;

  const catalogHtml = ROAD_VEHICLE_CATALOG.map((spec) => {
    const cost = getVehicleCost(spec.id);
    const upkeep = getVehicleRunningCost(spec.id);
    const cargo = CARGOS[spec.cargoType];
    const icon = spec.kind === 'bus' ? '🚌' : '🚚';
    const disabled = state.cash < cost ? 'disabled' : '';
    return `
      <div class="catalog-item">
        <div class="catalog-info">
          <strong>${icon} ${t(spec.nameKey)}</strong>
          <small>${cargo.icon} ${spec.capacity} · ${Math.round(spec.maxSpeed * 32)} km/h · ${formatCurrency(upkeep)}/yr</small>
        </div>
        <button class="hud-btn build order-mini-btn" data-buy-road="${spec.id}" ${disabled}>
          ${formatCurrency(cost)}
        </button>
      </div>
    `;
  }).join('');

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🏭 ${t('roadDepot.title')} #${state.depot.id} (${state.depot.dir})</strong>
        <button id="btn-close-road-depot" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        <div class="catalog-list">${parkedHtml}</div>
        ${activeHtml}
        <div class="depot-section-label">${t('roadDepot.buy')}</div>
        <div class="catalog-list">${catalogHtml}</div>
      </div>
    </div>
  `;
}
