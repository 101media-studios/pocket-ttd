import { getSellRefund, getVehicleCost, getVehicleRunningCost } from '../economy';
import { RAIL_LOCOMOTIVES } from './railLocomotives';
import { RAIL_WAGONS } from './railWagons';
import { ROAD_VEHICLES } from './roadVehicles';
import { getAvailableShips, getShipSpec, SHIPS, type ShipCategory, type ShipSpec } from './ships';
import type { TransportDomain, VehicleDef } from './types';

export * from './types';
export {
  getAvailableShips,
  getSellRefund,
  getShipSpec,
  getVehicleCost,
  getVehicleRunningCost,
  SHIPS,
  type ShipCategory,
  type ShipSpec
};

const ALL_VEHICLES: readonly VehicleDef[] = [
  ...RAIL_LOCOMOTIVES,
  ...RAIL_WAGONS,
  ...ROAD_VEHICLES,
  ...SHIPS
];

const VEHICLE_BY_ID = new Map<string, VehicleDef>(ALL_VEHICLES.map((v) => [v.id, v]));

export function getVehicleDef(id: string): VehicleDef | undefined {
  return VEHICLE_BY_ID.get(id);
}

export function getAvailableCatalog(
  domain: TransportDomain,
  role: 'engine' | 'wagon',
  year: number
): VehicleDef[] {
  return ALL_VEHICLES.filter(
    (v) => v.domain === domain && v.role === role && year >= v.introYear && year <= v.retireYear
  );
}
