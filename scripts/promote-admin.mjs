import { Pool } from "pg";

const ALLOWED_ROLES = new Set([
  "driver",
  "fleet_officer",
  "department_head",
  "management_auditor",
  "it_admin",
  "supervisory_admin",
]);

async function main() {
  const [, , emailArg, roleArg = "it_admin"] = process.argv;
  if (!emailArg || !ALLOWED_ROLES.has(roleArg)) {
    console.error("Usage: npm run admin:promote -- <email> [driver|fleet_officer|department_head|management_auditor|it_admin|supervisory_admin]");
    process.exit(1);
  }

  const rawConnectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!rawConnectionString) {
    throw new Error("DATABASE_URL_UNPOOLED or DATABASE_URL is required.");
  }
  const parsedUrl = new URL(rawConnectionString);
  if (["require", "prefer", "verify-ca"].includes(parsedUrl.searchParams.get("sslmode"))) {
    parsedUrl.searchParams.set("sslmode", "verify-full");
  }
  const connectionString = parsedUrl.toString();

  const pool = new Pool({ connectionString });
  try {
    const email = emailArg.trim().toLowerCase();
    const neonUser = await pool.query(
      `SELECT id, name, email FROM neon_auth."user" WHERE LOWER(email) = $1 LIMIT 1`,
      [email]
    );

    const authId = neonUser.rows[0]?.id ?? null;
    const fullName = neonUser.rows[0]?.name || email.split("@")[0];

    const res = await pool.query(
      `INSERT INTO public.users (auth_user_id, email, full_name, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE
         SET role = EXCLUDED.role,
             auth_user_id = COALESCE(public.users.auth_user_id, EXCLUDED.auth_user_id),
             updated_at = NOW()
       RETURNING id, email, role, auth_user_id`,
      [authId, email, fullName, roleArg]
    );

    console.log("Updated user role:", res.rows[0]);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Promote failed:", err);
  process.exit(1);
});
