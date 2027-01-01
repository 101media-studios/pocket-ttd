import type { CargoId } from '../../data/cargos';
import { ECONOMY } from '../../data/economy';
import { getIndustryDef } from '../../data/industries';
import type { IndustryInstance, IndustrySystem } from '../economy/IndustrySystem';
import type { Town, TownSystem } from '../economy/TownSystem';
import type { RoadGrid } from '../road/RoadGrid';
import type { PowerGrid, PowerNetworkSummary, Substation } from './PowerGrid';

export interface PowerMonthlyTickResult {
  totalRevenue: number;
  monthlyUpkeep: number;
  poweredTownCount: number;
  poweredIndustryCount: number;
  totalGeneratedMw: number;
}

function rectsWithinRadius(
  sx: number,
  sy: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  radius: number
): boolean {
  const dx = Math.max(0, rx - sx, sx - (rx + rw - 1));
  const dy = Math.max(0, ry - sy, sy - (ry + rh - 1));
  return Math.max(dx, dy) <= radius;
}

function findGeneratorIndustriesNear(
  sub: Substation,
  industrySystem: IndustrySystem,
  radius: number
): IndustryInstance[] {
  const found: IndustryInstance[] = [];
  for (const ind of industrySystem.getAllIndustries()) {
    if (ind.closed) continue;
    const spec = ECONOMY.power.generators[ind.defId];
    if (!spec) continue;
    if (rectsWithinRadius(sub.tx, sub.ty, ind.tx, ind.ty, ind.width, ind.height, radius)) {
      found.push(ind);
    }
  }
  return found;
}

function findConsumerIndustriesNear(
  sub: Substation,
  industrySystem: IndustrySystem,
  radius: number
): IndustryInstance[] {
  const found: IndustryInstance[] = [];
  for (const ind of industrySystem.getAllIndustries()) {
    if (ind.closed) continue;
    if (ECONOMY.power.generators[ind.defId]) continue;
    const def = getIndustryDef(ind.defId);
    if (!def || def.category !== 'processing') continue;
    if (rectsWithinRadius(sub.tx, sub.ty, ind.tx, ind.ty, ind.width, ind.height, radius)) {
      found.push(ind);
    }
  }
  return found;
}

function findConnectedTownsNear(
  sub: Substation,
  townSystem: TownSystem,
  roadGrid: RoadGrid,
  radius: number
): Town[] {
  const townIds = new Set<number>();

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = sub.tx + dx;
      const ty = sub.ty + dy;
      const house = townSystem.getHouseAt(tx, ty);
      if (house) townIds.add(house.townId);
      const st = townSystem.getPlayerStructureAt(tx, ty);
      if (st) townIds.add(st.townId);
    }
  }

  // Also check if substation sits next to a town's street network (BFS up to 14 road tiles)
  if (townIds.size === 0) {
    const visited = new Set<number>();
    const queue: Array<{ x: number; y: number; dist: number }> = [];
    for (const [ox, oy] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0]
    ]) {
      const nx = sub.tx + ox;
      const ny = sub.ty + oy;
      if (roadGrid.hasRoad(nx, ny)) {
        visited.add(ny * roadGrid.width + nx);
        queue.push({ x: nx, y: ny, dist: 1 });
      }
    }

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      for (const [ox, oy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0]
      ]) {
        const hx = cur.x + ox;
        const hy = cur.y + oy;
        const house = townSystem.getHouseAt(hx, hy);
        if (house) townIds.add(house.townId);

        if (cur.dist < 14 && roadGrid.hasRoad(hx, hy)) {
          const key = hy * roadGrid.width + hx;
          if (!visited.has(key)) {
            visited.add(key);
            queue.push({ x: hx, y: hy, dist: cur.dist + 1 });
          }
        }
      }
    }
  }

  const res: Town[] = [];
  for (const id of townIds) {
    const town = townSystem.getTownById(id);
    if (town) res.push(town);
  }
  return res;
}

/**
 * Evaluates monthly power generation (strictly from delivered fuel in storedInput!),
 * distributes MW across connected substations, and computes monthly sales revenue + upkeep.
 */
export function stepPowerMonthly(
  powerGrid: PowerGrid,
  industrySystem: IndustrySystem,
  townSystem: TownSystem,
  roadGrid: RoadGrid,
  consumeFuel = true
): PowerMonthlyTickResult {
  const pCfg = ECONOMY.power;
  powerGrid.recomputeNetworks();

  const substations = powerGrid.getAllSubstations();
  const byNet = new Map<number, Substation[]>();
  for (const sub of substations) {
    sub.suppliedMw = 0;
    sub.demandMw = 0;
    if (sub.networkId <= 0) continue;
    const list = byNet.get(sub.networkId) ?? [];
    list.push(sub);
    byNet.set(sub.networkId, list);
  }

  const summaries = new Map<number, PowerNetworkSummary>();
  const poweredTowns = new Set<number>();
  const poweredIndustries = new Set<number>();

  let totalRevenue = 0;
  let totalGeneratedMw = 0;

  for (const [netId, netSubs] of byNet.entries()) {
    const generators = new Map<number, IndustryInstance>();
    const consumerInds = new Map<number, IndustryInstance>();
    const towns = new Map<number, Town>();

    for (const sub of netSubs) {
      for (const gen of findGeneratorIndustriesNear(
        sub,
        industrySystem,
        pCfg.substationCatchmentRadius
      )) {
        generators.set(gen.id, gen);
      }
      for (const ind of findConsumerIndustriesNear(
        sub,
        industrySystem,
        pCfg.substationCatchmentRadius
      )) {
        consumerInds.set(ind.id, ind);
      }
      for (const town of findConnectedTownsNear(
        sub,
        townSystem,
        roadGrid,
        pCfg.substationCatchmentRadius
      )) {
        towns.set(town.id, town);
      }
    }

    // 1. Compute network MW demand from connected towns & factories
    let townDemandMw = 0;
    for (const town of towns.values()) {
      townDemandMw += Math.max(
        4,
        Math.round(town.population * pCfg.townMegawattsPerPop)
      );
    }
    const industryDemandMw = consumerInds.size * pCfg.factoryDemandMw;
    const totalDemandMw = townDemandMw + industryDemandMw;

    // 2. Compute available MW strictly from delivered fuel stockpiles (0 fuel = 0 MW!)
    let availableMw = 0;
    const genAvail = new Map<number, { ind: IndustryInstance; cargo: CargoId; maxMw: number; mwPerUnit: number }>();

    for (const gen of generators.values()) {
      const spec = pCfg.generators[gen.defId];
      if (!spec) continue;
      const fuelCargo = spec.fuelCargo;
      const stock = gen.storedInput[fuelCargo] ?? 0;
      if (stock <= 0) continue;

      const possibleMw = Math.min(spec.maxOutputMw, stock * spec.mwPerFuelUnit);
      if (possibleMw > 0) {
        availableMw += possibleMw;
        genAvail.set(gen.id, {
          ind: gen,
          cargo: fuelCargo,
          maxMw: possibleMw,
          mwPerUnit: spec.mwPerFuelUnit
        });
      }
    }

    const generatedMw = Math.min(availableMw, totalDemandMw);
    totalGeneratedMw += generatedMw;

    // 3. Burn fuel proportional to actual MW delivered (plus a tiny idle boiler burn if stocked & wired)
    if (consumeFuel && availableMw > 0 && generatedMw > 0) {
      let remainingToBurnMw = generatedMw;
      for (const g of genAvail.values()) {
        if (remainingToBurnMw <= 0) break;
        const shareMw = Math.min(g.maxMw, remainingToBurnMw);
        const unitsUsed = Math.max(1, Math.ceil(shareMw / g.mwPerUnit));
        const current = g.ind.storedInput[g.cargo] ?? 0;
        g.ind.storedInput[g.cargo] = Math.max(0, current - unitsUsed);
        // Keep power plant marked active so IndustryLifecycle doesn't close an operating plant
        g.ind.receivedInputThisMonth = true;
        g.ind.idleMonths = 0;
        g.ind.closureWarned = false;
        remainingToBurnMw -= shareMw;
      }
    }

    const satisfaction =
      totalDemandMw > 0 ? Math.min(1, generatedMw / totalDemandMw) : 0;

    // 4. Credit revenue & mark powered towns/factories when satisfaction >= 35%
    const netRevenue = Math.round(generatedMw * pCfg.revenuePerMegawattMonth);
    totalRevenue += netRevenue;

    if (generatedMw > 0 && satisfaction >= 0.35) {
      for (const town of towns.values()) {
        poweredTowns.add(town.id);
      }
      for (const ind of consumerInds.values()) {
        poweredIndustries.add(ind.id);
      }
    }

    for (const sub of netSubs) {
      sub.suppliedMw = generatedMw;
      sub.demandMw = totalDemandMw;
    }

    summaries.set(netId, {
      networkId: netId,
      generatedMw,
      capacityMw: availableMw,
      demandMw: totalDemandMw,
      satisfaction,
      monthlyRevenue: netRevenue
    });
  }

  powerGrid.setSimulationResults(summaries, poweredTowns, poweredIndustries);

  // Sync town.powered flags for UI badges
  for (const town of townSystem.getAllTowns()) {
    town.powered = poweredTowns.has(town.id);
  }
  for (const ind of industrySystem.getAllIndustries()) {
    ind.powered = poweredIndustries.has(ind.id);
  }

  const annualUpkeep =
    substations.length * pCfg.substationUpkeepPerYear +
    powerGrid.getLineTileCount() * pCfg.lineTileUpkeepPerYear;
  const monthlyUpkeep = Math.round(annualUpkeep / 12);

  return {
    totalRevenue,
    monthlyUpkeep,
    poweredTownCount: poweredTowns.size,
    poweredIndustryCount: poweredIndustries.size,
    totalGeneratedMw
  };
}
