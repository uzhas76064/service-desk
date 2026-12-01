import type { Bot } from 'grammy';
import type { Pool } from 'mysql2/promise';
import { calendarDate } from '@service-desk/shared';
import type { INaryadRepo, IExecutorRepo } from '../repos/interfaces.js';
import { deliverReminders } from './mysql-outbox.js';

const CHECK_INTERVAL_MS = 60 * 1000;

export class NotificationService {
  private sent = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private active?: Promise<void>;

  constructor(
    private bot: Bot,
    private naryadRepo: INaryadRepo,
    private executorRepo: IExecutorRepo,
    private pool?: Pool,
  ) {}

  start() {
    const tick = () => {
      if (!this.active) this.active = this.check().finally(() => { this.active = undefined; });
    };
    tick();
    this.timer = setInterval(tick, CHECK_INTERVAL_MS);
  }

  async stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.active;
  }

  private async check() {
    try {
      const now = new Date();
      const days = Number(process.env.NOTIFY_DAYS_BEFORE ?? 3);
      const todayStr = calendarDate(now);
      const endStr = calendarDate(now, Number.isInteger(days) && days >= 0 && days <= 365 ? days : 3);
      if (this.pool) return await deliverReminders(this.pool, this.bot.api, todayStr, endStr);
      for (const [key, time] of this.sent) {
        if (time < Date.now() - 7 * 86_400_000) this.sent.delete(key);
      }

      const result = await this.naryadRepo.list({
        date_from: todayStr,
        date_to: endStr,
        page: 1,
        per_page: 200,
        sort_by: 'planned_date',
        sort_dir: 'asc',
      });

      for (const naryad of result.data) {
        if (!naryad.executor_id) continue;
        if (!['assigned', 'accepted'].includes(naryad.status)) continue;

        const key = `${naryad.id}:${naryad.executor_id}:${naryad.planned_date}`;
        if (this.sent.has(key)) continue;

        const executor = await this.executorRepo.getById(naryad.executor_id);
        if (!executor?.telegram_id || executor.status !== 'active') continue;

        const dateStr = naryad.planned_date || 'без даты';
        const text =
          `Напоминание. Наряд №${naryad.id}\n` +
          `${naryad.title}\n` +
          `Дата: ${dateStr}` +
          (naryad.address ? `\nАдрес: ${naryad.address}` : '');

        try {
          await this.bot.api.sendMessage(executor.telegram_id, text);
          this.sent.set(key, Date.now());
        } catch (e) {
          console.error('Ошибка отправки напоминания', naryad.id, e instanceof Error ? e.name : 'UNKNOWN_ERROR');
        }
      }
    } catch (e) {
      console.error('Ошибка проверки напоминаний', (e as { code?: string })?.code ?? 'UNKNOWN_ERROR');
    }
  }
}
