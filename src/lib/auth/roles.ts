export type RoleCode =
  | "driver"
  | "fleet_officer"
  | "department_head"
  | "management_auditor"
  | "it_admin"
  | "supervisory_admin";

export const ROLE_LABELS: Record<RoleCode, string> = {
  supervisory_admin: "Supervisory Admin",
  it_admin: "IT Admin",
  fleet_officer: "Fleet Officer",
  department_head: "Department Head",
  management_auditor: "Management / Auditor",
  driver: "Driver",
};

export const ADMIN_PORTAL_ROLES = new Set<string>([
  "supervisory_admin",
  "it_admin",
  "fleet_officer",
  "department_head",
  "management_auditor",
]);

export const PROTECTED_ADMIN_ROLES = new Set<string>([
  "supervisory_admin",
  "it_admin",
  "fleet_officer",
]);

export function formatRoleLabel(role: string | null | undefined): string {
  if (!role) return "-";
  if (role in ROLE_LABELS) {
    return ROLE_LABELS[role as RoleCode];
  }
  return role.replaceAll("_", " ");
}
