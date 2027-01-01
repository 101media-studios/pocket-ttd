import {
  DEPOSIT_DEFS,
  getDepositDef,
  getSpacingScale,
  INDUSTRY_SPACING,
  type DepositDef,
  type DepositKind
} from '../../data/deposits';
import { getMapScaleBalance } from '../../data/worldGen';
import { TerrainGrid, WATER_LEVEL } from '../world/TerrainGrid';
import type { IndustrySystem } from './IndustrySystem';
import type { TownSystem } from './TownSystem';

export interface ResourceDeposit {
  id: number;
  kind: DepositKind;
  tx: number;
  ty: number;
  elevation: number;
  discovered: boolean;
  claimedByIndustryId: number | null;
  exhausted: boolean;
}

function hashRand(seed: number, step: number): number {
  let n = Math.imul(seed ^ 0x27d4eb2d, 2246822519) + Math.imul(step, 3266489917);
  n = (n ^ (n >>> 15)) | 0;
  n = Math.imul(n, 668265263);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

function pickDepositDef(
  elev: number,
  onWater: boolean,
  roll: number
): DepositDef | null {
  const eligible = DEPOSIT_DEFS.filter(
    (d) =>
      Boolean(d.onWater) === onWater &&
      (onWater || (elev >= d.minElevation && elev <= d.maxElevation))
  );
  if (eligible.length === 0) return null;

  let total = 0;
  for (const d of eligible) total += d.spawnWeight;
  let target = roll * total;
  for (const d of eligible) {
    target -= d.spawnWeight;
    if (target <= 0) return d;
  }
  return eligible[eligible.length - 1];
}

export class ResourceDepositSystem {
  public readonly width: number;
  public readonly height: number;
  private readonly deposits = new Map<number, ResourceDeposit>();
  private nextId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  public getAllDeposits(): ResourceDeposit[] {
    return Array.from(this.deposits.values());
  }

  public getAvailableDeposits(): ResourceDeposit[] {
    return Array.from(this.deposits.values()).filter(
      (d) => d.discovered && d.claimedByIndustryId === null && !d.exhausted
    );
  }

  public getDepositAt(tx: number, ty: number, exactOnly = false): ResourceDeposit | undefined {
    for (const dep of this.deposits.values()) {
      if (!dep.discovered || dep.exhausted || dep.claimedByIndustryId !== null) {
        continue;
      }
      if (dep.tx === tx && dep.ty === ty) {
        return dep;
      }
    }
    if (exactOnly) return undefined;

    for (const dep of this.deposits.values()) {
      if (!dep.discovered || dep.exhausted || dep.claimedByIndustryId !== null) {
        continue;
      }
      if (Math.abs(dep.tx - tx) <= 1 && Math.abs(dep.ty - ty) <= 1) {
        return dep;
      }
    }
    return undefined;
  }

  public hasUnclaimedDepositNear(
    wx: number,
    wy: number,
    minDist: number,
    ignoreDepositId?: number
  ): boolean {
    for (const dep of this.deposits.values()) {
      if (dep.exhausted || dep.claimedByIndustryId !== null) continue;
      if (ignoreDepositId !== undefined && dep.id === ignoreDepositId) continue;
      if (Math.hypot(dep.tx + 0.5 - wx, dep.ty + 0.5 - wy) < minDist) {
        return true;
      }
    }
    return false;
  }

  public hasAvailableDepositNear(
    wx: number,
    wy: number,
    minDist: number,
    ignoreDepositId?: number
  ): boolean {
    return this.hasUnclaimedDepositNear(wx, wy, minDist, ignoreDepositId);
  }

  public revealDepositsForYear(
    year: number,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): DepositKind[] {
    const newlyDiscoveredKinds = new Set<DepositKind>();

    for (const dep of this.deposits.values()) {
      if (dep.discovered || dep.exhausted) continue;
      const def = getDepositDef(dep.kind);
      if (year < def.discoveryYear) continue;

      if (isBlockedTile?.(dep.tx, dep.ty)) {
        dep.exhausted = true;
        continue;
      }

      dep.discovered = true;
      newlyDiscoveredKinds.add(dep.kind);
    }

    return Array.from(newlyDiscoveredKinds);
  }

  public populateDeposits(
    terrain: TerrainGrid,
    seed: number,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    isBlockedTile: (tx: number, ty: number) => boolean,
    startYear = 1930
  ): void {
    this.clear();
    const mapBalance = getMapScaleBalance(this.width);
    const landTarget = Math.max(6, Math.round(mapBalance.industriesPerType * 2.4));
    const seaTarget = Math.max(3, Math.round(mapBalance.industriesPerType * 1.4));
    const scale = getSpacingScale(this.width, this.height);
    const margin = 6;
    const houseBuf = INDUSTRY_SPACING.depositTownHouseBuffer;

    const towns = townSystem.getAllTowns();
    const industries = industrySystem.getAllIndustries();

    let step = 1;
    let placedLand = 0;
    let placedSea = 0;

    for (
      let attempt = 0;
      attempt < 4200 && (placedLand < landTarget || placedSea < seaTarget);
      attempt++
    ) {
      const tx =
        margin + Math.floor(hashRand(seed, step++) * Math.max(1, this.width - margin * 2));
      const ty =
        margin + Math.floor(hashRand(seed, step++) * Math.max(1, this.height - margin * 2));

      if (!terrain.isValidTile(tx, ty)) continue;
      const isWater = terrain.isWaterTile(tx, ty);
      if (isWater && placedSea >= seaTarget) continue;
      if (!isWater && placedLand >= landTarget) continue;
      if (!isWater && terrain.getSlopeMask(tx, ty) !== 0) continue;
      if (isBlockedTile(tx, ty)) continue;

      const elev = isWater ? WATER_LEVEL : terrain.getTileMinHeight(tx, ty);
      const def = pickDepositDef(elev, isWater, hashRand(seed, step++));
      if (!def) continue;

      if (isWater) {
        const clr = def.minShoreClearance ?? 2;
        let tooCloseToShore = false;
        for (let dy = -clr; dy <= clr && !tooCloseToShore; dy++) {
          for (let dx = -clr; dx <= clr; dx++) {
            if (!terrain.isValidTile(tx + dx, ty + dy) || !terrain.isWaterTile(tx + dx, ty + dy)) {
              tooCloseToShore = true;
              break;
            }
          }
        }
        if (tooCloseToShore) continue;
      }

      const cx = tx + 0.5;
      const cy = ty + 0.5;

      let nearTown = false;
      const minTownDist = INDUSTRY_SPACING.minDepositToTownCenterDist * scale;
      for (const town of towns) {
        if (Math.hypot(town.centerX + 0.5 - cx, town.centerY + 0.5 - cy) < minTownDist) {
          nearTown = true;
          break;
        }
      }
      if (nearTown) continue;

      if (!isWater) {
        for (let dy = -houseBuf; dy <= houseBuf && !nearTown; dy++) {
          for (let dx = -houseBuf; dx <= houseBuf; dx++) {
            if (townSystem.hasTownBuildingAt(tx + dx, ty + dy)) {
              nearTown = true;
              break;
            }
          }
        }
        if (nearTown) continue;
      }

      let nearIndustry = false;
      for (const ind of industries) {
        const ix = ind.tx + ind.width * 0.5;
        const iy = ind.ty + ind.height * 0.5;
        const isSameChain =
          def.industryDefId !== null && ind.defId === def.industryDefId;
        const reqDist =
          (isSameChain
            ? INDUSTRY_SPACING.minDepositToMatchingIndustryDist
            : INDUSTRY_SPACING.minDepositToIndustryDist) * scale;

        if (Math.hypot(ix - cx, iy - cy) < reqDist) {
          nearIndustry = true;
          break;
        }
      }
      if (nearIndustry) continue;

      let nearOtherDeposit = false;
      for (const other of this.deposits.values()) {
        const reqDist =
          (other.kind === def.id
            ? INDUSTRY_SPACING.minSameDepositDist
            : INDUSTRY_SPACING.minDepositToDepositDist) * scale;

        if (Math.hypot(other.tx + 0.5 - cx, other.ty + 0.5 - cy) < reqDist) {
          nearOtherDeposit = true;
          break;
        }
      }
      if (nearOtherDeposit) continue;

      const id = this.nextId++;
      this.deposits.set(id, {
        id,
        kind: def.id,
        tx,
        ty,
        elevation: elev,
        discovered: startYear >= def.discoveryYear,
        claimedByIndustryId: null,
        exhausted: false
      });
      if (isWater) placedSea++;
      else placedLand++;
    }
  }

  public findNearestDevelopableDeposit(
    cx: number,
    cy: number,
    maxManhattanDist: number,
    currentYear = 1930
  ): ResourceDeposit | null {
    let best: ResourceDeposit | null = null;
    let bestDist = Infinity;

    for (const dep of this.deposits.values()) {
      if (!dep.discovered || dep.exhausted || dep.claimedByIndustryId !== null) {
        continue;
      }
      const def = getDepositDef(dep.kind);
      if (currentYear < def.discoveryYear || !def.industryDefId) continue;
      if (currentYear < def.industryUnlockYear) continue;

      const dist = Math.abs(dep.tx - cx) + Math.abs(dep.ty - cy);
      if (dist <= maxManhattanDist && dist < bestDist) {
        bestDist = dist;
        best = dep;
      }
    }
    return best;
  }

  public claimDeposit(depositId: number, industryId: number): void {
    const dep = this.deposits.get(depositId);
    if (dep) dep.claimedByIndustryId = industryId;
  }

  public markIndustryClosed(industryId: number): void {
    for (const dep of this.deposits.values()) {
      if (dep.claimedByIndustryId === industryId) {
        dep.claimedByIndustryId = null;
        dep.exhausted = true;
      }
    }
  }

  public clear(): void {
    this.deposits.clear();
    this.nextId = 1;
  }
}
