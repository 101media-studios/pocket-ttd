import type { CargoId } from '../../data/cargos';
import {
  getSpacingScale,
  INDUSTRY_SPACING,
  type DepositKind
} from '../../data/deposits';
import { ECONOMY, getIndustryEconomy } from '../../data/economy';
import {
  getAvailableIndustries,
  getIndustryDef,
  type IndustryDef
} from '../../data/industries';
import { getMapScaleBalance, WORLD_GEN } from '../../data/worldGen';
import { TerrainGrid, WATER_LEVEL } from '../world/TerrainGrid';
import { TreeSystem } from '../world/TreeSystem';
import {
  resolveInitialMineReserves,
  stepIndustriesMonthly,
  type IdleFactoryAdvisor,
  type LifecycleMonthlyResult
} from './IndustryLifecycle';

export interface IndustryInstance {
  id: number;
  name: string;
  defId: string;
  tx: number;
  ty: number;
  width: number;
  height: number;
  elevation: number;
  /** Town that owns this industry (receives owner margin & bears idle drain) */
  ownerTownId: number | null;
  lastMonthProduced: Partial<Record<CargoId, number>>;
  producedThisMonth: Partial<Record<CargoId, number>>;
  storedOutput: Partial<Record<CargoId, number>>;
  storedInput: Partial<Record<CargoId, number>>;
  /** Natural deposit type for finite reserves (mines, whale pods, offshore oil) */
  depositKind: DepositKind | null;
  maxReserves: number | null;
  remainingReserves: number | null;
  lowReserveWarned: boolean;
  /** Processing plant inactivity tracking */
  idleMonths: number;
  receivedInputThisMonth: boolean;
  closureWarned: boolean;
  subsidyMonthsRemaining: number;
  transportGraceMonthsRemaining: number;
  councilSupportMonths: number;
  powered?: boolean;
  closed: boolean;
  closedMonthsRemaining: number;
}

export interface PlaceIndustryOptions {
  depositKind?: DepositKind | null;
  seed?: number;
  ownerTownId?: number | null;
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

  public getIndustryById(id: number): IndustryInstance | undefined {
    return this.industries.get(id);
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

  /** Returns active offshore marine extraction sites (fishing grounds, whale pods, oil rigs) */
  public getMarineIndustries(): IndustryInstance[] {
    const out: IndustryInstance[] = [];
    for (const ind of this.industries.values()) {
      if (ind.closed) continue;
      const def = getIndustryDef(ind.defId);
      if (def?.placementOnWater) out.push(ind);
    }
    return out;
  }

  public getActiveIndustryCount(): number {
    let count = 0;
    for (const ind of this.industries.values()) {
      if (!ind.closed) count++;
    }
    return count;
  }

  public setIndustryName(id: number, name: string): void {
    const ind = this.industries.get(id);
    if (ind) ind.name = name;
  }

  public hasIndustrySpacing(
    def: IndustryDef,
    startX: number,
    startY: number,
    relaxFactor = 1.0
  ): boolean {
    const scale = getSpacingScale(this.width, this.height) * relaxFactor;
    const cx = startX + def.width * 0.5;
    const cy = startY + def.height * 0.5;
    const marineEase = def.placementOnWater ? 0.72 : 1.0;

    for (const other of this.industries.values()) {
      const ox = other.tx + other.width * 0.5;
      const oy = other.ty + other.height * 0.5;
      const dist = Math.hypot(cx - ox, cy - oy);
      const minDist =
        (other.defId === def.id
          ? INDUSTRY_SPACING.minSameIndustryDist
          : INDUSTRY_SPACING.minIndustryDist) *
        scale *
        marineEase;

      if (dist < minDist) {
        return false;
      }
    }
    return true;
  }

  public canPlaceIndustry(
    def: IndustryDef,
    startX: number,
    startY: number,
    terrain: TerrainGrid,
    isBlockedTile?: (tx: number, ty: number) => boolean,
    isTownBuildingAt?: (tx: number, ty: number) => boolean,
    relaxFactor = 1.0
  ): boolean {
    if (!terrain.isValidTile(startX, startY)) return false;

    if (!this.hasIndustrySpacing(def, startX, startY, relaxFactor)) {
      return false;
    }

    if (def.placementOnWater) {
      const clearance = Math.max(1, def.minShoreClearance ?? 1);
      for (let dy = -clearance; dy < def.height + clearance; dy++) {
        for (let dx = -clearance; dx < def.width + clearance; dx++) {
          const tx = startX + dx;
          const ty = startY + dy;
          if (!terrain.isValidTile(tx, ty)) return false;
          if (!terrain.isWaterTile(tx, ty)) return false;
          if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && this.hasIndustryAt(tx, ty)) {
            return false;
          }
          if (dx >= 0 && dx < def.width && dy >= 0 && dy < def.height) {
            if (isBlockedTile?.(tx, ty)) return false;
          }
        }
      }

      if (def.maxShoreDistance !== undefined) {
        const r = def.maxShoreDistance;
        let foundShore = false;
        for (let dy = -r; dy <= def.height + r && !foundShore; dy++) {
          for (let dx = -r; dx <= def.width + r; dx++) {
            const tx = startX + dx;
            const ty = startY + dy;
            if (terrain.isValidTile(tx, ty) && !terrain.isWaterTile(tx, ty)) {
              foundShore = true;
              break;
            }
          }
        }
        if (!foundShore) return false;
      }

      return true;
    }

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

    if (isTownBuildingAt) {
      const buf = INDUSTRY_SPACING.industryTownHouseBuffer;
      for (let dy = -buf; dy < def.height + buf; dy++) {
        for (let dx = -buf; dx < def.width + buf; dx++) {
          const tx = startX + dx;
          const ty = startY + dy;
          if (terrain.isValidTile(tx, ty) && isTownBuildingAt(tx, ty)) {
            return false;
          }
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
    trees: TreeSystem,
    options?: PlaceIndustryOptions
  ): IndustryInstance {
    const id = this.nextId++;
    const elevation = def.placementOnWater
      ? WATER_LEVEL
      : terrain.getTileMinHeight(startX, startY);
    const econ = getIndustryEconomy(def.id);

    const inferredDeposit: DepositKind | null =
      options?.depositKind !== undefined
        ? options.depositKind
        : def.id === 'coal_mine'
          ? 'coal'
          : def.id === 'whale_grounds'
            ? 'whale_pod'
            : def.id === 'oil_rig'
              ? 'offshore_oil'
              : null;

    const initialReserves = resolveInitialMineReserves(
      def,
      inferredDeposit,
      options?.seed ?? startX * 131 + startY * 97,
      id
    );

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
      ownerTownId: options?.ownerTownId ?? null,
      lastMonthProduced,
      producedThisMonth: {},
      storedOutput,
      storedInput: {},
      depositKind: inferredDeposit,
      maxReserves: initialReserves,
      remainingReserves: initialReserves,
      lowReserveWarned: false,
      idleMonths: 0,
      receivedInputThisMonth: false,
      closureWarned: false,
      subsidyMonthsRemaining: 0,
      transportGraceMonthsRemaining: 0,
      councilSupportMonths: 0,
      powered: false,
      closed: false,
      closedMonthsRemaining: 0
    };

    this.industries.set(id, instance);

    for (let dy = 0; dy < def.height; dy++) {
      for (let dx = 0; dx < def.width; dx++) {
        const tx = startX + dx;
        const ty = startY + dy;
        this.tileToIndustry[ty * this.width + tx] = id;
        if (!def.placementOnWater) {
          trees.clearTile(tx, ty);
        }
      }
    }

    return instance;
  }

  /** Spawns a single industry of `defId` at a valid random map tile (used for 1950+ oil unlock & fishery migration) */
  public spawnRandomIndustryOfDef(
    defId: string,
    terrain: TerrainGrid,
    trees: TreeSystem,
    seed: number,
    isBlockedTile?: (tx: number, ty: number) => boolean,
    isTownBuildingAt?: (tx: number, ty: number) => boolean
  ): IndustryInstance | null {
    const def = getIndustryDef(defId);
    if (!def) return null;
    const cfg = WORLD_GEN.industries;

    let step = 1;
    for (const relax of [0.9, 0.65, 0.45]) {
      for (let attempt = 0; attempt < cfg.maxPlacementAttempts; attempt++) {
        const spanX = Math.max(1, this.width - def.width - cfg.borderMargin * 2);
        const spanY = Math.max(1, this.height - def.height - cfg.borderMargin * 2);
        const tx = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanX);
        const ty = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanY);

        if (
          this.canPlaceIndustry(
            def,
            tx,
            ty,
            terrain,
            isBlockedTile,
            isTownBuildingAt,
            relax
          )
        ) {
          return this.placeIndustry(def, tx, ty, terrain, trees, { seed: seed + step });
        }
      }
    }
    return null;
  }

  public removeIndustry(id: number): boolean {
    const ind = this.industries.get(id);
    if (!ind) return false;

    for (let dy = 0; dy < ind.height; dy++) {
      for (let dx = 0; dx < ind.width; dx++) {
        const idx = (ind.ty + dy) * this.width + (ind.tx + dx);
        if (this.tileToIndustry[idx] === id) {
          this.tileToIndustry[idx] = 0;
        }
      }
    }
    this.industries.delete(id);
    return true;
  }

  public grantFactorySubsidy(industryId: number): boolean {
    const ind = this.industries.get(industryId);
    if (!ind || ind.closed) return false;
    const def = getIndustryDef(ind.defId);
    if (!def || def.category !== 'processing') return false;

    ind.idleMonths = 0;
    ind.councilSupportMonths = 0;
    ind.closureWarned = false;
    ind.subsidyMonthsRemaining += ECONOMY.industryLifecycle.factorySubsidyExtendMonths;
    return true;
  }

  public notifyTransportBuiltNear(
    tx: number,
    ty: number,
    w = 1,
    h = 1
  ): number {
    const cfg = ECONOMY.industryLifecycle;
    const r = cfg.transportGraceRadius;
    let protectedCount = 0;

    for (const ind of this.industries.values()) {
      if (ind.closed) continue;
      const def = getIndustryDef(ind.defId);
      if (!def || def.category !== 'processing') continue;

      const dx = Math.max(0, ind.tx - (tx + w - 1), tx - (ind.tx + ind.width - 1));
      const dy = Math.max(0, ind.ty - (ty + h - 1), ty - (ind.ty + ind.height - 1));
      if (Math.max(dx, dy) <= r) {
        ind.idleMonths = 0;
        ind.councilSupportMonths = 0;
        ind.closureWarned = false;
        ind.transportGraceMonthsRemaining = Math.max(
          ind.transportGraceMonthsRemaining,
          cfg.transportBuildGraceMonths
        );
        protectedCount++;
      }
    }

    return protectedCount;
  }

  public populateInitialIndustries(
    terrain: TerrainGrid,
    trees: TreeSystem,
    seed: number,
    year: number,
    isBlockedTile?: (tx: number, ty: number) => boolean,
    isTownBuildingAt?: (tx: number, ty: number) => boolean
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
        // Whale pods are rarer than coastal fish & tuna (at most ceil(copies/2))
        if (def.id === 'whale_grounds' && round >= Math.max(1, Math.ceil(copiesPerType * 0.5))) {
          continue;
        }
        let placed = false;
        for (const relax of [1.0, 0.78, 0.55]) {
          if (placed) break;
          for (let attempt = 0; attempt < cfg.maxPlacementAttempts; attempt++) {
            const spanX = Math.max(1, this.width - def.width - cfg.borderMargin * 2);
            const spanY = Math.max(1, this.height - def.height - cfg.borderMargin * 2);
            const tx = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanX);
            const ty = cfg.borderMargin + Math.floor(hashRand(seed, step++) * spanY);

            if (
              !this.canPlaceIndustry(
                def,
                tx,
                ty,
                terrain,
                isBlockedTile,
                isTownBuildingAt,
                relax
              )
            ) {
              continue;
            }

            this.placeIndustry(def, tx, ty, terrain, trees, { seed: seed + step });
            placed = true;
            break;
          }
        }
      }
    }
  }

  public receiveInputCargo(industryId: number, cargo: CargoId, amount: number): void {
    const ind = this.industries.get(industryId);
    if (!ind || ind.closed || amount <= 0) return;
    const def = getIndustryDef(ind.defId);
    if (!def || !def.accepts.includes(cargo)) return;

    ind.storedInput[cargo] = (ind.storedInput[cargo] ?? 0) + amount;
    ind.receivedInputThisMonth = true;
    ind.idleMonths = 0;
    ind.councilSupportMonths = 0;
    ind.closureWarned = false;

    const econ = getIndustryEconomy(def.id);
    if (econ.inputMultiplier > 0 && def.produces.length > 0) {
      const powerBoost = ind.powered
        ? ECONOMY.power.poweredFactoryOutputMultiplier
        : 1.0;
      const generated = Math.round(amount * econ.inputMultiplier * powerBoost);
      for (const outCargo of def.produces) {
        ind.storedOutput[outCargo] = Math.min(
          240,
          (ind.storedOutput[outCargo] ?? 0) + generated
        );
        ind.producedThisMonth[outCargo] =
          (ind.producedThisMonth[outCargo] ?? 0) + generated;
        ind.lastMonthProduced[outCargo] =
          (ind.lastMonthProduced[outCargo] ?? 0) + generated;
      }
    }
  }

  public tickMonthly(
    elapsedGameMonths = 0,
    idleAdvisor?: IdleFactoryAdvisor
  ): LifecycleMonthlyResult {
    const res = stepIndustriesMonthly(
      this.industries.values(),
      elapsedGameMonths,
      idleAdvisor
    );
    for (const id of res.removedIndustryIds) {
      this.removeIndustry(id);
    }
    return res;
  }

  public clear(): void {
    this.industries.clear();
    this.tileToIndustry.fill(0);
    this.nextId = 1;
  }
}
