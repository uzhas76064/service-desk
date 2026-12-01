import { Bot, InlineKeyboard, GrammyError } from 'grammy';
import type { Context } from 'grammy';
import type { IExecutorRepo, INaryadRepo, IWorkTypeRepo } from '../repos/interfaces.js';
import { canTransition } from '@service-desk/shared';
import type { NaryadStatus, Executor, NaryadDetail } from '@service-desk/shared';
import { NaryadInputError, VersionConflictError } from '../repos/errors.js';

const STATUS_LABELS_RU: Record<NaryadStatus, string> = {
  new: 'Новый',
  assigned: 'Назначен',
  accepted: 'Принят',
  in_progress: 'В работе',
  on_hold: 'На паузе',
  done: 'Выполнен',
  cancelled: 'Отменён',
};

function formatNaryadShort(n: { id: number; title: string; status: NaryadStatus; planned_date: string | null; address: string | null }): string {
  const date = n.planned_date ? ` | ${n.planned_date}` : '';
  const addr = n.address ? `\nАдрес: ${n.address}` : '';
  return `Наряд №${n.id} ${n.title}${date}\n${STATUS_LABELS_RU[n.status]}${addr}`;
}

function formatNaryadDetail(n: NaryadDetail, wtNames: Map<number, string>): string {
  const lines: string[] = [
    `Наряд №${n.id}`,
    n.title,
    STATUS_LABELS_RU[n.status],
  ];
  if (n.planned_date) lines.push(`Дата: ${n.planned_date}${n.planned_time ? ' ' + n.planned_time : ''}`);
  if (n.address) lines.push(`Адрес: ${n.address}`);
  if (n.org_name) lines.push(`Организация: ${n.org_name}`);
  if (n.phone) lines.push(`Телефон: ${n.phone}`);
  if (n.contact_name) lines.push(`Контакт: ${n.contact_name}`);
  if (n.kkt_model) lines.push(`ККТ: ${n.kkt_model}${n.kkt_serial ? ' / ' + n.kkt_serial : ''}`);
  if (n.work_items.length > 0) {
    lines.push('\nРаботы:');
    for (const wi of n.work_items) {
      const name = wtNames.get(wi.work_type_id) || `#${wi.work_type_id}`;
      lines.push(`  • ${name} × ${wi.qty}`);
    }
  }
  if (n.priority === 'urgent') lines.push('\nСрочный');
  return lines.join('\n');
}

export function createBot(executorRepo: IExecutorRepo, naryadRepo: INaryadRepo, workTypeRepo: IWorkTypeRepo) {
  const token = process.env.BOT_TOKEN;
  if (!token) {
    console.log('BOT_TOKEN not set, Telegram bot disabled');
    return null;
  }

  const bot = new Bot(token);
  const pending = new Map<number, { id: number; version: number; status: 'done' | 'on_hold'; messageId: number; expires: number }>();
  bot.use(async (ctx, next) => {
    if (ctx.chat?.type === 'private') await next();
  });

  bot.command('start', async (ctx) => {
    const param = ctx.match;

    if (param) {
      const executor = await executorRepo.getByInviteToken(param);
      if (!executor) {
        return ctx.reply('Ссылка приглашения недействительна или просрочена.');
      }
      if (executor.invite_expires && new Date(executor.invite_expires) < new Date()) {
        return ctx.reply('Срок действия приглашения истёк. Попросите менеджера создать новое.');
      }
      const tgId = ctx.from?.id;
      const tgName = ctx.from?.username ?? ctx.from?.first_name ?? '';
      if (!tgId) return ctx.reply('Не удалось определить ваш Telegram ID.');

      const existing = await executorRepo.getByTelegramId(tgId);
      if (existing) {
        return ctx.reply(`Вы уже привязаны как ${existing.full_name}. Для смены обратитесь к менеджеру.`);
      }

      const activated = await executorRepo.activate(executor.id, tgId, tgName, param);
      if (!activated) return ctx.reply('Приглашение уже использовано или просрочено.');
      return ctx.reply(
        `Добро пожаловать, ${executor.full_name}! Дождитесь подтверждения регистрации администратором.`,
      );
    }

    const tgId = ctx.from?.id;
    if (tgId) {
      const executor = await executorRepo.getByTelegramId(tgId);
      if (executor) {
        return ctx.reply(
          `Привет, ${executor.full_name}!\n\n/my — мои наряды\n/help — справка`,
        );
      }
    }

    return ctx.reply(
      'Бот для исполнителей «Наряды ККТ».\n\n' +
      'Для начала работы получите ссылку-приглашение от менеджера.',
    );
  });

  bot.command('help', async (ctx) => {
    if (!(await getExecutor(ctx))) return;
    return ctx.reply(
      '<b>Команды:</b>\n' +
      '/my — мои активные наряды\n' +
      '/all — все мои наряды\n' +
      '/pool — свободные наряды\n' +
      '/help — эта справка\n\n' +
      'Нажимайте кнопки под нарядом для смены статуса.',
      { parse_mode: 'HTML' },
    );
  });

  async function getExecutor(ctx: Context): Promise<Executor | null> {
    const tgId = ctx.from?.id;
    if (!tgId) {
      await ctx.reply('Не удалось определить ваш Telegram ID.');
      return null;
    }
    const executor = await executorRepo.getByTelegramId(tgId);
    if (!executor) {
      await ctx.reply('Вы не зарегистрированы. Получите приглашение от менеджера.');
      return null;
    }
    if (executor.status === 'disabled') {
      await ctx.reply('Ваш аккаунт отключён. Обратитесь к менеджеру.');
      return null;
    }
    if (executor.status !== 'active') {
      await ctx.reply('Дождитесь подтверждения регистрации менеджером.');
      return null;
    }
    return executor;
  }

  bot.command('my', async (ctx) => {
    const executor = await getExecutor(ctx);
    if (!executor) return;

    const result = await naryadRepo.list({
      executor_id: executor.id,
      page: 1,
      per_page: 20,
      sort_by: 'planned_date',
      sort_dir: 'asc',
    });

    const active = result.data.filter((n) =>
      ['assigned', 'accepted', 'in_progress', 'on_hold'].includes(n.status),
    );

    if (active.length === 0) {
      return ctx.reply('У вас нет активных нарядов.');
    }

    for (const n of active) {
      const kb = buildStatusKeyboard(n.id, n.status);
      await ctx.reply(formatNaryadShort(n), { reply_markup: kb });
    }
  });

  bot.command('all', async (ctx) => {
    const executor = await getExecutor(ctx);
    if (!executor) return;

    const result = await naryadRepo.list({
      executor_id: executor.id,
      page: 1,
      per_page: 50,
      sort_by: 'planned_date',
      sort_dir: 'asc',
    });

    if (result.data.length === 0) {
      return ctx.reply('У вас нет нарядов.');
    }

    const lines = result.data.map((n) =>
      `#${n.id} ${STATUS_LABELS_RU[n.status]} | ${n.title}${n.planned_date ? ' | ' + n.planned_date : ''}`,
    );
    for (let index = 0; index < lines.length; index += 6) {
      await ctx.reply(lines.slice(index, index + 6).join('\n'));
    }
  });

  bot.command('pool', async (ctx) => {
    if (!(await getExecutor(ctx))) return;
    const { data } = await naryadRepo.list({
      status: 'new', page: 1, per_page: 15, sort_by: 'planned_date', sort_dir: 'asc',
    });
    const free = data.filter((order) => order.executor_id == null);
    if (!free.length) return ctx.reply('Свободных нарядов нет.');
    for (const order of free) {
      await ctx.reply(formatNaryadShort(order), { reply_markup: new InlineKeyboard().text('Взять', `grab:${order.id}`) });
    }
  });

  bot.callbackQuery(/^grab:(\d+)$/, async (ctx) => {
    const executor = await getExecutor(ctx);
    if (!executor) return ctx.answerCallbackQuery();
    const order = await naryadRepo.grabFromPool(Number(ctx.match[1]), executor.id);
    if (!order) return ctx.answerCallbackQuery({ text: 'Наряд уже занят или недоступен' });
    await ctx.answerCallbackQuery({ text: 'Наряд принят' });
    await ctx.editMessageText(formatNaryadShort(order), { reply_markup: buildStatusKeyboard(order.id, order.status) });
  });

  function buildStatusKeyboard(naryadId: number, currentStatus: NaryadStatus): InlineKeyboard {
    const kb = new InlineKeyboard();
    const transitions: Partial<Record<NaryadStatus, string>> = {
      accepted: 'Принять',
      in_progress: 'В работу',
      done: 'Выполнен',
      on_hold: 'Отложить',
    };

    for (const [status, label] of Object.entries(transitions)) {
      if (currentStatus !== 'done' && canTransition(currentStatus, status as NaryadStatus)) {
        kb.text(label, `status:${naryadId}:${status}`);
      }
    }
    kb.row().text('Подробнее', `detail:${naryadId}`);
    return kb;
  }

  bot.callbackQuery(/^status:(\d+):(\w+)$/, async (ctx) => {
    const match = ctx.match!;
    const naryadId = Number(match[1]);
    const newStatus = match[2] as NaryadStatus;

    const executor = await getExecutor(ctx);
    if (!executor) return ctx.answerCallbackQuery({ text: 'Не авторизованы' });

    const naryad = await naryadRepo.getById(naryadId);
    if (!naryad) {
      return ctx.answerCallbackQuery({ text: 'Наряд не найден' });
    }
    if (naryad.executor_id !== executor.id) {
      return ctx.answerCallbackQuery({ text: 'Этот наряд не назначен вам' });
    }
    if (naryad.status === 'done' || !canTransition(naryad.status, newStatus)) {
      return ctx.answerCallbackQuery({ text: `Нельзя перевести из "${STATUS_LABELS_RU[naryad.status]}" в "${STATUS_LABELS_RU[newStatus]}"` });
    }

    if (newStatus === 'done' || newStatus === 'on_hold') {
      await ctx.answerCallbackQuery();
      const prompt = await ctx.reply(newStatus === 'done' ? 'Ответьте, что сделано.' : 'Ответьте, почему отложен наряд.', {
        reply_markup: { force_reply: true },
      });
      pending.set(executor.id, {
        id: naryadId, version: naryad.version, status: newStatus, messageId: prompt.message_id,
        expires: Date.now() + 15 * 60_000,
      });
      return;
    }

    try {
      const updated = await naryadRepo.changeStatus(naryadId, newStatus, naryad.version, {}, {
        type: 'executor',
        id: executor.id,
      });
      await ctx.answerCallbackQuery({ text: `Статус: ${STATUS_LABELS_RU[newStatus]}` });

      const kb = buildStatusKeyboard(updated.id, updated.status);
      await ctx.editMessageText(formatNaryadShort(updated), { reply_markup: kb });
    } catch (e) {
      if (e instanceof VersionConflictError) {
        return ctx.answerCallbackQuery({ text: 'Наряд был изменён, попробуйте ещё раз' });
      }
      return ctx.answerCallbackQuery({ text: 'Ошибка при смене статуса' });
    }
  });

  bot.on('message:text', async (ctx) => {
    if (!ctx.message.reply_to_message) return;
    const executor = await getExecutor(ctx);
    if (!executor) return;
    const request = pending.get(executor.id);
    if (!request || ctx.message.reply_to_message.message_id !== request.messageId) return;
    const text = ctx.message.text.trim();
    if (request.expires < Date.now()) {
      pending.delete(executor.id);
      return ctx.reply('Время ответа истекло. Выберите действие заново.');
    }
    if (!text || (request.status === 'on_hold' && text.length > 255)) {
      return ctx.reply('Введите текст. Причина откладывания должна содержать не более 255 символов.');
    }
    try {
      const extra = request.status === 'done' ? { resolution: text } : { hold_reason: text };
      const order = await naryadRepo.changeStatus(request.id, request.status, request.version, extra, {
        type: 'executor', id: executor.id,
      });
      pending.delete(executor.id);
      await ctx.reply(formatNaryadShort(order), { reply_markup: buildStatusKeyboard(order.id, order.status) });
    } catch (error) {
      pending.delete(executor.id);
      await ctx.reply(error instanceof VersionConflictError || error instanceof NaryadInputError
        ? error.message : 'Не удалось изменить статус. Откройте наряд заново.');
    }
  });

  bot.callbackQuery(/^detail:(\d+)$/, async (ctx) => {
    const naryadId = Number(ctx.match![1]);
    const executor = await getExecutor(ctx);
    if (!executor) return ctx.answerCallbackQuery({ text: 'Не авторизованы' });

    const naryad = await naryadRepo.getById(naryadId);
    if (!naryad) {
      return ctx.answerCallbackQuery({ text: 'Наряд не найден' });
    }

    if (naryad.executor_id !== executor.id) {
      return ctx.answerCallbackQuery({ text: 'Этот наряд не назначен вам' });
    }
    const kb = buildStatusKeyboard(naryad.id, naryad.status);
    await ctx.answerCallbackQuery();
    const wtNames = new Map((await workTypeRepo.list()).map((type) => [type.id, type.name]));
    await ctx.reply(formatNaryadDetail(naryad, wtNames).slice(0, 4096), { reply_markup: kb });
  });

  bot.catch((err) => {
    const e = err.error;
    if (e instanceof GrammyError) {
      console.error('Grammy error:', e.description);
    } else {
      console.error('Ошибка Telegram', e instanceof Error ? e.name : 'UNKNOWN_ERROR');
    }
  });

  return bot;
}
