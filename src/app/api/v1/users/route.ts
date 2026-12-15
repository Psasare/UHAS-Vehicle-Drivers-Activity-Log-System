import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  ADMIN_MANAGER_ROLES,
  isPgForeignKeyViolation,
  isPgUniqueViolation,
  requireRole,
  type UserRole,
} from "@/lib/auth/rbac";
import { provisionNeonAuthUser, rollbackNeonAuthUser } from "@/lib/auth/provision";
import { DomainError } from "@/lib/driver-logic";
import { isUuid, nonEmptyString, optionalDateString, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

const ALL_ROLES = new Set<UserRole>([
  "driver",
  "fleet_officer",
  "department_head",
  "management_auditor",
  "it_admin",
  "supervisory_admin",
]);

const FLEET_OFFICER_ASSIGNABLE_ROLES = new Set<UserRole>([
  "driver",
  "department_head",
  "management_auditor",
]);

export async function GET() {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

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
       dp.license_expiry_date::text,
       u.created_at::text,
       u.updated_at::text
     FROM public.users u
     LEFT JOIN public.departments d ON d.id = u.department_id AND d.archived_at IS NULL
     LEFT JOIN public.driver_profiles dp ON dp.user_id = u.id
     WHERE u.archived_at IS NULL
     ORDER BY
       CASE u.role
         WHEN 'supervisory_admin' THEN 0
         WHEN 'it_admin' THEN 1
         WHEN 'fleet_officer' THEN 2
         WHEN 'department_head' THEN 3
         WHEN 'management_auditor' THEN 4
         ELSE 5
       END,
       u.full_name ASC`
  );

  return NextResponse.json({ users: rows });
}

export async function POST(request: Request) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const actor = authResult.user;
  const body = await request.json().catch(() => null);

  const fullName = nonEmptyString(body?.full_name);
  const emailRaw = nonEmptyString(body?.email);
  const email = emailRaw ? emailRaw.toLowerCase() : null;
  const password = typeof body?.password === "string" ? body.password : "";
  const role = nonEmptyString(body?.role) as UserRole | null;
  const departmentId = optionalString(body?.department_id);
  const phoneNumber = optionalString(body?.phone_number);
  const staffId = optionalString(body?.staff_id)?.toUpperCase() ?? null;
  const licenseNumber = optionalString(body?.license_number)?.toUpperCase() ?? null;
  const licenseClass = optionalString(body?.license_class)?.toUpperCase() ?? null;
  const licenseExpiryDate = optionalDateString(body?.license_expiry_date);

  if (!fullName || !email || !email.includes("@")) {
    return NextResponse.json({ error: "Valid full_name and email address are required." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Initial password must be at least 8 characters." }, { status: 400 });
  }
  if (!role || !ALL_ROLES.has(role)) {
    return NextResponse.json(
      { error: "role must be one of driver, fleet_officer, department_head, management_auditor, it_admin, or supervisory_admin." },
      { status: 400 }
    );
  }
  if (role === "supervisory_admin" && actor.role !== "supervisory_admin") {
    return NextResponse.json(
      { error: "Only a Supervisory Admin can assign another Supervisory Admin account." },
      { status: 403 }
    );
  }
  if (
    actor.role !== "supervisory_admin" &&
    actor.role !== "it_admin" &&
    !FLEET_OFFICER_ASSIGNABLE_ROLES.has(role)
  ) {
    return NextResponse.json(
      { error: "Only a Supervisory Admin or IT Admin can assign admin or fleet officer accounts." },
      { status: 403 }
    );
  }
  if (departmentId && !isUuid(departmentId)) {
    return NextResponse.json({ error: "Invalid department_id." }, { status: 400 });
  }
  if (role === "driver" && !departmentId) {
    return NextResponse.json(
      { error: "Create and select a UHAS unit, department, directorate, or institute before assigning a driver." },
      { status: 400 }
    );
  }
  if (departmentId) {
    const deptCheck = await query<{ id: string }>(
      `SELECT id FROM public.departments WHERE id = $1 AND archived_at IS NULL LIMIT 1`,
      [departmentId]
    );
    if (!deptCheck.rows[0]) {
      return NextResponse.json(
        { error: "Selected unit, department, directorate, or institute does not exist or is archived." },
        { status: 400 }
      );
    }
  }

  // Check if an active user with this email already exists before calling Neon Auth
  const existingUser = await query<{ id: string }>(
    `SELECT id FROM public.users WHERE LOWER(email) = $1 AND archived_at IS NULL LIMIT 1`,
    [email]
  );
  if (existingUser.rows[0]) {
    return NextResponse.json({ error: "A user account with this email already exists." }, { status: 409 });
  }

  const origin = request.headers.get("origin") || new URL(request.url).origin;
  let provisionedAuthUserId: string | null = null;

  try {
    const provisioned = await provisionNeonAuthUser({
      name: fullName,
      email,
      password,
      origin,
    });
    provisionedAuthUserId = provisioned.authUserId;

    const created = await withTransaction(async (client) => {
      const userRes = await client.query(
        `INSERT INTO public.users (
           auth_user_id, staff_id, phone_number, email, full_name, role, department_id, account_status, is_disabled
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', FALSE)
         RETURNING id, auth_user_id, staff_id, phone_number, email, full_name, role, department_id, account_status, is_disabled, created_at::text`,
        [provisionedAuthUserId, staffId, phoneNumber, email, fullName, role, departmentId]
      );

      const newUser = userRes.rows[0];

      if (role === "driver" && licenseNumber && licenseClass && licenseExpiryDate) {
        await client.query(
          `INSERT INTO public.driver_profiles (user_id, license_number, license_class, license_expiry_date)
           VALUES ($1, $2, $3, $4)`,
          [newUser.id, licenseNumber, licenseClass, licenseExpiryDate]
        );
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: "USER_PROVISION",
          entityType: "user",
          entityId: newUser.id,
          afterData: {
            email: newUser.email,
            full_name: newUser.full_name,
            role: newUser.role,
            department_id: newUser.department_id,
          },
          request,
        },
        client
      );

      return newUser;
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    if (provisionedAuthUserId) {
      await rollbackNeonAuthUser(provisionedAuthUserId);
    }
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (isPgUniqueViolation(err)) {
      return NextResponse.json(
        { error: "A user with that email, phone number, staff ID, or license number already exists." },
        { status: 409 }
      );
    }
    if (isPgForeignKeyViolation(err)) {
      return NextResponse.json({ error: "Selected department does not exist." }, { status: 400 });
    }
    throw err;
  }
}
