import type { CargoId } from '../../data/cargos';
import { ECONOMY, getCargoEconomy } from '../../data/economy';
import { getIndustryDef } from '../../data/industries';
import type { Station, StationGrid } from '../rail/StationGrid';
import type { Train } from '../vehicles/TrainSystem';
import type { IndustrySystem } from './IndustrySystem';
import type { TownSystem } from './TownSystem';

export interface StationCargoPool {
  stationId: number;
  waiting: Partial<Record<CargoId, number>>;
  accepted: CargoId[];
}

export interface CargoDeliveryResult {
  revenue: number;
  deliveredUnits: number;
}

export class StationCargoSystem {
  private readonly pools = new Map<number, StationCargoPool>();

  public getPool(stationId: number): StationCargoPool {
    let pool = this.pools.get(stationId);
    if (!pool) {
      pool = { stationId, waiting: {}, accepted: [] };
      this.pools.set(stationId, pool);
    }
    return pool;
  }

  public removeStation(stationId: number): void {
    this.pools.delete(stationId);
  }

  public clear(): void {
    this.pools.clear();
  }

  public refreshCatchments(
    stationGrid: StationGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem
  ): void {
    const r = ECONOMY.stationCargo.catchmentRadius;
    const stations = stationGrid.getAllStations();
    const activeIds = new Set(stations.map((s) => s.id));

    for (const id of Array.from(this.pools.keys())) {
      if (!activeIds.has(id)) this.pools.delete(id);
    }

    for (const st of stations) {
      const pool = this.getPool(st.id);
      const acceptedSet = new Set<CargoId>();
      const w = st.axis === 'x' ? st.length : st.platforms;
      const h = st.axis === 'y' ? st.length : st.platforms;

      for (const ind of industrySystem.getAllIndustries()) {
        const def = getIndustryDef(ind.defId);
        if (!def) continue;
        if (this.rectsOverlapWithin(st.startX, st.startY, w, h, ind.tx, ind.ty, ind.width, ind.height, r)) {
          for (const c of def.accepts) acceptedSet.add(c);
        }
      }

      for (const town of townSystem.getAllTowns()) {
        if (this.rectsOverlapWithin(st.startX, st.startY, w, h, town.centerX, town.centerY, 1, 1, r)) {
          acceptedSet.add('passengers');
          acceptedSet.add('mail');
          acceptedSet.add('goods');
        }
      }

      pool.accepted = Array.from(acceptedSet);
    }
  }

  public tickMonthly(
    stationGrid: StationGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem
  ): void {
    this.refreshCatchments(stationGrid, industrySystem, townSystem);
    const r = ECONOMY.stationCargo.catchmentRadius;
    const cap = ECONOMY.stationCargo.maxWaitingPerCargo;

    for (const st of stationGrid.getAllStations()) {
      const pool = this.getPool(st.id);
      const w = st.axis === 'x' ? st.length : st.platforms;
      const h = st.axis === 'y' ? st.length : st.platforms;

      for (const ind of industrySystem.getAllIndustries()) {
        const def = getIndustryDef(ind.defId);
        if (!def || def.produces.length === 0) continue;
        if (!this.rectsOverlapWithin(st.startX, st.startY, w, h, ind.tx, ind.ty, ind.width, ind.height, r)) {
          continue;
        }
        for (const cargo of def.produces) {
          const available = ind.storedOutput[cargo] ?? 0;
          if (available <= 0) continue;
          const space = Math.max(0, cap - (pool.waiting[cargo] ?? 0));
          const take = Math.min(available, space, 28);
          if (take > 0) {
            ind.storedOutput[cargo] = available - take;
            pool.waiting[cargo] = (pool.waiting[cargo] ?? 0) + take;
          }
        }
      }

      for (const town of townSystem.getAllTowns()) {
        if (!this.rectsOverlapWithin(st.startX, st.startY, w, h, town.centerX, town.centerY, 1, 1, r)) {
          continue;
        }
        const paxAdd = Math.max(4, Math.round(town.monthlyPassengerOutput * 0.45));
        const mailAdd = Math.max(2, Math.round(town.monthlyMailOutput * 0.45));
        pool.waiting.passengers = Math.min(cap, (pool.waiting.passengers ?? 0) + paxAdd);
        pool.waiting.mail = Math.min(cap, (pool.waiting.mail ?? 0) + mailAdd);
      }
    }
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

    let revenue = 0;
    let deliveredUnits = 0;

    for (const wagon of train.wagons) {
      if (wagon.cargoAmount <= 0) continue;
      if (wagon.originStationId === station.id) continue;

      const cargo = wagon.cargoType;
      const canAccept =
        pool.accepted.includes(cargo) ||
        (cargo === 'passengers' &&
          townSystem.getAllTowns().some((t) =>
            this.rectsOverlapWithin(station.startX, station.startY, w, h, t.centerX, t.centerY, 1, 1, r)
          ));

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

      // Feed matching processing industry if in catchment
      for (const ind of industrySystem.getAllIndustries()) {
        const def = getIndustryDef(ind.defId);
        if (!def || !def.accepts.includes(cargo)) continue;
        if (this.rectsOverlapWithin(station.startX, station.startY, w, h, ind.tx, ind.ty, ind.width, ind.height, r)) {
          industrySystem.receiveInputCargo(ind.id, cargo, amount);
          break;
        }
      }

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
