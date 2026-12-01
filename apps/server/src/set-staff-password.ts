import bcrypt from 'bcrypt';
import type { ResultSetHeader } from 'mysql2/promise';
import { closePool, getPool } from './db.js';

async function changePassword() {
  const login = process.argv[2]?.trim();
  const password = process.env.STAFF_ACCOUNT_PASSWORD;
  if (!login || !password || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Укажите логин и STAFF_ACCOUNT_PASSWORD от 12 символов до 72 байт');
  }
  if (!process.env.DB_HOST || !process.env.DB_NAME || !process.env.DB_USER) {
    throw new Error('Укажите параметры нужной базы');
  }
  const [result] = await getPool().execute<ResultSetHeader>(
    'UPDATE users SET password_hash = ? WHERE login = ? AND active = 1',
    [await bcrypt.hash(password, 12), login],
  );
  if (result.affectedRows !== 1) throw new Error('Активная учётная запись не найдена');
  console.log('Пароль обновлён.');
}

changePassword()
  .catch((error) => {
    console.error('Не удалось обновить пароль.', error.code ?? error.message);
    process.exitCode = 1;
  })
  .finally(closePool);
