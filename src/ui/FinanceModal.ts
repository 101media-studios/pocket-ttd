import { ECONOMY } from '../data/economy';
import type { FinanceSystem, YearLedger } from '../core/economy/FinanceSystem';
import { formatCurrency, t } from '../i18n';

function formatSignedCell(value: number): string {
  const cls = value > 0 ? 'fin-pos' : value < 0 ? 'fin-neg' : 'fin-zero';
  const prefix = value > 0 ? '+' : '';
  return `<td class="${cls}">${prefix}${formatCurrency(value)}</td>`;
}

export function renderFinanceSheetHtml(finance: FinanceSystem): string {
  const years = finance.getRecentYears();
  const ledgers: YearLedger[] = years.map((y) => finance.getLedger(y));
  const ratePct = Math.round(ECONOMY.loanInterestRateAnnual * 100);
  const stepText = formatCurrency(finance.getLoanStep());

  const yearHeaders = years.map((y) => `<th>${y}</th>`).join('');

  const buildRow = (
    label: string,
    pick: (l: YearLedger) => number,
    isTotal = false
  ): string => {
    const cells = ledgers.map((l) => formatSignedCell(pick(l))).join('');
    return `<tr class="${isTotal ? 'fin-total' : ''}"><td>${label}</td>${cells}</tr>`;
  };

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
            ${buildRow(t('finance.deliveryIncome'), (l) => l.deliveryIncome)}
            ${buildRow(t('finance.construction'), (l) => l.construction)}
            ${buildRow(t('finance.vehicles'), (l) => l.vehicles)}
            ${buildRow(t('finance.runningCosts'), (l) => l.runningCosts)}
            ${buildRow(t('finance.loanInterest'), (l) => l.loanInterest)}
            ${buildRow(t('finance.netTotal'), (l) => finance.getNetTotal(l), true)}
          </tbody>
        </table>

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
