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
  const rawArgs = process.argv.slice(2);
  const emailArg = rawArgs[0];
  const passwordArg = rawArgs[1];
  const lastArg = rawArgs.length > 2 ? rawArgs[rawArgs.length - 1] : null;
  const hasExplicitRole = lastArg && ALLOWED_ROLES.has(lastArg);
  const roleArg = hasExplicitRole ? lastArg : "it_admin";
  const nameParts = hasExplicitRole ? rawArgs.slice(2, -1) : rawArgs.slice(2);
  const fullNameArg = nameParts.join(" ").trim() || "UHAS System Administrator";

  if (!emailArg || !passwordArg || passwordArg.length < 8 || !ALLOWED_ROLES.has(roleArg)) {
    console.error(
      'Usage: npm run admin:create -- <email> <password-min-8-chars> ["Full Name"] [supervisory_admin|it_admin|fleet_officer|driver|department_head|management_auditor]'
    );
    process.exit(1);
  }

  const authBaseUrl = (process.env.NEON_AUTH_BASE_URL || "").replace(/\/$/, "");
  const rawConnectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!authBaseUrl || !rawConnectionString) {
    throw new Error("NEON_AUTH_BASE_URL and DATABASE_URL_UNPOOLED (or DATABASE_URL) are required.");
  }

  const parsedUrl = new URL(rawConnectionString);
  if (["require", "prefer", "verify-ca"].includes(parsedUrl.searchParams.get("sslmode") || "")) {
    parsedUrl.searchParams.set("sslmode", "verify-full");
  }

  const email = emailArg.trim().toLowerCase();
  const fullName = fullNameArg.trim() || email.split("@")[0];
  const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  const authRes = await fetch(`${authBaseUrl}/sign-up/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: JSON.stringify({ name: fullName, email, password: passwordArg }),
  });

  const authData = await authRes.json().catch(() => null);
  let authUserId = authData?.user?.id ?? null;

  const pool = new Pool({ connectionString: parsedUrl.toString() });
  try {
    if (!authRes.ok || !authUserId) {
      const existingAuth = await pool.query(
        `SELECT id FROM neon_auth."user" WHERE LOWER(email) = $1 LIMIT 1`,
        [email]
      );
      if (existingAuth.rows[0]) {
        authUserId = existingAuth.rows[0].id;
      } else {
        throw new Error(authData?.message || authData?.error || `Neon Auth create failed (${authRes.status})`);
      }
    }

    const res = await pool.query(
      `INSERT INTO public.users (auth_user_id, email, full_name, role, account_status, is_disabled)
       VALUES ($1, $2, $3, $4, 'active', FALSE)
       ON CONFLICT (email) DO UPDATE
         SET auth_user_id = COALESCE(public.users.auth_user_id, EXCLUDED.auth_user_id),
             full_name = EXCLUDED.full_name,
             role = EXCLUDED.role,
             is_disabled = FALSE,
             account_status = 'active',
             archived_at = NULL,
             updated_at = NOW()
       RETURNING id, email, full_name, role, auth_user_id`,
      [authUserId, email, fullName, roleArg]
    );

    console.log("Account ready:", res.rows[0]);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Create admin failed:", err);
  process.exit(1);
});
