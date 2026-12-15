import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  ADMIN_MANAGER_ROLES,
  isPgUniqueViolation,
  requireAuthUser,
  requireRole,
} from "@/lib/auth/rbac";
import { nonEmptyString, optionalString } from "@/lib/validation";

export const dynamic = "force-dynamic";

const ORG_TYPES = new Set(["unit", "department", "directorate", "institute"]);

interface NormalizedOrgItem {
  name: string;
  org_type: string;
  code: string | null;
}

function normalizeItem(raw: unknown): NormalizedOrgItem | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = nonEmptyString(obj.name);
  const orgType = nonEmptyString(obj.org_type);
  const code = optionalString(obj.code)?.toUpperCase() ?? null;
  if (!name || !orgType || !ORG_TYPES.has(orgType)) return null;
  return { name, org_type: orgType, code };
}

export async function GET() {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const { rows } = await query(
    `SELECT
       d.id,
       d.name,
       d.org_type,
       d.code,
       (SELECT COUNT(*)::int FROM public.users u WHERE u.department_id = d.id AND u.role = 'driver' AND u.archived_at IS NULL) AS drivers_count,
       (SELECT COUNT(*)::int FROM public.users u WHERE u.department_id = d.id AND u.archived_at IS NULL) AS users_count,
       (SELECT COUNT(*)::int FROM public.vehicles v WHERE v.assigned_department_id = d.id AND v.archived_at IS NULL) AS vehicles_count,
       d.created_at,
       d.updated_at
     FROM public.departments d
     WHERE d.archived_at IS NULL
     ORDER BY d.org_type ASC, d.name ASC`
  );

  return NextResponse.json({ departments: rows });
}

export async function POST(request: Request) {
  const authResult = await requireRole(ADMIN_MANAGER_ROLES);
  if (!authResult.ok) return authResult.response;

  const body = await request.json().catch(() => null);
  const isBatch = Array.isArray(body?.items);

  if (isBatch) {
    const rawItems = body.items as unknown[];
    if (rawItems.length === 0 || rawItems.length > 100) {
      return NextResponse.json(
        { error: "Provide between 1 and 100 units, departments, directorates, or institutes." },
        { status: 400 }
      );
    }

    const items: NormalizedOrgItem[] = [];
    const seenCodes = new Set<string>();
    for (let i = 0; i < rawItems.length; i++) {
      const normalized = normalizeItem(rawItems[i]);
      if (!normalized) {
        return NextResponse.json(
          { error: `Item #${i + 1} is missing a valid name or org_type (unit, department, directorate, institute).` },
          { status: 400 }
        );
      }
      if (normalized.code) {
        if (seenCodes.has(normalized.code)) {
          return NextResponse.json(
            { error: `Duplicate code "${normalized.code}" found in your list.` },
            { status: 400 }
          );
        }
        seenCodes.add(normalized.code);
      }
      items.push(normalized);
    }

    try {
      const createdList = await withTransaction(async (client) => {
        const inserted = [];
        for (const item of items) {
          const { rows } = await client.query(
            `INSERT INTO public.departments (name, org_type, code)
             VALUES ($1, $2, $3)
             RETURNING id, name, org_type, code, created_at, updated_at`,
            [item.name, item.org_type, item.code]
          );
          const dept = rows[0];
          await recordAuditLog(
            {
              actorId: authResult.user.id,
              actorRole: authResult.user.role,
              action: "CREATE",
              entityType: "department",
              entityId: dept.id,
              afterData: dept,
              request,
            },
            client
          );
          inserted.push(dept);
        }
        return inserted;
      });

      return NextResponse.json({ departments: createdList, count: createdList.length }, { status: 201 });
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        return NextResponse.json(
          { error: "One of the codes you entered already exists in the system." },
          { status: 409 }
        );
      }
      throw err;
    }
  }

  const single = normalizeItem(body);
  if (!single) {
    return NextResponse.json(
      { error: "name and valid org_type (unit, department, directorate, institute) are required." },
      { status: 400 }
    );
  }

  try {
    const created = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO public.departments (name, org_type, code)
         VALUES ($1, $2, $3)
         RETURNING id, name, org_type, code, created_at, updated_at`,
        [single.name, single.org_type, single.code]
      );
      const dept = rows[0];
      await recordAuditLog(
        {
          actorId: authResult.user.id,
          actorRole: authResult.user.role,
          action: "CREATE",
          entityType: "department",
          entityId: dept.id,
          afterData: dept,
          request,
        },
        client
      );
      return dept;
    });

    return NextResponse.json({ department: created }, { status: 201 });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      return NextResponse.json({ error: "Department code already exists." }, { status: 409 });
    }
    throw err;
  }
}
