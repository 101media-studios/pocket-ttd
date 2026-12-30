import type { CargoId } from '../../data/cargos';
import { ECONOMY, getCargoEconomy } from '../../data/economy';
import { getIndustryDef } from '../../data/industries';
import type { Station, StationGrid } from '../rail/StationGrid';
import type { RoadStopGrid, RoadStopKind } from '../road/RoadStopGrid';
import type { RoadVehicle } from '../vehicles/RoadVehicleSystem';
import type { Train } from '../vehicles/TrainSystem';
import type { IndustrySystem } from './IndustrySystem';
import type { Town, TownSystem } from './TownSystem';

export interface StationCargoPool {
  /** Canonical pool ID: positive = rail Station ID, negative = -RoadStop ID */
  stationId: number;
  waiting: Partial<Record<CargoId, number>>;
  accepted: CargoId[];
}

export interface CargoDeliveryResult {
  revenue: number;
  deliveredUnits: number;
}

interface StopDescriptor {
  refId: number;
  poolId: number;
  x: number;
  y: number;
  w: number;
  h: number;
  roadKind: RoadStopKind | null;
}

function isBusCompatibleCargo(cargo: CargoId): boolean {
  return cargo === 'passengers' || cargo === 'mail';
}

/** True when two tile rectangles overlap or share an orthogonal tile edge ("kiinni"). */
function rectsShareEdge(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  const dx = Math.max(0, bx - (ax + aw - 1), ax - (bx + bw - 1));
  const dy = Math.max(0, by - (ay + ah - 1), ay - (by + bh - 1));
  return dx + dy <= 1;
}

export class StationCargoSystem {
  private readonly pools = new Map<number, StationCargoPool>();
  private readonly refToPoolId = new Map<number, number>();
  private readonly clusterMembers = new Map<number, StopDescriptor[]>();

  public getCanonicalPoolId(stopRefId: number): number {
    return this.refToPoolId.get(stopRefId) ?? stopRefId;
  }

  public isMultimodal(stopRefId: number): boolean {
    const members = this.clusterMembers.get(this.getCanonicalPoolId(stopRefId));
    if (!members || members.length < 2) return false;
    let hasRail = false;
    let hasRoad = false;
    for (const m of members) {
      if (m.refId > 0) hasRail = true;
      else hasRoad = true;
    }
    return hasRail && hasRoad;
  }

  public getPool(stationRefId: number): StationCargoPool {
    const poolId = this.getCanonicalPoolId(stationRefId);
    let pool = this.pools.get(poolId);
    if (!pool) {
      pool = { stationId: poolId, waiting: {}, accepted: [] };
      this.pools.set(poolId, pool);
    }
    return pool;
  }

  public removeStation(stationRefId: number): void {
    const prevPoolId = this.refToPoolId.get(stationRefId);
    this.refToPoolId.delete(stationRefId);
    if (prevPoolId === undefined || prevPoolId === stationRefId) {
      const members = this.clusterMembers.get(stationRefId);
      if (!members || members.length <= 1) {
        this.pools.delete(stationRefId);
        this.clusterMembers.delete(stationRefId);
      }
    }
  }

  public clear(): void {
    this.pools.clear();
    this.refToPoolId.clear();
    this.clusterMembers.clear();
  }

  private collectStopDescriptors(
    stationGrid: StationGrid,
    roadStopGrid?: RoadStopGrid
  ): StopDescriptor[] {
    const raw: Array<{
      refId: number;
      x: number;
      y: number;
      w: number;
      h: number;
      roadKind: RoadStopKind | null;
    }> = [];

    for (const st of stationGrid.getAllStations()) {
      const w = st.axis === 'x' ? st.length : st.platforms;
      const h = st.axis === 'y' ? st.length : st.platforms;
      raw.push({
        refId: st.id,
        x: st.startX,
        y: st.startY,
        w,
        h,
        roadKind: null
      });
    }

    if (roadStopGrid) {
      for (const sp of roadStopGrid.getAllStops()) {
        raw.push({
          refId: -sp.id,
          x: sp.tx,
          y: sp.ty,
          w: 1,
          h: 1,
          roadKind: sp.kind
        });
      }
    }

    // Group directly touching stations and road stops into shared multimodal clusters
    const visited = new Array<boolean>(raw.length).fill(false);
    const nextRefToPool = new Map<number, number>();
    const nextClusterMembers = new Map<number, StopDescriptor[]>();
    const descriptors: StopDescriptor[] = [];

    for (let i = 0; i < raw.length; i++) {
      if (visited[i]) continue;
      const queue = [i];
      visited[i] = true;
      const memberIndices: number[] = [];

      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        memberIndices.push(cur);
        const a = raw[cur];
        for (let j = 0; j < raw.length; j++) {
          if (visited[j]) continue;
          const b = raw[j];
          if (rectsShareEdge(a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h)) {
            visited[j] = true;
            queue.push(j);
          }
        }
      }

      // Prefer lowest positive rail Station ID as canonical pool ID; otherwise highest road stop (-1 > -2)
      let canonicalPoolId = raw[memberIndices[0]].refId;
      for (const idx of memberIndices) {
        const refId = raw[idx].refId;
        if (refId > 0) {
          if (canonicalPoolId < 0 || refId < canonicalPoolId) {
            canonicalPoolId = refId;
          }
        } else if (canonicalPoolId < 0 && refId > canonicalPoolId) {
          canonicalPoolId = refId;
        }
      }

      const groupMembers: StopDescriptor[] = [];
      for (const idx of memberIndices) {
        const desc: StopDescriptor = { ...raw[idx], poolId: canonicalPoolId };
        nextRefToPool.set(desc.refId, canonicalPoolId);
        descriptors.push(desc);
        groupMembers.push(desc);
      }
      nextClusterMembers.set(canonicalPoolId, groupMembers);
    }

    // Migrate waiting cargo without double-counting any previous pool
    const oldPools = new Map(this.pools);
    const oldRefToPool = new Map(this.refToPoolId);
    const consumedOldPools = new Set<number>();

    this.pools.clear();
    for (const [poolId, members] of nextClusterMembers.entries()) {
      const mergedWaiting: Partial<Record<CargoId, number>> = {};
      for (const m of members) {
        const prevPoolId = oldRefToPool.get(m.refId) ?? m.refId;
        if (consumedOldPools.has(prevPoolId)) continue;
        const prev = oldPools.get(prevPoolId);
        if (!prev) continue;
        consumedOldPools.add(prevPoolId);

        for (const [k, amt] of Object.entries(prev.waiting)) {
          const cargo = k as CargoId;
          mergedWaiting[cargo] = Math.min(
            ECONOMY.stationCargo.maxWaitingPerCargo,
            (mergedWaiting[cargo] ?? 0) + (amt ?? 0)
          );
        }
      }
      this.pools.set(poolId, {
        stationId: poolId,
        waiting: mergedWaiting,
        accepted: []
      });
    }

    this.refToPoolId.clear();
    for (const [k, v] of nextRefToPool.entries()) {
      this.refToPoolId.set(k, v);
    }
    this.clusterMembers.clear();
    for (const [k, v] of nextClusterMembers.entries()) {
      this.clusterMembers.set(k, v);
    }

    return descriptors;
  }

  private getMatchingTownsInCatchment(
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    townSystem: TownSystem
  ): Town[] {
    const matched: Town[] = [];
    const minX = Math.floor(x - radius);
    const maxX = Math.ceil(x + w - 1 + radius);
    const minY = Math.floor(y - radius);
    const maxY = Math.ceil(y + h - 1 + radius);

    const nearbyTownIds = new Set<number>();
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (!this.rectsOverlapWithin(x, y, w, h, tx, ty, 1, 1, radius)) continue;
        const house = townSystem.getHouseAt(tx, ty);
        if (house) nearbyTownIds.add(house.townId);
        const struct = townSystem.getPlayerStructureAt(tx, ty);
        if (struct) nearbyTownIds.add(struct.townId);
      }
    }

    for (const town of townSystem.getAllTowns()) {
      if (
        nearbyTownIds.has(town.id) ||
        this.rectsOverlapWithin(x, y, w, h, town.centerX, town.centerY, 1, 1, radius)
      ) {
        matched.push(town);
      }
    }
    return matched;
  }

  private feedProcessingIndustryForCluster(
    poolId: number,
    fallbackDesc: StopDescriptor,
    cargo: CargoId,
    amount: number,
    industrySystem: IndustrySystem
  ): void {
    const r = ECONOMY.stationCargo.catchmentRadius;
    const members = this.clusterMembers.get(poolId) ?? [fallbackDesc];

    for (const ind of industrySystem.getAllIndustries()) {
      const def = getIndustryDef(ind.defId);
      if (!def || !def.accepts.includes(cargo)) continue;
      const inRange = members.some(
        (m) =>
          m.roadKind !== 'bus_stop' &&
          this.rectsOverlapWithin(
            m.x,
            m.y,
            m.w,
            m.h,
            ind.tx,
            ind.ty,
            ind.width,
            ind.height,
            r
          )
      );
      if (inRange) {
        industrySystem.receiveInputCargo(ind.id, cargo, amount);
        return;
      }
    }
  }

  public refreshCatchments(
    stationGrid: StationGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    roadStopGrid?: RoadStopGrid
  ): void {
    const r = ECONOMY.stationCargo.catchmentRadius;
    const descriptors = this.collectStopDescriptors(stationGrid, roadStopGrid);

    const poolAcceptedSets = new Map<number, Set<CargoId>>();
    for (const desc of descriptors) {
      let set = poolAcceptedSets.get(desc.poolId);
      if (!set) {
        set = new Set<CargoId>();
        poolAcceptedSets.set(desc.poolId, set);
      }

      const allowFreight = desc.roadKind !== 'bus_stop';
      const allowPaxMail = desc.roadKind !== 'freight_bay';

      if (allowFreight) {
        for (const ind of industrySystem.getAllIndustries()) {
          const def = getIndustryDef(ind.defId);
          if (!def) continue;
          if (
            this.rectsOverlapWithin(
              desc.x,
              desc.y,
              desc.w,
              desc.h,
              ind.tx,
              ind.ty,
              ind.width,
              ind.height,
              r
            )
          ) {
            for (const c of def.accepts) set.add(c);
          }
        }
      }

      const towns = this.getMatchingTownsInCatchment(
        desc.x,
        desc.y,
        desc.w,
        desc.h,
        r,
        townSystem
      );
      if (towns.length > 0) {
        if (allowPaxMail) {
          set.add('passengers');
          set.add('mail');
        }
        if (allowFreight) {
          set.add('goods');
        }
      }
    }

    for (const [poolId, set] of poolAcceptedSets.entries()) {
      const pool = this.getPool(poolId);
      pool.accepted = Array.from(set);
    }
  }

  public tickMonthly(
    stationGrid: StationGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    roadStopGrid?: RoadStopGrid
  ): void {
    this.refreshCatchments(stationGrid, industrySystem, townSystem, roadStopGrid);
    const r = ECONOMY.stationCargo.catchmentRadius;
    const cap = ECONOMY.stationCargo.maxWaitingPerCargo;
    const descriptors = this.collectStopDescriptors(stationGrid, roadStopGrid);

    for (const ind of industrySystem.getAllIndustries()) {
      const def = getIndustryDef(ind.defId);
      if (!def || def.produces.length === 0) continue;

      const receiverPoolIds = Array.from(
        new Set(
          descriptors
            .filter(
              (d) =>
                d.roadKind !== 'bus_stop' &&
                this.rectsOverlapWithin(
                  d.x,
                  d.y,
                  d.w,
                  d.h,
                  ind.tx,
                  ind.ty,
                  ind.width,
                  ind.height,
                  r
                )
            )
            .map((d) => d.poolId)
        )
      );
      if (receiverPoolIds.length === 0) continue;

      for (const cargo of def.produces) {
        let available = ind.storedOutput[cargo] ?? 0;
        if (available <= 0) continue;
        const perPoolBudget = Math.max(10, Math.ceil(available / receiverPoolIds.length));

        for (const poolId of receiverPoolIds) {
          if (available <= 0) break;
          const pool = this.getPool(poolId);
          const space = Math.max(0, cap - (pool.waiting[cargo] ?? 0));
          const take = Math.min(available, space, perPoolBudget, 28);
          if (take > 0) {
            available -= take;
            pool.waiting[cargo] = (pool.waiting[cargo] ?? 0) + take;
          }
        }
        ind.storedOutput[cargo] = available;
      }
    }

    const townPools = new Map<number, Town[]>();
    for (const desc of descriptors) {
      if (desc.roadKind === 'freight_bay') continue;
      const towns = this.getMatchingTownsInCatchment(
        desc.x,
        desc.y,
        desc.w,
        desc.h,
        r,
        townSystem
      );
      if (towns.length === 0) continue;
      const existing = townPools.get(desc.poolId) ?? [];
      for (const t of towns) {
        if (!existing.some((e) => e.id === t.id)) existing.push(t);
      }
      townPools.set(desc.poolId, existing);
    }

    for (const [poolId, towns] of townPools.entries()) {
      const pool = this.getPool(poolId);
      const members = this.clusterMembers.get(poolId) ?? [];
      const hasRail = members.some((m) => m.refId > 0);
      const factor = hasRail ? 0.45 : 0.35;
      for (const town of towns) {
        const paxAdd = Math.max(4, Math.round(town.monthlyPassengerOutput * factor));
        const mailAdd = Math.max(2, Math.round(town.monthlyMailOutput * factor));
        pool.waiting.passengers = Math.min(cap, (pool.waiting.passengers ?? 0) + paxAdd);
        pool.waiting.mail = Math.min(cap, (pool.waiting.mail ?? 0) + mailAdd);
      }
    }
  }

  private resolveStopDescriptor(
    stopRefId: number,
    stationGrid: StationGrid,
    roadStopGrid?: RoadStopGrid
  ): StopDescriptor | null {
    const poolId = this.getCanonicalPoolId(stopRefId);
    if (stopRefId > 0) {
      const st = stationGrid.getStationById(stopRefId);
      if (!st) return null;
      return {
        refId: st.id,
        poolId,
        x: st.startX,
        y: st.startY,
        w: st.axis === 'x' ? st.length : st.platforms,
        h: st.axis === 'y' ? st.length : st.platforms,
        roadKind: null
      };
    }
    if (stopRefId < 0 && roadStopGrid) {
      const sp = roadStopGrid.getStopById(-stopRefId);
      if (!sp) return null;
      return {
        refId: -sp.id,
        poolId,
        x: sp.tx,
        y: sp.ty,
        w: 1,
        h: 1,
        roadKind: sp.kind
      };
    }
    return null;
  }

  public unloadTrainAtStation(
    train: Train,
    station: Station,
    stationGrid: StationGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    currentDay: number
  ): CargoDeliveryResult {
    const pool = this.getPool(station.id);
    const r = ECONOMY.stationCargo.catchmentRadius;
    const w = station.axis === 'x' ? station.length : station.platforms;
    const h = station.axis === 'y' ? station.length : station.platforms;
    const fallbackDesc: StopDescriptor = {
      refId: station.id,
      poolId: pool.stationId,
      x: station.startX,
      y: station.startY,
      w,
      h,
      roadKind: null
    };

    let revenue = 0;
    let deliveredUnits = 0;

    for (const wagon of train.wagons) {
      if (wagon.cargoAmount <= 0) continue;
      if (
        wagon.originStationId !== null &&
        this.getCanonicalPoolId(wagon.originStationId) === pool.stationId
      ) {
        continue;
      }

      const cargo = wagon.cargoType;
      const canAccept =
        pool.accepted.includes(cargo) ||
        (cargo === 'passengers' &&
          this.getMatchingTownsInCatchment(
            station.startX,
            station.startY,
            w,
            h,
            r,
            townSystem
          ).length > 0);

      if (!canAccept) continue;

      const amount = wagon.cargoAmount;
      const originStation =
        wagon.originStationId !== null
          ? stationGrid.getStationById(wagon.originStationId)
          : undefined;

      const dist = originStation
        ? Math.max(
            4,
            Math.abs(station.startX - originStation.startX) +
              Math.abs(station.startY - originStation.startY)
          )
        : 12;

      const transitDays = Math.max(0, currentDay - (wagon.loadedDay ?? currentDay));
      const spec = getCargoEconomy(cargo);
      const decayFactor = Math.max(
        0.15,
        1 - spec.decayPerDay * Math.max(0, transitDays - spec.graceDays)
      );

      const raw =
        (amount * dist * spec.baseRate * decayFactor) / ECONOMY.payout.distanceDivisor;
      revenue += Math.max(ECONOMY.payout.minPayout, Math.round(raw));
      deliveredUnits += amount;

      this.feedProcessingIndustryForCluster(
        pool.stationId,
        fallbackDesc,
        cargo,
        amount,
        industrySystem
      );

      wagon.cargoAmount = 0;
      wagon.originStationId = null;
    }

    return { revenue, deliveredUnits };
  }

  public loadTrainAtStation(
    train: Train,
    station: Station,
    allowLoading: boolean,
    currentDay: number
  ): { loadedUnits: number; isFull: boolean } {
    const pool = this.getPool(station.id);
    let loadedUnits = 0;
    let totalCapacity = 0;
    let totalLoaded = 0;

    for (const wagon of train.wagons) {
      totalCapacity += wagon.capacity;
      if (!allowLoading) {
        totalLoaded += wagon.cargoAmount;
        continue;
      }

      const space = wagon.capacity - wagon.cargoAmount;
      if (space > 0) {
        const waiting = pool.waiting[wagon.cargoType] ?? 0;
        const take = Math.min(space, waiting);
        if (take > 0) {
          pool.waiting[wagon.cargoType] = waiting - take;
          wagon.cargoAmount += take;
          wagon.originStationId = station.id;
          wagon.loadedDay = currentDay;
          loadedUnits += take;
        }
      }
      totalLoaded += wagon.cargoAmount;
    }

    const isFull = totalCapacity === 0 || totalLoaded >= totalCapacity;
    return { loadedUnits, isFull };
  }

  public unloadRoadVehicleAtStop(
    vehicle: RoadVehicle,
    stopRefId: number,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    currentDay: number
  ): CargoDeliveryResult {
    const desc = this.resolveStopDescriptor(stopRefId, stationGrid, roadStopGrid);
    if (!desc || vehicle.cargoAmount <= 0) {
      return { revenue: 0, deliveredUnits: 0 };
    }
    if (
      vehicle.originStopRefId !== null &&
      this.getCanonicalPoolId(vehicle.originStopRefId) === desc.poolId
    ) {
      return { revenue: 0, deliveredUnits: 0 };
    }

    const cargo = vehicle.cargoType;
    if (desc.roadKind === 'bus_stop' && !isBusCompatibleCargo(cargo)) {
      return { revenue: 0, deliveredUnits: 0 };
    }
    if (desc.roadKind === 'freight_bay' && isBusCompatibleCargo(cargo)) {
      return { revenue: 0, deliveredUnits: 0 };
    }

    const pool = this.getPool(desc.poolId);
    const r = ECONOMY.stationCargo.catchmentRadius;
    const canAccept =
      pool.accepted.includes(cargo) ||
      (cargo === 'passengers' &&
        desc.roadKind !== 'freight_bay' &&
        this.getMatchingTownsInCatchment(
          desc.x,
          desc.y,
          desc.w,
          desc.h,
          r,
          townSystem
        ).length > 0);

    if (!canAccept) {
      return { revenue: 0, deliveredUnits: 0 };
    }

    const amount = vehicle.cargoAmount;
    const dist = Math.max(
      2,
      Math.abs(desc.x - vehicle.originTx) + Math.abs(desc.y - vehicle.originTy)
    );
    const transitDays = Math.max(0, currentDay - vehicle.loadedDay);
    const spec = getCargoEconomy(cargo);
    const decayFactor = Math.max(
      0.15,
      1 - spec.decayPerDay * Math.max(0, transitDays - spec.graceDays)
    );

    const raw =
      (amount * dist * spec.baseRate * decayFactor) / ECONOMY.payout.distanceDivisor;
    const revenue = Math.max(ECONOMY.payout.minPayout, Math.round(raw));

    if (desc.roadKind !== 'bus_stop') {
      this.feedProcessingIndustryForCluster(
        desc.poolId,
        desc,
        cargo,
        amount,
        industrySystem
      );
    }

    vehicle.cargoAmount = 0;
    vehicle.originStopRefId = null;

    return { revenue, deliveredUnits: amount };
  }

  public loadRoadVehicleAtStop(
    vehicle: RoadVehicle,
    stopRefId: number,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid,
    allowLoading: boolean,
    currentDay: number
  ): { loadedUnits: number; isFull: boolean } {
    if (!allowLoading) {
      return {
        loadedUnits: 0,
        isFull: vehicle.capacity === 0 || vehicle.cargoAmount >= vehicle.capacity
      };
    }

    const desc = this.resolveStopDescriptor(stopRefId, stationGrid, roadStopGrid);
    if (!desc) {
      return {
        loadedUnits: 0,
        isFull: vehicle.capacity === 0 || vehicle.cargoAmount >= vehicle.capacity
      };
    }

    const cargo = vehicle.cargoType;
    if (desc.roadKind === 'bus_stop' && !isBusCompatibleCargo(cargo)) {
      return {
        loadedUnits: 0,
        isFull: vehicle.cargoAmount >= vehicle.capacity
      };
    }
    if (desc.roadKind === 'freight_bay' && isBusCompatibleCargo(cargo)) {
      return {
        loadedUnits: 0,
        isFull: vehicle.cargoAmount >= vehicle.capacity
      };
    }

    const pool = this.getPool(desc.poolId);
    const space = vehicle.capacity - vehicle.cargoAmount;
    let loadedUnits = 0;

    if (space > 0) {
      const waiting = pool.waiting[cargo] ?? 0;
      const take = Math.min(space, waiting);
      if (take > 0) {
        pool.waiting[cargo] = waiting - take;
        if (vehicle.cargoAmount === 0) {
          vehicle.originStopRefId = stopRefId;
          vehicle.originTx = desc.x;
          vehicle.originTy = desc.y;
          vehicle.loadedDay = currentDay;
        }
        vehicle.cargoAmount += take;
        loadedUnits += take;
      }
    }

    const isFull = vehicle.capacity === 0 || vehicle.cargoAmount >= vehicle.capacity;
    return { loadedUnits, isFull };
  }

  private rectsOverlapWithin(
    ax: number,
    ay: number,
    aw: number,
    ah: number,
    bx: number,
    by: number,
    bw: number,
    bh: number,
    radius: number
  ): boolean {
    const dx = Math.max(0, bx - (ax + aw - 1), ax - (bx + bw - 1));
    const dy = Math.max(0, by - (ay + ah - 1), ay - (by + bh - 1));
    return Math.hypot(dx, dy) <= radius;
  }
}
