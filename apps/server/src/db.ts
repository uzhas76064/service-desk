import mysql from 'mysql2/promise';

let pool: mysql.Pool | null = null;

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || 'service_desk',
      password: process.env.DB_PASSWORD || 'service_desk',
      database: process.env.DB_NAME || 'service_desk',
      waitForConnections: true,
      connectionLimit: 10,
      charset: 'utf8mb4',
      timezone: '+00:00',
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
