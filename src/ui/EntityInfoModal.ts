import { CARGOS } from '../data/cargos';
import { getTownStructureEconomy } from '../data/economy';
import { getIndustryDef } from '../data/industries';
import { getAvailableTownStructures, getPlayerTownStructureDef } from '../data/towns';
import type { IndustryInstance } from '../core/economy/IndustrySystem';
import type { PlacedTownStructure, Town } from '../core/economy/TownSystem';
import { formatCurrency, t } from '../i18n';

export function renderIndustrySheetHtml(ind: IndustryInstance): string {
  const def = getIndustryDef(ind.defId);
  if (!def) return '';

  const acceptsText =
    def.accepts.length === 0
      ? t('industries.none')
      : def.accepts.map((c) => `${CARGOS[c].icon} ${t(CARGOS[c].nameKey)}`).join(', ');

  const producesRows =
    def.produces.length === 0
      ? `<div class="depot-hint">${t('industries.powerSinkHint')}</div>`
      : def.produces
          .map((c) => {
            const cargo = CARGOS[c];
            const last = ind.lastMonthProduced[c] ?? 0;
            const stored = ind.storedOutput[c] ?? 0;
            return `
              <div class="catalog-row">
                <div class="catalog-info">
                  <strong>${cargo.icon} ${t(cargo.nameKey)}</strong>
                  <span>${t('industries.monthlyOutput', { n: last })}</span>
                </div>
                <strong>${stored}</strong>
              </div>
            `;
          })
          .join('');

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>${def.icon} ${t(def.nameKey)}</strong>
        <button id="btn-close-entity" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        <div class="train-status-banner">
          📥 ${t('industries.accepts')}: ${acceptsText}
        </div>
        <div class="depot-section-label">📤 ${t('industries.production')}</div>
        <div class="catalog-list">
          ${producesRows}
        </div>
      </div>
    </div>
  `;
}

export function renderTownSheetHtml(
  town: Town,
  structures: readonly PlacedTownStructure[],
  year: number,
  activeBuildDefId: string | null
): string {
  const available = getAvailableTownStructures(year);

  const builtList =
    structures.length === 0
      ? `<div class="depot-hint">${t('towns.noStructuresYet')}</div>`
      : `<div class="consist-strip">` +
        structures
          .map((s) => {
            const def = getPlayerTownStructureDef(s.defId);
            return `<span class="consist-chip">${def?.icon ?? '🏛'} <small>${def ? t(def.nameKey) : s.defId}</small></span>`;
          })
          .join('') +
        `</div>`;

  const buildRows = available
    .map((def) => {
      const econ = getTownStructureEconomy(def.id);
      const count = structures.filter((s) => s.defId === def.id).length;
      const maxed = count >= def.maxPerTown;
      const active = activeBuildDefId === def.id ? 'active' : '';
      const paxBonus = Math.round((econ.passengerMultiplier - 1) * 100);
      return `
        <div class="catalog-row">
          <div class="catalog-info">
            <strong>${def.icon} ${t(def.nameKey)} (${count}/${def.maxPerTown})</strong>
            <span>🧑 +${paxBonus}% · 📈 +${econ.monthlyGrowthBonus}/${t('towns.mo')}</span>
          </div>
          <button class="hud-btn ${maxed ? '' : 'build'} ${active}" data-pick-town-struct="${def.id}" ${maxed ? 'disabled' : ''}>
            ${formatCurrency(econ.cost)}
          </button>
        </div>
      `;
    })
    .join('');

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🏙 ${town.name} · ${t('towns.pop', { n: town.population })}</strong>
        <button id="btn-close-entity" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        <div class="train-status-banner">
          🧑 ${town.monthlyPassengerOutput}/${t('towns.mo')} (×${town.passengerMultiplier}) · ✉️ ${town.monthlyMailOutput}/${t('towns.mo')}
        </div>
        <div class="depot-section-label">${t('towns.builtServices')}</div>
        ${builtList}
        <div class="depot-section-label">${t('towns.buildNewService')}</div>
        <div class="catalog-list">
          ${buildRows}
        </div>
      </div>
    </div>
  `;
}
