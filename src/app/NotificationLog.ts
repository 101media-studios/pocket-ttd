export type NotificationSeverity = 'critical' | 'info';

export interface NotificationEntry {
  id: number;
  year: number;
  month: number;
  severity: NotificationSeverity;
  message: string;
  read: boolean;
}

const MAX_NOTIFICATIONS = 60;

export class NotificationLog {
  private readonly entries: NotificationEntry[] = [];
  private nextId = 1;

  public push(
    year: number,
    month: number,
    severity: NotificationSeverity,
    message: string
  ): void {
    this.entries.unshift({
      id: this.nextId++,
      year,
      month,
      severity,
      message,
      read: false
    });
    if (this.entries.length > MAX_NOTIFICATIONS) {
      this.entries.length = MAX_NOTIFICATIONS;
    }
  }

  public getAll(): readonly NotificationEntry[] {
    return this.entries;
  }

  public getUnreadCount(): number {
    let count = 0;
    for (const e of this.entries) {
      if (!e.read) count++;
    }
    return count;
  }

  public getUnreadCriticalCount(): number {
    let count = 0;
    for (const e of this.entries) {
      if (!e.read && e.severity === 'critical') count++;
    }
    return count;
  }

  public markAllRead(): void {
    for (const e of this.entries) {
      e.read = true;
    }
  }

  public clear(): void {
    this.entries.length = 0;
    this.nextId = 1;
  }
}
