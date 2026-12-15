import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES, requireRole, type UserRole } from "@/lib/auth/rbac";
import { PROTECTED_ADMIN_ROLES } from "@/lib/auth/roles";
import { provisionNeonAuthUser, revokeNeonAuthSessions } from "@/lib/auth/provision";
import { DomainError } from "@/lib/driver-logic";
import { query } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }

  const actor = authResult.user;
  if (actor.id === id) {
    return NextResponse.json(
      { error: "Change your own password from the My Profile page." },
      { status: 400 }
    );
  }

  const body = await request.json().catch(() => null);
  const newPassword = typeof body?.password === "string" ? body.password : "";
  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: "Temporary password must be at least 8 characters." },
      { status: 400 }
    );
  }

  const targetRes = await query<{
    id: string;
    auth_user_id: string | null;
    email: string | null;
    full_name: string;
    role: UserRole;
  }>(
    `SELECT id, auth_user_id, email, full_name, role
     FROM public.users
     WHERE id = $1 AND archived_at IS NULL
     LIMIT 1`,
    [id]
  );

  const target = targetRes.rows[0];
  if (!target) {
    return NextResponse.json({ error: "User account not found." }, { status: 404 });
  }

  if (target.role === "supervisory_admin") {
    return NextResponse.json(
      { error: "Supervisory Admin accounts cannot have their password reset by another user." },
      { status: 403 }
    );
  }

  if (PROTECTED_ADMIN_ROLES.has(target.role) && actor.role !== "supervisory_admin") {
    return NextResponse.json(
      { error: "Only a Supervisory Admin can reset an administrator account password." },
      { status: 403 }
    );
  }

  let provisionedNewLogin = false;

  try {
    if (!target.auth_user_id) {
      if (!target.email) {
        return NextResponse.json(
          { error: "Add an email address to this user's personal details before provisioning login credentials." },
          { status: 400 }
        );
      }
      const origin = new URL(request.url).origin;
      const provisioned = await provisionNeonAuthUser({
        name: target.full_name,
        email: target.email.toLowerCase(),
        password: newPassword,
        origin,
      });
      await query(
        `UPDATE public.users
         SET auth_user_id = $2, updated_at = NOW()
         WHERE id = $1`,
        [target.id, provisioned.authUserId]
      );
      provisionedNewLogin = true;
    } else {
      // Ensure the authenticated admin actor holds the Better Auth admin role so setUserPassword is authorized
      if (actor.auth_user_id) {
        await query(
          `UPDATE neon_auth."user"
           SET role = 'admin'
           WHERE id = $1 AND COALESCE(role, '') <> 'admin'`,
          [actor.auth_user_id]
        );
      }

      const adminApi = auth.admin as {
        setUserPassword: (input: {
          userId: string;
          newPassword: string;
        }) => Promise<{ data?: unknown; error?: { message?: string } | null }>;
      };

      const result = await adminApi.setUserPassword({
        userId: target.auth_user_id,
        newPassword,
      });

      if (result.error) {
        return NextResponse.json(
          { error: result.error.message || "Could not update password in authentication service." },
          { status: 502 }
        );
      }

      await revokeNeonAuthSessions(target.auth_user_id);
    }

    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: "ADMIN_PASSWORD_RESET",
      entityType: "user",
      entityId: target.id,
      afterData: {
        target_email: target.email,
        target_role: target.role,
        provisioned_new_login: provisionedNewLogin,
        sessions_revoked: true,
      },
      request,
    });

    return NextResponse.json({
      ok: true,
      provisioned_new_login: provisionedNewLogin,
      email: target.email,
      full_name: target.full_name,
    });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
