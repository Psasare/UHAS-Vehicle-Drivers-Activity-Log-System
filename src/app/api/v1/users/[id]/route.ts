import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  ADMIN_MANAGER_ROLES,
  isPgForeignKeyViolation,
  isPgUniqueViolation,
  requireRole,
  type UserRole,
} from "@/lib/auth/rbac";
import { PROTECTED_ADMIN_ROLES } from "@/lib/auth/roles";
import { revokeNeonAuthSessions, rollbackNeonAuthUser } from "@/lib/auth/provision";
import { isUuid, optionalDateString, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

const ALL_ROLES = new Set<UserRole>([
  "driver",
  "fleet_officer",
  "department_head",
  "management_auditor",
  "it_admin",
  "supervisory_admin",
]);

const GENDERS = new Set(["male", "female", "other", "prefer_not_to_say"]);
const ACCOUNT_STATUSES = new Set(["active", "on_leave", "suspended"]);

function checkAdminModificationAccess(actorRole: UserRole, actorId: string, targetRole: UserRole, targetId: string) {
  if (targetId === actorId) return null;

  if (targetRole === "supervisory_admin") {
    return "Supervisory Admin accounts cannot be edited or removed by other accounts.";
  }

  if (PROTECTED_ADMIN_ROLES.has(targetRole) && actorRole !== "supervisory_admin") {
    return "Only a Supervisory Admin can edit, disable, or remove administrator accounts.";
  }

  return null;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const actor = authResult.user;
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid user id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);

  const fullName = optionalString(body.full_name);
  const phoneNumber = optionalString(body.phone_number);
  const staffId = optionalString(body.staff_id)?.toUpperCase() ?? null;
  const gender = optionalString(body.gender);
  const role = optionalString(body.role) as UserRole | null;
  const departmentId = optionalString(body.department_id);
  const accountStatus = optionalString(body.account_status);
  const isDisabled = typeof body.is_disabled === "boolean" ? body.is_disabled : null;
  const licenseNumber = optionalString(body.license_number)?.toUpperCase() ?? null;
  const licenseClass = optionalString(body.license_class)?.toUpperCase() ?? null;
  const licenseExpiryDate = optionalDateString(body.license_expiry_date);

  if (has("full_name") && !fullName) {
    return NextResponse.json({ error: "Full name cannot be empty." }, { status: 400 });
  }
  if (gender && !GENDERS.has(gender)) {
    return NextResponse.json({ error: "Invalid gender value." }, { status: 400 });
  }
  if (role && !ALL_ROLES.has(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }
  if (accountStatus && !ACCOUNT_STATUSES.has(accountStatus)) {
    return NextResponse.json({ error: "Invalid account_status." }, { status: 400 });
  }
  if (departmentId && !isUuid(departmentId)) {
    return NextResponse.json({ error: "Invalid department_id." }, { status: 400 });
  }
  if (id === actor.id && (isDisabled === true || accountStatus === "suspended")) {
    return NextResponse.json(
      { error: "You cannot disable or suspend your own active admin account." },
      { status: 400 }
    );
  }

  try {
    let authUserToRevoke: string | null = null;

    const updated = await withTransaction(async (client) => {
      const existing = await client.query<{
        id: string;
        auth_user_id: string | null;
        full_name: string;
        email: string | null;
        phone_number: string | null;
        staff_id: string | null;
        gender: string | null;
        role: UserRole;
        department_id: string | null;
        account_status: string;
        is_disabled: boolean;
        license_number: string | null;
        license_class: string | null;
        license_expiry_date: string | null;
      }>(
        `SELECT u.id, u.auth_user_id, u.full_name, u.email, u.phone_number, u.staff_id, u.gender,
                u.role, u.department_id, u.account_status, u.is_disabled,
                dp.license_number, dp.license_class, dp.license_expiry_date::text
         FROM public.users u
         LEFT JOIN public.driver_profiles dp ON dp.user_id = u.id
         WHERE u.id = $1 AND u.archived_at IS NULL`,
        [id]
      );
      if (!existing.rows[0]) return { kind: "not_found" as const };

      const target = existing.rows[0];
      if (role && role !== target.role) {
        return { kind: "role_locked" as const };
      }

      const accessError = checkAdminModificationAccess(actor.role, actor.id, target.role, id);
      if (accessError) {
        return { kind: "forbidden" as const, message: accessError };
      }

      const nextFullName = has("full_name") ? fullName! : target.full_name;
      const nextPhone = has("phone_number") ? phoneNumber : target.phone_number;
      const nextStaffId = has("staff_id") ? staffId : target.staff_id;
      const nextGender = has("gender") ? gender : target.gender;
      const nextRole = target.role;
      const nextDepartmentId = has("department_id") ? departmentId : target.department_id;
      if (nextRole === "driver") {
        if (!nextDepartmentId) {
          return { kind: "missing_department" as const };
        }
        const deptCheck = await client.query<{ id: string }>(
          `SELECT id FROM public.departments WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
          [nextDepartmentId]
        );
        if (!deptCheck.rows[0]) {
          return { kind: "missing_department" as const };
        }
      }
      const nextDisabled = isDisabled ?? target.is_disabled;
      const nextStatus = accountStatus ?? (nextDisabled ? "suspended" : "active");

      const { rows } = await client.query(
        `UPDATE public.users
         SET full_name = $2,
             phone_number = $3,
             staff_id = $4,
             gender = $5,
             role = $6,
             department_id = $7,
             account_status = $8,
             is_disabled = $9,
             updated_at = NOW()
         WHERE id = $1 AND archived_at IS NULL
         RETURNING id, auth_user_id, staff_id, phone_number, email, full_name, gender, role, department_id, account_status, is_disabled`,
        [id, nextFullName, nextPhone, nextStaffId, nextGender, nextRole, nextDepartmentId, nextStatus, nextDisabled]
      );

      if (target.auth_user_id && nextFullName !== target.full_name) {
        await client.query(`UPDATE neon_auth."user" SET name = $2 WHERE id = $1`, [
          target.auth_user_id,
          nextFullName,
        ]);
      }

      if (nextRole === "driver" && (licenseNumber || licenseClass || licenseExpiryDate)) {
        if (target.license_number) {
          await client.query(
            `UPDATE public.driver_profiles
             SET license_number = COALESCE($2, license_number),
                 license_class = COALESCE($3, license_class),
                 license_expiry_date = COALESCE($4, license_expiry_date),
                 updated_at = NOW()
             WHERE user_id = $1`,
            [id, licenseNumber, licenseClass, licenseExpiryDate]
          );
        } else if (licenseNumber && licenseClass && licenseExpiryDate) {
          await client.query(
            `INSERT INTO public.driver_profiles (user_id, license_number, license_class, license_expiry_date)
             VALUES ($1, $2, $3, $4)`,
            [id, licenseNumber, licenseClass, licenseExpiryDate]
          );
        }
      }

      if (nextDisabled && target.auth_user_id) {
        authUserToRevoke = target.auth_user_id;
      }

      const nextLicenseNumber =
        nextRole === "driver" && licenseNumber ? licenseNumber : target.license_number;
      const nextLicenseClass =
        nextRole === "driver" && licenseClass ? licenseClass : target.license_class;
      const nextLicenseExpiry =
        nextRole === "driver" && licenseExpiryDate ? licenseExpiryDate : target.license_expiry_date;

      const auditAction =
        nextDisabled && !target.is_disabled
          ? "LOCK_USER"
          : !nextDisabled && target.is_disabled
            ? "UNLOCK_USER"
            : "UPDATE";

      await recordAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: auditAction,
          entityType: "user",
          entityId: id,
          beforeData: {
            full_name: target.full_name,
            phone_number: target.phone_number,
            staff_id: target.staff_id,
            gender: target.gender,
            role: target.role,
            department_id: target.department_id,
            account_status: target.account_status,
            is_disabled: target.is_disabled,
            license_number: target.license_number,
            license_class: target.license_class,
            license_expiry_date: target.license_expiry_date,
          },
          afterData: {
            full_name: rows[0].full_name,
            phone_number: rows[0].phone_number,
            staff_id: rows[0].staff_id,
            gender: rows[0].gender,
            role: rows[0].role,
            department_id: rows[0].department_id,
            account_status: rows[0].account_status,
            is_disabled: rows[0].is_disabled,
            license_number: nextLicenseNumber,
            license_class: nextLicenseClass,
            license_expiry_date: nextLicenseExpiry,
          },
          request,
        },
        client
      );

      return { kind: "ok" as const, user: rows[0] };
    });

    if (updated.kind === "not_found") {
      return NextResponse.json({ error: "User account not found." }, { status: 404 });
    }
    if (updated.kind === "role_locked") {
      return NextResponse.json(
        { error: "Account roles cannot be changed after creation." },
        { status: 400 }
      );
    }
    if (updated.kind === "forbidden") {
      return NextResponse.json({ error: updated.message }, { status: 403 });
    }
    if (updated.kind === "missing_department") {
      return NextResponse.json(
        { error: "A driver must be assigned to an active UHAS unit, department, directorate, or institute." },
        { status: 400 }
      );
    }

    if (authUserToRevoke) {
      await revokeNeonAuthSessions(authUserToRevoke);
    }

    return NextResponse.json({ user: updated.user });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      return NextResponse.json(
        { error: "That phone number, staff ID, or license number is already assigned to another account." },
        { status: 409 }
      );
    }
    if (isPgForeignKeyViolation(err)) {
      return NextResponse.json({ error: "Selected department does not exist." }, { status: 400 });
    }
    throw err;
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const actor = authResult.user;
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid user id." }, { status: 400 });
  }
  if (id === actor.id) {
    return NextResponse.json({ error: "You cannot remove your own active account." }, { status: 400 });
  }

  let authUserToRemove: string | null = null;

  const result = await withTransaction(async (client) => {
    const existing = await client.query<{
      id: string;
      auth_user_id: string | null;
      full_name: string;
      email: string | null;
      phone_number: string | null;
      staff_id: string | null;
      role: UserRole;
      department_id: string | null;
      account_status: string;
      is_disabled: boolean;
    }>(
      `SELECT id, auth_user_id, full_name, email, phone_number, staff_id, role, department_id, account_status, is_disabled
       FROM public.users
       WHERE id = $1 AND archived_at IS NULL
       LIMIT 1`,
      [id]
    );
    if (!existing.rows[0]) return { kind: "not_found" as const };
    const target = existing.rows[0];

    const accessError = checkAdminModificationAccess(actor.role, actor.id, target.role, id);
    if (accessError) {
      return { kind: "forbidden" as const, message: accessError };
    }

    const openShift = await client.query(
      `SELECT id FROM public.daily_shifts WHERE driver_id = $1 AND status = 'open' AND archived_at IS NULL LIMIT 1`,
      [id]
    );
    if (openShift.rows[0]) {
      return { kind: "open_shift" as const };
    }

    await client.query(
      `UPDATE public.vehicles SET assigned_driver_id = NULL, updated_at = NOW() WHERE assigned_driver_id = $1`,
      [id]
    );
    await client.query(`DELETE FROM public.sessions WHERE user_id = $1`, [id]);
    await client.query(`DELETE FROM public.push_subscriptions WHERE user_id = $1`, [id]);
    await client.query(`UPDATE public.alerts SET target_user_id = NULL WHERE target_user_id = $1`, [id]);

    // Check whether immutable history or operational tables still reference this user ID
    const refsRes = await client.query<{ has_refs: boolean }>(
      `SELECT (
         EXISTS (SELECT 1 FROM public.daily_shifts WHERE driver_id = $1)
         OR EXISTS (SELECT 1 FROM public.trips WHERE driver_id = $1)
         OR EXISTS (SELECT 1 FROM public.fuel_entries WHERE driver_id = $1 OR reviewed_by = $1)
         OR EXISTS (SELECT 1 FROM public.maintenance_entries WHERE reported_by_driver_id = $1 OR reviewed_by = $1)
         OR EXISTS (SELECT 1 FROM public.anomaly_flags WHERE driver_id = $1 OR resolved_by = $1)
         OR EXISTS (SELECT 1 FROM public.audit_logs WHERE actor_id = $1)
       ) AS has_refs`,
      [id]
    );
    const hasHistoryRefs = Boolean(refsRes.rows[0]?.has_refs);

    await client.query(`DELETE FROM public.driver_profiles WHERE user_id = $1`, [id]);

    let deletionMode: "hard_deleted" | "archived_and_purged_credentials" = "hard_deleted";
    if (hasHistoryRefs) {
      deletionMode = "archived_and_purged_credentials";
      await client.query(
        `UPDATE public.users
         SET archived_at = NOW(),
             is_disabled = TRUE,
             account_status = 'suspended',
             auth_user_id = NULL,
             email = NULL,
             phone_number = NULL,
             staff_id = NULL,
             updated_at = NOW()
         WHERE id = $1 AND archived_at IS NULL`,
        [id]
      );
    } else {
      await client.query(`DELETE FROM public.users WHERE id = $1`, [id]);
    }

    authUserToRemove = target.auth_user_id;

    await recordAuditLog(
      {
        actorId: actor.id,
        actorRole: actor.role,
        action: "USER_REMOVE",
        entityType: "user",
        entityId: id,
        beforeData: {
          full_name: target.full_name,
          email: target.email,
          phone_number: target.phone_number,
          staff_id: target.staff_id,
          role: target.role,
          department_id: target.department_id,
          account_status: target.account_status,
          is_disabled: target.is_disabled,
        },
        afterData: {
          full_name: target.full_name,
          email: target.email,
          role: target.role,
          deleted: true,
          deletion_mode: deletionMode,
        },
        request,
      },
      client
    );

    return {
      kind: "ok" as const,
      user: {
        id: target.id,
        full_name: target.full_name,
        email: target.email,
        role: target.role,
        deletion_mode: deletionMode,
      },
    };
  });

  if (result.kind === "not_found") {
    return NextResponse.json({ error: "User account not found." }, { status: 404 });
  }
  if (result.kind === "forbidden") {
    return NextResponse.json({ error: result.message }, { status: 403 });
  }
  if (result.kind === "open_shift") {
    return NextResponse.json(
      { error: "Cannot remove this account while the driver has an open shift." },
      { status: 409 }
    );
  }

  if (authUserToRemove) {
    await rollbackNeonAuthUser(authUserToRemove);
  }

  return NextResponse.json({ user: result.user });
}
