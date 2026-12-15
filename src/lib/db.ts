import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { getNeonEnv } from "./env";

const globalForPg = globalThis as unknown as {
  neonPool?: Pool;
};

/**
 * Normalizes Neon's default `sslmode=require` to explicit `sslmode=verify-full`
 * to keep full certificate verification and silence pg v8 deprecation warnings.
 */
export function normalizePgConnectionString(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const mode = parsed.searchParams.get("sslmode");
    if (mode === "require" || mode === "prefer" || mode === "verify-ca") {
      parsed.searchParams.set("sslmode", "verify-full");
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Pooled node-postgres client using DATABASE_URL (-pooler) for Node.js runtime traffic.
 * Migrations and session-stateful operations should use DATABASE_URL_UNPOOLED instead.
 */
export function getPool(): Pool {
  if (!globalForPg.neonPool) {
    const env = getNeonEnv();
    globalForPg.neonPool = new Pool({
      connectionString: normalizePgConnectionString(env.postgres.databaseUrl),
      max: 10,
      idleTimeoutMillis: 30_000,
    });
  }
  return globalForPg.neonPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export interface FleetUserRow {
  id: string;
  auth_user_id: string | null;
  email: string | null;
  full_name: string;
  role: "driver" | "fleet_officer" | "department_head" | "management_auditor" | "it_admin" | "supervisory_admin";
  department_id: string | null;
  account_status: string;
  is_disabled: boolean;
}

/**
 * Ensures an authenticated Neon Auth user has a corresponding row in public.users.
 */
export async function syncFleetUser(authUser: {
  id: string;
  email?: string | null;
  name?: string | null;
}): Promise<FleetUserRow> {
  const existing = await query<FleetUserRow>(
    `SELECT id, auth_user_id, email, full_name, role, department_id, account_status, is_disabled
     FROM public.users
     WHERE auth_user_id = $1 AND archived_at IS NULL
     LIMIT 1`,
    [authUser.id]
  );

  if (existing.rows[0]) {
    return existing.rows[0];
  }

  const fallbackName = authUser.name?.trim() || authUser.email?.split("@")[0] || "UHAS User";
  const email = authUser.email?.toLowerCase() ?? null;

  if (email) {
    const linkedByEmail = await query<FleetUserRow>(
      `UPDATE public.users
       SET auth_user_id = $1, full_name = COALESCE(NULLIF(full_name, ''), $2), updated_at = NOW()
       WHERE LOWER(email) = $3 AND archived_at IS NULL
       RETURNING id, auth_user_id, email, full_name, role, department_id, account_status, is_disabled`,
      [authUser.id, fallbackName, email]
    );
    if (linkedByEmail.rows[0]) {
      return linkedByEmail.rows[0];
    }
  }

  const inserted = await query<FleetUserRow>(
    `INSERT INTO public.users (auth_user_id, email, full_name, role, department_id)
     VALUES ($1, $2, $3, 'driver', NULL)
     ON CONFLICT (auth_user_id) DO UPDATE
       SET email = EXCLUDED.email, updated_at = NOW()
     RETURNING id, auth_user_id, email, full_name, role, department_id, account_status, is_disabled`,
    [authUser.id, email, fallbackName]
  );

  return inserted.rows[0];
}
