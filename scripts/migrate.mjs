import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

async function runMigration() {
  const rawConnectionString = process.env.DATABASE_URL_UNPOOLED;
  if (!rawConnectionString) {
    throw new Error("DATABASE_URL_UNPOOLED is required to run migrations.");
  }
  const parsedUrl = new URL(rawConnectionString);
  if (["require", "prefer", "verify-ca"].includes(parsedUrl.searchParams.get("sslmode"))) {
    parsedUrl.searchParams.set("sslmode", "verify-full");
  }
  const connectionString = parsedUrl.toString();

  const schemaPath = path.resolve(process.cwd(), "db", "schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");

  // Direct (unpooled) connection is required for DDL/migrations per Neon best practices.
  const pool = new Pool({ connectionString });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(schemaSql);

    // Ensure existing Neon tables pick up expanded daily vehicle expense categories & receipt photo key
    await client.query(`
      ALTER TABLE public.maintenance_entries
      ADD COLUMN IF NOT EXISTS receipt_photo_key TEXT;
    `);
    await client.query(`
      ALTER TABLE public.maintenance_entries
      DROP CONSTRAINT IF EXISTS maintenance_entries_work_type_check;
    `);
    await client.query(`
      ALTER TABLE public.maintenance_entries
      ADD CONSTRAINT maintenance_entries_work_type_check
      CHECK (work_type IN (
        'routine_service', 'repair', 'tyres', 'battery',
        'car_wash', 'tolls_parking', 'lubricants_fluids',
        'spare_parts', 'daily_expense', 'driver_issue_report', 'other'
      ));
    `);

    // Ensure existing Neon users table accepts the supervisory_admin role
    await client.query(`
      ALTER TABLE public.users
      DROP CONSTRAINT IF EXISTS users_role_check;
    `);
    await client.query(`
      ALTER TABLE public.users
      ADD CONSTRAINT users_role_check
      CHECK (role IN (
        'driver', 'fleet_officer', 'department_head',
        'management_auditor', 'it_admin', 'supervisory_admin'
      ));
    `);

    // Allow every role user to store a private passport photo key on public.users
    await client.query(`
      ALTER TABLE public.users
      ADD COLUMN IF NOT EXISTS passport_photo_key TEXT;
    `);
    await client.query(`
      UPDATE public.users u
      SET passport_photo_key = dp.passport_photo_key
      FROM public.driver_profiles dp
      WHERE dp.user_id = u.id
        AND u.passport_photo_key IS NULL
        AND dp.passport_photo_key IS NOT NULL;
    `);

    // Allow alerts table to accept driver_incident alerts from shift incident/breakdown logs
    await client.query(`
      ALTER TABLE public.alerts
      DROP CONSTRAINT IF EXISTS alerts_alert_type_check;
    `);
    await client.query(`
      ALTER TABLE public.alerts
      ADD CONSTRAINT alerts_alert_type_check
      CHECK (alert_type IN (
        'service_due', 'license_expiry', 'insurance_expiry',
        'roadworthiness_expiry', 'unclosed_shift', 'checklist_problem',
        'anomaly_raised', 'driver_incident'
      ));
    `);

    await client.query("COMMIT");

    const { rows } = await client.query(
      `SELECT table_schema, table_name
       FROM information_schema.tables
       WHERE table_schema IN ('public', 'neon_auth')
       ORDER BY table_schema, table_name;`
    );
    console.log("Migration complete. Tables:", rows.map((r) => `${r.table_schema}.${r.table_name}`).join(", "));
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
