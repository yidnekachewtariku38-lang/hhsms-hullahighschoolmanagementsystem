import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

const { Pool } = pg;

function createPool(): pg.Pool {
  const host = process.env['SQL_HOST'];
  const database = process.env['SQL_DB_NAME'];
  const user = process.env['SQL_USER'];
  const password = process.env['SQL_PASSWORD'];

  if (!host || !database || !user || !password) {
    throw new Error(
      'Missing required Cloud SQL environment variables: SQL_HOST, SQL_DB_NAME, SQL_USER, SQL_PASSWORD.',
    );
  }

  return new Pool({
    host,
    database,
    user,
    password,
    ssl: false,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
}

let cachedPool: pg.Pool | null = null;
let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getPool(): pg.Pool {
  if (!cachedPool) {
    cachedPool = createPool();
  }
  return cachedPool;
}

export function getDb() {
  if (!cachedDb) {
    cachedDb = drizzle(getPool(), { schema });
  }
  return cachedDb;
}

export function toSafeDbError(message: string, cause: unknown): Error {
  const err = new Error(message, { cause });
  return err;
}
