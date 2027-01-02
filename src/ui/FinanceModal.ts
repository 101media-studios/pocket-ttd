import { ECONOMY } from '../data/economy';
import {
  TRANSPORT_CATEGORIES,
  type FinanceSystem,
  type TransportCategory,
  type YearLedger
} from '../core/economy/FinanceSystem';
import { formatCurrency, t } from '../i18n';

function formatSignedCell(value: number): string {
  const cls = value > 0 ? 'fin-pos' : value < 0 ? 'fin-neg' : 'fin-zero';
  const abs = formatCurrency(Math.abs(value));
  const text = value > 0 ? `+${abs}` : value < 0 ? `-${abs}` : abs;
  return `<td class="${cls}">${text}</td>`;
}

function getCategoryLabel(cat: TransportCategory): string {
  switch (cat) {
    case 'rail':
      return `🚂 ${t('finance.incomeRail')}`;
    case 'road':
      return `🚚 ${t('finance.incomeRoad')}`;
    case 'ship':
      return `🚢 ${t('finance.incomeShip')}`;
    case 'air':
      return `✈️ ${t('finance.incomeAir')}`;
  }
}

export function renderFinanceSheetHtml(finance: FinanceSystem): string {
  const years = finance.getRecentYears();
  const ledgers: YearLedger[] = years.map((y) => finance.getLedger(y));
  const ratePct = Math.round(ECONOMY.loanInterestRateAnnual * 100);
  const stepText = formatCurrency(finance.getLoanStep());

  const yearHeaders = years.map((y) => `<th>${y}</th>`).join('');
  const colSpan = years.length + 1;

  const buildRow = (
    label: string,
    pick: (l: YearLedger) => number,
    rowClass = ''
  ): string => {
    const cells = ledgers.map((l) => formatSignedCell(pick(l))).join('');
    return `<tr class="${rowClass}"><td>${label}</td>${cells}</tr>`;
  };

  const incomeSubRows = TRANSPORT_CATEGORIES.map((cat) =>
    buildRow(getCategoryLabel(cat), (l) => l.incomeByCategory[cat], 'fin-subrow')
  ).join('');

  const dividerRow = `<tr><td colspan="${colSpan}" style="height:8px;padding:0;border-bottom:1px solid rgba(255,255,255,0.18);"></td></tr>`;

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>💰 ${t('finance.title')}</strong>
        <button id="btn-close-finance" class="hud-btn">✕</button>
      </div>

      <div class="depot-body">
        <div class="train-status-banner">
          ${t('finance.cash')}: ${formatCurrency(finance.getCash())} ·
          ${t('finance.loan')}: ${formatCurrency(finance.getLoan())} / ${formatCurrency(finance.getMaxLoan())}
        </div>

        <table class="finance-table">
          <thead>
            <tr>
              <th>${t('finance.category')}</th>
              ${yearHeaders}
            </tr>
          </thead>
          <tbody>
            ${buildRow(t('finance.deliveryIncome'), (l) => l.deliveryIncome, 'fin-group')}
            ${incomeSubRows}
            ${dividerRow}
            ${buildRow(t('finance.utilityIncome'), (l) => l.utilityIncome, 'fin-group')}
            ${buildRow(`⚡ ${t('finance.incomePower')}`, (l) => l.utilityIncome, 'fin-subrow')}
            ${dividerRow}
            ${buildRow(t('finance.construction'), (l) => l.construction)}
            ${buildRow(t('finance.vehicles'), (l) => l.vehicles)}
            ${buildRow(t('finance.runningCosts'), (l) => l.runningCosts)}
            ${buildRow(t('finance.loanInterest'), (l) => l.loanInterest)}
            ${buildRow(t('finance.netTotal'), (l) => finance.getNetTotal(l), 'fin-total')}
          </tbody>
        </table>
      </div>

      <div class="depot-footer">
        <div class="depot-hint">
          🏦 ${t('finance.interestRate', { rate: ratePct })}
        </div>
        <div class="depot-train-actions">
          <button id="btn-loan-borrow" class="hud-btn build" ${finance.canBorrow() ? '' : 'disabled'}>
            🏦 ${t('finance.borrow', { amount: stepText })}
          </button>
          <button id="btn-loan-repay" class="hud-btn" ${finance.canRepay() ? '' : 'disabled'}>
            💳 ${t('finance.repay', { amount: stepText })}
          </button>
        </div>
      </div>
    </div>
  `;
}