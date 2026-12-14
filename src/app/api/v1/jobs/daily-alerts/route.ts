import { NextResponse } from "next/server";
import { ADMIN_MANAGER_ROLES, requireRole } from "@/lib/auth/rbac";
import { runDailyAlerts } from "@/lib/jobs";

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

  const summary = await runDailyAlerts(actor, request);
  return NextResponse.json({ ok: true, summary });
}
