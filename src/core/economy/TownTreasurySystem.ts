import { ECONOMY, getIndustryEconomy } from '../../data/economy';
import {
  getDepositDef,
  getSpacingScale,
  INDUSTRY_SPACING,
  type DepositKind
} from '../../data/deposits';
import {
  getAvailableIndustries,
  getIndustryDef,
  type IndustryDef
} from '../../data/industries';
import { getMapScaleBalance } from '../../data/worldGen';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TreeSystem } from '../world/TreeSystem';
import type { IdleFactoryAdvisor } from './IndustryLifecycle';
import type { IndustryInstance, IndustrySystem } from './IndustrySystem';
import type { ResourceDepositSystem } from './ResourceDepositSystem';
import {
  creditProductionOwnerMargins,
  evaluateIdleFactoryWithCouncil,
  hasTownCrisisIndustry,
  runCouncilCrisisTriage,
  type CouncilEvent,
  type TownFiscalSummary,
  type TreasuryStore
} from './TownCouncil';
import type { Town, TownSystem } from './TownSystem';

export interface TownInvestmentEvent {
  townId: number;
  townName: string;
  industry: IndustryInstance;
}

function hashRand(seed: number, step: number): number {
  let n = Math.imul(seed ^ 0x85ebca6b, 2246822519) + Math.imul(step, 3266489917);
  n = (n ^ (n >>> 15)) | 0;
  n = Math.imul(n, 668265263);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

export class TownTreasurySystem {
  private readonly treasuries = new Map<number, number>();
  private readonly cooldownMonths = new Map<number, number>();
  private readonly fiscalSummaries = new Map<number, TownFiscalSummary>();

  private readonly store: TreasuryStore = {
    get: (townId) => this.getTreasury(townId),
    set: (townId, amount) => {
      this.treasuries.set(townId, Math.max(0, amount));
    }
  };

  public getTreasury(townId: number): number {
    return this.treasuries.get(townId) ?? ECONOMY.townTreasury.startingTreasury;
  }

  public getTownFiscalSummary(townId: number): TownFiscalSummary {
    return (
      this.fiscalSummaries.get(townId) ?? {
        monthlyOwnerIncome: 0,
        monthlyIdleDrain: 0,
        supportedIdleCount: 0,
        inCrisis: this.getTreasury(townId) <= 0
      }
    );
  }

  public syncTownFields(townSystem: TownSystem): void {
    for (const town of townSystem.getAllTowns()) {
      if (!this.treasuries.has(town.id)) {
        const initial =
          ECONOMY.townTreasury.startingTreasury +
          Math.round(town.population * 2.5);
        this.treasuries.set(town.id, initial);
      }
      town.treasury = this.getTreasury(town.id);
    }
  }

  /**
   * Assigns every unowned industry to its nearest town so owner margins & idle drain work from day 1.
   */
  public assignInitialOwners(
    townSystem: TownSystem,
    industrySystem: IndustrySystem
  ): void {
    const towns = townSystem.getAllTowns();
    if (towns.length === 0) return;

    for (const ind of industrySystem.getAllIndustries()) {
      if (ind.ownerTownId !== null) continue;
      const cx = ind.tx + ind.width * 0.5;
      const cy = ind.ty + ind.height * 0.5;
      let nearest = towns[0];
      let bestDist = Infinity;
      for (const town of towns) {
        const d = Math.hypot(town.centerX - cx, town.centerY - cy);
        if (d < bestDist) {
          bestDist = d;
          nearest = town;
        }
      }
      ind.ownerTownId = nearest.id;
    }
  }

  public donateToTown(
    town: Town,
    amount: number,
    industrySystem?: IndustrySystem
  ): CouncilEvent[] {
    if (amount <= 0) return [];
    const next = Math.max(0, this.getTreasury(town.id) + amount);
    this.treasuries.set(town.id, next);
    town.treasury = next;
    if (industrySystem) {
      return runCouncilCrisisTriage(town, industrySystem, this.store);
    }
    return [];
  }

  public creditDeliveryNear(
    tx: number,
    ty: number,
    revenue: number,
    townSystem: TownSystem
  ): void {
    if (revenue <= 0) return;
    let nearest: Town | null = null;
    let bestDist = Infinity;
    for (const town of townSystem.getAllTowns()) {
      const d = Math.abs(town.centerX - tx) + Math.abs(town.centerY - ty);
      if (d < bestDist) {
        bestDist = d;
        nearest = town;
      }
    }
    if (!nearest || bestDist > 26) return;
    const bonus = Math.max(
      25,
      Math.round(revenue * ECONOMY.townTreasury.deliveryTaxShare)
    );
    this.donateToTown(nearest, bonus);
  }

  /**
   * Prepares monthly fiscal tracking and returns the hidden Town Council advisor callback
   * for `IndustrySystem.tickMonthly(...)`.
   */
  public beginMonthlyCouncilCycle(
    townSystem: TownSystem,
    councilEventsOut: CouncilEvent[]
  ): IdleFactoryAdvisor {
    this.fiscalSummaries.clear();
    for (const town of townSystem.getAllTowns()) {
      this.fiscalSummaries.set(town.id, {
        monthlyOwnerIncome: 0,
        monthlyIdleDrain: 0,
        supportedIdleCount: 0,
        inCrisis: this.getTreasury(town.id) <= 0
      });
    }

    return (ind) =>
      evaluateIdleFactoryWithCouncil(
        ind,
        townSystem,
        this.store,
        this.fiscalSummaries,
        councilEventsOut
      );
  }

  public tickMonthly(
    year: number,
    seed: number,
    townSystem: TownSystem,
    industrySystem: IndustrySystem,
    depositSystem: ResourceDepositSystem,
    terrain: TerrainGrid,
    trees: TreeSystem,
    isBlockedTile: (tx: number, ty: number) => boolean
  ): TownInvestmentEvent[] {
    const cfg = ECONOMY.townTreasury;
    const events: TownInvestmentEvent[] = [];
    let step = 1;

    // 1. Credit owner towns with margins from actual industry production
    creditProductionOwnerMargins(
      townSystem,
      industrySystem,
      this.store,
      this.fiscalSummaries
    );

    const availableTypes = Math.max(1, getAvailableIndustries(year).length);
    const baseTarget =
      getMapScaleBalance(industrySystem.width).industriesPerType * availableTypes;
    const maxActiveIndustries = Math.round(
      baseTarget * INDUSTRY_SPACING.maxMapIndustryMultiplier
    );

    for (const town of townSystem.getAllTowns()) {
      const tax =
        cfg.baseMonthlyTax +
        Math.round(town.population * cfg.monthlyTaxPerPop * town.passengerMultiplier);
      const balance = Math.max(0, this.getTreasury(town.id) + tax);
      this.treasuries.set(town.id, balance);
      town.treasury = balance;

      const summary = this.fiscalSummaries.get(town.id);
      if (summary) {
        summary.inCrisis = balance <= 0 || summary.inCrisis;
      }

      const cd = this.cooldownMonths.get(town.id) ?? 0;
      if (cd > 0) {
        this.cooldownMonths.set(town.id, cd - 1);
        continue;
      }

      // Council won't fund new industries while any owned factory is in crisis
      if (hasTownCrisisIndustry(town.id, industrySystem)) continue;
      if (balance < cfg.autoInvestThreshold) continue;
      if (industrySystem.getActiveIndustryCount() >= maxActiveIndustries) continue;

      const built = this.tryTownAutonomousInvestment(
        town,
        year,
        seed + step++,
        townSystem,
        industrySystem,
        depositSystem,
        terrain,
        trees,
        isBlockedTile
      );

      if (built) {
        built.ownerTownId = town.id;
        const cost = Math.min(balance, getIndustryEconomy(built.defId).fundCost);
        const remaining = Math.max(0, balance - cost);
        this.treasuries.set(town.id, remaining);
        town.treasury = remaining;
        this.cooldownMonths.set(town.id, cfg.investCooldownMonths);
        events.push({
          townId: town.id,
          townName: town.name,
          industry: built
        });
      }
    }

    return events;
  }

  public clear(): void {
    this.treasuries.clear();
    this.cooldownMonths.clear();
    this.fiscalSummaries.clear();
  }

  private tryTownAutonomousInvestment(
    town: Town,
    year: number,
    seed: number,
    townSystem: TownSystem,
    industrySystem: IndustrySystem,
    depositSystem: ResourceDepositSystem,
    terrain: TerrainGrid,
    trees: TreeSystem,
    isBlockedTile: (tx: number, ty: number) => boolean
  ): IndustryInstance | null {
    const cfg = ECONOMY.townTreasury;
    const isTownHouse = (x: number, y: number): boolean =>
      townSystem.hasTownBuildingAt(x, y);

    // 1. Prefer developing a nearby unclaimed mineral deposit if it respects spacing
    const deposit = depositSystem.findNearestDevelopableDeposit(
      town.centerX,
      town.centerY,
      cfg.depositSearchRadius,
      year
    );
    if (deposit) {
      const depDef = getDepositDef(deposit.kind);
      const indDef = depDef.industryDefId ? getIndustryDef(depDef.industryDefId) : undefined;
      if (indDef && year >= indDef.introYear) {
        const placed = this.placeNearPoint(
          indDef,
          deposit.tx - Math.floor(indDef.width * 0.5),
          deposit.ty - Math.floor(indDef.height * 0.5),
          0,
          3,
          seed,
          deposit.kind,
          deposit.id,
          town.id,
          industrySystem,
          depositSystem,
          terrain,
          trees,
          isBlockedTile,
          isTownHouse
        );
        if (placed) {
          depositSystem.claimDeposit(deposit.id, placed.id);
          return placed;
        }
      }
    }

    // 2. Otherwise invest in a processing plant or forest in an outer ring around the town
    const candidates = getAvailableIndustries(year).filter(
      (d) => d.category === 'processing' || d.id === 'forest'
    );
    if (candidates.length === 0) return null;

    const preferProcessing =
      town.archetype === 'industrial' ||
      town.archetype === 'market' ||
      hashRand(seed, 3) < 0.78;

    const pool = candidates.filter((d) =>
      preferProcessing ? d.category === 'processing' : true
    );
    const chosen =
      pool[Math.floor(hashRand(seed, 7) * pool.length)] ?? candidates[0];

    return this.placeNearPoint(
      chosen,
      town.centerX,
      town.centerY,
      INDUSTRY_SPACING.townInvestMinRadius,
      INDUSTRY_SPACING.townInvestMaxRadius,
      seed + 19,
      null,
      undefined,
      town.id,
      industrySystem,
      depositSystem,
      terrain,
      trees,
      isBlockedTile,
      isTownHouse
    );
  }

  private placeNearPoint(
    def: IndustryDef,
    cx: number,
    cy: number,
    minRadius: number,
    maxRadius: number,
    seed: number,
    depositKind: DepositKind | null,
    claimingDepositId: number | undefined,
    ownerTownId: number,
    industrySystem: IndustrySystem,
    depositSystem: ResourceDepositSystem,
    terrain: TerrainGrid,
    trees: TreeSystem,
    isBlockedTile: (tx: number, ty: number) => boolean,
    isTownBuildingAt: (tx: number, ty: number) => boolean
  ): IndustryInstance | null {
    const scale = getSpacingScale(industrySystem.width, industrySystem.height);
    const depositClearance = INDUSTRY_SPACING.minDepositToIndustryDist * scale;
    let step = 1;

    for (let attempt = 0; attempt < 140; attempt++) {
      const angle = hashRand(seed, step++) * Math.PI * 2;
      const dist =
        minRadius + hashRand(seed, step++) * Math.max(0, maxRadius - minRadius);
      const tx = Math.round(cx + Math.cos(angle) * dist);
      const ty = Math.round(cy + Math.sin(angle) * dist);

      const centerX = tx + def.width * 0.5;
      const centerY = ty + def.height * 0.5;
      if (
        depositSystem.hasAvailableDepositNear(
          centerX,
          centerY,
          depositClearance,
          claimingDepositId
        )
      ) {
        continue;
      }

      if (
        !industrySystem.canPlaceIndustry(
          def,
          tx,
          ty,
          terrain,
          isBlockedTile,
          isTownBuildingAt
        )
      ) {
        continue;
      }

      return industrySystem.placeIndustry(def, tx, ty, terrain, trees, {
        depositKind,
        seed: seed + attempt,
        ownerTownId
      });
    }
    return null;
  }
}
