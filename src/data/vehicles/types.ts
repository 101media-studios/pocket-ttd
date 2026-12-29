import type { CargoId } from '../cargos';

export type TransportDomain = 'rail' | 'road';
export type TractionType = 'steam' | 'diesel' | 'electric' | 'motor';

export type VehicleVisualKind =
  | 'steam_pioneer'
  | 'steam_heavy'
  | 'wagon_timber'
  | 'wagon_coal'
  | 'wagon_passenger'
  | 'wagon_mail'
  | 'wagon_boxcar'
  | 'truck_flatbed'
  | 'bus_early';

export type VehicleNameKey =
  | 'vehicles.steamPioneer'
  | 'vehicles.steamHeavy'
  | 'vehicles.timberWagon'
  | 'vehicles.coalWagon'
  | 'vehicles.passengerCoach'
  | 'vehicles.mailVan'
  | 'vehicles.goodsBoxcar'
  | 'vehicles.loggingTruck1935';

export interface VehicleDef {
  id: string;
  domain: TransportDomain;
  role: 'engine' | 'wagon';
  nameKey: VehicleNameKey;
  introYear: number;
  retireYear: number;
  weightTons: number;
  /** Tiles per second at 1x simulation speed */
  maxSpeed: number;
  traction?: TractionType;
  powerHp?: number;
  cargoType?: CargoId;
  capacity?: number;
  visualKind: VehicleVisualKind;
  accentColor: number;
}
