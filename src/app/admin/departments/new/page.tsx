import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { ADMIN_MANAGER_ROLES } from "@/lib/auth/rbac";
import { query, syncFleetUser } from "@/lib/db";
import { CreateDepartmentsBuilder } from "./create-departments-builder";

export const dynamic = "force-dynamic";

export default async function NewDepartmentsPage() {
  const { data: session } = await auth.getSession();
  const user = await syncFleetUser(session!.user);
  if (!ADMIN_MANAGER_ROLES.includes(user.role)) {
    redirect("/admin/departments");
  }

  const { rows } = await query<{ name: string; org_type: string; code: string | null }>(
    `SELECT name, org_type, code
     FROM public.departments
     WHERE archived_at IS NULL
     ORDER BY org_type ASC, name ASC`
  );

  return <CreateDepartmentsBuilder existingCount={rows.length} existingCodes={rows.map((r) => r.code).filter(Boolean) as string[]} />;
}
