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
  /** Positive = rail Station ID, negative = -RoadStop ID */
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
  x: number;
  y: number;
  w: number;
  h: number;
  roadKind: RoadStopKind | null;
}

function isBusCompatibleCargo(cargo: CargoId): boolean {
  return cargo === 'passengers' || cargo === 'mail';
}

export class StationCargoSystem {
  private readonly pools = new Map<number, StationCargoPool>();

  public getPool(stationRefId: number): StationCargoPool {
    let pool = this.pools.get(stationRefId);
    if (!pool) {
      pool = { stationId: stationRefId, waiting: {}, accepted: [] };
      this.pools.set(stationRefId, pool);
    }
    return pool;
  }

  public removeStation(stationRefId: number): void {
    this.pools.delete(stationRefId);
  }

  public clear(): void {
    this.pools.clear();
  }

  private collectStopDescriptors(
    stationGrid: StationGrid,
    roadStopGrid?: RoadStopGrid
  ): StopDescriptor[] {
    const list: StopDescriptor[] = [];
    for (const st of stationGrid.getAllStations()) {
      const w = st.axis === 'x' ? st.length : st.platforms;
      const h = st.axis === 'y' ? st.length : st.platforms;
      list.push({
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
        list.push({
          refId: -sp.id,
          x: sp.tx,
          y: sp.ty,
          w: 1,
          h: 1,
          roadKind: sp.kind
        });
      }
    }
    return list;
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

  public refreshCatchments(
    stationGrid: StationGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    roadStopGrid?: RoadStopGrid
  ): void {
    const r = ECONOMY.stationCargo.catchmentRadius;
    const descriptors = this.collectStopDescriptors(stationGrid, roadStopGrid);
    const activeIds = new Set(descriptors.map((d) => d.refId));

    for (const id of Array.from(this.pools.keys())) {
      if (!activeIds.has(id)) this.pools.delete(id);
    }

    for (const desc of descriptors) {
      const pool = this.getPool(desc.refId);
      const acceptedSet = new Set<CargoId>();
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
            for (const c of def.accepts) acceptedSet.add(c);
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
          acceptedSet.add('passengers');
          acceptedSet.add('mail');
        }
        if (allowFreight) {
          acceptedSet.add('goods');
        }
      }

      pool.accepted = Array.from(acceptedSet);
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

    // Distribute industry stored output fairly across all freight-capable stations/bays in catchment
    for (const ind of industrySystem.getAllIndustries()) {
      const def = getIndustryDef(ind.defId);
      if (!def || def.produces.length === 0) continue;

      const receivers = descriptors.filter(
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
      );
      if (receivers.length === 0) continue;

      for (const cargo of def.produces) {
        let available = ind.storedOutput[cargo] ?? 0;
        if (available <= 0) continue;
        const perStopBudget = Math.max(10, Math.ceil(available / receivers.length));

        for (const desc of receivers) {
          if (available <= 0) break;
          const pool = this.getPool(desc.refId);
          const space = Math.max(0, cap - (pool.waiting[cargo] ?? 0));
          const take = Math.min(available, space, perStopBudget, 28);
          if (take > 0) {
            available -= take;
            pool.waiting[cargo] = (pool.waiting[cargo] ?? 0) + take;
          }
        }
        ind.storedOutput[cargo] = available;
      }
    }

    // Generate passenger & mail traffic for rail stations and bus stops in town catchment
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

      const pool = this.getPool(desc.refId);
      const factor = desc.roadKind === 'bus_stop' ? 0.35 : 0.45;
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
    if (stopRefId > 0) {
      const st = stationGrid.getStationById(stopRefId);
      if (!st) return null;
      return {
        refId: st.id,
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

    let revenue = 0;
    let deliveredUnits = 0;

    for (const wagon of train.wagons) {
      if (wagon.cargoAmount <= 0) continue;
      if (wagon.originStationId === station.id) continue;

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

      for (const ind of industrySystem.getAllIndustries()) {
        const def = getIndustryDef(ind.defId);
        if (!def || !def.accepts.includes(cargo)) continue;
        if (
          this.rectsOverlapWithin(
            station.startX,
            station.startY,
            w,
            h,
            ind.tx,
            ind.ty,
            ind.width,
            ind.height,
            r
          )
        ) {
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

  public unloadRoadVehicleAtStop(
    vehicle: RoadVehicle,
    stopRefId: number,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    currentDay: number
  ): CargoDeliveryResult {
    if (vehicle.cargoAmount <= 0 || vehicle.originStopRefId === stopRefId) {
      return { revenue: 0, deliveredUnits: 0 };
    }

    const desc = this.resolveStopDescriptor(stopRefId, stationGrid, roadStopGrid);
    if (!desc) return { revenue: 0, deliveredUnits: 0 };

    const cargo = vehicle.cargoType;
    if (desc.roadKind === 'bus_stop' && !isBusCompatibleCargo(cargo)) {
      return { revenue: 0, deliveredUnits: 0 };
    }
    if (desc.roadKind === 'freight_bay' && isBusCompatibleCargo(cargo)) {
      return { revenue: 0, deliveredUnits: 0 };
    }

    const pool = this.getPool(stopRefId);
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
      for (const ind of industrySystem.getAllIndustries()) {
        const def = getIndustryDef(ind.defId);
        if (!def || !def.accepts.includes(cargo)) continue;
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
          industrySystem.receiveInputCargo(ind.id, cargo, amount);
          break;
        }
      }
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

    const pool = this.getPool(stopRefId);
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
