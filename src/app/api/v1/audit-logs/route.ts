import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/rbac";
import { buildAuditLogsCsv, queryAuditLogs } from "@/lib/audit-query";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authResult = await requireRole(["fleet_officer", "it_admin", "management_auditor"]);
  if (!authResult.ok) return authResult.response;

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format");
  const isCsv = format === "csv";

  const rawLimit = Number(searchParams.get("limit") ?? (isCsv ? "200" : "50"));
  const rawPage = Number(searchParams.get("page") ?? "1");

  const result = await queryAuditLogs({
    q: searchParams.get("q"),
    action: searchParams.get("action"),
    entityType: searchParams.get("entity_type"),
    role: searchParams.get("role"),
    from: searchParams.get("from"),
    to: searchParams.get("to"),
    page: Number.isFinite(rawPage) ? rawPage : 1,
    limit: Number.isFinite(rawLimit) ? rawLimit : 50,
  });

  if (isCsv) {
    const csv = buildAuditLogsCsv(result.audit_logs);
    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="uhas-audit-trail-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json(result);
}
