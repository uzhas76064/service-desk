import type { Pool, RowDataPacket } from 'mysql2/promise';

const reminderKey = "SHA2(CONCAT('planned:', n.id, ':', n.executor_id, ':', n.planned_date), 256)";

interface TelegramSender {
  sendMessage(chatId: number, text: string): Promise<unknown>;
}

export async function deliverReminders(pool: Pool, telegram: TelegramSender, from: string, to: string) {
  const connection = await pool.getConnection();
  try {
    const [[lock]] = await connection.query<RowDataPacket[]>(
      "SELECT GET_LOCK(CONCAT('desk.notify.', LEFT(SHA2(DATABASE(), 256), 40)), 0) AS acquired",
    );
    if (lock.acquired !== 1) return;
    try {
      await connection.execute(
        `INSERT INTO notifications_outbox (executor_id, naryad_id, kind, text, dedupe_key, send_after)
         SELECT n.executor_id, n.id, 'planned', '', ${reminderKey}, UTC_TIMESTAMP()
         FROM naryads n JOIN executors e ON e.id = n.executor_id
         WHERE n.planned_date BETWEEN ? AND ? AND n.status IN ('assigned','accepted')
           AND e.status = 'active' AND e.telegram_id IS NOT NULL
         ON DUPLICATE KEY UPDATE id = notifications_outbox.id`, [from, to],
      );
      const [messages] = await connection.query<RowDataPacket[]>(
        `SELECT o.id, o.attempts, e.telegram_id, n.id AS order_id, n.title, n.address, n.planned_date
         FROM notifications_outbox o
         LEFT JOIN naryads n ON n.id = o.naryad_id AND o.dedupe_key = ${reminderKey}
           AND n.status IN ('assigned','accepted') AND n.planned_date >= ?
         LEFT JOIN executors e ON e.id = n.executor_id AND e.status = 'active'
         WHERE o.status = 'pending' AND o.kind = 'planned' AND o.send_after <= UTC_TIMESTAMP()
         ORDER BY o.send_after, o.id LIMIT 25`, [from],
      );
      for (const message of messages) {
        if (message.telegram_id == null) {
          await connection.execute("UPDATE notifications_outbox SET status = 'failed', last_error = 'obsolete' WHERE id = ?", [message.id]);
          continue;
        }
        const text = [`Напоминание. Наряд №${message.order_id}`, message.title, message.planned_date, message.address]
          .filter(Boolean).join('\n');
        try {
          await telegram.sendMessage(message.telegram_id, text);
        } catch (error) {
          const attempts = Number(message.attempts) + 1;
          await connection.execute(
            `UPDATE notifications_outbox SET attempts = ?, status = ?, last_error = ?,
             send_after = TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP()) WHERE id = ?`,
            [attempts, attempts >= 5 ? 'failed' : 'pending',
              error instanceof Error ? error.name : 'UNKNOWN_ERROR', 60 * 2 ** attempts, message.id],
          );
          continue;
        }
        await connection.execute(
          "UPDATE notifications_outbox SET status = 'sent', sent_at = UTC_TIMESTAMP(), last_error = NULL WHERE id = ?",
          [message.id],
        );
      }
    } finally {
      await connection.query("DO RELEASE_LOCK(CONCAT('desk.notify.', LEFT(SHA2(DATABASE(), 256), 40)))");
    }
  } finally {
    connection.release();
  }
}
