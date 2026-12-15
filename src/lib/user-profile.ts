import { query } from "@/lib/db";

export interface FullUserProfile {
  id: string;
  staff_id: string | null;
  phone_number: string | null;
  email: string | null;
  full_name: string;
  gender: string | null;
  role: string;
  department_id: string | null;
  department_name: string | null;
  account_status: string;
  passport_photo_key: string | null;
  license_number: string | null;
  license_class: string | null;
  license_expiry_date: string | null;
}

export async function getFullUserProfile(userId: string): Promise<FullUserProfile | null> {
  const res = await query<FullUserProfile>(
    `SELECT
       u.id,
       u.staff_id,
       u.phone_number,
       u.email,
       u.full_name,
       u.gender,
       u.role,
       u.department_id,
       d.name AS department_name,
       u.account_status,
       COALESCE(u.passport_photo_key, dp.passport_photo_key) AS passport_photo_key,
       dp.license_number,
       dp.license_class,
       dp.license_expiry_date::text
     FROM public.users u
     LEFT JOIN public.departments d ON d.id = u.department_id AND d.archived_at IS NULL
     LEFT JOIN public.driver_profiles dp ON dp.user_id = u.id
     WHERE u.id = $1 AND u.archived_at IS NULL
     LIMIT 1`,
    [userId]
  );

  return res.rows[0] ?? null;
}
