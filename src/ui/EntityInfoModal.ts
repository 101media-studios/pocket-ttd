import { CARGOS } from '../data/cargos';
import { getTownStructureEconomy } from '../data/economy';
import { getIndustryDef } from '../data/industries';
import { getAvailableTownStructures, getPlayerTownStructureDef, getTownArchetypeDef } from '../data/towns';
import type { IndustryInstance } from '../core/economy/IndustrySystem';
import type { StationCargoPool } from '../core/economy/StationCargoSystem';
import type { PlacedTownStructure, Town } from '../core/economy/TownSystem';
import type { Station } from '../core/rail/StationGrid';
import type { RoadStop } from '../core/road/RoadStopGrid';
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
        <strong>${def.icon} ${ind.name}</strong>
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

function renderCargoPoolBodyHtml(pool: StationCargoPool): string {
  const entries = Object.entries(pool.waiting).filter(([, amt]) => (amt ?? 0) > 0);
  const waitingHtml =
    entries.length === 0
      ? `<div class="depot-hint">${t('stations.noWaiting')}</div>`
      : `<div class="catalog-list">` +
        entries
          .map(([cargoId, amt]) => {
            const key = cargoId as keyof typeof CARGOS;
            const cargo = CARGOS[key];
            if (!cargo) return '';
            const transferred = pool.transferredWaiting[key] ?? 0;
            const transferBadge =
              transferred > 0
                ? ` <small>(🔄 ${t('stations.transferredCount', { n: transferred })})</small>`
                : '';
            return `
              <div class="catalog-row">
                <span>${cargo.icon} ${t(cargo.nameKey)}${transferBadge}</span>
                <strong>${amt}</strong>
              </div>
            `;
          })
          .join('') +
        `</div>`;

  const acceptedText =
    pool.accepted.length === 0
      ? t('industries.none')
      : pool.accepted.map((c) => `${CARGOS[c].icon} ${t(CARGOS[c].nameKey)}`).join(', ');

  return `
    <div class="depot-body">
      <div class="train-status-banner">📥 ${t('industries.accepts')}: ${acceptedText}</div>
      <div class="depot-section-label">📦 ${t('stations.waiting')}</div>
      ${waitingHtml}
    </div>
  `;
}

export function renderStationSheetHtml(
  station: Station,
  pool: StationCargoPool,
  isMultimodal = false
): string {
  const badge = isMultimodal ? '🏛+🚏' : '🏛';
  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>${badge} ${station.name} (${station.platforms}×${station.length})</strong>
        <button id="btn-close-entity" class="hud-btn">✕</button>
      </div>
      ${renderCargoPoolBodyHtml(pool)}
    </div>
  `;
}

export function renderRoadStopSheetHtml(
  stop: RoadStop,
  pool: StationCargoPool,
  isMultimodal = false
): string {
  const icon = isMultimodal
    ? '🏛+🚏'
    : stop.kind === 'bus_stop'
      ? '🚌'
      : '📦';
  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>${icon} ${stop.name}</strong>
        <button id="btn-close-entity" class="hud-btn">✕</button>
      </div>
      ${renderCargoPoolBodyHtml(pool)}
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
  const archDef = getTownArchetypeDef(town.archetype);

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
        <strong>${archDef.icon} ${town.name} · ${t('towns.pop', { n: town.population })}</strong>
        <button id="btn-close-entity" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        <div class="train-status-banner">
          ${archDef.icon} ${t(archDef.nameKey)} · 🧑 ${town.monthlyPassengerOutput}/${t('towns.mo')} (×${town.passengerMultiplier}) · ✉️ ${town.monthlyMailOutput}/${t('towns.mo')}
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
