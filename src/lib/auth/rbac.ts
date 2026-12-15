import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { syncFleetUser, type FleetUserRow } from "@/lib/db";

export type UserRole = FleetUserRow["role"];

export const SUPERVISORY_ROLES: UserRole[] = ["supervisory_admin"];
export const ADMIN_MANAGER_ROLES: UserRole[] = ["fleet_officer", "it_admin", "supervisory_admin"];
export const ADMIN_VIEW_ROLES: UserRole[] = [
  "fleet_officer",
  "it_admin",
  "supervisory_admin",
  "department_head",
  "management_auditor",
];

type AuthOk = { ok: true; user: FleetUserRow };
type AuthFail = { ok: false; response: NextResponse };

export async function requireAuthUser(): Promise<AuthOk | AuthFail> {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const fleetUser = await syncFleetUser(session.user);
  if (fleetUser.is_disabled || fleetUser.account_status === "suspended") {
    return {
      ok: false,
      response: NextResponse.json({ error: "Account is disabled or suspended." }, { status: 403 }),
    };
  }

  return { ok: true, user: fleetUser };
}

export async function requireRole(allowedRoles: UserRole[]): Promise<AuthOk | AuthFail> {
  const result = await requireAuthUser();
  if (!result.ok) return result;

  if (!allowedRoles.includes(result.user.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 }),
    };
  }

  return result;
}

export function isPgUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "23505";
}

export function isPgForeignKeyViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "23503";
}
