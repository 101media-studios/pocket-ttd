import type { TerrainGrid } from '../world/TerrainGrid';
import type { TreeSystem } from '../world/TreeSystem';

export const POWER_N = 1 << 0;
export const POWER_E = 1 << 1;
export const POWER_S = 1 << 2;
export const POWER_W = 1 << 3;

export interface Substation {
  id: number;
  tx: number;
  ty: number;
  elevation: number;
  networkId: number;
  suppliedMw: number;
  demandMw: number;
}

export interface PowerNetworkSummary {
  networkId: number;
  generatedMw: number;
  capacityMw: number;
  demandMw: number;
  /** 0..1 ratio of demand satisfied this month */
  satisfaction: number;
  monthlyRevenue: number;
}

const DIRS: ReadonlyArray<{ dx: number; dy: number; bit: number; opp: number }> = [
  { dx: 0, dy: -1, bit: POWER_N, opp: POWER_S },
  { dx: 1, dy: 0, bit: POWER_E, opp: POWER_W },
  { dx: 0, dy: 1, bit: POWER_S, opp: POWER_N },
  { dx: -1, dy: 0, bit: POWER_W, opp: POWER_E }
];

export class PowerGrid {
  public readonly width: number;
  public readonly height: number;
  public readonly lineBits: Uint8Array;
  private readonly substations = new Map<number, Substation>();
  private readonly tileToSubstation: Int32Array;
  private readonly tileNetworkId: Int32Array;
  private readonly networkSummaries = new Map<number, PowerNetworkSummary>();
  private readonly poweredTownIds = new Set<number>();
  private readonly poweredIndustryIds = new Set<number>();
  private nextSubstationId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.lineBits = new Uint8Array(width * height);
    this.tileToSubstation = new Int32Array(width * height);
    this.tileNetworkId = new Int32Array(width * height);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getBits(tx: number, ty: number): number {
    if (!this.isValid(tx, ty)) return 0;
    return this.lineBits[ty * this.width + tx];
  }

  public hasLine(tx: number, ty: number): boolean {
    return this.getBits(tx, ty) !== 0;
  }

  public hasAnyPowerAt(tx: number, ty: number): boolean {
    return this.hasLine(tx, ty) || this.hasSubstationAt(tx, ty);
  }

  public addLineBits(tx: number, ty: number, mask: number): void {
    if (!this.isValid(tx, ty)) return;
    this.lineBits[ty * this.width + tx] |= mask;
  }

  public getSubstationAt(tx: number, ty: number): Substation | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToSubstation[ty * this.width + tx];
    return id > 0 ? this.substations.get(id) : undefined;
  }

  public getSubstationById(id: number): Substation | undefined {
    return this.substations.get(id);
  }

  public hasSubstationAt(tx: number, ty: number): boolean {
    return this.getSubstationAt(tx, ty) !== undefined;
  }

  public getAllSubstations(): Substation[] {
    return Array.from(this.substations.values());
  }

  public getLineTileCount(): number {
    let count = 0;
    for (let i = 0; i < this.lineBits.length; i++) {
      if (this.lineBits[i] !== 0) count++;
    }
    return count;
  }

  public canPlaceSubstation(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    isBlockedTile: (x: number, y: number) => boolean
  ): boolean {
    if (!terrain.isValidTile(tx, ty) || terrain.isWaterTile(tx, ty)) return false;
    if (terrain.getSlopeMask(tx, ty) !== 0) return false;
    if (this.hasSubstationAt(tx, ty)) return false;
    if (isBlockedTile(tx, ty)) return false;
    return true;
  }

  public placeSubstation(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    trees: TreeSystem
  ): Substation {
    const id = this.nextSubstationId++;
    const sub: Substation = {
      id,
      tx,
      ty,
      elevation: terrain.getTileMinHeight(tx, ty),
      networkId: 0,
      suppliedMw: 0,
      demandMw: 0
    };
    this.substations.set(id, sub);
    this.tileToSubstation[ty * this.width + tx] = id;
    trees.clearTile(tx, ty);

    // Auto-connect to any adjacent existing power lines or substations
    for (const d of DIRS) {
      const nx = tx + d.dx;
      const ny = ty + d.dy;
      if (!this.isValid(nx, ny)) continue;
      if (this.hasAnyPowerAt(nx, ny)) {
        this.addLineBits(tx, ty, d.bit);
        this.addLineBits(nx, ny, d.opp);
      }
    }

    this.recomputeNetworks();
    return sub;
  }

  public removePowerAt(tx: number, ty: number): {
    removedSubstation: boolean;
    removedLine: boolean;
  } {
    if (!this.isValid(tx, ty)) {
      return { removedSubstation: false, removedLine: false };
    }
    const idx = ty * this.width + tx;
    const subId = this.tileToSubstation[idx];
    const hadLine = this.lineBits[idx] !== 0;

    if (subId > 0) {
      this.substations.delete(subId);
      this.tileToSubstation[idx] = 0;
    }
    this.lineBits[idx] = 0;

    for (const d of DIRS) {
      const nx = tx + d.dx;
      const ny = ty + d.dy;
      if (this.isValid(nx, ny)) {
        this.lineBits[ny * this.width + nx] &= ~d.opp;
      }
    }

    if (subId > 0 || hadLine) {
      this.recomputeNetworks();
    }
    return { removedSubstation: subId > 0, removedLine: hadLine };
  }

  public recomputeNetworks(): number {
    this.tileNetworkId.fill(0);
    let nextNet = 1;
    const queue: number[] = [];

    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        const startIdx = ty * this.width + tx;
        if (this.tileNetworkId[startIdx] !== 0) continue;
        if (this.lineBits[startIdx] === 0 && this.tileToSubstation[startIdx] === 0) {
          continue;
        }

        const netId = nextNet++;
        this.tileNetworkId[startIdx] = netId;
        queue.length = 0;
        queue.push(startIdx);

        let head = 0;
        while (head < queue.length) {
          const curIdx = queue[head++];
          const cx = curIdx % this.width;
          const cy = Math.floor(curIdx / this.width);
          const bits = this.lineBits[curIdx];
          const isSub = this.tileToSubstation[curIdx] > 0;

          for (const d of DIRS) {
            const nx = cx + d.dx;
            const ny = cy + d.dy;
            if (!this.isValid(nx, ny)) continue;
            const nIdx = ny * this.width + nx;
            if (this.tileNetworkId[nIdx] !== 0) continue;

            const nBits = this.lineBits[nIdx];
            const nIsSub = this.tileToSubstation[nIdx] > 0;
            const linked =
              (bits & d.bit) !== 0 ||
              (nBits & d.opp) !== 0 ||
              (isSub && nIsSub);

            if (linked && (nBits !== 0 || nIsSub)) {
              this.tileNetworkId[nIdx] = netId;
              queue.push(nIdx);
            }
          }
        }
      }
    }

    for (const sub of this.substations.values()) {
      sub.networkId = this.tileNetworkId[sub.ty * this.width + sub.tx];
    }
    return nextNet - 1;
  }

  public getNetworkSummary(networkId: number): PowerNetworkSummary | undefined {
    return this.networkSummaries.get(networkId);
  }

  public setSimulationResults(
    summaries: Map<number, PowerNetworkSummary>,
    poweredTowns: Set<number>,
    poweredIndustries: Set<number>
  ): void {
    this.networkSummaries.clear();
    for (const [k, v] of summaries.entries()) this.networkSummaries.set(k, v);
    this.poweredTownIds.clear();
    for (const id of poweredTowns) this.poweredTownIds.add(id);
    this.poweredIndustryIds.clear();
    for (const id of poweredIndustries) this.poweredIndustryIds.add(id);
  }

  public isTownPowered(townId: number): boolean {
    return this.poweredTownIds.has(townId);
  }

  public isIndustryPowered(industryId: number): boolean {
    return this.poweredIndustryIds.has(industryId);
  }

  public clear(): void {
    this.lineBits.fill(0);
    this.tileToSubstation.fill(0);
    this.tileNetworkId.fill(0);
    this.substations.clear();
    this.networkSummaries.clear();
    this.poweredTownIds.clear();
    this.poweredIndustryIds.clear();
    this.nextSubstationId = 1;
  }
}
