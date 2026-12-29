import type { CargoId } from '../../data/cargos';
import { getIndustryEconomy } from '../../data/economy';
import {
  getAvailableIndustries,
  getIndustryDef,
  type IndustryDef
} from '../../data/industries';
import { getMapScaleBalance, WORLD_GEN } from '../../data/worldGen';
import { TerrainGrid } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';

export interface IndustryInstance {
  id: number;
  name: string;
  defId: string;
  tx: number;
  ty: number;
  width: number;
  height: number;
  elevation: number;
  lastMonthProduced: Partial<Record<CargoId, number>>;
  storedOutput: Partial<Record<CargoId, number>>;
  storedInput: Partial<Record<CargoId, number>>;
}

function hashRand(seed: number, step: number): number {
  let n = Math.imul(seed ^ 0x9e3779b9, 1597334677) + Math.imul(step, 3812015801);
  n = (n ^ (n >>> 15)) | 0;
  n = Math.imul(n, 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

export class IndustrySystem {
  public readonly width: number;
  public readonly height: number;
  private readonly industries = new Map<number, IndustryInstance>();
  private readonly tileToIndustry: Int32Array;
  private nextId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.tileToIndustry = new Int32Array(width * height);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getIndustryAt(tx: number, ty: number): IndustryInstance | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToIndustry[ty * this.width + tx];
    return id > 0 ? this.industries.get(id) : undefined;
  }

  public hasIndustryAt(tx: number, ty: number): boolean {
    return this.getIndustryAt(tx, ty) !== undefined;
  }

  public getAllIndustries(): IndustryInstance[] {
    return Array.from(this.industries.values());
  }

  public setIndustryName(id: number, name: string): void {
    const ind = this.industries.get(id);
    if (ind) ind.name = name;
  }

  public canPlaceIndustry(
    def: IndustryDef,
    startX: number,
    startY: number,
    terrain: TerrainGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): boolean {
    if (!terrain.isValidTile(startX, startY)) return false;
    const baseElev = terrain.getTileMinHeight(startX, startY);
    if (baseElev < def.minElevation || baseElev > def.maxElevation) return false;

    for (let dy = -1; dy <= def.height; dy++) {
      for (let dx = -1; dx <= def.width; dx++) {
        const tx = startX + dx;
        const ty = startY + dy;
        if (!terrain.isValidTile(tx, ty)) return false;
        if (this.hasIndustryAt(tx, ty)) return false;

        if (dx >= 0 && dx < def.width && dy >= 0 && dy < def.height) {
          if (isBlockedTile?.(tx, ty)) return false;
          if (terrain.isWaterTile(tx, ty)) return false;
          if (terrain.getSlopeMask(tx, ty) !== 0) return false;
          if (terrain.getTileMinHeight(tx, ty) !== baseElev) return false;
        }
      }
    }
    return true;
  }

  public placeIndustry(
    def: IndustryDef,
    startX: number,
    startY: number,
    terrain: TerrainGrid,
    trees: TreeSystem
  ): IndustryInstance {
    const id = this.nextId++;
    const elevation = terrain.getTileMinHeight(startX, startY);
    const econ = getIndustryEconomy(def.id);

    const lastMonthProduced: Partial<Record<CargoId, number>> = {};
    const storedOutput: Partial<Record<CargoId, number>> = {};
    for (const c of def.produces) {
      lastMonthProduced[c] = econ.baseMonthlyOutput;
      storedOutput[c] = econ.baseMonthlyOutput;
    }

    const instance: IndustryInstance = {
      id,
      name: def.id,
      defId: def.id,
      tx: startX,
      ty: startY,
      width: def.width,
      height: def.height,
      elevation,
      lastMonthProduced,
      storedOutput,
      storedInput: {}
    };

    this.industries.set(id, instance);

    for (let dy = 0; dy < def.height; dy++) {
      for (let dx = 0; dx < def.width; dx++) {
        const tx = startX + dx;
        const ty = startY + dy;
        this.tileToIndustry[ty * this.width + tx] = id;
        trees.clearTile(tx, ty);
      }
    }

    return instance;
  }

  public populateInitialIndustries(
    terrain: TerrainGrid,
    trees: TreeSystem,
    seed: number,
    year: number,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): void {
    this.clear();
    const available = getAvailableIndustries(year);
    if (available.length === 0) return;

    const scale = getMapScaleBalance(this.width);
    const copiesPerType = scale.industriesPerType;
    const cfg = WORLD_GEN.industries;

    let step = 1;
    for (let round = 0; round < copiesPerType; round++) {
      for (const def of available) {
        for (let attempt = 0; attempt < cfg.maxPlacementAttempts; attempt++) {
          const spanX = Math.max(1, this.width - def.width - cfg.borderMargin * 2);
          const spanY = Math.max(1, this.height - def.height - cfg.borderMargin * 2);
          const tx = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanX);
          const ty = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanY);

          if (!this.canPlaceIndustry(def, tx, ty, terrain, isBlockedTile)) continue;

          let tooClose = false;
          for (const other of this.industries.values()) {
            const dist = Math.abs(other.tx - tx) + Math.abs(other.ty - ty);
            if (dist < cfg.minSpacing) {
              tooClose = true;
              break;
            }
          }
          if (tooClose) continue;

          this.placeIndustry(def, tx, ty, terrain, trees);
          break;
        }
      }
    }
  }

  public receiveInputCargo(industryId: number, cargo: CargoId, amount: number): void {
    const ind = this.industries.get(industryId);
    if (!ind || amount <= 0) return;
    const def = getIndustryDef(ind.defId);
    if (!def || !def.accepts.includes(cargo)) return;

    ind.storedInput[cargo] = (ind.storedInput[cargo] ?? 0) + amount;

    const econ = getIndustryEconomy(def.id);
    if (econ.inputMultiplier > 0 && def.produces.length > 0) {
      const generated = Math.round(amount * econ.inputMultiplier);
      for (const outCargo of def.produces) {
        ind.storedOutput[outCargo] = Math.min(
          240,
          (ind.storedOutput[outCargo] ?? 0) + generated
        );
        ind.lastMonthProduced[outCargo] =
          (ind.lastMonthProduced[outCargo] ?? 0) + generated;
      }
    }
  }

  public tickMonthly(): void {
    for (const ind of this.industries.values()) {
      const def = getIndustryDef(ind.defId);
      if (!def) continue;
      const econ = getIndustryEconomy(def.id);

      if (def.category === 'primary') {
        for (const outCargo of def.produces) {
          ind.lastMonthProduced[outCargo] = econ.baseMonthlyOutput;
          ind.storedOutput[outCargo] = Math.min(
            180,
            (ind.storedOutput[outCargo] ?? 0) + econ.baseMonthlyOutput
          );
        }
      } else {
        for (const outCargo of def.produces) {
          ind.lastMonthProduced[outCargo] = 0;
        }
      }
    }
  }

  public clear(): void {
    this.industries.clear();
    this.tileToIndustry.fill(0);
    this.nextId = 1;
  }
}
