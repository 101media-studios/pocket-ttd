import { ECONOMY, getIndustryEconomy } from '../../data/economy';
import { getDepositDef } from '../../data/deposits';
import { getAvailableIndustries, getIndustryDef, type IndustryDef } from '../../data/industries';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TreeSystem } from '../world/TreeSystem';
import type { IndustryInstance, IndustrySystem } from './IndustrySystem';
import type { ResourceDepositSystem } from './ResourceDepositSystem';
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

  public getTreasury(townId: number): number {
    return this.treasuries.get(townId) ?? ECONOMY.townTreasury.startingTreasury;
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

  public donateToTown(town: Town, amount: number): void {
    if (amount <= 0) return;
    const next = this.getTreasury(town.id) + amount;
    this.treasuries.set(town.id, next);
    town.treasury = next;
  }

  /** Credit nearby town treasury when cargo/passengers are delivered in the area */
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

    for (const town of townSystem.getAllTowns()) {
      const tax =
        cfg.baseMonthlyTax +
        Math.round(town.population * cfg.monthlyTaxPerPop * town.passengerMultiplier);
      const balance = this.getTreasury(town.id) + tax;
      this.treasuries.set(town.id, balance);
      town.treasury = balance;

      const cd = this.cooldownMonths.get(town.id) ?? 0;
      if (cd > 0) {
        this.cooldownMonths.set(town.id, cd - 1);
        continue;
      }

      if (balance < cfg.autoInvestThreshold) continue;

      const built = this.tryTownAutonomousInvestment(
        town,
        year,
        seed + step++,
        industrySystem,
        depositSystem,
        terrain,
        trees,
        isBlockedTile
      );

      if (built) {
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
  }

  private tryTownAutonomousInvestment(
    town: Town,
    year: number,
    seed: number,
    industrySystem: IndustrySystem,
    depositSystem: ResourceDepositSystem,
    terrain: TerrainGrid,
    trees: TreeSystem,
    isBlockedTile: (tx: number, ty: number) => boolean
  ): IndustryInstance | null {
    const cfg = ECONOMY.townTreasury;

    // 1. Prefer developing a nearby unclaimed mineral deposit if one exists
    const deposit = depositSystem.findNearestDevelopableDeposit(
      town.centerX,
      town.centerY,
      cfg.depositSearchRadius
    );
    if (deposit) {
      const depDef = getDepositDef(deposit.kind);
      const indDef = depDef.industryDefId ? getIndustryDef(depDef.industryDefId) : undefined;
      if (indDef && year >= indDef.introYear) {
        const placed = this.placeNearPoint(
          indDef,
          deposit.tx,
          deposit.ty,
          4,
          seed,
          deposit.kind,
          industrySystem,
          terrain,
          trees,
          isBlockedTile
        );
        if (placed) {
          depositSystem.claimDeposit(deposit.id, placed.id);
          return placed;
        }
      }
    }

    // 2. Otherwise invest in a processing plant or renewable primary industry near the town
    const candidates = getAvailableIndustries(year).filter(
      (d) => d.category === 'processing' || d.id === 'forest'
    );
    if (candidates.length === 0) return null;

    const preferProcessing =
      town.archetype === 'industrial' ||
      town.archetype === 'market' ||
      hashRand(seed, 3) < 0.72;

    const pool = candidates.filter((d) =>
      preferProcessing ? d.category === 'processing' : true
    );
    const chosen =
      pool[Math.floor(hashRand(seed, 7) * pool.length)] ?? candidates[0];

    return this.placeNearPoint(
      chosen,
      town.centerX,
      town.centerY,
      16,
      seed + 19,
      null,
      industrySystem,
      terrain,
      trees,
      isBlockedTile
    );
  }

  private placeNearPoint(
    def: IndustryDef,
    cx: number,
    cy: number,
    radius: number,
    seed: number,
    depositKind: 'coal' | 'iron_ore' | 'gold' | 'silver' | 'crude_oil' | null,
    industrySystem: IndustrySystem,
    terrain: TerrainGrid,
    trees: TreeSystem,
    isBlockedTile: (tx: number, ty: number) => boolean
  ): IndustryInstance | null {
    let step = 1;
    for (let attempt = 0; attempt < 90; attempt++) {
      const ox = Math.floor((hashRand(seed, step++) * 2 - 1) * radius);
      const oy = Math.floor((hashRand(seed, step++) * 2 - 1) * radius);
      const tx = cx + ox;
      const ty = cy + oy;

      if (!industrySystem.canPlaceIndustry(def, tx, ty, terrain, isBlockedTile)) {
        continue;
      }
      return industrySystem.placeIndustry(def, tx, ty, terrain, trees, {
        depositKind,
        seed: seed + attempt
      });
    }
    return null;
  }
}
