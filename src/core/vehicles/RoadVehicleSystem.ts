import type { CargoId } from '../../data/cargos';
import { ECONOMY, getVehicleRunningCost } from '../../data/economy';
import type { IndustrySystem } from '../economy/IndustrySystem';
import type { StationCargoSystem } from '../economy/StationCargoSystem';
import type { TownSystem } from '../economy/TownSystem';
import {
  edgeToOffset,
  oppositeEdge,
  sampleTrackElev,
  stepTile,
  type EdgeDir
} from '../rail/Pathfinder';
import type { StationGrid } from '../rail/StationGrid';
import type { RoadDepot } from '../road/RoadDepotGrid';
import { ROAD_E, ROAD_N, ROAD_S, ROAD_W, type RoadGrid } from '../road/RoadGrid';
import type { RoadStopGrid } from '../road/RoadStopGrid';
import type { BridgeGrid } from '../world/BridgeGrid';
import type { TerrainGrid } from '../world/TerrainGrid';
import type { TunnelGrid } from '../world/TunnelGrid';
import type { OrderAction } from './Orders';
import type { Train } from './TrainSystem';

export type RoadVehicleKind = 'bus' | 'timber_truck' | 'coal_truck' | 'goods_truck';

export interface RoadOrder {
  /** Positive = Station ID, negative = -RoadStop ID */
  stopRefId: number;
  action: OrderAction;
}

export interface RoadVehicleSpec {
  id: string;
  kind: RoadVehicleKind;
  nameKey: string;
  cargoType: CargoId;
  capacity: number;
  maxSpeed: number;
  color: number;
  introYear: number;
}

export const ROAD_VEHICLE_CATALOG: readonly RoadVehicleSpec[] = [
  {
    id: 'road_bus_1930',
    kind: 'bus',
    nameKey: 'vehicles.bus1930',
    cargoType: 'passengers',
    capacity: 18,
    maxSpeed: 1.85,
    color: 0x2563eb,
    introYear: 1930
  },
  {
    id: 'road_timber_1930',
    kind: 'timber_truck',
    nameKey: 'vehicles.timberTruck1930',
    cargoType: 'timber',
    capacity: 14,
    maxSpeed: 1.55,
    color: 0x92400e,
    introYear: 1930
  },
  {
    id: 'road_coal_1930',
    kind: 'coal_truck',
    nameKey: 'vehicles.coalTruck1930',
    cargoType: 'coal',
    capacity: 15,
    maxSpeed: 1.5,
    color: 0x374151,
    introYear: 1930
  },
  {
    id: 'road_goods_1930',
    kind: 'goods_truck',
    nameKey: 'vehicles.goodsTruck1930',
    cargoType: 'goods',
    capacity: 16,
    maxSpeed: 1.65,
    color: 0xb91c1c,
    introYear: 1930
  }
];

export function getRoadVehicleSpec(id: string): RoadVehicleSpec | undefined {
  return ROAD_VEHICLE_CATALOG.find((v) => v.id === id);
}

export interface RoadVehicle {
  id: number;
  name: string;
  specId: string;
  kind: RoadVehicleKind;
  cargoType: CargoId;
  capacity: number;
  cargoAmount: number;
  originStopRefId: number | null;
  loadedDay: number;
  homeDepotId: number;
  inDepot: boolean;
  stopped: boolean;
  headingToDepot: boolean;
  waitingAtCrossing: boolean;
  crashed: boolean;
  crashTimer: number;
  activeTunnelId: number | null;
  tx: number;
  ty: number;
  enterEdge: EdgeDir;
  exitEdge: EdgeDir;
  progress: number;
  speed: number;
  maxSpeed: number;
  x: number;
  elev: number;
  z: number;
  yaw: number;
  orders: RoadOrder[];
  currentOrderIndex: number;
  loadingTimer: number;
  accruedRunningCost: number;
  incomeThisYear: number;
  incomeLastYear: number;
  runningCostThisYear: number;
  runningCostLastYear: number;
  totalCargoDelivered: number;
}
