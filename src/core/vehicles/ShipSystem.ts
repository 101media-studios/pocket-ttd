import type { CargoId } from '../../data/cargos';
import {
  ECONOMY,
  getCargoWeightPerUnit,
  getVehicleRunningCost
} from '../../data/economy';
import { getIndustryDef } from '../../data/industries';
import { getShipSpec, type ShipCategory } from '../../data/vehicles';
import type { IndustryInstance, IndustrySystem } from '../economy/IndustrySystem';
import type {
  CargoCarrierSlot,
  StationCargoSystem
} from '../economy/StationCargoSystem';
import {
  isMarineSiteRef,
  isWaterBuoyRef,
  isWaterDockRef,
  MARINE_SITE_REF_OFFSET,
  WATER_BUOY_REF_OFFSET,
  WATER_DOCK_REF_OFFSET
} from '../economy/TerminalRegistry';
import type { TownSystem } from '../economy/TownSystem';
import type { DepotDir, StationGrid } from '../rail/StationGrid';
import type { RoadStopGrid } from '../road/RoadStopGrid';
import { findWaterRoute, type WaterWaypoint } from '../water/ShipPathfinder';
import type { ShipDepot, WaterStructureGrid } from '../water/WaterStructureGrid';
import type { TerrainGrid } from '../world/TerrainGrid';
import { nextOrderAction, type CargoLot, type OrderAction } from './Orders';

export interface ShipOrder {
  uid: number;
  /** Dock ref, Buoy ref, or Offshore Marine Site ref (MARINE_SITE_REF_OFFSET + ind.id) */
  stopRefId: number;
  action: OrderAction;
}

export interface Ship {
  id: number;
  name: string;
  specId: string;
  category: ShipCategory;
  homeDepotId: number;
  inDepot: boolean;
  returnToDepot: boolean;
  stopped: boolean;
  x: number;
  z: number;
  heading: number;
  speed: number;
  maxSpeed: number;
  hullWeightTons: number;
  powerHp: number;
  totalWeightTons: number;
  overloaded: boolean;
  holds: CargoCarrierSlot[];
  orders: ShipOrder[];
  currentOrderIndex: number;
  path: WaterWaypoint[];
  pathIndex: number;
  loadingTimer: number;
  fullLoadWaitTimer: number;
  lostNotice: boolean;
  incomeThisYear: number;
  incomeLastYear: number;
  runningCostThisYear: number;
  runningCostLastYear: number;
  pendingMonthlyCost: number;
  totalCargoDelivered: number;
}

function dirToDelta(dir: DepotDir): [number, number, number] {
  switch (dir) {
    case 'N':
      return [0, -1, Math.PI];
    case 'E':
      return [1, 0, Math.PI * 0.5];
    case 'S':
      return [0, 1, 0];
    case 'W':
      return [-1, 0, -Math.PI * 0.5];
  }
}

export function getShipCargoTotal(ship: Ship): number {
  let sum = 0;
  for (const h of ship.holds) sum += h.cargoAmount;
  return sum;
}

export function getShipTotalCapacity(ship: Ship): number {
  let sum = 0;
  for (const h of ship.holds) sum += h.capacity;
  return sum;
}

function loadFromMarineIndustry(
  ship: Ship,
  ind: IndustryInstance,
  currentDay: number
): { loadedUnits: number; isFull: boolean } {
  const def = getIndustryDef(ind.defId);
  if (!def || ind.closed) {
    return { loadedUnits: 0, isFull: true };
  }

  const siteRef = MARINE_SITE_REF_OFFSET + ind.id;
  let loadedUnits = 0;
  let matchingCap = 0;
  let matchingLoaded = 0;

  for (const slot of ship.holds) {
    if (!def.produces.includes(slot.cargoType)) continue;
    matchingCap += slot.capacity;

    const available = ind.storedOutput[slot.cargoType] ?? 0;
    const space = Math.max(0, slot.capacity - slot.cargoAmount);
    const take = Math.min(space, available);

    if (take > 0) {
      ind.storedOutput[slot.cargoType] = available - take;
      const lot: CargoLot = {
        cargo: slot.cargoType,
        amount: take,
        originPoolId: siteRef,
        originX: ind.tx,
        originY: ind.ty,
        loadedDay: currentDay,
        boardedPoolId: siteRef,
        boardedX: ind.tx,
        boardedY: ind.ty,
        feederPaid: 0
      };

      const tail = slot.lots[slot.lots.length - 1];
      if (tail && tail.originPoolId === siteRef && tail.loadedDay === currentDay) {
        tail.amount += take;
      } else {
        slot.lots.push(lot);
      }

      slot.cargoAmount += take;
      loadedUnits += take;
    }

    matchingLoaded += slot.cargoAmount;
  }

  return {
    loadedUnits,
    isFull: matchingCap === 0 || matchingLoaded >= matchingCap
  };
}

export class ShipSystem {
  private readonly ships = new Map<number, Ship>();
  private nextId = 1;
  private nextOrderUid = 1;

  public getAllShips(): Ship[] {
    return Array.from(this.ships.values());
  }

  public getShipById(id: number): Ship | undefined {
    return this.ships.get(id);
  }

  public getShipsInDepot(depotId: number): Ship[] {
    const res: Ship[] = [];
    for (const s of this.ships.values()) {
      if (s.inDepot && s.homeDepotId === depotId) res.push(s);
    }
    return res;
  }

  public getActiveShipsForDepot(depotId: number): Ship[] {
    const res: Ship[] = [];
    for (const s of this.ships.values()) {
      if (!s.inDepot && s.homeDepotId === depotId) res.push(s);
    }
    return res;
  }

  public buyShipInDepot(depot: ShipDepot, specId: string): Ship | null {
    const spec = getShipSpec(specId);
    if (!spec) return null;

    const id = this.nextId++;
    const [, , heading] = dirToDelta(depot.dir);

    const holds: CargoCarrierSlot[] =
      spec.holdCargos.length === 2 && spec.shipCategory === 'ferry'
        ? [
            {
              cargoType: 'passengers',
              capacity: Math.round(spec.capacity * 0.78),
              cargoAmount: 0,
              lots: []
            },
            {
              cargoType: 'mail',
              capacity: Math.max(8, spec.capacity - Math.round(spec.capacity * 0.78)),
              cargoAmount: 0,
              lots: []
            }
          ]
        : spec.holdCargos.map((cargo: CargoId, idx: number) => ({
            cargoType: cargo,
            capacity:
              spec.holdCargos.length === 1
                ? spec.capacity
                : idx === 0
                  ? Math.ceil(spec.capacity * 0.5)
                  : Math.floor(spec.capacity * 0.5),
            cargoAmount: 0,
            lots: []
          }));

    const ship: Ship = {
      id,
      name: `Ship #${id}`,
      specId: spec.id,
      category: spec.shipCategory,
      homeDepotId: depot.id,
      inDepot: true,
      returnToDepot: false,
      stopped: false,
      x: depot.tx + 0.5,
      z: depot.ty + 0.5,
      heading,
      speed: 0,
      maxSpeed: spec.maxSpeed,
      hullWeightTons: spec.weightTons,
      powerHp: spec.powerHp,
      totalWeightTons: spec.weightTons,
      overloaded: false,
      holds,
      orders: [],
      currentOrderIndex: 0,
      path: [],
      pathIndex: 0,
      loadingTimer: 0,
      fullLoadWaitTimer: 0,
      lostNotice: false,
      incomeThisYear: 0,
      incomeLastYear: 0,
      runningCostThisYear: 0,
      runningCostLastYear: 0,
      pendingMonthlyCost: 0,
      totalCargoDelivered: 0
    };

    this.ships.set(id, ship);
    return ship;
  }

  public sellShipInDepot(shipId: number): Ship | null {
    const ship = this.ships.get(shipId);
    if (!ship || !ship.inDepot) return null;
    this.ships.delete(shipId);
    return ship;
  }

  public launchFromDepot(
    shipId: number,
    depot: ShipDepot,
    terrain: TerrainGrid
  ): boolean {
    const ship = this.ships.get(shipId);
    if (!ship || !ship.inDepot) return false;

    const [dx, dy, heading] = dirToDelta(depot.dir);
    const ex = depot.tx + dx;
    const ey = depot.ty + dy;
    if (!terrain.isValidTile(ex, ey) || !terrain.isWaterTile(ex, ey)) {
      return false;
    }

    ship.inDepot = false;
    ship.returnToDepot = false;
    ship.stopped = false;
    ship.homeDepotId = depot.id;
    ship.x = ex + 0.5;
    ship.z = ey + 0.5;
    ship.heading = heading;
    ship.speed = 0;
    ship.path = [];
    ship.pathIndex = 0;
    ship.loadingTimer = 0;
    ship.lostNotice = false;
    return true;
  }

  public recallToDepot(shipId: number, depot: ShipDepot): boolean {
    const ship = this.ships.get(shipId);
    if (!ship) return false;
    ship.homeDepotId = depot.id;
    ship.returnToDepot = true;
    ship.stopped = false;
    ship.loadingTimer = 0;
    ship.path = [];
    ship.pathIndex = 0;
    return true;
  }

  public sendToDepot(shipId: number): void {
    const ship = this.ships.get(shipId);
    if (!ship || ship.inDepot) return;
    ship.returnToDepot = !ship.returnToDepot;
    ship.loadingTimer = 0;
    ship.path = [];
    ship.pathIndex = 0;
  }

  public toggleStopped(shipId: number): void {
    const ship = this.ships.get(shipId);
    if (!ship || ship.inDepot) return;
    ship.stopped = !ship.stopped;
    if (ship.stopped) ship.speed = 0;
  }

  public reverseManual(shipId: number): void {
    const ship = this.ships.get(shipId);
    if (!ship || ship.inDepot) return;
    ship.heading = ((ship.heading + Math.PI + Math.PI) % (Math.PI * 2)) - Math.PI;
    ship.path = [];
    ship.pathIndex = 0;
  }

  public addOrder(shipId: number, stopRefId: number): void {
    const ship = this.ships.get(shipId);
    if (!ship) return;
    ship.orders.push({
      uid: this.nextOrderUid++,
      stopRefId,
      action: 'normal'
    });
    ship.path = [];
    ship.pathIndex = 0;
  }

  public cycleOrderAction(shipId: number, orderIndex: number): void {
    const ship = this.ships.get(shipId);
    const ord = ship?.orders[orderIndex];
    if (!ord || isWaterBuoyRef(ord.stopRefId)) return;
    if (isMarineSiteRef(ord.stopRefId)) {
      ord.action = ord.action === 'full_load' ? 'normal' : 'full_load';
      return;
    }
    ord.action = nextOrderAction(ord.action);
  }

  public removeOrder(shipId: number, orderIndex: number): void {
    const ship = this.ships.get(shipId);
    if (!ship || orderIndex < 0 || orderIndex >= ship.orders.length) return;
    ship.orders.splice(orderIndex, 1);
    if (ship.currentOrderIndex >= ship.orders.length) {
      ship.currentOrderIndex = 0;
    }
    ship.path = [];
    ship.pathIndex = 0;
  }

  public skipToNextOrder(shipId: number): void {
    const ship = this.ships.get(shipId);
    if (!ship || ship.orders.length === 0) return;
    ship.currentOrderIndex = (ship.currentOrderIndex + 1) % ship.orders.length;
    ship.loadingTimer = 0;
    ship.path = [];
    ship.pathIndex = 0;
  }

  public onWaterStopRemoved(stopRefId: number): void {
    for (const ship of this.ships.values()) {
      const before = ship.orders.length;
      ship.orders = ship.orders.filter((o) => o.stopRefId !== stopRefId);
      if (ship.orders.length !== before) {
        if (ship.currentOrderIndex >= ship.orders.length) {
          ship.currentOrderIndex = 0;
        }
        ship.path = [];
        ship.pathIndex = 0;
      }
    }
  }

  public findShipNearWorldPoint(wx: number, wz: number, radius = 0.85): Ship | null {
    const rSq = radius * radius;
    let best: Ship | null = null;
    let bestDist = rSq;
    for (const ship of this.ships.values()) {
      if (ship.inDepot) continue;
      const dx = ship.x - wx;
      const dz = ship.z - wz;
      const d = dx * dx + dz * dz;
      if (d <= bestDist) {
        bestDist = d;
        best = ship;
      }
    }
    return best;
  }

  public consumeMonthlyRunningCosts(): number {
    let total = 0;
    for (const ship of this.ships.values()) {
      const rounded = Math.round(ship.pendingMonthlyCost);
      if (rounded > 0) {
        total += rounded;
        ship.runningCostThisYear += rounded;
        ship.pendingMonthlyCost = Math.max(0, ship.pendingMonthlyCost - rounded);
      }
    }
    return total;
  }

  public onNewYear(): void {
    for (const ship of this.ships.values()) {
      ship.incomeLastYear = ship.incomeThisYear;
      ship.incomeThisYear = 0;
      ship.runningCostLastYear = ship.runningCostThisYear;
      ship.runningCostThisYear = 0;
    }
  }

  public clear(): void {
    this.ships.clear();
    this.nextId = 1;
    this.nextOrderUid = 1;
  }

  private recomputeWeightAndSpeedCap(ship: Ship): {
    effectiveMaxSpeed: number;
    costMultiplier: number;
  } {
    let cargoTons = 0;
    for (const h of ship.holds) {
      cargoTons += h.cargoAmount * getCargoWeightPerUnit(h.cargoType);
    }
    ship.totalWeightTons = Math.round(ship.hullWeightTons + cargoTons);

    const op = ECONOMY.shipOperation;
    const hpPerTon = ship.powerHp / Math.max(1, ship.totalWeightTons);
    const ratio = hpPerTon / op.powerPerTonIdeal;

    if (ratio >= 1) {
      ship.overloaded = false;
      return {
        effectiveMaxSpeed: ship.maxSpeed,
        costMultiplier: op.costMultiplierCruising
      };
    }

    ship.overloaded = ratio < 0.88;
    const speedFactor = Math.max(op.minOverloadSpeedRatio, ratio);
    const overloadSeverity = Math.min(1, (1 - ratio) / (1 - op.minOverloadSpeedRatio));
    const costMult =
      op.costMultiplierCruising +
      overloadSeverity * (op.costMultiplierOverloaded - op.costMultiplierCruising);

    return {
      effectiveMaxSpeed: ship.maxSpeed * speedFactor,
      costMultiplier: costMult
    };
  }

  public tick(
    simDt: number,
    terrain: TerrainGrid,
    waterGrid: WaterStructureGrid,
    stationGrid: StationGrid,
    roadStopGrid: RoadStopGrid,
    stationCargo: StationCargoSystem,
    industrySystem: IndustrySystem,
    townSystem: TownSystem,
    currentDay: number,
    onDeliveryRevenue: (revenue: number) => void
  ): void {
    if (simDt <= 0) return;

    const monthSec = ECONOMY.secondsPerMonthAt1x;
    const op = ECONOMY.shipOperation;

    for (const ship of this.ships.values()) {
      const { effectiveMaxSpeed, costMultiplier } = this.recomputeWeightAndSpeedCap(ship);

      if (ship.inDepot) {
        ship.speed = 0;
        continue;
      }

      const annualCost = getVehicleRunningCost(ship.specId);
      const secRate = annualCost / (12 * monthSec);

      if (ship.stopped) {
        ship.speed = 0;
        ship.pendingMonthlyCost += secRate * op.costMultiplierIdle * simDt;
        continue;
      }

      // 1. Loading / harvesting dwell at dock or offshore marine site
      if (ship.loadingTimer > 0) {
        ship.speed = 0;
        ship.pendingMonthlyCost += secRate * op.costMultiplierIdle * simDt;
        ship.loadingTimer -= simDt;

        const ord = ship.orders[ship.currentOrderIndex];
        if (ord && ord.action === 'full_load') {
          if (isWaterDockRef(ord.stopRefId)) {
            ship.fullLoadWaitTimer += simDt;
            const loadRes = stationCargo.loadCarrierSlotsAtTerminal(
              ship.holds,
              ord.stopRefId,
              stationGrid,
              roadStopGrid,
              true,
              currentDay
            );
            if (
              !loadRes.isFull &&
              ship.fullLoadWaitTimer < ECONOMY.stationCargo.fullLoadMaxWaitSeconds
            ) {
              ship.loadingTimer = Math.max(ship.loadingTimer, 0.45);
              continue;
            }
          } else if (isMarineSiteRef(ord.stopRefId)) {
            const ind = industrySystem.getIndustryById(
              ord.stopRefId - MARINE_SITE_REF_OFFSET
            );
            if (ind && !ind.closed) {
              ship.fullLoadWaitTimer += simDt;
              const loadRes = loadFromMarineIndustry(ship, ind, currentDay);
              if (
                !loadRes.isFull &&
                ship.fullLoadWaitTimer < ECONOMY.stationCargo.fullLoadMaxWaitSeconds
              ) {
                ship.loadingTimer = Math.max(ship.loadingTimer, 0.45);
                continue;
              }
            }
          }
        }

        if (ship.loadingTimer <= 0) {
          ship.loadingTimer = 0;
          ship.fullLoadWaitTimer = 0;
          if (ship.orders.length > 0) {
            ship.currentOrderIndex = (ship.currentOrderIndex + 1) % ship.orders.length;
          }
          ship.path = [];
          ship.pathIndex = 0;
        }
        continue;
      }

      // 2. Resolve target tile (shipyard, dock, buoy, or offshore marine site)
      let goalX = -1;
      let goalY = -1;
      let activeOrder: ShipOrder | null = null;

      if (ship.returnToDepot) {
        const dep = waterGrid.getShipDepotById(ship.homeDepotId);
        if (dep) {
          goalX = dep.tx;
          goalY = dep.ty;
        } else {
          ship.returnToDepot = false;
        }
      } else if (ship.orders.length > 0) {
        if (ship.currentOrderIndex >= ship.orders.length) {
          ship.currentOrderIndex = 0;
        }
        activeOrder = ship.orders[ship.currentOrderIndex];
        if (isWaterDockRef(activeOrder.stopRefId)) {
          const dock = waterGrid.getDockById(
            activeOrder.stopRefId - WATER_DOCK_REF_OFFSET
          );
          if (dock) {
            goalX = dock.waterX;
            goalY = dock.waterY;
          }
        } else if (isWaterBuoyRef(activeOrder.stopRefId)) {
          const buoy = waterGrid.getBuoyById(
            activeOrder.stopRefId - WATER_BUOY_REF_OFFSET
          );
          if (buoy) {
            goalX = buoy.tx;
            goalY = buoy.ty;
          }
        } else if (isMarineSiteRef(activeOrder.stopRefId)) {
          const ind = industrySystem.getIndustryById(
            activeOrder.stopRefId - MARINE_SITE_REF_OFFSET
          );
          if (ind && !ind.closed) {
            goalX = ind.tx;
            goalY = ind.ty;
          } else {
            // Skip closed/exhausted whale pod or rig automatically
            this.onWaterStopRemoved(activeOrder.stopRefId);
            continue;
          }
        }
      }

      if (goalX < 0 || goalY < 0) {
        ship.speed = 0;
        ship.pendingMonthlyCost += secRate * op.costMultiplierIdle * simDt;
        continue;
      }

      // 3. Compute A* water route when needed
      if (ship.path.length === 0 || ship.pathIndex >= ship.path.length) {
        const curTx = Math.max(0, Math.min(terrain.width - 1, Math.floor(ship.x)));
        const curTy = Math.max(0, Math.min(terrain.height - 1, Math.floor(ship.z)));
        const route = findWaterRoute(curTx, curTy, goalX, goalY, terrain, waterGrid);
        if (!route || route.length === 0) {
          ship.speed = 0;
          ship.lostNotice = true;
          ship.pendingMonthlyCost += secRate * op.costMultiplierIdle * simDt;
          continue;
        }
        ship.lostNotice = false;
        ship.path = route;
        ship.pathIndex = route.length > 1 ? 1 : 0;
      }

      // 4. Advance along water waypoints smoothly
      ship.speed = Math.min(effectiveMaxSpeed, ship.speed + op.accelRate * simDt);
      ship.pendingMonthlyCost += secRate * costMultiplier * simDt;

      let remDist = ship.speed * simDt;
      while (remDist > 0 && ship.pathIndex < ship.path.length) {
        const wp = ship.path[ship.pathIndex];
        const targetX = wp.tx + 0.5;
        const targetZ = wp.ty + 0.5;
        const dx = targetX - ship.x;
        const dz = targetZ - ship.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.001) {
          const desiredHeading = Math.atan2(dx, dz);
          let diff = desiredHeading - ship.heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          ship.heading += diff * Math.min(1, simDt * 7.5);
        }

        if (dist <= remDist) {
          ship.x = targetX;
          ship.z = targetZ;
          remDist -= dist;
          ship.pathIndex++;
        } else {
          ship.x += (dx / dist) * remDist;
          ship.z += (dz / dist) * remDist;
          remDist = 0;
        }
      }

      // 5. Arrival handling
      if (ship.pathIndex >= ship.path.length) {
        ship.path = [];
        ship.pathIndex = 0;

        if (ship.returnToDepot) {
          ship.inDepot = true;
          ship.returnToDepot = false;
          ship.speed = 0;
          continue;
        }

        if (activeOrder) {
          if (isWaterBuoyRef(activeOrder.stopRefId)) {
            ship.currentOrderIndex = (ship.currentOrderIndex + 1) % ship.orders.length;
          } else if (isMarineSiteRef(activeOrder.stopRefId)) {
            const ind = industrySystem.getIndustryById(
              activeOrder.stopRefId - MARINE_SITE_REF_OFFSET
            );
            if (ind && !ind.closed) {
              loadFromMarineIndustry(ship, ind, currentDay);
            }
            ship.loadingTimer = 1.35;
            ship.fullLoadWaitTimer = 0;
            ship.speed = 0;
          } else if (isWaterDockRef(activeOrder.stopRefId)) {
            const unloadRes = stationCargo.unloadCarrierSlotsAtTerminal(
              ship.holds,
              activeOrder.stopRefId,
              activeOrder.action,
              stationGrid,
              roadStopGrid,
              industrySystem,
              townSystem,
              currentDay
            );
            if (unloadRes.revenue > 0) {
              ship.incomeThisYear += unloadRes.revenue;
              ship.totalCargoDelivered +=
                unloadRes.deliveredUnits + unloadRes.transferredUnits;
              onDeliveryRevenue(unloadRes.revenue);
            }

            const allowLoad =
              activeOrder.action !== 'unload_only' && activeOrder.action !== 'transfer';
            stationCargo.loadCarrierSlotsAtTerminal(
              ship.holds,
              activeOrder.stopRefId,
              stationGrid,
              roadStopGrid,
              allowLoad,
              currentDay
            );

            ship.loadingTimer = 1.2;
            ship.fullLoadWaitTimer = 0;
            ship.speed = 0;
          }
        }
      }
    }
  }
}
