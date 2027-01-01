import type { NotificationEntry } from '../app/NotificationLog';
import { formatGameDate, t } from '../i18n';

export function renderNotificationSheetHtml(
  entries: readonly NotificationEntry[]
): string {
  const hasUnread = entries.some((e) => !e.read);

  const listHtml =
    entries.length === 0
      ? `<div class="depot-empty">${t('notifications.empty')}</div>`
      : `<div class="catalog-list">` +
        entries
          .map((e) => {
            const cls = [
              'notif-row',
              e.severity === 'critical' ? 'critical' : '',
              e.read ? '' : 'unread'
            ]
              .filter(Boolean)
              .join(' ');
            const tag =
              e.severity === 'critical'
                ? t('notifications.criticalTag')
                : t('notifications.infoTag');
            return `
              <div class="${cls}">
                <div class="notif-meta">
                  <span>${formatGameDate(e.year, e.month)}</span>
                  <span>${tag}</span>
                </div>
                <div>${e.message}</div>
              </div>
            `;
          })
          .join('') +
        `</div>`;

  return `
    <div class="depot-sheet">
      <div class="depot-header">
        <strong>🔔 ${t('notifications.title')} (${entries.length})</strong>
        <button id="btn-close-notifications" class="hud-btn">✕</button>
      </div>
      <div class="depot-body">
        <div class="depot-train-actions">
          <button id="btn-notif-read" class="hud-btn" ${hasUnread ? '' : 'disabled'}>
            ✓ ${t('notifications.markAllRead')}
          </button>
          <button id="btn-notif-clear" class="hud-btn cancel" ${entries.length > 0 ? '' : 'disabled'}>
            🗑️ ${t('notifications.clearAll')}
          </button>
        </div>
        ${listHtml}
      </div>
    </div>
  `;
}
