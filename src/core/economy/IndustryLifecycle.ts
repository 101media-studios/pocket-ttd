import {
  ECONOMY,
  getDepositReserveMultiplier,
  getIndustryEconomy
} from '../../data/economy';
import type { DepositKind } from '../../data/deposits';
import { getIndustryDef, type IndustryDef } from '../../data/industries';
import type { IndustryInstance } from './IndustrySystem';
import type { IdleFactoryDecision } from './TownCouncil';

export type LifecycleEventKind =
  | 'mine_low'
  | 'mine_depleted'
  | 'factory_warning'
  | 'factory_closed';

export interface LifecycleEvent {
  kind: LifecycleEventKind;
  industryId: number;
  industryName: string;
  monthsLeft?: number;
}

export interface LifecycleMonthlyResult {
  events: LifecycleEvent[];
  removedIndustryIds: number[];
  visualsChanged: boolean;
}

export type IdleFactoryAdvisor = (ind: IndustryInstance) => IdleFactoryDecision;

function hashVariance(seed: number, id: number): number {
  let n = Math.imul(seed ^ 0x6c8e9cf5, 1597334677) + Math.imul(id, 3812015801);
  n = (n ^ (n >>> 15)) | 0;
  n = Math.imul(n, 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

export function resolveInitialMineReserves(
  def: IndustryDef,
  depositKind: DepositKind | null,
  seed: number,
  instanceId: number
): number | null {
  if (!depositKind && def.id !== 'coal_mine') {
    return null;
  }
  const kind: DepositKind = depositKind ?? 'coal';
  const mult = getDepositReserveMultiplier(kind);
  if (mult <= 0) return null;

  const cfg = ECONOMY.industryLifecycle;
  const roll = hashVariance(seed, instanceId);
  const spread =
    cfg.reserveRandomMin + roll * (cfg.reserveRandomMax - cfg.reserveRandomMin);

  return Math.max(200, Math.round(cfg.baseMineReserveUnits * mult * spread));
}

/**
 * Advances 1 month of production, mine depletion, and idle factory countdowns.
 */
export function stepIndustriesMonthly(
  industries: Iterable<IndustryInstance>,
  elapsedGameMonths: number,
  idleAdvisor?: IdleFactoryAdvisor
): LifecycleMonthlyResult {
  const cfg = ECONOMY.industryLifecycle;
  const events: LifecycleEvent[] = [];
  const removedIndustryIds: number[] = [];
  let visualsChanged = false;

  for (const ind of industries) {
    const def = getIndustryDef(ind.defId);
    if (!def) continue;

    // 1. Already closed ruin waiting to clear its footprint
    if (ind.closed) {
      ind.closedMonthsRemaining--;
      if (ind.closedMonthsRemaining <= 0) {
        removedIndustryIds.push(ind.id);
        visualsChanged = true;
      }
      continue;
    }

    const econ = getIndustryEconomy(def.id);

    // 2. Primary industry: steady output or depleting mine reserves
    if (def.category === 'primary') {
      let desiredOutput = econ.baseMonthlyOutput;

      if (ind.maxReserves !== null && ind.remainingReserves !== null) {
        const ratio = ind.remainingReserves / Math.max(1, ind.maxReserves);

        if (ratio <= cfg.mineLowReserveRatio) {
          if (!ind.lowReserveWarned) {
            ind.lowReserveWarned = true;
            events.push({
              kind: 'mine_low',
              industryId: ind.id,
              industryName: ind.name
            });
          }
          const taper = Math.max(0.4, ratio / Math.max(0.01, cfg.mineLowReserveRatio));
          desiredOutput = Math.max(4, Math.round(desiredOutput * taper));
        }

        const extracted = Math.min(ind.remainingReserves, desiredOutput);
        ind.remainingReserves -= extracted;
        desiredOutput = extracted;

        if (ind.remainingReserves <= 0) {
          ind.remainingReserves = 0;
          ind.closed = true;
          ind.closedMonthsRemaining = cfg.closedRuinMonths;
          for (const outCargo of def.produces) {
            ind.lastMonthProduced[outCargo] = 0;
          }
          events.push({
            kind: 'mine_depleted',
            industryId: ind.id,
            industryName: ind.name
          });
          visualsChanged = true;
          continue;
        }
      }

      for (const outCargo of def.produces) {
        ind.lastMonthProduced[outCargo] = desiredOutput;
        ind.storedOutput[outCargo] = Math.min(
          180,
          (ind.storedOutput[outCargo] ?? 0) + desiredOutput
        );
      }
      continue;
    }

    // 3. Processing industry: check activity, transport grace, subsidies & council
    const hadInputThisMonth = ind.receivedInputThisMonth;
    ind.receivedInputThisMonth = false;

    for (const outCargo of def.produces) {
      ind.lastMonthProduced[outCargo] = ind.producedThisMonth[outCargo] ?? 0;
      ind.producedThisMonth[outCargo] = 0;
    }

    if (ind.subsidyMonthsRemaining > 0) {
      ind.subsidyMonthsRemaining--;
      ind.idleMonths = 0;
      ind.councilSupportMonths = 0;
      ind.closureWarned = false;
      continue;
    }

    if (ind.transportGraceMonthsRemaining > 0) {
      ind.transportGraceMonthsRemaining--;
      ind.idleMonths = 0;
      ind.councilSupportMonths = 0;
      ind.closureWarned = false;
      continue;
    }

    if (elapsedGameMonths < cfg.initialGraceMonths) {
      continue;
    }

    if (hadInputThisMonth) {
      ind.idleMonths = 0;
      ind.councilSupportMonths = 0;
      ind.closureWarned = false;
      continue;
    }

    const decision: IdleFactoryDecision = idleAdvisor
      ? idleAdvisor(ind)
      : { idleStep: 1.0, forceClose: false };

    if (decision.forceClose) {
      ind.closed = true;
      ind.closedMonthsRemaining = cfg.closedRuinMonths;
      events.push({
        kind: 'factory_closed',
        industryId: ind.id,
        industryName: ind.name
      });
      visualsChanged = true;
      continue;
    }

    ind.idleMonths += decision.idleStep;

    if (ind.idleMonths >= cfg.factoryIdleCloseMonths) {
      ind.closed = true;
      ind.closedMonthsRemaining = cfg.closedRuinMonths;
      events.push({
        kind: 'factory_closed',
        industryId: ind.id,
        industryName: ind.name
      });
      visualsChanged = true;
    } else if (
      ind.idleMonths >= cfg.factoryIdleWarningMonths &&
      !ind.closureWarned
    ) {
      ind.closureWarned = true;
      const remainingSteps = Math.max(1, cfg.factoryIdleCloseMonths - ind.idleMonths);
      const monthsLeft = Math.max(
        1,
        Math.ceil(remainingSteps / Math.max(0.25, decision.idleStep))
      );
      events.push({
        kind: 'factory_warning',
        industryId: ind.id,
        industryName: ind.name,
        monthsLeft
      });
    }
  }

  return { events, removedIndustryIds, visualsChanged };
}
