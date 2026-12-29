export type OrderAction = 'normal' | 'full_load' | 'unload_only';

export interface TrainOrder {
  uid: number;
  stationId: number;
  action: OrderAction;
}

export function nextOrderAction(current: OrderAction): OrderAction {
  switch (current) {
    case 'normal':
      return 'full_load';
    case 'full_load':
      return 'unload_only';
    case 'unload_only':
      return 'normal';
  }
}
