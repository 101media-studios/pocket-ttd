import { ECONOMY } from '../../data/economy';
import { getIndustryDef } from '../../data/industries';
import type { IndustryInstance, IndustrySystem } from './IndustrySystem';
import type { Town, TownSystem } from './TownSystem';

export type CouncilEventKind =
  | 'council_subsidized'
  | 'council_cut_losses'
  | 'council_rescued';

export interface CouncilEvent {
  kind: CouncilEventKind;
  townId: number;
  townName: string;
  industryId: number;
  industryName: string;
}

export interface TownFiscalSummary {
  monthlyOwnerIncome: number;
  monthlyIdleDrain: number;
  supportedIdleCount: number;
  inCrisis: boolean;
}

export interface IdleFactoryDecision {
  /** Multiplier applied to idleMonths this month (0.5 = rich cross-subsidy, 1 = normal, 2 = bankrupt) */
  idleStep: number;
  /** True if the council decides to cut losses and close the factory immediately */
  forceClose: boolean;
}

export interface TreasuryStore {
  get(townId: number): number;
  set(townId: number, amount: number): void;
}

export function isPowerPlantIndustry(ind: IndustryInstance): boolean {
  return ECONOMY.power.generators[ind.defId] !== undefined;
}

export function getCouncilPatienceLimit(town: Town): number {
  const cfg = ECONOMY.townTreasury;
  const mult = cfg.archetypePatienceMultipliers[town.archetype] ?? 1.0;
  return Math.max(8, Math.round(cfg.councilBasePatienceMonths * mult));
}

/**
 * Credits owner towns with production margin earned by active processing factories
 * (industries that actually processed delivered inputs rather than passive primary stock).
 */
export function creditProductionOwnerMargins(
  townSystem: TownSystem,
  industrySystem: IndustrySystem,
  store: TreasuryStore,
  summaries: Map<number, TownFiscalSummary>
): void {
  const marginPerUnit = ECONOMY.townTreasury.ownerMarginPerUnit;
  if (marginPerUnit <= 0) return;

  for (const ind of industrySystem.getAllIndustries()) {
    if (ind.closed || ind.ownerTownId === null) continue;
    const def = getIndustryDef(ind.defId);
    if (!def || def.category !== 'processing') continue;

    const town = townSystem.getTownById(ind.ownerTownId);
    if (!town) continue;

    let totalUnits = 0;
    for (const amt of Object.values(ind.lastMonthProduced)) {
      totalUnits += amt ?? 0;
    }
    if (totalUnits <= 0) continue;

    const margin = Math.round(totalUnits * marginPerUnit);
    const next = Math.max(0, store.get(town.id) + margin);
    store.set(town.id, next);
    town.treasury = next;

    const sum = summaries.get(town.id);
    if (sum) sum.monthlyOwnerIncome += margin;
  }
}

/**
 * Hidden Town Council monthly evaluation for a single idle processing factory.
 * - Deducts idle drain down to $0 floor (no debt).
 * - Bankrupt ($0) towns accelerate closure (2x).
 * - Wealthy towns cross-subsidize (0.5x) up to archetype patience limit; power plants always priority #1.
 */
export function evaluateIdleFactoryWithCouncil(
  ind: IndustryInstance,
  townSystem: TownSystem,
  store: TreasuryStore,
  summaries: Map<number, TownFiscalSummary>,
  events: CouncilEvent[]
): IdleFactoryDecision {
  const tCfg = ECONOMY.townTreasury;
  const lCfg = ECONOMY.industryLifecycle;

  if (ind.ownerTownId === null) {
    return { idleStep: 1.0, forceClose: false };
  }
  const town = townSystem.getTownById(ind.ownerTownId);
  if (!town) {
    return { idleStep: 1.0, forceClose: false };
  }

  const summary = summaries.get(town.id) ?? {
    monthlyOwnerIncome: 0,
    monthlyIdleDrain: 0,
    supportedIdleCount: 0,
    inCrisis: false
  };
  summaries.set(town.id, summary);

  const beforeCash = store.get(town.id);
  const drain = tCfg.idleFactoryMonthlyDrain;
  const afterCash = Math.max(0, beforeCash - drain);
  store.set(town.id, afterCash);
  town.treasury = afterCash;
  summary.monthlyIdleDrain += drain;

  // Bankrupt / $0 cash crisis -> accelerate closure
  if (afterCash <= 0) {
    summary.inCrisis = true;
    return {
      idleStep: lCfg.bankruptClosureMultiplier,
      forceClose: false
    };
  }

  const isPowerPlant = isPowerPlantIndustry(ind);
  if (isPowerPlant) {
    summary.supportedIdleCount++;
    return {
      idleStep: lCfg.richSubsidyClosureMultiplier,
      forceClose: false
    };
  }

  if (afterCash >= tCfg.richCouncilThreshold) {
    const patienceCap = getCouncilPatienceLimit(town);
    ind.councilSupportMonths++;
    summary.supportedIdleCount++;

    if (ind.councilSupportMonths === 1 && ind.idleMonths >= lCfg.factoryIdleWarningMonths * 0.5) {
      events.push({
        kind: 'council_subsidized',
        townId: town.id,
        townName: town.name,
        industryId: ind.id,
        industryName: ind.name
      });
    }

    if (ind.councilSupportMonths >= patienceCap && ind.idleMonths >= lCfg.factoryIdleWarningMonths) {
      events.push({
        kind: 'council_cut_losses',
        townId: town.id,
        townName: town.name,
        industryId: ind.id,
        industryName: ind.name
      });
      return { idleStep: 1.0, forceClose: true };
    }

    return {
      idleStep: lCfg.richSubsidyClosureMultiplier,
      forceClose: false
    };
  }

  return { idleStep: 1.0, forceClose: false };
}

/**
 * Triggered immediately when the player donates money to a town.
 * Priority: 1) Endangered power plant -> 2) Closest-to-closing factory -> 3) Keep crisis buffer.
 */
export function runCouncilCrisisTriage(
  town: Town,
  industrySystem: IndustrySystem,
  store: TreasuryStore
): CouncilEvent[] {
  const tCfg = ECONOMY.townTreasury;
  const lCfg = ECONOMY.industryLifecycle;
  const events: CouncilEvent[] = [];

  const ownedEndangered = industrySystem
    .getAllIndustries()
    .filter((ind) => {
      if (ind.closed || ind.ownerTownId !== town.id) return false;
      const def = getIndustryDef(ind.defId);
      if (!def || def.category !== 'processing') return false;
      if (ind.subsidyMonthsRemaining > 0 || ind.transportGraceMonthsRemaining > 0) return false;
      return ind.idleMonths >= lCfg.factoryIdleWarningMonths * 0.5;
    })
    .sort((a, b) => {
      const aPow = isPowerPlantIndustry(a) ? 1 : 0;
      const bPow = isPowerPlantIndustry(b) ? 1 : 0;
      if (aPow !== bPow) return bPow - aPow;
      return b.idleMonths - a.idleMonths;
    });

  for (const ind of ownedEndangered) {
    const cash = store.get(town.id);
    const needed = isPowerPlantIndustry(ind)
      ? tCfg.councilRescueCost
      : tCfg.councilRescueCost + tCfg.crisisBufferTarget;
    if (cash < needed) continue;

    const nextCash = Math.max(0, cash - tCfg.councilRescueCost);
    store.set(town.id, nextCash);
    town.treasury = nextCash;

    ind.idleMonths = 0;
    ind.closureWarned = false;
    ind.councilSupportMonths = 0;
    ind.subsidyMonthsRemaining += tCfg.councilRescueMonths;

    events.push({
      kind: 'council_rescued',
      townId: town.id,
      townName: town.name,
      industryId: ind.id,
      industryName: ind.name
    });
  }

  return events;
}

export function hasTownCrisisIndustry(
  townId: number,
  industrySystem: IndustrySystem
): boolean {
  const warnAt = ECONOMY.industryLifecycle.factoryIdleWarningMonths;
  for (const ind of industrySystem.getAllIndustries()) {
    if (ind.closed || ind.ownerTownId !== townId) continue;
    if (ind.idleMonths >= warnAt) return true;
  }
  return false;
}