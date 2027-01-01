import type { CargoId } from '../../data/cargos';
import { ECONOMY, getCargoEconomy } from '../../data/economy';
import { getIndustryDef } from '../../data/industries';
import type { Station, StationGrid } from '../rail/StationGrid';
import type { RoadStopGrid } from '../road/RoadStopGrid';
import type { CargoLot, OrderAction } from '../vehicles/Orders';
import type { RoadVehicle } from '../vehicles/RoadVehicleSystem';
import type { Train } from '../vehicles/TrainSystem';
import type { IndustrySystem } from './IndustrySystem';
import {
  collectAllTerminalFacilities,
  terminalSupportsCargo,
  type TerminalFacility,
  type TerminalProvider,
  type TransportMode
} from './TerminalRegistry';
import type { Town, TownSystem } from './TownSystem';

export interface StationCargoPool {
  /** Canonical pool ID for this station / multimodal hub */
  stationId: number;
  /** Total units waiting per cargo (local + transferred), read directly by UI */
  waiting: Partial<Record<CargoId, number>>;
  /** Subset of waiting units that arrived via feeder Transfer */
  transferredWaiting: Partial<Record<CargoId, number>>;
  /** Cargos demanded locally by industries/towns inside this hub's combined catchment */
  accepted: CargoId[];
}

export interface CargoDeliveryResult {
  /** Final delivery revenue + feeder transfer credits earned at this stop */
  revenue: number;
  deliveredUnits: number;
  transferredUnits: number;
}

interface ClusteredFacility extends TerminalFacility {
  poolId: number;
}

export interface CargoCarrierSlot {
  readonly cargoType: CargoId;
  readonly capacity: number;
  cargoAmount: number;
  lots: CargoLot[];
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
  /** Ordered FIFO queue of waiting cargo packets per canonical pool & cargo type */
  private readonly poolPackets = new Map<number, Partial<Record<CargoId, CargoLot[]>>>();
  private readonly refToPoolId = new Map<number, number>();
  private readonly refToFacility = new Map<number, ClusteredFacility>();
  private readonly clusterMembers = new Map<number, ClusteredFacility[]>();
  private readonly extraProviders: TerminalProvider[] = [];

  /**
   * Extension hook for future transport layers (e.g. Water Docks, Airports).
   * Registering a provider automatically enables multimodal hub merging, catchment
   * sharing, and feeder Transfer chains with trains and road vehicles.
   */
  public registerTerminalProvider(provider: TerminalProvider): void {
    if (!this.extraProviders.includes(provider)) {
      this.extraProviders.push(provider);
    }
  }

  public getCanonicalPoolId(stopRefId: number): number {
    return this.refToPoolId.get(stopRefId) ?? stopRefId;
  }

  /** Returns distinct transport modes present in this hub (e.g. ['rail', 'road']). */
  public getClusterModes(stopRefId: number): TransportMode[] {
    const members = this.clusterMembers.get(this.getCanonicalPoolId(stopRefId));
    if (!members) return [];
    const modes: TransportMode[] = [];
    for (const m of members) {
      if (!modes.includes(m.mode)) modes.push(m.mode);
    }
    return modes;
  }

  public isMultimodal(stopRefId: number): boolean {
    return this.getClusterModes(stopRefId).length >= 2;
  }

  public getPool(stationRefId: number): StationCargoPool {
    const poolId = this.getCanonicalPoolId(stationRefId);
    let pool = this.pools.get(poolId);
    if (!pool) {
      pool = {
        stationId: poolId,
        waiting: {},
        transferredWaiting: {},
        accepted: []
      };
      this.pools.set(poolId, pool);
    }
    return pool;
  }

  public removeStation(stationRefId: number): void {
    const prevPoolId = this.refToPoolId.get(stationRefId);
    this.refToPoolId.delete(stationRefId);
    this.refToFacility.delete(stationRefId);
    if (prevPoolId === undefined || prevPoolId === stationRefId) {
      const members = this.clusterMembers.get(stationRefId);
      if (!members || members.length <= 1) {
        this.pools.delete(stationRefId);
        this.poolPackets.delete(stationRefId);
        this.clusterMembers.delete(stationRefId);
      }
    }
  }

  public clear(): void {
    this.pools.clear();
    this.poolPackets.clear();
    this.refToPoolId.clear();
    this.refToFacility.clear();
    this.clusterMembers.clear();
  }

  private getPacketMap(poolId: number): Partial<Record<CargoId, CargoLot[]>> {
    let map = this.poolPackets.get(poolId);
    if (!map) {
      map = {};
      this.poolPackets.set(poolId, map);
    }
    return map;
  }

  private syncPoolTotalsFromPackets(poolId: number): void {
    const pool = this.getPool(poolId);
    const packetMap = this.getPacketMap(poolId);
    const waiting: Partial<Record<CargoId, number>> = {};
    const transferred: Partial<Record<CargoId, number>> = {};

    for (const [key, list] of Object.entries(packetMap)) {
      const cargo = key as CargoId;
      if (!list || list.length === 0) continue;
      let total = 0;
      let trans = 0;
      for (const lot of list) {
        if (lot.amount <= 0) continue;
        total += lot.amount;
        if (lot.originPoolId !== poolId) {
          trans += lot.amount;
        }
      }
      if (total > 0) waiting[cargo] = total;
      if (trans > 0) transferred[cargo] = trans;
    }

    pool.waiting = waiting;
    pool.transferredWaiting = transferred;
  }

  private enqueuePoolLot(poolId: number, lot: CargoLot): number {
    if (lot.amount <= 0) return 0;
    const cap = ECONOMY.stationCargo.maxWaitingPerCargo;
    const pool = this.getPool(poolId);
    const current = pool.waiting[lot.cargo] ?? 0;
    const space = Math.max(0, cap - current);
    const add = Math.min(lot.amount, space);
    if (add <= 0) return 0;

    const packetMap = this.getPacketMap(poolId);
    let queue = packetMap[lot.cargo];
    if (!queue) {
      queue = [];
      packetMap[lot.cargo] = queue;
    }

    const tail = queue[queue.length - 1];
    if (
      tail &&
      tail.originPoolId === lot.originPoolId &&
      tail.boardedPoolId === lot.boardedPoolId &&
      tail.loadedDay === lot.loadedDay &&
      tail.feederPaid === 0 &&
      lot.feederPaid === 0
    ) {
      tail.amount += add;
    } else {
      const ratio = add / lot.amount;
      queue.push({
        ...lot,
        amount: add,
        feederPaid: Math.round(lot.feederPaid * ratio)
      });
    }

    this.syncPoolTotalsFromPackets(poolId);
    return add;
  }

  private rebuildClusters(
    stationGrid: StationGrid,
    roadStopGrid?: RoadStopGrid
  ): ClusteredFacility[] {
    const raw = collectAllTerminalFacilities(
      stationGrid,
      roadStopGrid,
      this.extraProviders
    );

    const visited = new Array<boolean>(raw.length).fill(false);
    const nextRefToPool = new Map<number, number>();
    const nextRefToFacility = new Map<number, ClusteredFacility>();
    const nextClusterMembers = new Map<number, ClusteredFacility[]>();
    const descriptors: ClusteredFacility[] = [];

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

      // Prefer lowest positive rail/primary ID as canonical pool ID; otherwise highest negative ID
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

      const groupMembers: ClusteredFacility[] = [];
      for (const idx of memberIndices) {
        const desc: ClusteredFacility = { ...raw[idx], poolId: canonicalPoolId };
        nextRefToPool.set(desc.refId, canonicalPoolId);
        nextRefToFacility.set(desc.refId, desc);
        descriptors.push(desc);
        groupMembers.push(desc);
      }
      nextClusterMembers.set(canonicalPoolId, groupMembers);
    }

    // Migrate packet queues across cluster merges/splits without double-counting
    const oldPacketMaps = new Map(this.poolPackets);
    const oldRefToPool = new Map(this.refToPoolId);
    const consumedOldPools = new Set<number>();

    this.pools.clear();
    this.poolPackets.clear();

    for (const [poolId, members] of nextClusterMembers.entries()) {
      this.pools.set(poolId, {
        stationId: poolId,
        waiting: {},
        transferredWaiting: {},
        accepted: []
      });

      for (const m of members) {
        const prevPoolId = oldRefToPool.get(m.refId) ?? m.refId;
        if (consumedOldPools.has(prevPoolId)) continue;
        const prevPackets = oldPacketMaps.get(prevPoolId);
        if (!prevPackets) continue;
        consumedOldPools.add(prevPoolId);

        for (const list of Object.values(prevPackets)) {
          if (!list) continue;
          for (const lot of list) {
            this.enqueuePoolLot(poolId, lot);
          }
        }
      }

      this.syncPoolTotalsFromPackets(poolId);
    }

    this.refToPoolId.clear();
    for (const [k, v] of nextRefToPool.entries()) this.refToPoolId.set(k, v);
    this.refToFacility.clear();
    for (const [k, v] of nextRefToFacility.entries()) this.refToFacility.set(k, v);
    this.clusterMembers.clear();
    for (const [k, v] of nextClusterMembers.entries()) this.clusterMembers.set(k, v);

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
    fallbackDesc: ClusteredFacility,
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
          terminalSupportsCargo(m.cargoProfile, cargo) &&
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
    const descriptors = this.rebuildClusters(stationGrid, roadStopGrid);

    const poolAcceptedSets = new Map<number, Set<CargoId>>();
    for (const desc of descriptors) {
      let set = poolAcceptedSets.get(desc.poolId);
      if (!set) {
        set = new Set<CargoId>();
        poolAcceptedSets.set(desc.poolId, set);
      }

      if (desc.cargoProfile !== 'pax_mail') {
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
            for (const c of def.accepts) {
              if (terminalSupportsCargo(desc.cargoProfile, c)) set.add(c);
            }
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
        if (terminalSupportsCargo(desc.cargoProfile, 'passengers')) {
          set.add('passengers');
          set.add('mail');
        }
        if (terminalSupportsCargo(desc.cargoProfile, 'goods')) {
          set.add('goods');
          set.add('fish');
          set.add('tuna');
          set.add('whale');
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
    const descriptors = Array.from(this.refToFacility.values());
    const originDay = 0;

    for (const ind of industrySystem.getAllIndustries()) {
      const def = getIndustryDef(ind.defId);
      if (!def || def.produces.length === 0) continue;

      const receiverPools = new Map<number, ClusteredFacility>();
      for (const d of descriptors) {
        if (d.cargoProfile === 'pax_mail') continue;
        if (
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
        ) {
          if (!receiverPools.has(d.poolId)) receiverPools.set(d.poolId, d);
        }
      }
      if (receiverPools.size === 0) continue;

      for (const cargo of def.produces) {
        let available = ind.storedOutput[cargo] ?? 0;
        if (available <= 0) continue;
        const perPoolBudget = Math.max(10, Math.ceil(available / receiverPools.size));

        for (const [poolId, anchor] of receiverPools.entries()) {
          if (available <= 0) break;
          const pool = this.getPool(poolId);
          const space = Math.max(0, cap - (pool.waiting[cargo] ?? 0));
          const take = Math.min(available, space, perPoolBudget, 28);
          if (take > 0) {
            const added = this.enqueuePoolLot(poolId, {
              cargo,
              amount: take,
              originPoolId: poolId,
              originX: anchor.x,
              originY: anchor.y,
              loadedDay: originDay,
              boardedPoolId: poolId,
              boardedX: anchor.x,
              boardedY: anchor.y,
              feederPaid: 0
            });
            available -= added;
          }
        }
        ind.storedOutput[cargo] = available;
      }
    }

    const townPools = new Map<number, { anchor: ClusteredFacility; towns: Town[] }>();
    for (const desc of descriptors) {
      if (!terminalSupportsCargo(desc.cargoProfile, 'passengers')) continue;
      const towns = this.getMatchingTownsInCatchment(
        desc.x,
        desc.y,
        desc.w,
        desc.h,
        r,
        townSystem
      );
      if (towns.length === 0) continue;
      let entry = townPools.get(desc.poolId);
      if (!entry) {
        entry = { anchor: desc, towns: [] };
        townPools.set(desc.poolId, entry);
      }
      for (const t of towns) {
        if (!entry.towns.some((e) => e.id === t.id)) entry.towns.push(t);
      }
    }

    for (const [poolId, { anchor, towns }] of townPools.entries()) {
      const members = this.clusterMembers.get(poolId) ?? [];
      const hasHeavyMode = members.some((m) => m.mode !== 'road');
      const factor = hasHeavyMode ? 0.45 : 0.35;
      for (const town of towns) {
        const paxAdd = Math.max(4, Math.round(town.monthlyPassengerOutput * factor));
        const mailAdd = Math.max(2, Math.round(town.monthlyMailOutput * factor));
        this.enqueuePoolLot(poolId, {
          cargo: 'passengers',
          amount: paxAdd,
          originPoolId: poolId,
          originX: anchor.x,
          originY: anchor.y,
          loadedDay: originDay,
          boardedPoolId: poolId,
          boardedX: anchor.x,
          boardedY: anchor.y,
          feederPaid: 0
        });
        this.enqueuePoolLot(poolId, {
          cargo: 'mail',
          amount: mailAdd,
          originPoolId: poolId,
          originX: anchor.x,
          originY: anchor.y,
          loadedDay: originDay,
          boardedPoolId: poolId,
          boardedX: anchor.x,
          boardedY: anchor.y,
          feederPaid: 0
        });
      }
    }
  }

  private resolveFacility(
    stopRefId: number,
    stationGrid: StationGrid,
    roadStopGrid?: RoadStopGrid
  ): ClusteredFacility | null {
    const cached = this.refToFacility.get(stopRefId);
    if (cached) return cached;

    this.rebuildClusters(stationGrid, roadStopGrid);
    return this.refToFacility.get(stopRefId) ?? null;
  }

  /**
   * Universal mode-agnostic unloader for trains, road vehicles, ships, and aircraft.
   * - If `action === 'transfer'`: stages cargo into this hub's waiting pool for onward
   *   carriers while preserving original provenance, and credits a feeder leg share.
   * - Otherwise: delivers cargo if locally accepted by an industry or town, paying
   *   true origin-to-destination revenue minus any feeder credits already paid.
   */
  public unloadCarrierSlotsAtTerminal(
    slots: CargoCarrierSlot[],
    stopRefId: number,
    action: OrderAction,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid | undefined,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    currentDay: number
  ): CargoDeliveryResult {
    const desc = this.resolveFacility(stopRefId, stationGrid, roadStopGrid);
    if (!desc) return { revenue: 0, deliveredUnits: 0, transferredUnits: 0 };

    const pool = this.getPool(desc.poolId);
    const r = ECONOMY.stationCargo.catchmentRadius;
    const isTransferOrder = action === 'transfer';

    let revenue = 0;
    let deliveredUnits = 0;
    let transferredUnits = 0;

    for (const slot of slots) {
      if (slot.cargoAmount <= 0 || slot.lots.length === 0) continue;
      if (!terminalSupportsCargo(desc.cargoProfile, slot.cargoType)) continue;

      const remainingLots: CargoLot[] = [];

      for (const lot of slot.lots) {
        if (lot.amount <= 0) continue;

        // Never unload back into the exact hub where this vehicle just boarded it
        if (lot.boardedPoolId === desc.poolId) {
          remainingLots.push(lot);
          continue;
        }

        if (isTransferOrder) {
          // Stage into shared multimodal hub pool for onward pickup (rail/road/ship/air)
          const staged = this.enqueuePoolLot(desc.poolId, {
            ...lot,
            boardedPoolId: desc.poolId,
            boardedX: desc.x,
            boardedY: desc.y
          });

          if (staged > 0) {
            const legDist = Math.max(
              2,
              Math.abs(desc.x - lot.boardedX) + Math.abs(desc.y - lot.boardedY)
            );
            const spec = getCargoEconomy(lot.cargo);
            const legRaw =
              (staged * legDist * spec.baseRate * ECONOMY.payout.feederLegCreditRatio) /
              ECONOMY.payout.distanceDivisor;
            const feederCredit = Math.max(8, Math.round(legRaw));

            // Attach feederPaid onto the staged packet in the pool so final leg deducts it
            const queue = this.getPacketMap(desc.poolId)[lot.cargo];
            const tail = queue?.[queue.length - 1];
            if (tail) {
              tail.feederPaid += feederCredit;
            }

            revenue += feederCredit;
            transferredUnits += staged;
          }

          const leftover = lot.amount - staged;
          if (leftover > 0) {
            remainingLots.push({ ...lot, amount: leftover });
          }
          continue;
        }

        // Standard final delivery check (must not be the cargo's true origin hub)
        if (lot.originPoolId === desc.poolId) {
          remainingLots.push(lot);
          continue;
        }

        const canAccept =
          pool.accepted.includes(lot.cargo) ||
          (lot.cargo === 'passengers' &&
            terminalSupportsCargo(desc.cargoProfile, 'passengers') &&
            this.getMatchingTownsInCatchment(
              desc.x,
              desc.y,
              desc.w,
              desc.h,
              r,
              townSystem
            ).length > 0);

        if (!canAccept) {
          remainingLots.push(lot);
          continue;
        }

        const totalDist = Math.max(
          3,
          Math.abs(desc.x - lot.originX) + Math.abs(desc.y - lot.originY)
        );
        const startDay = lot.loadedDay > 0 ? lot.loadedDay : currentDay;
        const transitDays = Math.max(0, currentDay - startDay);
        const spec = getCargoEconomy(lot.cargo);
        const decayFactor = Math.max(
          0.15,
          1 - spec.decayPerDay * Math.max(0, transitDays - spec.graceDays)
        );

        const fullChainValue = Math.max(
          ECONOMY.payout.minPayout,
          Math.round(
            (lot.amount * totalDist * spec.baseRate * decayFactor) /
              ECONOMY.payout.distanceDivisor
          )
        );

        const finalLegPayout = Math.max(
          ECONOMY.payout.minFinalLegPayout,
          fullChainValue - lot.feederPaid
        );

        revenue += finalLegPayout;
        deliveredUnits += lot.amount;

        if (lot.cargo !== 'passengers' && lot.cargo !== 'mail') {
          this.feedProcessingIndustryForCluster(
            desc.poolId,
            desc,
            lot.cargo,
            lot.amount,
            industrySystem
          );
        }
      }

      slot.lots = remainingLots;
      slot.cargoAmount = remainingLots.reduce((sum, l) => sum + l.amount, 0);
    }

    return { revenue, deliveredUnits, transferredUnits };
  }

  /**
   * Universal mode-agnostic loader for trains, road vehicles, ships, and aircraft.
   * When `action` is `'unload_only'` or `'transfer'`, loading is skipped so feeder
   * vehicles do not re-board the cargo they just dropped off.
   */
  public loadCarrierSlotsAtTerminal(
    slots: CargoCarrierSlot[],
    stopRefId: number,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid | undefined,
    allowLoading: boolean,
    currentDay: number
  ): { loadedUnits: number; isFull: boolean } {
    let totalCapacity = 0;
    let totalLoaded = 0;

    if (!allowLoading) {
      for (const s of slots) {
        totalCapacity += s.capacity;
        totalLoaded += s.cargoAmount;
      }
      return {
        loadedUnits: 0,
        isFull: totalCapacity === 0 || totalLoaded >= totalCapacity
      };
    }

    const desc = this.resolveFacility(stopRefId, stationGrid, roadStopGrid);
    if (!desc) {
      for (const s of slots) {
        totalCapacity += s.capacity;
        totalLoaded += s.cargoAmount;
      }
      return {
        loadedUnits: 0,
        isFull: totalCapacity === 0 || totalLoaded >= totalCapacity
      };
    }

    const packetMap = this.getPacketMap(desc.poolId);
    let loadedUnits = 0;

    for (const slot of slots) {
      totalCapacity += slot.capacity;
      if (!terminalSupportsCargo(desc.cargoProfile, slot.cargoType)) {
        totalLoaded += slot.cargoAmount;
        continue;
      }

      let space = slot.capacity - slot.cargoAmount;
      const queue = packetMap[slot.cargoType];

      while (space > 0 && queue && queue.length > 0) {
        const head = queue[0];
        const take = Math.min(space, head.amount);
        const ratio = take / head.amount;
        const shareFeederPaid = Math.round(head.feederPaid * ratio);

        const boardedLot: CargoLot = {
          cargo: slot.cargoType,
          amount: take,
          originPoolId: head.originPoolId,
          originX: head.originX,
          originY: head.originY,
          loadedDay: head.loadedDay > 0 ? head.loadedDay : currentDay,
          boardedPoolId: desc.poolId,
          boardedX: desc.x,
          boardedY: desc.y,
          feederPaid: shareFeederPaid
        };

        head.amount -= take;
        head.feederPaid = Math.max(0, head.feederPaid - shareFeederPaid);
        if (head.amount <= 0) {
          queue.shift();
        }

        const prevTail = slot.lots[slot.lots.length - 1];
        if (
          prevTail &&
          prevTail.originPoolId === boardedLot.originPoolId &&
          prevTail.boardedPoolId === boardedLot.boardedPoolId &&
          prevTail.loadedDay === boardedLot.loadedDay &&
          prevTail.feederPaid === 0 &&
          boardedLot.feederPaid === 0
        ) {
          prevTail.amount += take;
        } else {
          slot.lots.push(boardedLot);
        }

        slot.cargoAmount += take;
        space -= take;
        loadedUnits += take;
      }

      totalLoaded += slot.cargoAmount;
    }

    if (loadedUnits > 0) {
      this.syncPoolTotalsFromPackets(desc.poolId);
    }

    const isFull = totalCapacity === 0 || totalLoaded >= totalCapacity;
    return { loadedUnits, isFull };
  }

  public unloadTrainAtStation(
    train: Train,
    station: Station,
    action: OrderAction,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid | undefined,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    currentDay: number
  ): CargoDeliveryResult {
    return this.unloadCarrierSlotsAtTerminal(
      train.wagons,
      station.id,
      action,
      stationGrid,
      roadStopGrid,
      industrySystem,
      townSystem,
      currentDay
    );
  }

  public loadTrainAtStation(
    train: Train,
    station: Station,
    allowLoading: boolean,
    currentDay: number,
    stationGrid: StationGrid,
    roadStopGrid?: RoadStopGrid
  ): { loadedUnits: number; isFull: boolean } {
    return this.loadCarrierSlotsAtTerminal(
      train.wagons,
      station.id,
      stationGrid,
      roadStopGrid,
      allowLoading,
      currentDay
    );
  }

  public unloadRoadVehicleAtStop(
    vehicle: RoadVehicle,
    stopRefId: number,
    action: OrderAction,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    currentDay: number
  ): CargoDeliveryResult {
    return this.unloadCarrierSlotsAtTerminal(
      [vehicle],
      stopRefId,
      action,
      stationGrid,
      roadStopGrid,
      industrySystem,
      townSystem,
      currentDay
    );
  }

  public loadRoadVehicleAtStop(
    vehicle: RoadVehicle,
    stopRefId: number,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid,
    allowLoading: boolean,
    currentDay: number
  ): { loadedUnits: number; isFull: boolean } {
    return this.loadCarrierSlotsAtTerminal(
      [vehicle],
      stopRefId,
      stationGrid,
      roadStopGrid,
      allowLoading,
      currentDay
    );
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
