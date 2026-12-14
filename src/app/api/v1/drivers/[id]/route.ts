import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  ADMIN_MANAGER_ROLES,
  isPgForeignKeyViolation,
  isPgUniqueViolation,
  requireRole,
} from "@/lib/auth/rbac";
import { revokeNeonAuthSessions } from "@/lib/auth/provision";
import { isUuid, optionalDateString, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

const GENDERS = new Set(["male", "female", "other", "prefer_not_to_say"]);
const ACCOUNT_STATUSES = new Set(["active", "on_leave", "suspended"]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid driver id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);

  const fullName = optionalString(body.full_name);
  const phoneNumber = optionalString(body.phone_number);
  const email = optionalString(body.email)?.toLowerCase() ?? null;
  const staffId = optionalString(body.staff_id)?.toUpperCase() ?? null;
  const gender = optionalString(body.gender);
  const departmentId = optionalString(body.department_id);
  const accountStatus = optionalString(body.account_status);
  const isDisabled = typeof body.is_disabled === "boolean" ? body.is_disabled : null;
  const licenseNumber = optionalString(body.license_number)?.toUpperCase() ?? null;
  const licenseClass = optionalString(body.license_class)?.toUpperCase() ?? null;
  const licenseExpiryDate = optionalDateString(body.license_expiry_date);

  if (
    (gender && !GENDERS.has(gender)) ||
    (accountStatus && !ACCOUNT_STATUSES.has(accountStatus)) ||
    (departmentId && !isUuid(departmentId)) ||
    (has("full_name") && !fullName)
  ) {
    return NextResponse.json({ error: "Invalid driver update fields." }, { status: 400 });
  }

  try {
    let authUserToRevoke: string | null = null;

    const updated = await withTransaction(async (client) => {
      const existing = await client.query<{
        id: string;
        auth_user_id: string | null;
        staff_id: string | null;
        phone_number: string | null;
        email: string | null;
        full_name: string;
        gender: string | null;
        department_id: string | null;
        account_status: string;
        is_disabled: boolean;
        license_number: string | null;
        license_class: string | null;
        license_expiry_date: string | null;
      }>(
        `SELECT u.id, u.auth_user_id, u.staff_id, u.phone_number, u.email, u.full_name, u.gender, u.department_id,
                u.account_status, u.is_disabled, dp.license_number, dp.license_class, dp.license_expiry_date::text
         FROM public.users u
         LEFT JOIN public.driver_profiles dp ON dp.user_id = u.id
         WHERE u.id = $1 AND u.role = 'driver' AND u.archived_at IS NULL`,
        [id]
      );
      if (!existing.rows[0]) return null;
      const before = existing.rows[0];

      const nextFullName = has("full_name") ? fullName! : before.full_name;
      const nextPhone = has("phone_number") ? phoneNumber : before.phone_number;
      const nextEmail = has("email") ? email : before.email;
      const nextStaffId = has("staff_id") ? staffId : before.staff_id;
      const nextGender = has("gender") ? gender : before.gender;
      const nextDepartmentId = has("department_id") ? departmentId : before.department_id;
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
      const nextStatus = accountStatus ?? before.account_status;
      const nextDisabled = isDisabled ?? (accountStatus === "suspended" ? true : accountStatus === "active" ? false : before.is_disabled);

      const userRes = await client.query(
        `UPDATE public.users
         SET full_name = $2,
             phone_number = $3,
             email = $4,
             staff_id = $5,
             gender = $6,
             department_id = $7,
             account_status = $8,
             is_disabled = $9,
             updated_at = NOW()
         WHERE id = $1 AND role = 'driver' AND archived_at IS NULL
         RETURNING id, auth_user_id, staff_id, phone_number, email, full_name, gender, department_id, account_status, is_disabled`,
        [id, nextFullName, nextPhone, nextEmail, nextStaffId, nextGender, nextDepartmentId, nextStatus, nextDisabled]
      );

      if (before.auth_user_id && nextFullName !== before.full_name) {
        await client.query(`UPDATE neon_auth."user" SET name = $2 WHERE id = $1`, [
          before.auth_user_id,
          nextFullName,
        ]);
      }

      let profileRow = {
        license_number: before.license_number,
        license_class: before.license_class,
        license_expiry_date: before.license_expiry_date,
      };

      if (licenseNumber || licenseClass || licenseExpiryDate) {
        if (before.license_number) {
          const profRes = await client.query(
            `UPDATE public.driver_profiles
             SET license_number = COALESCE($2, license_number),
                 license_class = COALESCE($3, license_class),
                 license_expiry_date = COALESCE($4, license_expiry_date),
                 updated_at = NOW()
             WHERE user_id = $1
             RETURNING license_number, license_class, license_expiry_date::text`,
            [id, licenseNumber, licenseClass, licenseExpiryDate]
          );
          profileRow = profRes.rows[0];
        } else if (licenseNumber && licenseClass && licenseExpiryDate) {
          const profRes = await client.query(
            `INSERT INTO public.driver_profiles (user_id, license_number, license_class, license_expiry_date)
             VALUES ($1, $2, $3, $4)
             RETURNING license_number, license_class, license_expiry_date::text`,
            [id, licenseNumber, licenseClass, licenseExpiryDate]
          );
          profileRow = profRes.rows[0];
        }
      }

      if (nextDisabled) {
        await client.query(`UPDATE public.sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
          id,
        ]);
        if (before.auth_user_id) {
          authUserToRevoke = before.auth_user_id;
        }
      }

      const afterData = { ...userRes.rows[0], ...profileRow };
      await recordAuditLog(
        {
          actorId: authResult.user.id,
          actorRole: authResult.user.role,
          action: "UPDATE",
          entityType: "driver",
          entityId: id,
          beforeData: before,
          afterData,
          request,
        },
        client
      );
      return { kind: "ok" as const, driver: afterData };
    });

    if (!updated) {
      return NextResponse.json({ error: "Driver not found." }, { status: 404 });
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

    return NextResponse.json({ driver: updated.driver });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      return NextResponse.json(
        { error: "Staff ID, phone number, email, or license number already exists." },
        { status: 409 }
      );
    }
    if (isPgForeignKeyViolation(err)) {
      return NextResponse.json({ error: "Selected department not found." }, { status: 400 });
    }
    throw err;
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid driver id." }, { status: 400 });
  }

  let authUserToRevoke: string | null = null;
  const archived = await withTransaction(async (client) => {
    const { rows } = await client.query<{ id: string; auth_user_id: string | null; full_name: string; archived_at: string }>(
      `UPDATE public.users
       SET archived_at = NOW(), is_disabled = TRUE, updated_at = NOW()
       WHERE id = $1 AND role = 'driver' AND archived_at IS NULL
       RETURNING id, auth_user_id, full_name, archived_at::text`,
      [id]
    );
    if (!rows[0]) return null;
    authUserToRevoke = rows[0].auth_user_id;

    await client.query(`UPDATE public.vehicles SET assigned_driver_id = NULL WHERE assigned_driver_id = $1`, [id]);
    await client.query(`UPDATE public.sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [id]);

    await recordAuditLog(
      {
        actorId: authResult.user.id,
        actorRole: authResult.user.role,
        action: "ARCHIVE",
        entityType: "driver",
        entityId: id,
        beforeData: { archived_at: null },
        afterData: rows[0],
        request,
      },
      client
    );
    return rows[0];
  });

  if (!archived) {
    return NextResponse.json({ error: "Driver not found." }, { status: 404 });
  }
  if (authUserToRevoke) {
    await revokeNeonAuthSessions(authUserToRevoke);
  }
  return NextResponse.json({ driver: archived });
}
