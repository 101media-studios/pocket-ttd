import { CARGOS } from '../data/cargos';
import { getDepositDef } from '../data/deposits';
import {
  ECONOMY,
  getDepositReserveMultiplier,
  getEstimatedDepositReserves,
  getTownStructureEconomy
} from '../data/economy';
import { getIndustryDef } from '../data/industries';
import {
  getAvailableTownStructures,
  getPlayerTownStructureDef,
  getTownArchetypeDef
} from '../data/towns';
import type { IndustryInstance } from '../core/economy/IndustrySystem';
import type { ResourceDeposit } from '../core/economy/ResourceDepositSystem';
import type { StationCargoPool } from '../core/economy/StationCargoSystem';
import type { TownFiscalSummary } from '../core/economy/TownCouncil';
import type { PlacedTownStructure, Town } from '../core/economy/TownSystem';
import type { PowerGrid, Substation } from '../core/power/PowerGrid';
import type { Station } from '../core/rail/StationGrid';
import type { RoadStop } from '../core/road/RoadStopGrid';
import { formatCurrency, t } from '../i18n';

function renderIndustryLifecycleHtml(ind: IndustryInstance): string {
  const def = getIndustryDef(ind.defId);
  if (!def) return '';
  const cfg = ECONOMY.industryLifecycle;

  if (ind.closed) {
    return `
      <div class="train-status-banner" style="border-color:#ef4444;color:#fecaca;">
        🏚️ ${t('industries.statusClosed')}
      </div>
    `;
  }

  // Depletable mine reserves bar
  if (ind.maxReserves !== null && ind.remainingReserves !== null) {
    const pct = Math.max(
      0,
      Math.min(100, Math.round((ind.remainingReserves / Math.max(1, ind.maxReserves)) * 100))
    );
    const isLow = ind.remainingReserves / Math.max(1, ind.maxReserves) <= cfg.mineLowReserveRatio;
    const barColor = isLow ? '#f59e0b' : '#38bdf8';
    return `
      <div class="depot-section-label">⛏️ ${t('industries.reservesLabel')}</div>
      <div class="catalog-row" style="flex-direction:column;align-items:stretch;gap:6px;">
        <div style="display:flex;justify-content:space-between;font-size:0.85rem;">
          <span>${isLow ? '⚠️ ' : ''}${t('industries.reservesRemaining', {
            rem: ind.remainingReserves,
            max: ind.maxReserves
          })}</span>
          <strong>${pct}%</strong>
        </div>
        <div style="height:8px;background:rgba(255,255,255,0.12);border-radius:4px;overflow:hidden;">
          <div style="width:${pct}%;height:100%;background:${barColor};"></div>
        </div>
      </div>
    `;
  }

  // Processing factory idle status, transport grace & emergency subsidy button
  if (def.category === 'processing') {
    if (ind.subsidyMonthsRemaining > 0) {
      return `
        <div class="train-status-banner">
          🛡️ ${t('industries.subsidyActive', { months: ind.subsidyMonthsRemaining })}
        </div>
      `;
    }
    if (ind.transportGraceMonthsRemaining > 0) {
      return `
        <div class="train-status-banner">
          🚉 ${t('industries.transportGraceActive', { months: ind.transportGraceMonthsRemaining })}
        </div>
      `;
    }
    if (ind.idleMonths >= cfg.factoryIdleWarningMonths) {
      const monthsLeft = Math.max(1, Math.ceil(cfg.factoryIdleCloseMonths - ind.idleMonths));
      return `
        <div class="catalog-row" style="border-color:#f59e0b;">
          <div class="catalog-info">
            <strong style="color:#fde68a;">⚠️ ${t('industries.closingWarning', {
              months: monthsLeft
            })}</strong>
            <span>${t('industries.subsidyHint', {
              months: cfg.factorySubsidyExtendMonths
            })}</span>
          </div>
          <button class="hud-btn build" data-subsidize-industry="${ind.id}">
            ${formatCurrency(cfg.factorySubsidyCost)}
          </button>
        </div>
      `;
    }
  }

  return '';
}

export function renderIndustrySheetHtml(
  ind: IndustryInstance,
  ownerTownName?: string
): string {
  const def = getIndustryDef(ind.defId);
  if (!def) return '';

  const acceptsText =
    def.accepts.length === 0
      ? t('industries.none')
      : def.accepts.map((c) => `${CARGOS[c].icon} ${t(CARGOS[c].nameKey)}`).join(', ');

  const genSpec = ECONOMY.power.generators[ind.defId];
  const powerTag =
    !genSpec && ind.powered
      ? ` · ⚡ ${t('power.electrified')} (+${Math.round((ECONOMY.power.poweredFactoryOutputMultiplier - 1) * 100)}%)`
      : '';
  const ownerTag = ownerTownName ? ` · 🏘️ ${ownerTownName}` : '';

  let producesRows: string;
  if (genSpec) {
    const fuelCargo = CARGOS[genSpec.fuelCargo];
    const fuelStock = ind.storedInput[genSpec.fuelCargo] ?? 0;
    const readyMw = Math.min(genSpec.maxOutputMw, fuelStock * genSpec.mwPerFuelUnit);
    producesRows = `
      <div class="catalog-row">
        <div class="catalog-info">
          <strong>${fuelCargo.icon} ${t(fuelCargo.nameKey)}</strong>
          <span>⚡ ${readyMw} / ${genSpec.maxOutputMw} MW</span>
        </div>
        <strong>${fuelStock} t</strong>
      </div>
      <div class="depot-hint">${t('industries.powerSinkHint')}</div>
    `;
  } else if (def.produces.length === 0) {
    producesRows = `<div class="depot-hint">${t('industries.powerSinkHint')}</div>`;
  } else {
    producesRows = def.produces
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
  }

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>${def.icon} ${ind.name}</strong>
        <button id="btn-close-entity" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        <div class="train-status-banner">
          📥 ${t('industries.accepts')}: ${acceptsText}${powerTag}${ownerTag}
        </div>
        ${renderIndustryLifecycleHtml(ind)}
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

export function renderDockSheetHtml(
  dock: import('../core/water/WaterStructureGrid').Dock,
  pool: StationCargoPool,
  isMultimodal = false
): string {
  const icon = isMultimodal ? '⚓+🏛' : '⚓';
  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>${icon} ${dock.name}</strong>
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
  activeBuildDefId: string | null,
  fiscal?: TownFiscalSummary
): string {
  const available = getAvailableTownStructures(year);
  const archDef = getTownArchetypeDef(town.archetype);
  const tCfg = ECONOMY.townTreasury;
  const treasury = town.treasury ?? tCfg.startingTreasury;
  const investPct = Math.min(
    100,
    Math.round((treasury / Math.max(1, tCfg.autoInvestThreshold)) * 100)
  );
  const powerBadge = town.powered ? ` · ⚡ ${t('power.electrified')}` : '';

  const fiscalNotes: string[] = [];
  if (fiscal && fiscal.monthlyOwnerIncome > 0) {
    fiscalNotes.push(`+${formatCurrency(fiscal.monthlyOwnerIncome)}/${t('towns.mo')}`);
  }
  if (fiscal && fiscal.monthlyIdleDrain > 0) {
    fiscalNotes.push(
      `-${formatCurrency(fiscal.monthlyIdleDrain)}/${t('towns.mo')} (${t('towns.idleFactoryDrain')})`
    );
  }
  const fiscalLineHtml =
    fiscalNotes.length > 0
      ? `<div style="font-size:0.78rem;opacity:0.85;">${fiscalNotes.join(' · ')}</div>`
      : '';

  const crisisHtml =
    fiscal?.inCrisis || treasury <= 0
      ? `<div style="font-size:0.8rem;color:#fca5a5;">⚠️ ${t('towns.cashCrisisHint')}</div>`
      : fiscal && fiscal.supportedIdleCount > 0
        ? `<div style="font-size:0.8rem;color:#fde68a;">🏛️ ${t('towns.councilSupportingHint', {
            count: fiscal.supportedIdleCount
          })}</div>`
        : '';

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
          ${archDef.icon} ${t(archDef.nameKey)} · 🧑 ${town.monthlyPassengerOutput}/${t('towns.mo')} (×${town.passengerMultiplier}) · ✉️ ${town.monthlyMailOutput}/${t('towns.mo')}${powerBadge}
        </div>
        <div class="depot-section-label">🏦 ${t('towns.treasuryLabel')}</div>
        <div class="catalog-row" style="flex-direction:column;align-items:stretch;gap:8px;">
          <div style="display:flex;justify-content:space-between;font-size:0.85rem;">
            <span>${t('towns.treasuryBalance', {
              amount: formatCurrency(treasury),
              goal: formatCurrency(tCfg.autoInvestThreshold)
            })}</span>
            <strong>${investPct}%</strong>
          </div>
          <div style="height:7px;background:rgba(255,255,255,0.12);border-radius:4px;overflow:hidden;">
            <div style="width:${investPct}%;height:100%;background:${treasury <= 0 ? '#ef4444' : '#34d399'};"></div>
          </div>
          ${fiscalLineHtml}
          ${crisisHtml}
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button class="hud-btn build" data-donate-town="${town.id}:${tCfg.donationSmall}">
              ${t('towns.donateBtn', { amount: formatCurrency(tCfg.donationSmall) })}
            </button>
            <button class="hud-btn build" data-donate-town="${town.id}:${tCfg.donationLarge}">
              ${t('towns.donateBtn', { amount: formatCurrency(tCfg.donationLarge) })}
            </button>
          </div>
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

export function renderDepositSheetHtml(
  deposit: ResourceDeposit,
  currentYear: number
): string {
  const def = getDepositDef(deposit.kind);
  const mult = getDepositReserveMultiplier(deposit.kind);
  const est = getEstimatedDepositReserves(deposit.kind);
  const indDef = def.industryDefId ? getIndustryDef(def.industryDefId) : undefined;

  let developmentHint: string;
  if (indDef && currentYear >= indDef.introYear) {
    developmentHint = `🏗️ ${t('deposits.developReady', {
      industry: t(indDef.nameKey)
    })}`;
  } else if (indDef) {
    developmentHint = `⏳ ${t('deposits.developFutureIndustry', {
      industry: t(indDef.nameKey),
      year: indDef.introYear
    })}`;
  } else {
    developmentHint = `🔬 ${t('deposits.developFutureTech', {
      year: def.industryUnlockYear
    })}`;
  }

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>${def.icon} ${t(def.nameKey)}</strong>
        <button id="btn-close-entity" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        <div class="train-status-banner">
          🧭 ${t('deposits.discoveredSince', { year: def.discoveryYear })} · ${t('hud.tileInfo', {
            x: deposit.tx,
            y: deposit.ty,
            h: deposit.elevation
          })}
        </div>
        <div class="depot-section-label">⛏️ ${t('industries.reservesLabel')}</div>
        <div class="catalog-list">
          <div class="catalog-row">
            <div class="catalog-info">
              <strong>${t('deposits.estimatedYield', {
                min: est.min,
                max: est.max
              })}</strong>
              <span>${t('deposits.multiplierInfo', { mult })}</span>
            </div>
            <strong>~${est.typical} t</strong>
          </div>
        </div>
        <div class="depot-hint" style="margin-top:8px;">
          ${developmentHint}
        </div>
      </div>
    </div>
  `;
}

export function renderSubstationSheetHtml(
  sub: Substation,
  powerGrid: PowerGrid
): string {
  const summary = powerGrid.getNetworkSummary(sub.networkId);
  const genMw = summary?.generatedMw ?? 0;
  const capMw = summary?.capacityMw ?? 0;
  const demMw = summary?.demandMw ?? 0;
  const rev = summary?.monthlyRevenue ?? 0;

  const statusLine =
    genMw > 0
      ? `🟢 ${t('power.statusLive', { gen: genMw, demand: demMw })}`
      : capMw === 0
        ? `🟠 ${t('power.statusNoFuel')}`
        : `🟡 ${t('power.statusNoConsumers', { cap: capMw })}`;

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🔌 ${t('power.substationTitle', { id: sub.id })}</strong>
        <button id="btn-close-entity" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        <div class="train-status-banner">${statusLine}</div>
        <div class="catalog-list">
          <div class="catalog-row">
            <span>⚡ ${t('power.gridFlow')}</span>
            <strong>${genMw} / ${demMw} MW</strong>
          </div>
          <div class="catalog-row">
            <span>💰 ${t('power.monthlySales')}</span>
            <strong>+${formatCurrency(rev)}/${t('towns.mo')}</strong>
          </div>
        </div>
        <div class="depot-hint" style="margin-top:8px;">
          ${t('power.substationHint')}
        </div>
      </div>
    </div>
  `;
}
