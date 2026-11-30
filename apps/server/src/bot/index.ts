import { Bot, InlineKeyboard, GrammyError, HttpError } from 'grammy';
import type { IExecutorRepo, INaryadRepo, IWorkTypeRepo } from '../repos/interfaces.js';
import { canTransition } from '@service-desk/shared';
import type { NaryadStatus, Executor, NaryadDetail } from '@service-desk/shared';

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
  const addr = n.address ? `\n📍 ${n.address}` : '';
  return `#${n.id} ${n.title}${date}\n📊 ${STATUS_LABELS_RU[n.status]}${addr}`;
}

function formatNaryadDetail(n: NaryadDetail, wtNames: Map<number, string>): string {
  const lines: string[] = [
    `📋 <b>Наряд #${n.id}</b>`,
    `<b>${n.title}</b>`,
    `📊 ${STATUS_LABELS_RU[n.status]}`,
  ];
  if (n.planned_date) lines.push(`📅 ${n.planned_date}${n.planned_time ? ' ' + n.planned_time : ''}`);
  if (n.address) lines.push(`📍 ${n.address}`);
  if (n.org_name) lines.push(`🏢 ${n.org_name}`);
  if (n.phone) lines.push(`📞 ${n.phone}`);
  if (n.contact_name) lines.push(`👤 ${n.contact_name}`);
  if (n.kkt_model) lines.push(`🖨 ${n.kkt_model}${n.kkt_serial ? ' / ' + n.kkt_serial : ''}`);
  if (n.work_items.length > 0) {
    lines.push('\n<b>Работы:</b>');
    for (const wi of n.work_items) {
      const name = wtNames.get(wi.work_type_id) || `#${wi.work_type_id}`;
      lines.push(`  • ${name} × ${wi.qty}`);
    }
  }
  if (n.priority === 'urgent') lines.push('\n⚡ <b>Срочный</b>');
  return lines.join('\n');
}

export function createBot(executorRepo: IExecutorRepo, naryadRepo: INaryadRepo, workTypeRepo: IWorkTypeRepo) {
  const token = process.env.BOT_TOKEN;
  if (!token) {
    console.log('BOT_TOKEN not set, Telegram bot disabled');
    return null;
  }

  const bot = new Bot(token);

  let wtNames = new Map<number, string>();
  async function refreshWorkTypes() {
    const types = await workTypeRepo.list();
    wtNames = new Map(types.map((t) => [t.id, t.name]));
  }
  refreshWorkTypes().catch(() => {});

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

      await executorRepo.activate(executor.id, tgId, tgName);
      return ctx.reply(
        `Добро пожаловать, ${executor.full_name}! Ваш аккаунт активирован.\n\n` +
        'Используйте /my — мои наряды, /help — справка.',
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
    return ctx.reply(
      '<b>Команды:</b>\n' +
      '/my — мои активные наряды\n' +
      '/all — все мои наряды\n' +
      '/help — эта справка\n\n' +
      'Нажимайте кнопки под нарядом для смены статуса.',
      { parse_mode: 'HTML' },
    );
  });

  async function getExecutor(ctx: any): Promise<Executor | null> {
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
    return ctx.reply(lines.join('\n'));
  });

  function buildStatusKeyboard(naryadId: number, currentStatus: NaryadStatus): InlineKeyboard {
    const kb = new InlineKeyboard();
    const transitions: Partial<Record<NaryadStatus, string>> = {
      accepted: '✅ Принять',
      in_progress: '🔧 В работе',
      done: '✔️ Выполнен',
      on_hold: '⏸ Пауза',
    };

    for (const [status, label] of Object.entries(transitions)) {
      if (canTransition(currentStatus, status as NaryadStatus)) {
        kb.text(label, `status:${naryadId}:${status}`);
      }
    }
    kb.row().text('📋 Подробнее', `detail:${naryadId}`);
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
    if (!canTransition(naryad.status, newStatus)) {
      return ctx.answerCallbackQuery({ text: `Нельзя перевести из "${STATUS_LABELS_RU[naryad.status]}" в "${STATUS_LABELS_RU[newStatus]}"` });
    }

    try {
      const updated = await naryadRepo.changeStatus(naryadId, newStatus, naryad.version, {}, {
        type: 'executor',
        id: executor.id,
      });
      await ctx.answerCallbackQuery({ text: `Статус: ${STATUS_LABELS_RU[newStatus]}` });

      const kb = buildStatusKeyboard(updated.id, updated.status);
      await ctx.editMessageText(formatNaryadShort(updated), { reply_markup: kb });
    } catch (e: any) {
      if (e.message?.includes('version') || e.message?.includes('Conflict')) {
        return ctx.answerCallbackQuery({ text: 'Наряд был изменён, попробуйте ещё раз' });
      }
      return ctx.answerCallbackQuery({ text: 'Ошибка при смене статуса' });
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
    if (!wtNames.size) await refreshWorkTypes();
    await ctx.reply(formatNaryadDetail(naryad, wtNames), { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.catch((err) => {
    const e = err.error;
    if (e instanceof GrammyError) {
      console.error('Grammy error:', e.description);
    } else if (e instanceof HttpError) {
      console.error('HTTP error:', e);
    } else {
      console.error('Bot error:', e);
    }
  });

  return bot;
}
