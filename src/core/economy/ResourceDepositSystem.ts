import { DEPOSIT_DEFS, getDepositDef, type DepositDef, type DepositKind } from '../../data/deposits';
import { getMapScaleBalance } from '../../data/worldGen';
import type { TerrainGrid } from '../world/TerrainGrid';

export interface ResourceDeposit {
  id: number;
  kind: DepositKind;
  tx: number;
  ty: number;
  elevation: number;
  /** Non-null while an active mine is operating on this deposit */
  claimedByIndustryId: number | null;
  exhausted: boolean;
}

function hashRand(seed: number, step: number): number {
  let n = Math.imul(seed ^ 0x27d4eb2d, 2246822519) + Math.imul(step, 3266489917);
  n = (n ^ (n >>> 15)) | 0;
  n = Math.imul(n, 668265263);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

function pickDepositDefForElev(elev: number, roll: number): DepositDef | null {
  const eligible = DEPOSIT_DEFS.filter(
    (d) => elev >= d.minElevation && elev <= d.maxElevation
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
      (d) => d.claimedByIndustryId === null && !d.exhausted
    );
  }

  public getDepositAt(tx: number, ty: number): ResourceDeposit | undefined {
    for (const dep of this.deposits.values()) {
      if (dep.exhausted || dep.claimedByIndustryId !== null) continue;
      if (Math.abs(dep.tx - tx) <= 1 && Math.abs(dep.ty - ty) <= 1) {
        return dep;
      }
    }
    return undefined;
  }

  public populateDeposits(
    terrain: TerrainGrid,
    seed: number,
    isBlockedTile: (tx: number, ty: number) => boolean
  ): void {
    this.clear();
    const scale = getMapScaleBalance(this.width);
    const targetCount = Math.max(6, scale.industriesPerType * 3);
    const margin = 5;

    let step = 1;
    let placed = 0;
    for (let attempt = 0; attempt < 1800 && placed < targetCount; attempt++) {
      const tx = margin + Math.floor(hashRand(seed, step++) * Math.max(1, this.width - margin * 2));
      const ty = margin + Math.floor(hashRand(seed, step++) * Math.max(1, this.height - margin * 2));

      if (!terrain.isValidTile(tx, ty) || terrain.isWaterTile(tx, ty)) continue;
      if (terrain.getSlopeMask(tx, ty) !== 0) continue;
      if (isBlockedTile(tx, ty)) continue;

      const elev = terrain.getTileMinHeight(tx, ty);
      const def = pickDepositDefForElev(elev, hashRand(seed, step++));
      if (!def) continue;

      let tooClose = false;
      for (const other of this.deposits.values()) {
        if (Math.abs(other.tx - tx) + Math.abs(other.ty - ty) < 10) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const id = this.nextId++;
      this.deposits.set(id, {
        id,
        kind: def.id,
        tx,
        ty,
        elevation: elev,
        claimedByIndustryId: null,
        exhausted: false
      });
      placed++;
    }
  }

  public findNearestDevelopableDeposit(
    cx: number,
    cy: number,
    maxManhattanDist: number
  ): ResourceDeposit | null {
    let best: ResourceDeposit | null = null;
    let bestDist = Infinity;

    for (const dep of this.deposits.values()) {
      if (dep.exhausted || dep.claimedByIndustryId !== null) continue;
      const def = getDepositDef(dep.kind);
      if (!def.industryDefId) continue;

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
