import type { CargoId } from '../../data/cargos';

export type OrderAction = 'normal' | 'full_load' | 'unload_only' | 'transfer';

export interface TrainOrder {
  uid: number;
  stationId: number;
  action: OrderAction;
}

/**
 * Mode-agnostic cargo batch carried inside any vehicle (rail wagon, truck, bus,
 * future ship hold, or aircraft bay) or staged in a terminal transfer buffer.
 * Preserves true origin & feeder credit across multi-hop chains.
 */
export interface CargoLot {
  cargo: CargoId;
  amount: number;
  /** Canonical pool ID where the cargo first entered the transport network */
  originPoolId: number;
  /** Tile coordinates of original pickup for true end-to-end distance payout */
  originX: number;
  originY: number;
  /** Game day when first picked up at origin */
  loadedDay: number;
  /** Canonical pool ID where the current vehicle boarded this lot (prevents bounce loops) */
  boardedPoolId: number;
  boardedX: number;
  boardedY: number;
  /** Cumulative feeder payout already credited to earlier vehicles in this chain */
  feederPaid: number;
}

export function nextOrderAction(current: OrderAction): OrderAction {
  switch (current) {
    case 'normal':
      return 'full_load';
    case 'full_load':
      return 'unload_only';
    case 'unload_only':
      return 'transfer';
    case 'transfer':
      return 'normal';
  }
}
