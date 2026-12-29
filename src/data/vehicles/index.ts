import { RAIL_LOCOMOTIVES } from './railLocomotives';
import { RAIL_WAGONS } from './railWagons';
import { ROAD_VEHICLES } from './roadVehicles';
import type { TransportDomain, VehicleDef } from './types';

export * from './types';

const ALL_VEHICLES: readonly VehicleDef[] = [
  ...RAIL_LOCOMOTIVES,
  ...RAIL_WAGONS,
  ...ROAD_VEHICLES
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

export function getSellRefund(cost: number): number {
  return Math.round(cost * 0.75);
}
