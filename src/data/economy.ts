import type { CargoId } from './cargos';
import type { DepositKind } from './deposits';

export interface VehiclePriceSpec {
  cost: number;
  runningCostPerYear: number;
}

export interface PowerGeneratorEconomySpec {
  fuelCargo: CargoId;
  /** Megawatts generated for 1 month per 1 unit of delivered fuel burned */
  mwPerFuelUnit: number;
  maxOutputMw: number;
}

export interface CargoEconomySpec {
  baseRate: number;
  graceDays: number;
  decayPerDay: number;
  /** Weight in metric tons per 1 loaded unit of this cargo */
  weightTonsPerUnit: number;
}

export interface IndustryEconomySpec {
  fundCost: number;
  /** Produced units per month for primary industries */
  baseMonthlyOutput: number;
  /** Output units generated per 1 unit of input cargo for processing industries */
  inputMultiplier: number;
}

export interface TownStructureEconomySpec {
  cost: number;
  upkeepPerYear: number;
  passengerMultiplier: number;
  mailMultiplier: number;
  monthlyGrowthBonus: number;
}

export const ECONOMY = {
  startingCash: 18400,
  startingLoan: 0,
  maxLoan: 30000,
  loanStep: 2000,
  loanInterestRateAnnual: 0.06,
  sellRefundRatio: 0.75,
  /** Real-time seconds per in-game month at 1x speed */
  secondsPerMonthAt1x: 15,

  rail: {
    trackTile: 60,
    signal: 100,
    tunnelTile: 160,
    bridges: {
      wood: 180,
      steel: 320,
      concrete: 480
    },
    stationTile: 150,
    depot: 350
  },

  road: {
    roadTile: 35,
    crossingLight: 120,
    tunnelTile: 130,
    bridges: {
      wood: 120,
      steel: 220,
      concrete: 340
    },
    stationTile: 110,
    depot: 240
  },
  water: {
    dock: 480,
    depot: 520,
    buoy: 45,
    dockUpkeepPerYear: 48,
    depotUpkeepPerYear: 60
  },

  terrain: {
    terraformCorner: 80,
    clearTree: 25
  },

  demolish: {
    railTile: 25,
    signal: 20,
    tunnelTile: 45,
    roadTile: 15,
    crossingLight: 20,
    bridgeTile: 40,
    station: 120,
    depot: 90,
    townHouse: 220,
    playerTownStructure: 140,
    powerLineTile: 12,
    substation: 90,
    dock: 120,
    shipDepot: 110,
    buoy: 15
  },

  /** Power grid infrastructure, fuel-to-MW conversion, sales tariffs & upkeep */
  power: {
    lineTile: 28,
    waterSpanTile: 65,
    substation: 420,
    lineTileUpkeepPerYear: 4,
    substationUpkeepPerYear: 48,
    /** Tile radius around a substation within which it links power plants, towns, or factories */
    substationCatchmentRadius: 3,
    /** Monthly electricity sales income earned per 1 MW delivered to towns/factories */
    revenuePerMegawattMonth: 16,
    /** Town electricity demand per resident (e.g. 250 pop -> ~25 MW) */
    townMegawattsPerPop: 0.1,
    /** Extra monthly population growth bonus when a town is electrified */
    poweredTownGrowthBonus: 4,
    /** Electricity demand of a connected processing factory (e.g. Sawmill) */
    factoryDemandMw: 16,
    /** Output bonus multiplier for electrified processing factories (+25%) */
    poweredFactoryOutputMultiplier: 1.25,
    /** Fuel-burning power plants (0 fuel in storedInput = 0 MW output!) */
    generators: {
      power_plant: {
        fuelCargo: 'coal',
        mwPerFuelUnit: 3,
        maxOutputMw: 140
      }
    } as Record<string, PowerGeneratorEconomySpec | undefined>
  },

  /** Signal routing, waiting & train crash clearing balance */
  signals: {
    occupiedBlockPathPenalty: 8.0,
    waitCostMultiplier: 0.35,
    deadlockWarningSeconds: 18,
    crashClearSeconds: 10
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
    road_logging_1935: { cost: 520, runningCostPerYear: 75 },
    road_bus_1930: { cost: 420, runningCostPerYear: 60 },
    road_timber_1930: { cost: 480, runningCostPerYear: 68 },
    road_coal_1930: { cost: 500, runningCostPerYear: 72 },
    road_goods_1930: { cost: 490, runningCostPerYear: 70 },
    ship_ferry_1930: { cost: 1650, runningCostPerYear: 210 },
    ship_barge_timber_1930: { cost: 1550, runningCostPerYear: 195 },
    ship_barge_coal_1930: { cost: 1600, runningCostPerYear: 200 },
    ship_freighter_goods_1930: { cost: 1720, runningCostPerYear: 215 },
    ship_trawler_coastal_1930: { cost: 1180, runningCostPerYear: 150 },
    ship_whaler_1935: { cost: 2650, runningCostPerYear: 340 },
    ship_trawler_ocean_1938: { cost: 1980, runningCostPerYear: 250 },
    ship_tanker_oil_1950: { cost: 2900, runningCostPerYear: 370 }
  } satisfies Record<string, VehiclePriceSpec>,

  /** Train slope physics, cargo mass, stall thresholds & dynamic running costs */
  trainOperation: {
    flatPowerPerTon: 3.1,
    uphillPowerPerTon: 4.2,
    uphillStallRatio: 0.65,
    minUphillSpeedRatio: 0.18,
    downhillSpeedBonus: 1.18,
    accelRate: 1.35,
    decelRate: 2.6,
    costMultiplierFlat: 1.0,
    cargoFlatCostBonus: 0.2,
    costMultiplierUphill: 1.85,
    cargoUphillCostBonus: 0.65,
    costMultiplierDownhill: 0.45,
    costMultiplierIdle: 0.35,
    costMultiplierStalled: 1.1,
    pathfinderUphillPenalty: 0.65
  },
  /* Ship weight-to-power propulsion curve & overload fuel penalty */
  shipOperation: {
  /* Required horsepower per metric ton (hull + cargo) to cruise at 100% maxSpeed */
  powerPerTonIdeal: 2.4,
  /* Minimum speed ratio when severely overloaded with heavy catch/cargo */
  minOverloadSpeedRatio: 0.34,
  accelRate: 0.9,
  costMultiplierCruising: 1.0,
  costMultiplierIdle: 0.35,
  /* Extra running cost factor at maximum overload */
  costMultiplierOverloaded: 1.65
  },
  /** Cargo delivery payout & weight balance parameters */
  cargos: {
    timber: { baseRate: 14, graceDays: 14, decayPerDay: 0.008, weightTonsPerUnit: 1.3 },
    coal: { baseRate: 16, graceDays: 16, decayPerDay: 0.007, weightTonsPerUnit: 1.45 },
    passengers: { baseRate: 12, graceDays: 6, decayPerDay: 0.022, weightTonsPerUnit: 0.25 },
    mail: { baseRate: 15, graceDays: 7, decayPerDay: 0.02, weightTonsPerUnit: 0.4 },
    goods: { baseRate: 18, graceDays: 10, decayPerDay: 0.014, weightTonsPerUnit: 0.9 },
    fish: { baseRate: 17, graceDays: 8, decayPerDay: 0.018, weightTonsPerUnit: 0.8 },
    tuna: { baseRate: 30, graceDays: 9, decayPerDay: 0.016, weightTonsPerUnit: 2.2 },
    whale: { baseRate: 56, graceDays: 12, decayPerDay: 0.012, weightTonsPerUnit: 5.5 },
    crude_oil: { baseRate: 22, graceDays: 18, decayPerDay: 0.006, weightTonsPerUnit: 1.8 }
  } satisfies Record<CargoId, CargoEconomySpec>,

  /** Modular industry production & funding balance keyed by IndustryDef.id */
  industries: {
    forest: { fundCost: 9000, baseMonthlyOutput: 36, inputMultiplier: 0 },
    sawmill: { fundCost: 11000, baseMonthlyOutput: 0, inputMultiplier: 0.85 },
    coal_mine: { fundCost: 10500, baseMonthlyOutput: 40, inputMultiplier: 0 },
    power_plant: { fundCost: 12500, baseMonthlyOutput: 0, inputMultiplier: 0 },
    coastal_fishery: { fundCost: 6500, baseMonthlyOutput: 30, inputMultiplier: 0 },
    tuna_grounds: { fundCost: 8500, baseMonthlyOutput: 22, inputMultiplier: 0 },
    whale_grounds: { fundCost: 11500, baseMonthlyOutput: 12, inputMultiplier: 0 },
    oil_rig: { fundCost: 16500, baseMonthlyOutput: 44, inputMultiplier: 0 },
    oil_refinery: { fundCost: 14500, baseMonthlyOutput: 0, inputMultiplier: 1.15 }
  } satisfies Record<string, IndustryEconomySpec>,

  /**
   * SINGLE TUNING KNOB BLOCK for mine reserves & idle factory death timers!
   */
  industryLifecycle: {
    /** Master reserve base unit count (multiplied by depositMultipliers[kind]) */
    baseMineReserveUnits: 9600,
    /** Random per-mine variance range around base * multiplier */
    reserveRandomMin: 0.85,
    reserveRandomMax: 1.2,
    /** Per-deposit reserve size multipliers */
    depositMultipliers: {
      coal: 1.25,
      iron_ore: 1.0,
      crude_oil: 0.9,
      offshore_oil: 1.35,
      whale_pod: 0.22,
      silver: 0.45,
      gold: 0.3,
      lithium: 0.5
    } satisfies Record<DepositKind, number>,
    /** Reserve ratio (25%) below which a mine warns & gradually tapers output */
    mineLowReserveRatio: 0.25,
    /** Months at the start of a new map before factories begin counting idle months */
    initialGraceMonths: 36,
    /** Consecutive months without input deliveries before town issues closure warning */
    factoryIdleWarningMonths: 24,
    /** Consecutive months without input deliveries before factory closes permanently */
    factoryIdleCloseMonths: 36,
    /** Closure timer speed when owner town is bankrupt ($0) */
    bankruptClosureMultiplier: 2.0,
    /** Closure timer speed when a wealthy town council cross-subsidizes an idle factory */
    richSubsidyClosureMultiplier: 0.5,
    /** Grace months granted when player builds a station/stop/depot near a factory */
    transportBuildGraceMonths: 18,
    /** Tile radius around a new transport structure that pauses factory closure timers */
    transportGraceRadius: 5,
    /** Player emergency subsidy to keep an idle factory open */
    factorySubsidyCost: 2200,
    factorySubsidyExtendMonths: 24,
    /** Months a closed mine/factory remains visible before clearing its footprint */
    closedRuinMonths: 6
  },

  /** Town wealth accumulation, owner margins, hidden Town Council & autonomous investments */
  townTreasury: {
    startingTreasury: 1800,
    baseMonthlyTax: 65,
    monthlyTaxPerPop: 0.45,
    /** Owner town margin earned per unit of cargo produced by its owned industries */
    ownerMarginPerUnit: 6,
    /** Monthly drain on owner town treasury per idle processing factory */
    idleFactoryMonthlyDrain: 160,
    /** Treasury level above which the Town Council cross-subsidizes idle factories */
    richCouncilThreshold: 4500,
    /** Buffer the Town Council keeps when triaging crises from player donations */
    crisisBufferTarget: 1200,
    /** Treasury cost & rescue duration when Town Council saves an endangered factory */
    councilRescueCost: 1500,
    councilRescueMonths: 12,
    /** Base months a wealthy council tolerates cross-subsidizing a zero-activity factory */
    councilBasePatienceMonths: 24,
    /** Archetype patience multipliers for the hidden Town Council */
    archetypePatienceMultipliers: {
      industrial: 1.35,
      mountain: 1.05,
      woodland: 1.0,
      market: 0.75,
      coastal: 0.75
    } as Record<string, number>,
    /** Share of nearby transport delivery revenue added to local town wealth */
    deliveryTaxShare: 0.12,
    /** Treasury threshold at which a town council autonomously funds a new mine or factory */
    autoInvestThreshold: 12000,
    /** Cooldown months after a town funds an industry before it can fund another */
    investCooldownMonths: 18,
    /** Max Manhattan distance from town center to claim a natural deposit */
    depositSearchRadius: 28,
    /** Player donation button amounts in the Town modal */
    donationSmall: 2500,
    donationLarge: 10000
  },

  /** Town passenger/mail generation & growth balance */
  towns: {
    passengersPerPopMonthly: 0.14,
    mailPerPopMonthly: 0.06,
    baseMonthlyPopGrowth: 4,
    maxTownRadius: 7
  },

  /** Station catchment, waiting cargo & loading balance */
  stationCargo: {
    catchmentRadius: 4,
    maxWaitingPerCargo: 160,
    fullLoadMaxWaitSeconds: 14
  },

  /** Delivery & multimodal feeder transfer revenue scaling */
  payout: {
    distanceDivisor: 4,
    minPayout: 45,
    feederLegCreditRatio: 0.65,
    minFinalLegPayout: 15
  },

  /** Player-built town civic & entertainment buildings keyed by PlayerTownStructureDef.id */
  townStructures: {
    park: {
      cost: 600,
      upkeepPerYear: 40,
      passengerMultiplier: 1.12,
      mailMultiplier: 1.05,
      monthlyGrowthBonus: 2
    },
    cinema: {
      cost: 1400,
      upkeepPerYear: 110,
      passengerMultiplier: 1.28,
      mailMultiplier: 1.1,
      monthlyGrowthBonus: 4
    },
    hotel: {
      cost: 2400,
      upkeepPerYear: 190,
      passengerMultiplier: 1.45,
      mailMultiplier: 1.2,
      monthlyGrowthBonus: 7
    }
  } satisfies Record<string, TownStructureEconomySpec>
} as const;

const VEHICLE_PRICES = ECONOMY.vehicles as Record<string, VehiclePriceSpec | undefined>;
const INDUSTRY_ECON = ECONOMY.industries as Record<string, IndustryEconomySpec | undefined>;
const TOWN_STRUCT_ECON = ECONOMY.townStructures as Record<
  string,
  TownStructureEconomySpec | undefined
>;

export function getVehicleCost(vehicleId: string): number {
  return VEHICLE_PRICES[vehicleId]?.cost ?? 0;
}

export function getVehicleRunningCost(vehicleId: string): number {
  return VEHICLE_PRICES[vehicleId]?.runningCostPerYear ?? 0;
}

export function getCargoEconomy(cargoId: CargoId): CargoEconomySpec {
  return ECONOMY.cargos[cargoId];
}

export function getCargoWeightPerUnit(cargoId: CargoId): number {
  return ECONOMY.cargos[cargoId].weightTonsPerUnit;
}

export function getIndustryEconomy(industryId: string): IndustryEconomySpec {
  return (
    INDUSTRY_ECON[industryId] ?? {
      fundCost: 10000,
      baseMonthlyOutput: 24,
      inputMultiplier: 0
    }
  );
}

export function getDepositReserveMultiplier(kind: DepositKind): number {
  return ECONOMY.industryLifecycle.depositMultipliers[kind] ?? 1.0;
}

export function getTownStructureEconomy(structureId: string): TownStructureEconomySpec {
  return (
    TOWN_STRUCT_ECON[structureId] ?? {
      cost: 1000,
      upkeepPerYear: 60,
      passengerMultiplier: 1.1,
      mailMultiplier: 1.05,
      monthlyGrowthBonus: 2
    }
  );
}

export function getSellRefund(purchaseCost: number): number {
  return Math.round(purchaseCost * ECONOMY.sellRefundRatio);
}

export function getEstimatedDepositReserves(kind: DepositKind): {
  min: number;
  max: number;
  typical: number;
} {
  const cfg = ECONOMY.industryLifecycle;
  const base = cfg.baseMineReserveUnits * getDepositReserveMultiplier(kind);
  return {
    min: Math.max(200, Math.round(base * cfg.reserveRandomMin)),
    max: Math.max(200, Math.round(base * cfg.reserveRandomMax)),
    typical: Math.max(200, Math.round(base))
  };
}
