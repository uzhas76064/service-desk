import type { Bot } from 'grammy';
import type { INaryadRepo, IExecutorRepo } from '../repos/interfaces.js';

const NOTIFY_DAYS = Number(process.env.NOTIFY_DAYS_BEFORE) || 3;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

interface NotificationEntry {
  naryadId: number;
  executorId: number;
  sentAt: number;
}

export class NotificationService {
  private sent = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private bot: Bot,
    private naryadRepo: INaryadRepo,
    private executorRepo: IExecutorRepo,
  ) {}

  start() {
    this.check();
    this.timer = setInterval(() => this.check(), CHECK_INTERVAL_MS);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async check() {
    try {
      const today = new Date();
      const windowEnd = new Date(today);
      windowEnd.setDate(windowEnd.getDate() + NOTIFY_DAYS);

      const todayStr = today.toISOString().slice(0, 10);
      const endStr = windowEnd.toISOString().slice(0, 10);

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

        const key = `${naryad.id}:${naryad.planned_date}`;
        if (this.sent.has(key)) continue;

        const executor = await this.executorRepo.getById(naryad.executor_id);
        if (!executor?.telegram_id) continue;

        const dateStr = naryad.planned_date || 'без даты';
        const text =
          `📋 Напоминание: наряд #${naryad.id}\n` +
          `${naryad.title}\n` +
          `📅 ${dateStr}` +
          (naryad.address ? `\n📍 ${naryad.address}` : '');

        try {
          await this.bot.api.sendMessage(executor.telegram_id, text);
          this.sent.set(key, Date.now());
        } catch (e) {
          console.error(`Failed to notify executor ${executor.id} about naryad ${naryad.id}:`, e);
        }
      }
    } catch (e) {
      console.error('Notification check error:', e);
    }
  }
}
