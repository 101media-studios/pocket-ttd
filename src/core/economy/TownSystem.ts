import {
  ECONOMY,
  getTownStructureEconomy
} from '../../data/economy';
import {
  getEligibleHouseDefs,
  getHouseDef,
  getPlayerTownStructureDef,
  getTownArchetypeDef,
  pickTownName,
  type HouseZone,
  type TownArchetype,
  type TownHouseDef
} from '../../data/towns';
import { getMapScaleBalance, WORLD_GEN } from '../../data/worldGen';
import {
  ROAD_E,
  ROAD_N,
  ROAD_S,
  ROAD_W,
  type RoadGrid
} from '../road/RoadGrid';
import { TerrainGrid } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';

export type HouseFacing = 0 | 1 | 2 | 3;

export interface TownHouse {
  id: number;
  townId: number;
  defId: string;
  tx: number;
  ty: number;
  /** Placed footprint width along X */
  width: number;
  /** Placed footprint height along Y */
  height: number;
  /** Quarter-turn orientation (0 = South/+Z, 1 = East/+X, 2 = North/-Z, 3 = West/-X) */
  facing: HouseFacing;
  elevation: number;
  /** Legacy numeric tier kept for compatibility (1..3) */
  tier: number;
  powered?: boolean;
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
  archetype: TownArchetype;
  centerX: number;
  centerY: number;
  population: number;
  passengerMultiplier: number;
  mailMultiplier: number;
  monthlyPassengerOutput: number;
  monthlyMailOutput: number;
  treasury?: number;
  powered?: boolean;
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

interface TownStreetPlan {
  xs: Set<number>;
  ys: Set<number>;
  /** Primary orientation axis ('x' = East-West, 'y' = North-South) */
  primaryAxis: 'x' | 'y';
  /** Allowed X/Y bounds for initial street layout & organic growth */
  extentX: number;
  extentY: number;
  /** Optional explicit street mask for organic/branching layouts (relative "dx,dy") */
  allowedStreetTiles?: Set<string>;
}

const TOWN_GREENBELT_BUFFER = 2;

function hashRand(seed: number, step: number): number {
  let n = Math.imul(seed ^ 0x517cc1b7, 2246822519) + Math.imul(step, 3266489917);
  n = (n ^ (n >>> 15)) | 0;
  n = Math.imul(n, 668265263);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

function pickWeightedDef(
  defs: readonly TownHouseDef[],
  roll: number,
  archetype?: TownArchetype
): TownHouseDef {
  const weights = archetype ? getTownArchetypeDef(archetype).visualWeights : undefined;
  let total = 0;
  for (const d of defs) {
    total += d.weight * (weights?.[d.visualKind] ?? 1);
  }
  let target = roll * total;
  for (const d of defs) {
    target -= d.weight * (weights?.[d.visualKind] ?? 1);
    if (target <= 0) return d;
  }
  return defs[defs.length - 1];
}

interface TerrainSiteProfile {
  archetype: TownArchetype;
  primaryAxis: 'x' | 'y';
}

function analyzeTownSite(
  cx: number,
  cy: number,
  terrain: TerrainGrid,
  trees: TreeSystem,
  archetypeCounts: Record<TownArchetype, number>,
  townIndex: number,
  seed: number
): TerrainSiteProfile {
  const centerElev = terrain.getTileMinHeight(cx, cy);
  let waterCount = 0;
  let nearWater = false;
  let waterVecX = 0;
  let waterVecY = 0;
  let slopeCount = 0;
  let highTileCount = 0;
  let treeCount = 0;
  let flatAlongX = 0;
  let flatAlongY = 0;

  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      if (!terrain.isValidTile(tx, ty)) continue;

      const dist = Math.abs(dx) + Math.abs(dy);
      if (terrain.isWaterTile(tx, ty)) {
        waterCount++;
        if (dist <= 4) nearWater = true;
        waterVecX += dx;
        waterVecY += dy;
        continue;
      }

      const slope = terrain.getSlopeMask(tx, ty);
      const elev = terrain.getTileMinHeight(tx, ty);
      if (slope !== 0) {
        slopeCount++;
      } else {
        if (Math.abs(dy) <= 1 && Math.abs(dx) <= 6) flatAlongX++;
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 6) flatAlongY++;
      }
      if (elev >= 5) highTileCount++;
      if (Math.abs(dx) <= 5 && Math.abs(dy) <= 5 && trees.hasTrees(tx, ty)) {
        treeCount++;
      }
    }
  }

  const defaultAxis: 'x' | 'y' =
    flatAlongX > flatAlongY
      ? 'x'
      : flatAlongY > flatAlongX
        ? 'y'
        : hashRand(seed + townIndex * 43, 1) < 0.5
          ? 'x'
          : 'y';

  if (nearWater || waterCount >= 6) {
    const primaryAxis: 'x' | 'y' =
      Math.abs(waterVecY) >= Math.abs(waterVecX) ? 'x' : 'y';
    return { archetype: 'coastal', primaryAxis };
  }

  if (centerElev >= 4 || (centerElev >= 3 && slopeCount >= 16) || highTileCount >= 14) {
    return { archetype: 'mountain', primaryAxis: defaultAxis };
  }

  if (treeCount >= 18) {
    return { archetype: 'woodland', primaryAxis: defaultAxis };
  }

  if (townIndex === 1) {
    return { archetype: 'market', primaryAxis: defaultAxis };
  }

  const roll = hashRand(seed + townIndex * 89, 7);
  if (archetypeCounts.industrial <= archetypeCounts.market && roll < 0.52) {
    return { archetype: 'industrial', primaryAxis: defaultAxis };
  }
  if (roll < 0.82) {
    return { archetype: 'market', primaryAxis: defaultAxis };
  }
  return { archetype: 'woodland', primaryAxis: defaultAxis };
}

function buildTownStreetPlan(
  townId: number,
  archetype: TownArchetype,
  primaryAxis: 'x' | 'y',
  baseRadius: number,
  seed: number,
  maxExtent: number
): TownStreetPlan {
  const xs = new Set<number>([0]);
  const ys = new Set<number>([0]);

  const fillAxis = (
    target: Set<number>,
    allowNarrow: boolean,
    preferCompact: boolean,
    axisSeed: number
  ): void => {
    let step = 1;
    for (const sign of [1, -1] as const) {
      let pos = 0;
      let prevWasOne = false;
      while (Math.abs(pos) <= maxExtent) {
        const roll = hashRand(axisSeed, step++);
        let span: number;
        if (allowNarrow && !prevWasOne) {
          span = preferCompact
            ? roll < 0.34
              ? 1
              : roll < 0.82
                ? 2
                : 3
            : roll < 0.22
              ? 1
              : roll < 0.68
                ? 2
                : 3;
        } else {
          span = preferCompact ? (roll < 0.72 ? 2 : 3) : roll < 0.58 ? 2 : 3;
        }
        prevWasOne = span === 1;
        pos += sign * (span + 1);
        if (Math.abs(pos) <= maxExtent + 2) {
          target.add(pos);
        }
      }
    }
  };

  const narrowOnX = primaryAxis === 'y';
  const preferCompact = archetype === 'industrial';
  fillAxis(xs, narrowOnX, preferCompact, seed + townId * 131 + 17);
  fillAxis(ys, !narrowOnX, preferCompact, seed + townId * 193 + 53);

  const layout = getTownArchetypeDef(archetype).layoutStyle;

  if (layout === 'waterfront') {
    const along = Math.min(maxExtent, baseRadius + 2);
    const across = Math.max(2, baseRadius - 1);
    return {
      xs,
      ys,
      primaryAxis,
      extentX: primaryAxis === 'x' ? along : across,
      extentY: primaryAxis === 'y' ? along : across
    };
  }

  if (layout === 'boulevard_cross') {
    const extent = Math.min(maxExtent, baseRadius + 1);
    const allowed = new Set<string>();
    const boulevardReach = Math.min(maxExtent, baseRadius + 2);
    for (let d = -boulevardReach; d <= boulevardReach; d++) {
      allowed.add(`${d},0`);
      allowed.add(`0,${d}`);
    }
    for (let dy = -extent; dy <= extent; dy++) {
      for (let dx = -extent; dx <= extent; dx++) {
        if (!xs.has(dx) && !ys.has(dy)) continue;
        if (Math.abs(dx) + Math.abs(dy) <= extent + 2) {
          allowed.add(`${dx},${dy}`);
        }
      }
    }
    return {
      xs,
      ys,
      primaryAxis,
      extentX: boulevardReach,
      extentY: boulevardReach,
      allowedStreetTiles: allowed
    };
  }

  if (layout === 'terrace_spine') {
    const spineLen = Math.min(maxExtent, baseRadius + 2);
    const maxSpur = Math.max(2, baseRadius - 1);
    const allowed = new Set<string>();
    for (let d = -spineLen; d <= spineLen; d++) {
      allowed.add(primaryAxis === 'x' ? `${d},0` : `0,${d}`);
    }
    const branchCoords = Array.from(primaryAxis === 'x' ? xs : ys);
    let step = 1;
    for (const c of branchCoords) {
      if (Math.abs(c) > spineLen - 1) continue;
      for (const side of [1, -1] as const) {
        if (c !== 0 && hashRand(seed + townId * 211, step++) < 0.32) continue;
        const spurLen =
          1 + Math.floor(hashRand(seed + townId * 223, step++) * maxSpur);
        for (let s = 1; s <= spurLen; s++) {
          const offset = side * s;
          allowed.add(primaryAxis === 'x' ? `${c},${offset}` : `${offset},${c}`);
        }
      }
    }
    return {
      xs,
      ys,
      primaryAxis,
      extentX: primaryAxis === 'x' ? spineLen : maxSpur,
      extentY: primaryAxis === 'y' ? spineLen : maxSpur,
      allowedStreetTiles: allowed
    };
  }

  if (layout === 'hamlet_branches') {
    const laneLen = Math.min(maxExtent, baseRadius + 1);
    const branchMax = Math.max(2, baseRadius);
    const allowed = new Set<string>();
    for (let d = -laneLen; d <= laneLen; d++) {
      allowed.add(primaryAxis === 'x' ? `${d},0` : `0,${d}`);
    }
    for (let d = -branchMax; d <= branchMax; d++) {
      allowed.add(primaryAxis === 'x' ? `0,${d}` : `${d},0`);
    }
    const branchCoords = Array.from(primaryAxis === 'x' ? xs : ys);
    let step = 1;
    for (const c of branchCoords) {
      if (c === 0 || Math.abs(c) > laneLen - 1) continue;
      for (const side of [1, -1] as const) {
        if (hashRand(seed + townId * 257, step++) < 0.42) continue;
        const len = 2 + Math.floor(hashRand(seed + townId * 263, step++) * (branchMax - 1));
        for (let s = 1; s <= len; s++) {
          const offset = side * s;
          allowed.add(primaryAxis === 'x' ? `${c},${offset}` : `${offset},${c}`);
        }
      }
    }
    return {
      xs,
      ys,
      primaryAxis,
      extentX: laneLen,
      extentY: laneLen,
      allowedStreetTiles: allowed
    };
  }

  return {
    xs,
    ys,
    primaryAxis,
    extentX: baseRadius,
    extentY: baseRadius
  };
}

export class TownSystem {
  public readonly width: number;
  public readonly height: number;
  private readonly towns = new Map<number, Town>();
  private readonly streetPlans = new Map<number, TownStreetPlan>();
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

  /**
   * Prevents two towns' streets or blocks from merging by keeping a clean greenbelt
   * buffer around every neighboring town's territory and existing buildings.
   */
  private isReservedByOtherTown(townId: number, tx: number, ty: number): boolean {
    const self = this.towns.get(townId);
    if (!self) return false;

    const selfDist = Math.max(Math.abs(self.centerX - tx), Math.abs(self.centerY - ty));
    for (const other of this.towns.values()) {
      if (other.id === townId) continue;
      const otherDist = Math.max(
        Math.abs(other.centerX - tx),
        Math.abs(other.centerY - ty)
      );
      if (otherDist <= selfDist + TOWN_GREENBELT_BUFFER) {
        return true;
      }
    }

    for (let dy = -TOWN_GREENBELT_BUFFER; dy <= TOWN_GREENBELT_BUFFER; dy++) {
      for (let dx = -TOWN_GREENBELT_BUFFER; dx <= TOWN_GREENBELT_BUFFER; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!this.isValid(nx, ny)) continue;
        const house = this.getHouseAt(nx, ny);
        if (house && house.townId !== townId) return true;
        const struct = this.getPlayerStructureAt(nx, ny);
        if (struct && struct.townId !== townId) return true;
      }
    }

    return false;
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
    isBlockedTile?: (tx: number, ty: number) => boolean,
    roadGrid?: RoadGrid
  ): void {
    this.clear();

    const scale = getMapScaleBalance(this.width);
    const cfg = WORLD_GEN.towns;
    const targetTownCount = scale.townCount;
    const minSafeChebyshev = cfg.maxGrowthRadius * 2 + TOWN_GREENBELT_BUFFER;
    const minSafeCenterDist = Math.max(cfg.minCenterSpacing, minSafeChebyshev);
    const usedNames = new Set<string>();
    const archetypeCounts: Record<TownArchetype, number> = {
      coastal: 0,
      mountain: 0,
      industrial: 0,
      market: 0,
      woodland: 0
    };

    let step = 1;
    const maxAttempts = cfg.maxPlacementAttempts;
    for (let attempt = 0; attempt < maxAttempts && this.towns.size < targetTownCount; attempt++) {
      const spanX = Math.max(1, this.width - cfg.borderMargin * 2);
      const spanY = Math.max(1, this.height - cfg.borderMargin * 2);
      const cx = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanX);
      const cy = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanY);

      if (!this.canPlaceBuildingTile(cx, cy, terrain, isBlockedTile, roadGrid)) continue;
      const elev = terrain.getTileMinHeight(cx, cy);
      if (elev < cfg.minCenterElevation || elev > cfg.maxCenterElevation) continue;

      let tooClose = false;
      for (const other of this.towns.values()) {
        const euclid = Math.hypot(other.centerX - cx, other.centerY - cy);
        const cheb = Math.max(Math.abs(other.centerX - cx), Math.abs(other.centerY - cy));
        if (euclid < minSafeCenterDist || cheb < minSafeChebyshev) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const id = this.nextTownId++;
      const site = analyzeTownSite(
        cx,
        cy,
        terrain,
        trees,
        archetypeCounts,
        id,
        seed
      );
      const archetype = site.archetype;
      archetypeCounts[archetype]++;
      const archDef = getTownArchetypeDef(archetype);

      const townName = pickTownName(archetype, usedNames, hashRand(seed, step++));
      const town: Town = {
        id,
        name: townName,
        archetype,
        centerX: cx,
        centerY: cy,
        population: 0,
        passengerMultiplier: 1,
        mailMultiplier: 1,
        monthlyPassengerOutput: 0,
        monthlyMailOutput: 0
      };
      this.towns.set(id, town);

      const sizeRoll = id === 1 ? 0 : hashRand(seed, step++);
      const isLarge =
        archetype === 'mountain' || archetype === 'woodland'
          ? sizeRoll < cfg.largeCityChance * 0.45
          : sizeRoll < cfg.largeCityChance;
      const isMedium = !isLarge && sizeRoll < cfg.largeCityChance + cfg.mediumTownChance;
      const range = isLarge
        ? cfg.largeCityHouses
        : isMedium
          ? cfg.mediumTownHouses
          : cfg.smallTownHouses;

      const houseTarget =
        range.min + Math.floor(hashRand(seed, step++) * (range.max - range.min + 1));

      const gridRadius = isLarge ? 6 : isMedium ? 5 : 4;
      const streetPlan = buildTownStreetPlan(
        id,
        archetype,
        site.primaryAxis,
        gridRadius,
        seed,
        cfg.maxGrowthRadius
      );
      this.streetPlans.set(id, streetPlan);

      if (roadGrid) {
        this.generateInitialRoadGrid(
          id,
          cx,
          cy,
          streetPlan,
          terrain,
          trees,
          roadGrid,
          isBlockedTile
        );
      }

      const landmarks = getEligibleHouseDefs(year, 'landmark', archetype);
      let placed = 0;
      if (landmarks.length > 0) {
        const primaryLandmark = pickWeightedDef(
          landmarks,
          hashRand(seed, step++),
          archetype
        );
        for (const [ox, oy] of [
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
          [0, 0]
        ]) {
          if (
            this.tryPlaceHouseNearTile(
              id,
              cx + ox,
              cy + oy,
              primaryLandmark,
              false,
              hashRand(seed, step++),
              terrain,
              trees,
              roadGrid,
              isBlockedTile
            )
          ) {
            placed++;
            break;
          }
        }
      }

      const spreadRadius = Math.max(
        cfg.initialSpreadRadius,
        streetPlan.extentX,
        streetPlan.extentY
      );
      for (let r = 1; r <= spreadRadius && placed < houseTarget; r++) {
        for (let dy = -r; dy <= r && placed < houseTarget; dy++) {
          for (let dx = -r; dx <= r && placed < houseTarget; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;

            const hx = cx + dx;
            const hy = cy + dy;
            if (roadGrid && !this.isAdjacentToRoad(hx, hy, roadGrid)) continue;
            if (this.isReservedByOtherTown(id, hx, hy)) continue;
            if (!this.canPlaceBuildingTile(hx, hy, terrain, isBlockedTile, roadGrid)) continue;

            const fillChance =
              r <= 2
                ? archDef.fillDensity[0]
                : r <= 4
                  ? archDef.fillDensity[1]
                  : archDef.fillDensity[2];
            if (hashRand(seed, step++) > fillChance) continue;

            const zone: HouseZone = r <= 2 ? 'core' : r <= 4 ? 'mid' : 'outer';
            const defs = getEligibleHouseDefs(year, zone, archetype);
            if (defs.length === 0) continue;

            const chosen = pickWeightedDef(defs, hashRand(seed, step++), archetype);
            const rotate = hashRand(seed, step++) < 0.5;
            const facingRoll = hashRand(seed, step++);

            const didPlace =
              this.tryPlaceHouseNearTile(
                id,
                hx,
                hy,
                chosen,
                rotate,
                facingRoll,
                terrain,
                trees,
                roadGrid,
                isBlockedTile
              ) ||
              (chosen.width !== chosen.height &&
                this.tryPlaceHouseNearTile(
                  id,
                  hx,
                  hy,
                  chosen,
                  !rotate,
                  facingRoll,
                  terrain,
                  trees,
                  roadGrid,
                  isBlockedTile
                ));

            if (didPlace) {
              placed++;
            } else if (chosen.width > 1 || chosen.height > 1) {
              const fallback1x1 = getEligibleHouseDefs(
                year,
                r <= 3 ? 'mid' : 'outer',
                archetype
              ).filter((d) => d.width === 1 && d.height === 1);
              if (fallback1x1.length > 0) {
                const small = pickWeightedDef(
                  fallback1x1,
                  hashRand(seed, step++),
                  archetype
                );
                if (
                  this.tryPlaceHouseDef(
                    id,
                    hx,
                    hy,
                    small,
                    false,
                    hashRand(seed, step++),
                    terrain,
                    trees,
                    roadGrid,
                    isBlockedTile
                  )
                ) {
                  placed++;
                }
              }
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
    for (let dy = 0; dy < house.height; dy++) {
      for (let dx = 0; dx < house.width; dx++) {
        const tx = house.tx + dx;
        const ty = house.ty + dy;
        if (this.isValid(tx, ty)) {
          this.tileToHouse[ty * this.width + tx] = 0;
        }
      }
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
    isBlockedTile?: (tx: number, ty: number) => boolean,
    roadGrid?: RoadGrid,
    isRoadStopAt?: (tx: number, ty: number) => boolean
  ): boolean {
    let geometryChanged = false;
    let step = 1;

    for (const town of this.towns.values()) {
      const structs = this.getStructuresForTown(town.id);
      let bonusGrowth = 0;
      for (const s of structs) {
        bonusGrowth += getTownStructureEconomy(s.defId).monthlyGrowthBonus;
      }
      if (town.powered) {
        bonusGrowth += ECONOMY.power.poweredTownGrowthBonus;
      }
      const growthRoll = hashRand(seed + town.id * 37, step++);
      const chance = Math.min(0.75, (ECONOMY.towns.baseMonthlyPopGrowth + bonusGrowth) * 0.045);

      if (growthRoll < chance) {
        if (
          this.tryExpandTown(
            town,
            year,
            seed + step,
            terrain,
            trees,
            isBlockedTile,
            roadGrid,
            isRoadStopAt
          )
        ) {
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
    this.streetPlans.clear();
    this.houses.clear();
    this.playerStructures.clear();
    this.tileToHouse.fill(0);
    this.tileToStructure.fill(0);
    this.nextTownId = 1;
    this.nextHouseId = 1;
    this.nextStructId = 1;
  }

  private isOnStreetPlan(town: Town, tx: number, ty: number): boolean {
    const plan = this.streetPlans.get(town.id);
    const dx = tx - town.centerX;
    const dy = ty - town.centerY;
    if (!plan) {
      return Math.abs(dx) % 3 === 0 || Math.abs(dy) % 3 === 0;
    }
    if (plan.allowedStreetTiles) {
      if (plan.allowedStreetTiles.has(`${dx},${dy}`)) return true;
      if (town.archetype === 'mountain' || town.archetype === 'woodland') {
        return plan.primaryAxis === 'x' ? dy === 0 : dx === 0;
      }
      return dx === 0 || dy === 0;
    }
    return plan.xs.has(dx) || plan.ys.has(dy);
  }

  private generateInitialRoadGrid(
    townId: number,
    cx: number,
    cy: number,
    streetPlan: TownStreetPlan,
    terrain: TerrainGrid,
    trees: TreeSystem,
    roadGrid: RoadGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): void {
    const canRoad = (tx: number, ty: number): boolean => {
      if (!terrain.isValidTile(tx, ty)) return false;
      if (terrain.isWaterTile(tx, ty)) return false;
      if (terrain.getSlopeMask(tx, ty) !== 0) return false;
      if (this.hasTownBuildingAt(tx, ty)) return false;
      if (this.isReservedByOtherTown(townId, tx, ty)) return false;
      if (isBlockedTile?.(tx, ty)) return false;
      return true;
    };

    const candidateSet = new Set<number>();
    for (let dy = -streetPlan.extentY; dy <= streetPlan.extentY; dy++) {
      for (let dx = -streetPlan.extentX; dx <= streetPlan.extentX; dx++) {
        if (streetPlan.allowedStreetTiles) {
          if (!streetPlan.allowedStreetTiles.has(`${dx},${dy}`)) continue;
        } else {
          if (!streetPlan.xs.has(dx) && !streetPlan.ys.has(dy)) continue;
        }

        const tx = cx + dx;
        const ty = cy + dy;
        if (!canRoad(tx, ty)) continue;
        candidateSet.add(ty * this.width + tx);
      }
    }

    const startKey = cy * this.width + cx;
    if (!candidateSet.has(startKey)) return;

    const connected = new Set<number>([startKey]);
    const queue: Array<[number, number]> = [[cx, cy]];
    let head = 0;
    while (head < queue.length) {
      const [x, y] = queue[head++];
      for (const [ox, oy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0]
      ]) {
        const nx = x + ox;
        const ny = y + oy;
        if (!this.isValid(nx, ny)) continue;
        const nKey = ny * this.width + nx;
        if (candidateSet.has(nKey) && !connected.has(nKey)) {
          connected.add(nKey);
          queue.push([nx, ny]);
        }
      }
    }

    if (connected.size <= 1) return;

    for (const [tx, ty] of queue) {
      let mask = 0;
      if (ty > 0 && connected.has((ty - 1) * this.width + tx)) mask |= ROAD_N;
      if (ty + 1 < this.height && connected.has((ty + 1) * this.width + tx)) mask |= ROAD_S;
      if (tx + 1 < this.width && connected.has(ty * this.width + (tx + 1))) mask |= ROAD_E;
      if (tx > 0 && connected.has(ty * this.width + (tx - 1))) mask |= ROAD_W;
      if (mask === 0) continue;

      roadGrid.addRoad(tx, ty, mask);
      trees.clearTile(tx, ty);
    }
  }

  private tryExtendTownRoad(
    town: Town,
    seed: number,
    terrain: TerrainGrid,
    trees: TreeSystem,
    roadGrid: RoadGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean,
    isRoadStopAt?: (tx: number, ty: number) => boolean
  ): boolean {
    const maxR = WORLD_GEN.towns.maxGrowthRadius - 1;
    const dirs: ReadonlyArray<[number, number, number, number]> = [
      [0, -1, ROAD_N, ROAD_S],
      [1, 0, ROAD_E, ROAD_W],
      [0, 1, ROAD_S, ROAD_N],
      [-1, 0, ROAD_W, ROAD_E]
    ];

    for (let attempt = 0; attempt < 32; attempt++) {
      const dx = Math.floor(hashRand(seed, attempt * 3 + 1) * (maxR * 2 + 1)) - maxR;
      const dy = Math.floor(hashRand(seed, attempt * 3 + 2) * (maxR * 2 + 1)) - maxR;
      const tx = town.centerX + dx;
      const ty = town.centerY + dy;
      if (!roadGrid.hasRoad(tx, ty)) continue;
      if (isRoadStopAt?.(tx, ty)) continue;

      const [ox, oy, bitOut, bitIn] = dirs[Math.floor(hashRand(seed, attempt * 3 + 3) * 4)];
      const nx = tx + ox;
      const ny = ty + oy;
      if (
        Math.abs(nx - town.centerX) > maxR ||
        Math.abs(ny - town.centerY) > maxR
      ) {
        continue;
      }
      if (!this.isOnStreetPlan(town, nx, ny)) continue;
      if (this.isReservedByOtherTown(town.id, nx, ny)) continue;

      if (!terrain.isValidTile(nx, ny) || terrain.isWaterTile(nx, ny)) continue;
      if (terrain.getSlopeMask(nx, ny) !== 0) continue;
      if (roadGrid.hasRoad(nx, ny) || this.hasTownBuildingAt(nx, ny)) continue;
      if (isBlockedTile?.(nx, ny)) continue;

      roadGrid.addRoad(tx, ty, bitOut);
      let newMask = bitIn;

      for (const [cx, cy, nOut, nIn] of dirs) {
        const ax = nx + cx;
        const ay = ny + cy;
        if (ax === tx && ay === ty) continue;
        if (!roadGrid.hasRoad(ax, ay)) continue;
        if (isRoadStopAt?.(ax, ay)) continue;
        if (!this.isOnStreetPlan(town, ax, ay)) continue;
        if (this.isReservedByOtherTown(town.id, ax, ay)) continue;
        if (!terrain.isValidTile(ax, ay) || terrain.getSlopeMask(ax, ay) !== 0) continue;
        roadGrid.addRoad(ax, ay, nIn);
        newMask |= nOut;
      }

      roadGrid.addRoad(nx, ny, newMask);
      trees.clearTile(nx, ny);
      return true;
    }

    return false;
  }

  private isAdjacentToRoad(tx: number, ty: number, roadGrid: RoadGrid): boolean {
    return (
      roadGrid.hasRoad(tx - 1, ty) ||
      roadGrid.hasRoad(tx + 1, ty) ||
      roadGrid.hasRoad(tx, ty - 1) ||
      roadGrid.hasRoad(tx, ty + 1)
    );
  }

  private computeHouseFacing(
    tx: number,
    ty: number,
    w: number,
    h: number,
    def: TownHouseDef,
    roadGrid: RoadGrid | undefined,
    fallbackRoll: number
  ): HouseFacing {
    const countSouth = (): number => {
      if (!roadGrid) return 0;
      let c = 0;
      for (let dx = 0; dx < w; dx++) if (roadGrid.hasRoad(tx + dx, ty + h)) c++;
      return c;
    };
    const countNorth = (): number => {
      if (!roadGrid) return 0;
      let c = 0;
      for (let dx = 0; dx < w; dx++) if (roadGrid.hasRoad(tx + dx, ty - 1)) c++;
      return c;
    };
    const countEast = (): number => {
      if (!roadGrid) return 0;
      let c = 0;
      for (let dy = 0; dy < h; dy++) if (roadGrid.hasRoad(tx + w, ty + dy)) c++;
      return c;
    };
    const countWest = (): number => {
      if (!roadGrid) return 0;
      let c = 0;
      for (let dy = 0; dy < h; dy++) if (roadGrid.hasRoad(tx - 1, ty + dy)) c++;
      return c;
    };

    const isSquare = def.width === def.height;
    if (isSquare) {
      const scores: ReadonlyArray<[HouseFacing, number]> = [
        [0, countSouth()],
        [1, countEast()],
        [2, countNorth()],
        [3, countWest()]
      ];
      let bestScore = 0;
      for (const [, sc] of scores) if (sc > bestScore) bestScore = sc;
      if (bestScore === 0) {
        return (Math.floor(fallbackRoll * 4) % 4) as HouseFacing;
      }
      const best = scores.filter(([, sc]) => sc === bestScore);
      return best[Math.floor(fallbackRoll * best.length) % best.length][0];
    }

    const rotated = w === def.height && h === def.width;
    if (!rotated) {
      const s = countSouth();
      const n = countNorth();
      if (s > n) return 0;
      if (n > s) return 2;
      return fallbackRoll < 0.5 ? 0 : 2;
    }

    const e = countEast();
    const we = countWest();
    if (e > we) return 1;
    if (we > e) return 3;
    return fallbackRoll < 0.5 ? 1 : 3;
  }

  private canPlaceBuildingTile(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean,
    roadGrid?: RoadGrid
  ): boolean {
    if (!terrain.isValidTile(tx, ty)) return false;
    if (terrain.isWaterTile(tx, ty)) return false;
    if (terrain.getSlopeMask(tx, ty) !== 0) return false;
    if (this.hasTownBuildingAt(tx, ty)) return false;
    if (roadGrid?.hasRoad(tx, ty)) return false;
    if (isBlockedTile?.(tx, ty)) return false;
    return true;
  }

  private tryPlaceHouseNearTile(
    townId: number,
    tx: number,
    ty: number,
    def: TownHouseDef,
    rotate: boolean,
    facingRoll: number,
    terrain: TerrainGrid,
    trees: TreeSystem,
    roadGrid?: RoadGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): TownHouse | null {
    const w = rotate ? def.height : def.width;
    const h = rotate ? def.width : def.height;
    const offsets: Array<[number, number]> = [[0, 0]];
    if (w > 1) offsets.push([-(w - 1), 0]);
    if (h > 1) offsets.push([0, -(h - 1)]);
    if (w > 1 && h > 1) offsets.push([-(w - 1), -(h - 1)]);

    for (const [ox, oy] of offsets) {
      const placed = this.tryPlaceHouseDef(
        townId,
        tx + ox,
        ty + oy,
        def,
        rotate,
        facingRoll,
        terrain,
        trees,
        roadGrid,
        isBlockedTile
      );
      if (placed) return placed;
    }
    return null;
  }

  private tryPlaceHouseDef(
    townId: number,
    tx: number,
    ty: number,
    def: TownHouseDef,
    rotate: boolean,
    facingRoll: number,
    terrain: TerrainGrid,
    trees: TreeSystem,
    roadGrid?: RoadGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean
  ): TownHouse | null {
    const w = rotate ? def.height : def.width;
    const h = rotate ? def.width : def.height;
    const baseElev = terrain.isValidTile(tx, ty) ? terrain.getTileMinHeight(tx, ty) : -1;
    if (baseElev < 0) return null;

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        if (this.isReservedByOtherTown(townId, cx, cy)) {
          return null;
        }
        if (!this.canPlaceBuildingTile(cx, cy, terrain, isBlockedTile, roadGrid)) {
          return null;
        }
        if (terrain.getTileMinHeight(cx, cy) !== baseElev) {
          return null;
        }
      }
    }

    const facing = this.computeHouseFacing(tx, ty, w, h, def, roadGrid, facingRoll);
    const id = this.nextHouseId++;
    const house: TownHouse = {
      id,
      townId,
      defId: def.id,
      tx,
      ty,
      width: w,
      height: h,
      facing,
      elevation: baseElev,
      tier: Math.min(3, Math.max(1, def.stories))
    };

    this.houses.set(id, house);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        this.tileToHouse[cy * this.width + cx] = id;
        trees.clearTile(cx, cy);
      }
    }
    return house;
  }

  private tryExpandTown(
    town: Town,
    year: number,
    seed: number,
    terrain: TerrainGrid,
    trees: TreeSystem,
    isBlockedTile?: (tx: number, ty: number) => boolean,
    roadGrid?: RoadGrid,
    isRoadStopAt?: (tx: number, ty: number) => boolean
  ): boolean {
    const maxR = WORLD_GEN.towns.maxGrowthRadius - 1;
    for (let attempt = 0; attempt < 26; attempt++) {
      const dx = Math.floor(hashRand(seed, attempt * 4 + 1) * (maxR * 2 + 1)) - maxR;
      const dy = Math.floor(hashRand(seed, attempt * 4 + 2) * (maxR * 2 + 1)) - maxR;
      const tx = town.centerX + dx;
      const ty = town.centerY + dy;

      if (roadGrid && !this.isAdjacentToRoad(tx, ty, roadGrid)) continue;
      if (this.isReservedByOtherTown(town.id, tx, ty)) continue;
      if (!this.canPlaceBuildingTile(tx, ty, terrain, isBlockedTile, roadGrid)) continue;

      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      const zone: HouseZone = dist <= 2 ? 'core' : dist <= 4 ? 'mid' : 'outer';
      const defs = getEligibleHouseDefs(year, zone, town.archetype);
      if (defs.length === 0) continue;

      const chosen = pickWeightedDef(
        defs,
        hashRand(seed, attempt * 4 + 3),
        town.archetype
      );
      const rotate = hashRand(seed, attempt * 4 + 4) < 0.5;
      const facingRoll = hashRand(seed + 19, attempt * 4 + 1);

      if (
        this.tryPlaceHouseNearTile(
          town.id,
          tx,
          ty,
          chosen,
          rotate,
          facingRoll,
          terrain,
          trees,
          roadGrid,
          isBlockedTile
        ) ||
        (chosen.width !== chosen.height &&
          this.tryPlaceHouseNearTile(
            town.id,
            tx,
            ty,
            chosen,
            !rotate,
            facingRoll,
            terrain,
            trees,
            roadGrid,
            isBlockedTile
          ))
      ) {
        return true;
      }
    }

    if (roadGrid) {
      return this.tryExtendTownRoad(
        town,
        seed + 91,
        terrain,
        trees,
        roadGrid,
        isBlockedTile,
        isRoadStopAt
      );
    }
    return false;
  }

  private recomputeTownStats(townId: number): void {
    const town = this.towns.get(townId);
    if (!town) return;

    let pop = 0;
    for (const h of this.houses.values()) {
      if (h.townId === townId) {
        pop += getHouseDef(h.defId).populationCapacity;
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