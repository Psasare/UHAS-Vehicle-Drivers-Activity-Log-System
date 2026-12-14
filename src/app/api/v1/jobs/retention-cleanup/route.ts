import { NextResponse } from "next/server";
import { ADMIN_MANAGER_ROLES, requireRole } from "@/lib/auth/rbac";
import { runRetentionCleanup } from "@/lib/jobs";
import { optionalNumber } from "@/lib/validation";

export const dynamic = "force-dynamic";

function isAuthorizedCron(request: Request): boolean {
  const configured = process.env.CRON_SECRET;
  const provided = request.headers.get("x-cron-secret");
  return Boolean(configured && provided && provided === configured);
}

export async function POST(request: Request) {
  let actor: { id: string; role: string } | undefined;

  if (!isAuthorizedCron(request)) {
    const authResult = await requireRole(ADMIN_MANAGER_ROLES);
    if (!authResult.ok) return authResult.response;
    actor = { id: authResult.user.id, role: authResult.user.role };
  }

  const body = await request.json().catch(() => ({}));
  const months = optionalNumber(body?.retention_months) ?? Number(process.env.RETENTION_MONTHS || "12");
  const result = await runRetentionCleanup(months, actor, request);
  return NextResponse.json({ ok: true, ...result });
}
