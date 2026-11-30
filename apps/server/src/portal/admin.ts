import { readFile } from 'node:fs/promises';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { profileSchema, normalizePhone } from '@service-desk/shared';
import { getPool, closePool } from '../db.js';
import { write } from './store.js';

async function main() {
  const [action, arg, profileFile] = process.argv.slice(2);
  if (!process.env.DB_HOST) throw new Error('Настройте подключение к MySQL');
  if (action === 'retry') {
    const id = z.string().uuid().parse(arg);
    const result = await write(
      getPool(),
      'UPDATE portal_jobs SET due=UTC_TIMESTAMP(3),attempts=0,failure=NULL WHERE request_id=? AND due IS NULL',
      [id],
    );
    console.log(
      result.affectedRows ? 'Передача возобновлена' : 'Остановленная операция не найдена',
    );
    return;
  }
  if (action !== 'create' || !profileFile)
    throw new Error('Использование: create ЛОГИН ПРОФИЛЬ.json или retry UUID');
  const login = z.string().trim().min(1).max(64).parse(arg);
  const password = process.env.PORTAL_ACCOUNT_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72)
    throw new Error('Задайте PORTAL_ACCOUNT_PASSWORD от 12 символов до 72 байт');
  const profile = profileSchema.parse(JSON.parse(await readFile(profileFile, 'utf8')));
  const phone = normalizePhone(profile.phone);
  if (!phone) throw new Error('Проверьте телефон в профиле');
  profile.phone = phone;
  await write(getPool(), 'INSERT INTO portal_accounts(login,password_hash,profile) VALUES(?,?,?)', [
    login,
    await bcrypt.hash(password, 12),
    JSON.stringify(profile),
  ]);
  console.log('Учётная запись клиента создана');
}
try {
  await main();
} catch (e) {
  console.error(
    (e as { code?: string }).code ??
      (e instanceof z.ZodError
        ? 'Проверьте профиль и аргументы'
        : e instanceof Error
          ? e.message
          : 'Ошибка'),
  );
  process.exitCode = 1;
} finally {
  await closePool();
}
