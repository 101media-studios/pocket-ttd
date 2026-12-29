import {
  ECONOMY,
  getTownStructureEconomy
} from '../../data/economy';
import {
  getHouseTierDef,
  getPlayerTownStructureDef,
  TOWN_NAMES
} from '../../data/towns';
import { getMapScaleBalance, WORLD_GEN } from '../../data/worldGen';
import { TerrainGrid } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';

export interface TownHouse {
  id: number;
  townId: number;
  tx: number;
  ty: number;
  elevation: number;
  tier: number;
}

export interface PlacedTownStructure {
  id: number;
  townId: number;
  defId: string;
  tx: number;
  ty: number;
  elevation: number;
}

export interface Town {
  id: number;
  name: string;
  centerX: number;
  centerY: number;
  population: number;
  passengerMultiplier: number;
  mailMultiplier: number;
  monthlyPassengerOutput: number;
  monthlyMailOutput: number;
}

export interface TownStructurePlan {
  valid: boolean;
  reason?: 'outside_town' | 'limit_reached' | 'not_flat';
  defId: string;
  townId: number | null;
  townName?: string;
  tx: number;
  ty: number;
  cost: number;
}

function hashRand(seed: number, step: number): number {
  let n = Math.imul(seed ^ 0x517cc1b7, 2246822519) + Math.imul(step, 3266489917);
  n = (n ^ (n >>> 15)) | 0;
  n = Math.imul(n, 668265263);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

export class TownSystem {
  public readonly width: number;
  public readonly height: number;
  private readonly towns = new Map<number, Town>();
  private readonly houses = new Map<number, TownHouse>();
  private readonly playerStructures = new Map<number, PlacedTownStructure>();
  private readonly tileToHouse: Int32Array;
  private readonly tileToStructure: Int32Array;
  private nextTownId = 1;
  private nextHouseId = 1;
  private nextStructId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.tileToHouse = new Int32Array(width * height);
    this.tileToStructure = new Int32Array(width * height);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getAllTowns(): Town[] {
    return Array.from(this.towns.values());
  }

  public getTownById(id: number): Town | undefined {
    return this.towns.get(id);
  }

  public getAllHouses(): TownHouse[] {
    return Array.from(this.houses.values());
  }

  public getAllPlayerStructures(): PlacedTownStructure[] {
    return Array.from(this.playerStructures.values());
  }

  public getStructuresForTown(townId: number): PlacedTownStructure[] {
    return Array.from(this.playerStructures.values()).filter((s) => s.townId === townId);
  }

  public getHouseAt(tx: number, ty: number): TownHouse | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToHouse[ty * this.width + tx];
    return id > 0 ? this.houses.get(id) : undefined;
  }

  public getPlayerStructureAt(tx: number, ty: number): PlacedTownStructure | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToStructure[ty * this.width + tx];
    return id > 0 ? this.playerStructures.get(id) : undefined;
  }

  public hasTownBuildingAt(tx: number, ty: number): boolean {
    return (
      this.getHouseAt(tx, ty) !== undefined ||
      this.getPlayerStructureAt(tx, ty) !== undefined
    );
  }

  public findNearestTown(
    tx: number,
    ty: number,
    maxRadius: number = WORLD_GEN.towns.maxGrowthRadius
  ): Town | null {
    let best: Town | null = null;
    let bestDist: number = maxRadius;

    for (const town of this.towns.values()) {
      const d = Math.max(Math.abs(town.centerX - tx), Math.abs(town.centerY - ty));
      if (d <= bestDist) {
        bestDist = d;
        best = town;
      }
    }
    return best;
  }

  public populateInitialTowns(
    terrain: TerrainGrid,
    trees: TreeSystem,
    seed: number,
    year: number,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): void {
    this.clear();

    const scale = getMapScaleBalance(this.width);
    const cfg = WORLD_GEN.towns;
    const targetTownCount = scale.townCount;

    let step = 1;
    for (let attempt = 0; attempt < 600 && this.towns.size < targetTownCount; attempt++) {
      const spanX = Math.max(1, this.width - cfg.borderMargin * 2);
      const spanY = Math.max(1, this.height - cfg.borderMargin * 2);
      const cx = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanX);
      const cy = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanY);

      if (!this.canPlaceBuildingTile(cx, cy, terrain, isBlockedTile)) continue;
      const elev = terrain.getTileMinHeight(cx, cy);
      if (elev < cfg.minCenterElevation || elev > cfg.maxCenterElevation) continue;

      let tooClose = false;
      for (const other of this.towns.values()) {
        const dist = Math.abs(other.centerX - cx) + Math.abs(other.centerY - cy);
        if (dist < cfg.minCenterSpacing) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const id = this.nextTownId++;
      const baseName = TOWN_NAMES[(id - 1) % TOWN_NAMES.length].trim();
      const suffix = id > TOWN_NAMES.length ? ` ${Math.ceil(id / TOWN_NAMES.length)}` : '';
      const town: Town = {
        id,
        name: `${baseName}${suffix}`,
        centerX: cx,
        centerY: cy,
        population: 0,
        passengerMultiplier: 1,
        mailMultiplier: 1,
        monthlyPassengerOutput: 0,
        monthlyMailOutput: 0
      };
      this.towns.set(id, town);

      // Pick town size tier (first town is always a larger regional hub)
      const sizeRoll = id === 1 ? 0 : hashRand(seed, step++);
      const range =
        sizeRoll < cfg.largeCityChance
          ? cfg.largeCityHouses
          : sizeRoll < cfg.largeCityChance + cfg.mediumTownChance
            ? cfg.mediumTownHouses
            : cfg.smallTownHouses;

      const houseTarget =
        range.min + Math.floor(hashRand(seed, step++) * (range.max - range.min + 1));

      this.placeHouse(id, cx, cy, year >= 1930 ? 2 : 1, terrain, trees);

      let placed = 1;
      for (let r = 1; r <= cfg.initialSpreadRadius && placed < houseTarget; r++) {
        for (let dy = -r; dy <= r && placed < houseTarget; dy++) {
          for (let dx = -r; dx <= r && placed < houseTarget; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            // Denser core, organic outer outskirts
            const fillChance = r <= 2 ? 0.78 : r <= 4 ? 0.52 : 0.32;
            if (hashRand(seed, step++) > fillChance) continue;

            const hx = cx + dx;
            const hy = cy + dy;
            if (this.canPlaceBuildingTile(hx, hy, terrain, isBlockedTile)) {
              const isDowntown = r <= 2;
              const tier =
                year >= 1930 &&
                isDowntown &&
                hashRand(seed, step++) < cfg.downtownTier2Chance
                  ? 2
                  : 1;
              this.placeHouse(id, hx, hy, tier, terrain, trees);
              placed++;
            }
          }
        }
      }

      this.recomputeTownStats(id);
    }
  }

  public planPlayerStructure(
    defId: string,
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): TownStructurePlan {
    const def = getPlayerTownStructureDef(defId);
    const econ = getTownStructureEconomy(defId);
    const invalid: TownStructurePlan = {
      valid: false,
      reason: 'not_flat',
      defId,
      townId: null,
      tx,
      ty,
      cost: econ.cost
    };

    if (!def || !this.canPlaceBuildingTile(tx, ty, terrain, isBlockedTile)) {
      return invalid;
    }

    const town = this.findNearestTown(tx, ty, WORLD_GEN.towns.maxGrowthRadius);
    if (!town) {
      return { ...invalid, reason: 'outside_town' };
    }

    const existingSame = this.getStructuresForTown(town.id).filter(
      (s) => s.defId === defId
    ).length;
    if (existingSame >= def.maxPerTown) {
      return {
        ...invalid,
        reason: 'limit_reached',
        townId: town.id,
        townName: town.name
      };
    }

    return {
      valid: true,
      defId,
      townId: town.id,
      townName: town.name,
      tx,
      ty,
      cost: econ.cost
    };
  }

  public applyPlayerStructurePlan(
    plan: TownStructurePlan,
    terrain: TerrainGrid,
    trees: TreeSystem
  ): PlacedTownStructure | null {
    if (!plan.valid || plan.townId === null) return null;

    const id = this.nextStructId++;
    const elevation = terrain.getTileMinHeight(plan.tx, plan.ty);
    const placed: PlacedTownStructure = {
      id,
      townId: plan.townId,
      defId: plan.defId,
      tx: plan.tx,
      ty: plan.ty,
      elevation
    };

    this.playerStructures.set(id, placed);
    this.tileToStructure[plan.ty * this.width + plan.tx] = id;
    trees.clearTile(plan.tx, plan.ty);
    this.recomputeTownStats(plan.townId);
    return placed;
  }

  public removeHouse(houseId: number): boolean {
    const house = this.houses.get(houseId);
    if (!house) return false;
    this.houses.delete(houseId);
    if (this.isValid(house.tx, house.ty)) {
      this.tileToHouse[house.ty * this.width + house.tx] = 0;
    }
    this.recomputeTownStats(house.townId);
    return true;
  }

  public removePlayerStructure(structId: number): boolean {
    const st = this.playerStructures.get(structId);
    if (!st) return false;
    this.playerStructures.delete(structId);
    if (this.isValid(st.tx, st.ty)) {
      this.tileToStructure[st.ty * this.width + st.tx] = 0;
    }
    this.recomputeTownStats(st.townId);
    return true;
  }

  public tickMonthly(
    year: number,
    seed: number,
    terrain: TerrainGrid,
    trees: TreeSystem,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): boolean {
    let geometryChanged = false;
    let step = 1;

    for (const town of this.towns.values()) {
      const structs = this.getStructuresForTown(town.id);
      let bonusGrowth = 0;
      for (const s of structs) {
        bonusGrowth += getTownStructureEconomy(s.defId).monthlyGrowthBonus;
      }

      const growthRoll = hashRand(seed + town.id * 37, step++);
      const chance = Math.min(0.75, (ECONOMY.towns.baseMonthlyPopGrowth + bonusGrowth) * 0.045);

      if (growthRoll < chance) {
        if (this.tryExpandTown(town, year, seed + step, terrain, trees, isBlockedTile)) {
          geometryChanged = true;
        }
      }
      this.recomputeTownStats(town.id);
    }

    return geometryChanged;
  }

  public getTotalAnnualStructureUpkeep(): number {
    let total = 0;
    for (const s of this.playerStructures.values()) {
      total += getTownStructureEconomy(s.defId).upkeepPerYear;
    }
    return total;
  }

  public clear(): void {
    this.towns.clear();
    this.houses.clear();
    this.playerStructures.clear();
    this.tileToHouse.fill(0);
    this.tileToStructure.fill(0);
    this.nextTownId = 1;
    this.nextHouseId = 1;
    this.nextStructId = 1;
  }

  private canPlaceBuildingTile(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): boolean {
    if (!terrain.isValidTile(tx, ty)) return false;
    if (terrain.isWaterTile(tx, ty)) return false;
    if (terrain.getSlopeMask(tx, ty) !== 0) return false;
    if (this.hasTownBuildingAt(tx, ty)) return false;
    if (isBlockedTile?.(tx, ty)) return false;
    return true;
  }

  private placeHouse(
    townId: number,
    tx: number,
    ty: number,
    tier: number,
    terrain: TerrainGrid,
    trees: TreeSystem
  ): TownHouse {
    const id = this.nextHouseId++;
    const house: TownHouse = {
      id,
      townId,
      tx,
      ty,
      elevation: terrain.getTileMinHeight(tx, ty),
      tier
    };
    this.houses.set(id, house);
    this.tileToHouse[ty * this.width + tx] = id;
    trees.clearTile(tx, ty);
    return house;
  }

  private tryExpandTown(
    town: Town,
    year: number,
    seed: number,
    terrain: TerrainGrid,
    trees: TreeSystem,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): boolean {
    const maxR = WORLD_GEN.towns.maxGrowthRadius - 1;
    for (let attempt = 0; attempt < 24; attempt++) {
      const dx = Math.floor(hashRand(seed, attempt * 2 + 1) * (maxR * 2 + 1)) - maxR;
      const dy = Math.floor(hashRand(seed, attempt * 2 + 2) * (maxR * 2 + 1)) - maxR;
      const tx = town.centerX + dx;
      const ty = town.centerY + dy;

      if (this.canPlaceBuildingTile(tx, ty, terrain, isBlockedTile)) {
        const tier = year >= 1975 ? 3 : year >= 1935 && Math.abs(dx) + Math.abs(dy) <= 3 ? 2 : 1;
        this.placeHouse(town.id, tx, ty, tier, terrain, trees);
        return true;
      }
    }
    return false;
  }

  private recomputeTownStats(townId: number): void {
    const town = this.towns.get(townId);
    if (!town) return;

    let pop = 0;
    for (const h of this.houses.values()) {
      if (h.townId === townId) {
        pop += getHouseTierDef(h.tier).populationCapacity;
      }
    }

    let paxMult = 1;
    let mailMult = 1;
    for (const s of this.playerStructures.values()) {
      if (s.townId === townId) {
        const econ = getTownStructureEconomy(s.defId);
        paxMult *= econ.passengerMultiplier;
        mailMult *= econ.mailMultiplier;
      }
    }

    town.population = pop;
    town.passengerMultiplier = Number(paxMult.toFixed(2));
    town.mailMultiplier = Number(mailMult.toFixed(2));
    town.monthlyPassengerOutput = Math.max(
      4,
      Math.round(pop * ECONOMY.towns.passengersPerPopMonthly * paxMult)
    );
    town.monthlyMailOutput = Math.max(
      2,
      Math.round(pop * ECONOMY.towns.mailPerPopMonthly * mailMult)
    );
  }
}
