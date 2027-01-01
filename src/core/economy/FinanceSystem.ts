import { ECONOMY } from '../../data/economy';

export type TransportCategory = 'rail' | 'road' | 'ship' | 'air';

export const TRANSPORT_CATEGORIES: readonly TransportCategory[] = [
  'rail',
  'road',
  'ship',
  'air'
];

export interface YearLedger {
  year: number;
  deliveryIncome: number;
  incomeByCategory: Record<TransportCategory, number>;
  /** Monthly utility sales income (electricity & future water networks) */
  utilityIncome: number;
  construction: number;
  vehicles: number;
  runningCosts: number;
  loanInterest: number;
}

function createEmptyLedger(year: number): YearLedger {
  return {
    year,
    deliveryIncome: 0,
    incomeByCategory: {
      rail: 0,
      road: 0,
      ship: 0,
      air: 0
    },
    utilityIncome: 0,
    construction: 0,
    vehicles: 0,
    runningCosts: 0,
    loanInterest: 0
  };
}

export class FinanceSystem {
  private cash: number = ECONOMY.startingCash;
  private loan: number = ECONOMY.startingLoan;
  private currentYear: number;
  private readonly ledgers = new Map<number, YearLedger>();

  constructor(startYear: number) {
    this.currentYear = startYear;
    this.ledgers.set(startYear, createEmptyLedger(startYear));
  }

  public getCash(): number {
    return this.cash;
  }

  public getLoan(): number {
    return this.loan;
  }

  public getMaxLoan(): number {
    return ECONOMY.maxLoan;
  }

  public getLoanStep(): number {
    return ECONOMY.loanStep;
  }

  public canAfford(cost: number): boolean {
    return this.cash >= cost;
  }

  public canBorrow(): boolean {
    return this.loan < ECONOMY.maxLoan;
  }

  public canRepay(): boolean {
    const step = Math.min(this.loan, ECONOMY.loanStep);
    return step > 0 && this.cash >= step;
  }

  public borrow(): number {
    const available = ECONOMY.maxLoan - this.loan;
    const amount = Math.min(ECONOMY.loanStep, available);
    if (amount <= 0) return 0;
    this.loan += amount;
    this.cash += amount;
    return amount;
  }

  public repay(): number {
    const amount = Math.min(this.loan, ECONOMY.loanStep);
    if (amount <= 0 || this.cash < amount) return 0;
    this.loan -= amount;
    this.cash -= amount;
    return amount;
  }

  public recordConstruction(cost: number): boolean {
    if (cost <= 0) return true;
    if (this.cash < cost) return false;
    this.cash -= cost;
    this.getCurrentLedger().construction -= cost;
    return true;
  }

  public recordVehiclePurchase(cost: number): boolean {
    if (cost <= 0) return true;
    if (this.cash < cost) return false;
    this.cash -= cost;
    this.getCurrentLedger().vehicles -= cost;
    return true;
  }

  public recordVehicleSale(refund: number): void {
    if (refund <= 0) return;
    this.cash += refund;
    this.getCurrentLedger().vehicles += refund;
  }

  public recordDeliveryIncome(
    amount: number,
    category: TransportCategory = 'rail'
  ): void {
    if (amount <= 0) return;
    this.cash += amount;
    const ledger = this.getCurrentLedger();
    ledger.deliveryIncome += amount;
    ledger.incomeByCategory[category] += amount;
  }

  public recordUtilityIncome(amount: number): void {
    if (amount <= 0) return;
    this.cash += amount;
    this.getCurrentLedger().utilityIncome += amount;
  }

  public recordRunningCosts(amount: number): void {
    if (amount <= 0) return;
    this.cash -= amount;
    this.getCurrentLedger().runningCosts -= amount;
  }

  public tickMonthlyInterest(): number {
    if (this.loan <= 0) return 0;
    const interest = Math.round((this.loan * ECONOMY.loanInterestRateAnnual) / 12);
    if (interest <= 0) return 0;
    this.cash -= interest;
    this.getCurrentLedger().loanInterest -= interest;
    return interest;
  }

  public onNewYear(year: number): void {
    this.currentYear = year;
    if (!this.ledgers.has(year)) {
      this.ledgers.set(year, createEmptyLedger(year));
    }
    const sortedYears = Array.from(this.ledgers.keys()).sort((a, b) => a - b);
    while (sortedYears.length > 4) {
      const oldest = sortedYears.shift();
      if (oldest !== undefined) this.ledgers.delete(oldest);
    }
  }

  public getLedger(year: number): YearLedger {
    return this.ledgers.get(year) ?? createEmptyLedger(year);
  }

  public getRecentYears(): number[] {
    const years = Array.from(this.ledgers.keys()).sort((a, b) => a - b);
    return years.slice(-2);
  }

  public getNetTotal(ledger: YearLedger): number {
    return (
      ledger.deliveryIncome +
      ledger.utilityIncome +
      ledger.construction +
      ledger.vehicles +
      ledger.runningCosts +
      ledger.loanInterest
    );
  }

  public reset(startYear: number): void {
    this.cash = ECONOMY.startingCash;
    this.loan = ECONOMY.startingLoan;
    this.currentYear = startYear;
    this.ledgers.clear();
    this.ledgers.set(startYear, createEmptyLedger(startYear));
  }

  private getCurrentLedger(): YearLedger {
    let ledger = this.ledgers.get(this.currentYear);
    if (!ledger) {
      ledger = createEmptyLedger(this.currentYear);
      this.ledgers.set(this.currentYear, ledger);
    }
    return ledger;
  }
}
