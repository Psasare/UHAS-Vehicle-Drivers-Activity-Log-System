import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/rbac";
import { recordAuditLog } from "@/lib/audit";
import { buildAuditLogsCsv, isAuditCategory, queryAuditLogs } from "@/lib/audit-query";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authResult = await requireRole(["fleet_officer", "it_admin", "supervisory_admin", "management_auditor"]);
  if (!authResult.ok) return authResult.response;

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") || "").toLowerCase();
  const isCsv = format === "csv";
  const isJsonDownload = format === "json";
  const isExport = isCsv || isJsonDownload;

  const rawLimit = Number(searchParams.get("limit") ?? (isExport ? "5000" : "50"));
  const rawPage = Number(searchParams.get("page") ?? "1");
  const rawCategory = searchParams.get("category");

  const filterParams = {
    q: searchParams.get("q"),
    action: searchParams.get("action"),
    entityType: searchParams.get("entity_type"),
    role: searchParams.get("role"),
    actorId: searchParams.get("actor_id"),
    entityId: searchParams.get("entity_id"),
    category: isAuditCategory(rawCategory) ? rawCategory : null,
    from: searchParams.get("from"),
    to: searchParams.get("to"),
  };

  const result = await queryAuditLogs({
    ...filterParams,
    page: isExport ? 1 : Number.isFinite(rawPage) ? rawPage : 1,
    limit: Number.isFinite(rawLimit) ? rawLimit : isExport ? 5000 : 50,
    maxLimit: isExport ? 5000 : 200,
  });

  if (isExport) {
    await recordAuditLog({
      actorId: authResult.user.id,
      actorRole: authResult.user.role,
      action: "AUDIT_LOG_EXPORT",
      entityType: "audit_log",
      afterData: {
        format,
        exported_rows: result.audit_logs.length,
        total_matching: result.total,
        filters: Object.fromEntries(
          Object.entries(filterParams).filter(([, v]) => v !== null && v !== undefined && v !== "")
        ),
      },
      request,
    });

    const stamp = new Date().toISOString().slice(0, 10);
    if (isCsv) {
      const csv = buildAuditLogsCsv(result.audit_logs);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="uhas-audit-trail-${stamp}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return new NextResponse(
      JSON.stringify(
        {
          exported_at: new Date().toISOString(),
          exported_by: authResult.user.email || authResult.user.full_name,
          total_matching: result.total,
          exported_rows: result.audit_logs.length,
          audit_logs: result.audit_logs,
        },
        null,
        2
      ),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="uhas-audit-trail-${stamp}.json"`,
          "Cache-Control": "no-store",
        },
      }
    );
  }

  return NextResponse.json(result);
}
