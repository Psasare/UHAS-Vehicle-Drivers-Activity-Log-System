import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  ADMIN_MANAGER_ROLES,
  isPgForeignKeyViolation,
  isPgUniqueViolation,
  requireAuthUser,
} from "@/lib/auth/rbac";
import { parseMediaKey } from "@/lib/storage";
import { getFullUserProfile } from "@/lib/user-profile";
import { isUuid, nonEmptyString, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

const ALLOWED_GENDERS = new Set(["male", "female", "other", "prefer_not_to_say"]);

export async function GET() {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;

  const [profile, departmentsRes] = await Promise.all([
    getFullUserProfile(user.id),
    query(
      `SELECT id, name, org_type
       FROM public.departments
       WHERE archived_at IS NULL
       ORDER BY name ASC`
    ),
  ]);

  if (!profile) {
    return NextResponse.json({ error: "Profile not found." }, { status: 404 });
  }

  return NextResponse.json({
    profile,
    departments: departmentsRes.rows,
  });
}

export async function PATCH(request: Request) {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { user } = authResult;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);
  const fullName = has("full_name") ? nonEmptyString(body.full_name) : undefined;
  const phoneNumber = has("phone_number") ? optionalString(body.phone_number) : undefined;
  const staffId = has("staff_id") ? (optionalString(body.staff_id)?.toUpperCase() ?? null) : undefined;
  const gender = has("gender") ? optionalString(body.gender) : undefined;
  const hasDepartmentField = has("department_id");
  const requestedDepartmentId = hasDepartmentField ? optionalString(body.department_id) : undefined;
  const hasPhotoField = has("passport_photo_key");
  const requestedPhotoKey = hasPhotoField ? optionalString(body.passport_photo_key) : undefined;

  if (has("full_name") && !fullName) {
    return NextResponse.json({ error: "Full name is required." }, { status: 400 });
  }
  if (gender && !ALLOWED_GENDERS.has(gender)) {
    return NextResponse.json({ error: "Invalid gender value." }, { status: 400 });
  }
  if (requestedDepartmentId && !isUuid(requestedDepartmentId)) {
    return NextResponse.json({ error: "Invalid department_id." }, { status: 400 });
  }
  if (requestedPhotoKey) {
    const parsed = parseMediaKey(requestedPhotoKey);
    if (
      !parsed ||
      parsed.ownerUserId !== user.id ||
      (parsed.purpose !== "user_passport" && parsed.purpose !== "driver_passport")
    ) {
      return NextResponse.json({ error: "Invalid passport photo key." }, { status: 400 });
    }
  }

  const canChangeDepartment = ADMIN_MANAGER_ROLES.includes(user.role);

  try {
    const updatedId = await withTransaction(async (client) => {
      const beforeRes = await client.query<{
        id: string;
        auth_user_id: string | null;
        full_name: string;
        phone_number: string | null;
        staff_id: string | null;
        gender: string | null;
        department_id: string | null;
        passport_photo_key: string | null;
      }>(
        `SELECT id, auth_user_id, full_name, phone_number, staff_id, gender, department_id, passport_photo_key
         FROM public.users
         WHERE id = $1 AND archived_at IS NULL`,
        [user.id]
      );
      if (!beforeRes.rows[0]) return null;
      const before = beforeRes.rows[0];

      const nextFullName = fullName !== undefined ? fullName : before.full_name;
      const nextPhone = phoneNumber !== undefined ? phoneNumber : before.phone_number;
      const nextStaffId = staffId !== undefined ? staffId : before.staff_id;
      const nextGender = gender !== undefined ? gender : before.gender;
      const nextDepartmentId =
        canChangeDepartment && hasDepartmentField ? (requestedDepartmentId ?? null) : before.department_id;
      const nextPhotoKey = hasPhotoField ? (requestedPhotoKey ?? null) : before.passport_photo_key;

      const { rows } = await client.query(
        `UPDATE public.users
         SET full_name = $2,
             phone_number = $3,
             staff_id = $4,
             gender = $5,
             department_id = $6,
             passport_photo_key = $7,
             updated_at = NOW()
         WHERE id = $1 AND archived_at IS NULL
         RETURNING id, full_name, phone_number, staff_id, gender, department_id, passport_photo_key`,
        [user.id, nextFullName, nextPhone, nextStaffId, nextGender, nextDepartmentId, nextPhotoKey]
      );

      if (hasPhotoField) {
        await client.query(
          `UPDATE public.driver_profiles
           SET passport_photo_key = $2, updated_at = NOW()
           WHERE user_id = $1`,
          [user.id, nextPhotoKey]
        );
      }

      if (before.auth_user_id && nextFullName !== before.full_name) {
        await client.query(`UPDATE neon_auth."user" SET name = $2 WHERE id = $1`, [
          before.auth_user_id,
          nextFullName,
        ]);
      }

      await recordAuditLog(
        {
          actorId: user.id,
          actorRole: user.role,
          action: "PROFILE_UPDATE",
          entityType: "user",
          entityId: user.id,
          beforeData: {
            full_name: before.full_name,
            phone_number: before.phone_number,
            staff_id: before.staff_id,
            gender: before.gender,
            department_id: before.department_id,
            passport_photo_key: before.passport_photo_key,
          },
          afterData: {
            full_name: rows[0].full_name,
            phone_number: rows[0].phone_number,
            staff_id: rows[0].staff_id,
            gender: rows[0].gender,
            department_id: rows[0].department_id,
            passport_photo_key: rows[0].passport_photo_key,
          },
          request,
        },
        client
      );

      return rows[0].id as string;
    });

    if (!updatedId) {
      return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    }

    const fullProfile = await getFullUserProfile(updatedId);
    return NextResponse.json({ profile: fullProfile });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      return NextResponse.json(
        { error: "That phone number or staff ID is already assigned to another account." },
        { status: 409 }
      );
    }
    if (isPgForeignKeyViolation(err)) {
      return NextResponse.json({ error: "Selected department does not exist." }, { status: 400 });
    }
    throw err;
  }
}
