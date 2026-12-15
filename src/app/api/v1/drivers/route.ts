import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  ADMIN_MANAGER_ROLES,
  isPgForeignKeyViolation,
  isPgUniqueViolation,
  requireAuthUser,
  requireRole,
} from "@/lib/auth/rbac";
import { provisionNeonAuthUser, rollbackNeonAuthUser } from "@/lib/auth/provision";
import { DomainError } from "@/lib/driver-logic";
import { isUuid, nonEmptyString, optionalDateString, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

const GENDERS = new Set(["male", "female", "other", "prefer_not_to_say"]);
const ACCOUNT_STATUSES = new Set(["active", "on_leave", "suspended"]);

export async function GET() {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;
  const params: unknown[] = [];
  let scopeSql = "";

  if (user.role === "driver") {
    params.push(user.id);
    scopeSql = `AND u.id = $${params.length}`;
  } else if (user.role === "department_head") {
    if (!user.department_id) {
      return NextResponse.json({ drivers: [] });
    }
    params.push(user.department_id);
    scopeSql = `AND u.department_id = $${params.length}`;
  }

  const { rows } = await query(
    `SELECT
       u.id,
       u.auth_user_id,
       u.staff_id,
       u.phone_number,
       u.email,
       u.full_name,
       u.gender,
       u.role,
       u.department_id,
       d.name AS department_name,
       u.account_status,
       u.is_disabled,
       dp.license_number,
       dp.license_class,
       dp.license_expiry_date,
       v.id AS assigned_vehicle_id,
       v.registration_number AS assigned_vehicle_reg,
       u.created_at,
       u.updated_at
     FROM public.users u
     LEFT JOIN public.driver_profiles dp ON dp.user_id = u.id
     LEFT JOIN public.departments d ON d.id = u.department_id AND d.archived_at IS NULL
     LEFT JOIN public.vehicles v ON v.assigned_driver_id = u.id AND v.archived_at IS NULL
     WHERE u.role = 'driver' AND u.archived_at IS NULL ${scopeSql}
     ORDER BY u.full_name ASC`,
    params
  );

  return NextResponse.json({ drivers: rows });
}

export async function POST(request: Request) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const body = await request.json().catch(() => null);
  const fullName = nonEmptyString(body?.full_name);
  const phoneNumber = nonEmptyString(body?.phone_number);
  const email = optionalString(body?.email)?.toLowerCase() ?? null;
  const password = typeof body?.password === "string" ? body.password : "";
  const staffId = optionalString(body?.staff_id)?.toUpperCase() ?? null;
  const gender = optionalString(body?.gender);
  const departmentId = optionalString(body?.department_id);
  const accountStatus = nonEmptyString(body?.account_status) ?? "active";
  const licenseNumber = nonEmptyString(body?.license_number)?.toUpperCase() ?? null;
  const licenseClass = nonEmptyString(body?.license_class)?.toUpperCase() ?? null;
  const licenseExpiryDate = optionalDateString(body?.license_expiry_date);

  if (
    !fullName ||
    !phoneNumber ||
    !email ||
    !email.includes("@") ||
    password.length < 8 ||
    !licenseNumber ||
    !licenseClass ||
    !licenseExpiryDate ||
    (gender && !GENDERS.has(gender)) ||
    !ACCOUNT_STATUSES.has(accountStatus) ||
    !departmentId ||
    !isUuid(departmentId)
  ) {
    return NextResponse.json(
      {
        error:
          "full_name, phone_number, valid email, password (min 8 chars), an active unit/department/institute (department_id), license_number, license_class, and license_expiry_date (YYYY-MM-DD) are required.",
      },
      { status: 400 }
    );
  }

  const deptCheck = await query<{ id: string }>(
    `SELECT id FROM public.departments WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
    [departmentId]
  );
  if (!deptCheck.rows[0]) {
    return NextResponse.json(
      { error: "Create and select an active UHAS unit, department, directorate, or institute before assigning a driver." },
      { status: 400 }
    );
  }

  const existing = await query<{ id: string }>(
    `SELECT id FROM public.users WHERE LOWER(email) = $1 AND archived_at IS NULL LIMIT 1`,
    [email]
  );
  if (existing.rows[0]) {
    return NextResponse.json({ error: "A user with that email address already exists." }, { status: 409 });
  }

  const origin = new URL(request.url).origin;
  let provisionedAuthUserId: string | null = null;

  try {
    const { authUserId } = await provisionNeonAuthUser({
      name: fullName,
      email,
      password,
      origin,
    });
    provisionedAuthUserId = authUserId;

    const created = await withTransaction(async (client) => {
      const userRes = await client.query(
        `INSERT INTO public.users (
           auth_user_id, staff_id, phone_number, email, full_name, gender, role, department_id, account_status, is_disabled
         )
         VALUES ($1, $2, $3, $4, $5, $6, 'driver', $7, $8, FALSE)
         RETURNING id, auth_user_id, staff_id, phone_number, email, full_name, gender, role, department_id, account_status, created_at`,
        [authUserId, staffId, phoneNumber, email, fullName, gender, departmentId, accountStatus]
      );
      const driver = userRes.rows[0];

      const profileRes = await client.query(
        `INSERT INTO public.driver_profiles (user_id, license_number, license_class, license_expiry_date)
         VALUES ($1, $2, $3, $4)
         RETURNING license_number, license_class, license_expiry_date`,
        [driver.id, licenseNumber, licenseClass, licenseExpiryDate]
      );

      const combined = { ...driver, ...profileRes.rows[0] };
      await recordAuditLog(
        {
          actorId: authResult.user.id,
          actorRole: authResult.user.role,
          action: "CREATE",
          entityType: "driver",
          entityId: driver.id,
          afterData: combined,
          request,
        },
        client
      );
      return combined;
    });

    return NextResponse.json({ driver: created }, { status: 201 });
  } catch (err) {
    if (provisionedAuthUserId) {
      await rollbackNeonAuthUser(provisionedAuthUserId);
    }
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    if (isPgUniqueViolation(err)) {
      return NextResponse.json(
        { error: "Staff ID, phone number, email, or driver license number already exists." },
        { status: 409 }
      );
    }
    if (isPgForeignKeyViolation(err)) {
      return NextResponse.json({ error: "Selected department was not found." }, { status: 400 });
    }
    throw err;
  }
}
