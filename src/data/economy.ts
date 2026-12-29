import type { CargoId } from './cargos';

export interface VehiclePriceSpec {
  cost: number;
  runningCostPerYear: number;
}

export interface CargoEconomySpec {
  baseRate: number;
  graceDays: number;
  decayPerDay: number;
}

export const ECONOMY = {
  startingCash: 18400,
  sellRefundRatio: 0.75,

  rail: {
    trackTile: 60,
    bridges: {
      wood: 180,
      steel: 320,
      concrete: 480
    },
    stationTile: 150,
    depot: 350
  },

  terrain: {
    terraformCorner: 80,
    clearTree: 25
  },

  demolish: {
    railTile: 25,
    bridgeTile: 40,
    station: 120,
    depot: 90
  },

  /** All vehicle purchase & annual maintenance costs keyed by VehicleDef.id */
  vehicles: {
    loco_steam_k3: { cost: 1200, runningCostPerYear: 180 },
    loco_steam_heavy: { cost: 1850, runningCostPerYear: 260 },
    wagon_timber_1930: { cost: 240, runningCostPerYear: 15 },
    wagon_coal_1930: { cost: 260, runningCostPerYear: 16 },
    wagon_passenger_1930: { cost: 340, runningCostPerYear: 25 },
    wagon_mail_1930: { cost: 300, runningCostPerYear: 20 },
    wagon_goods_1930: { cost: 280, runningCostPerYear: 18 },
    road_logging_1935: { cost: 520, runningCostPerYear: 75 }
  } satisfies Record<string, VehiclePriceSpec>,

  /** Cargo delivery payout balance parameters */
  cargos: {
    timber: { baseRate: 14, graceDays: 14, decayPerDay: 0.008 },
    coal: { baseRate: 16, graceDays: 16, decayPerDay: 0.007 },
    passengers: { baseRate: 12, graceDays: 6, decayPerDay: 0.022 },
    mail: { baseRate: 15, graceDays: 7, decayPerDay: 0.02 },
    goods: { baseRate: 18, graceDays: 10, decayPerDay: 0.014 }
  } satisfies Record<CargoId, CargoEconomySpec>,

  /** Ready for Phase 5+: player-built town entertainment/civic structures & industry funding */
  townStructures: {
    park: { cost: 600, upkeepPerYear: 40, passengerBoost: 1.1 },
    cinema: { cost: 1400, upkeepPerYear: 110, passengerBoost: 1.25 },
    hotel: { cost: 2400, upkeepPerYear: 190, passengerBoost: 1.4 }
  }
} as const;

const VEHICLE_PRICES = ECONOMY.vehicles as Record<string, VehiclePriceSpec | undefined>;

export function getVehicleCost(vehicleId: string): number {
  return VEHICLE_PRICES[vehicleId]?.cost ?? 0;
}

export function getVehicleRunningCost(vehicleId: string): number {
  return VEHICLE_PRICES[vehicleId]?.runningCostPerYear ?? 0;
}

export function getSellRefund(purchaseCost: number): number {
  return Math.round(purchaseCost * ECONOMY.sellRefundRatio);
}
