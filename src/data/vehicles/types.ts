import type { CargoId } from '../cargos';

export type TransportDomain = 'rail' | 'road' | 'water';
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
  | 'bus_early'
  | 'ship_ferry'
  | 'ship_barge'
  | 'ship_trawler'
  | 'ship_whaler'
  | 'ship_tanker';

export type VehicleNameKey =
  | 'vehicles.steamPioneer'
  | 'vehicles.steamHeavy'
  | 'vehicles.timberWagon'
  | 'vehicles.coalWagon'
  | 'vehicles.passengerCoach'
  | 'vehicles.mailVan'
  | 'vehicles.goodsBoxcar'
  | 'vehicles.loggingTruck1935'
  | 'vehicles.shipFerry1930'
  | 'vehicles.shipTimberBarge1930'
  | 'vehicles.shipCoalBarge1930'
  | 'vehicles.shipGoodsFreighter1930'
  | 'vehicles.shipCoastalTrawler1930'
  | 'vehicles.shipWhaler1935'
  | 'vehicles.shipOceanTrawler1938'
  | 'vehicles.shipOilTanker1950';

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
  /** Optional multi-cargo hold list for ships (e.g. ferry pax+mail or trawler fish+tuna) */
  holdCargos?: readonly CargoId[];
  capacity?: number;
  visualKind: VehicleVisualKind;
  accentColor: number;
}
