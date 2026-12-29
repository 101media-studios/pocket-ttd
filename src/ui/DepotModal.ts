import { CARGOS } from '../data/cargos';
import { getAvailableCatalog, getSellRefund, getVehicleDef } from '../data/vehicles';
import { MAX_WAGONS_PER_TRAIN, type Train } from '../core/vehicles/TrainSystem';
import type { Depot } from '../core/rail/StationGrid';
import { formatCurrency, t } from '../i18n';

export type DepotCatalogTab = 'engines' | 'wagons';

export interface DepotViewState {
  depot: Depot;
  year: number;
  cash: number;
  parkedTrains: readonly Train[];
  activeTrains: readonly Train[];
  selectedTrainId: number | null;
  tab: DepotCatalogTab;
}

export function renderDepotSheetHtml(state: DepotViewState): string {
  const engines = getAvailableCatalog('rail', 'engine', state.year);
  const wagons = getAvailableCatalog('rail', 'wagon', state.year);

  const selectedTrain =
    state.parkedTrains.find((tr) => tr.id === state.selectedTrainId) ??
    state.parkedTrains[0] ??
    null;

  const parkedRows =
    state.parkedTrains.length === 0
      ? `<div class="depot-empty">${t('depot.empty')}</div>`
      : state.parkedTrains
          .map((tr) => {
            const isSel = selectedTrain?.id === tr.id;
            const locoDef = getVehicleDef(tr.locoId);
            const locoName = locoDef ? t(locoDef.nameKey) : tr.locoId;
            const wagonChips = tr.wagons
              .map((w) => {
                const cargo = CARGOS[w.cargoType];
                return `<button class="consist-chip" data-sell-wagon="${tr.id}:${w.uid}" title="${t('depot.tapToRemoveWagon')}">${cargo.icon}</button>`;
              })
              .join('');

            let refund = locoDef ? getSellRefund(locoDef.cost) : 0;
            for (const w of tr.wagons) {
              const wd = getVehicleDef(w.defId);
              if (wd) refund += getSellRefund(wd.cost);
            }

            return `
              <div class="depot-train-card ${isSel ? 'selected' : ''}" data-select-train="${tr.id}">
                <div class="depot-train-top">
                  <strong>🚂 ${tr.name} · ${locoName}</strong>
                  <span>${tr.wagons.length}/${MAX_WAGONS_PER_TRAIN}</span>
                </div>
                <div class="consist-strip">
                  <span class="consist-chip engine">🚂</span>
                  ${wagonChips || `<span class="depot-hint">${t('depot.noWagonsYet')}</span>`}
                </div>
                <div class="depot-train-actions">
                  <button class="hud-btn build" data-launch-train="${tr.id}">▶ ${t('depot.launch')}</button>
                  <button class="hud-btn cancel" data-sell-train="${tr.id}">💰 +${formatCurrency(refund)}</button>
                </div>
              </div>
            `;
          })
          .join('');

  const activeRows =
    state.activeTrains.length === 0
      ? ''
      : `<div class="depot-section-label">${t('depot.onLine')}</div>` +
        state.activeTrains
          .map((tr) => {
            const locoDef = getVehicleDef(tr.locoId);
            const locoName = locoDef ? t(locoDef.nameKey) : tr.locoId;
            return `
              <div class="depot-active-row">
                <span>🚂 ${tr.name} · ${locoName} (${tr.wagons.length})</span>
                <button class="hud-btn" data-recall-train="${tr.id}">🏠 ${t('depot.recall')}</button>
              </div>
            `;
          })
          .join('');

  const catalogList =
    state.tab === 'engines'
      ? engines
          .map((eng) => {
            const canAfford = state.cash >= eng.cost;
            const kmh = Math.round(eng.maxSpeed * 28);
            return `
              <div class="catalog-row">
                <div class="catalog-info">
                  <strong>🚂 ${t(eng.nameKey)}</strong>
                  <span>${eng.powerHp ?? 0} hp · ${kmh} km/h</span>
                </div>
                <button class="hud-btn build" data-buy-engine="${eng.id}" ${canAfford ? '' : 'disabled'}>
                  ${formatCurrency(eng.cost)}
                </button>
              </div>
            `;
          })
          .join('')
      : wagons
          .map((wag) => {
            const cargo = wag.cargoType ? CARGOS[wag.cargoType] : null;
            const canAttach =
              selectedTrain !== null &&
              selectedTrain.wagons.length < MAX_WAGONS_PER_TRAIN &&
              state.cash >= wag.cost;
            const cargoText = cargo
              ? `${cargo.icon} ${wag.capacity ?? 0} ${t(cargo.nameKey)}`
              : '';
            return `
              <div class="catalog-row">
                <div class="catalog-info">
                  <strong>${cargo?.icon ?? '🚃'} ${t(wag.nameKey)}</strong>
                  <span>${cargoText}</span>
                </div>
                <button class="hud-btn build" data-buy-wagon="${wag.id}" ${canAttach ? '' : 'disabled'}>
                  + ${formatCurrency(wag.cost)}
                </button>
              </div>
            `;
          })
          .join('');

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🏭 ${t('depot.title')} #${state.depot.id}</strong>
        <button id="btn-close-depot" class="hud-btn">✕</button>
      </div>

      <div class="depot-body">
        ${parkedRows}
        ${activeRows}

        <div class="depot-tabs">
          <button class="hud-btn ${state.tab === 'engines' ? 'active' : ''}" data-depot-tab="engines">
            🚂 ${t('depot.enginesTab')}
          </button>
          <button class="hud-btn ${state.tab === 'wagons' ? 'active' : ''}" data-depot-tab="wagons">
            🚃 ${t('depot.wagonsTab')}
          </button>
        </div>

        ${
          state.tab === 'wagons' && !selectedTrain
            ? `<div class="depot-empty">${t('depot.buyEngineFirst')}</div>`
            : `<div class="catalog-list">${catalogList}</div>`
        }
      </div>
    </div>
  `;
}
