import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { query } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";

const handlers = auth.handler();

type AuthRouteContext = {
  params: Promise<{ path: string[] }>;
};

function isSignUpBlocked(pathSegments: string[]): boolean {
  const first = (pathSegments[0] || "").toLowerCase();
  const joined = pathSegments.join("/").toLowerCase();
  return first === "sign-up" || joined.includes("sign-up");
}

function blockedResponse() {
  return NextResponse.json(
    {
      error: "Public account registration is disabled. Only a UHAS administrator can assign new user accounts.",
      message: "Public account registration is disabled. Only a UHAS administrator can assign new user accounts.",
    },
    { status: 403 }
  );
}

async function lookupFleetUserByEmail(
  email: string | null | undefined
): Promise<{ id: string; role: string; email: string | null; full_name: string } | null> {
  if (!email?.trim()) return null;
  const res = await query<{ id: string; role: string; email: string | null; full_name: string }>(
    `SELECT id, role, email, full_name
     FROM public.users
     WHERE LOWER(email) = LOWER($1) AND archived_at IS NULL
     LIMIT 1`,
    [email.trim()]
  );
  return res.rows[0] ?? null;
}

async function lookupCurrentFleetUser(): Promise<{
  id: string;
  role: string;
  email: string | null;
  full_name: string;
} | null> {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) return null;
    const res = await query<{ id: string; role: string; email: string | null; full_name: string }>(
      `SELECT id, role, email, full_name
       FROM public.users
       WHERE (auth_user_id = $1 OR LOWER(email) = LOWER($2)) AND archived_at IS NULL
       LIMIT 1`,
      [session.user.id, session.user.email || ""]
    );
    return res.rows[0] ?? null;
  } catch {
    return null;
  }
}

async function safeAudit(input: Parameters<typeof recordAuditLog>[0]) {
  try {
    await recordAuditLog(input);
  } catch {
    // Do not interrupt auth protocol responses if audit persistence encounters a transient error
  }
}

function toSessionOnlyCookies(response: Response): Response {
  const headers = new Headers(response.headers);
  const rawSetCookies =
    typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];

  if (rawSetCookies.length === 0) {
    return response;
  }

  headers.delete("set-cookie");
  for (const cookie of rawSetCookies) {
    // Preserve explicit cookie deletion headers (e.g. Max-Age=0 or 1970 Expires on sign-out)
    const isDeletion =
      /;\s*max-age\s*=\s*-?0(?:;|$)/i.test(cookie) ||
      /;\s*expires\s*=\s*thu,\s*01\s+jan\s+1970/i.test(cookie);
    if (isDeletion) {
      headers.append("set-cookie", cookie);
      continue;
    }

    const sessionCookie = cookie
      .replace(/;\s*max-age\s*=\s*[^;]+/gi, "")
      .replace(/;\s*expires\s*=\s*[^;]+/gi, "");
    headers.append("set-cookie", sessionCookie);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function GET(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpBlocked(path)) {
    await safeAudit({
      actorId: null,
      actorRole: "anonymous",
      action: "AUTH_SIGN_UP_BLOCKED",
      entityType: "auth_session",
      afterData: { method: "GET", path: path.join("/") },
      request,
    });
    return blockedResponse();
  }
  const response = await handlers.GET(request, context);
  return toSessionOnlyCookies(response);
}

export async function POST(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  const joined = path.join("/").toLowerCase();

  if (isSignUpBlocked(path)) {
    const body = await request.clone().json().catch(() => null);
    await safeAudit({
      actorId: null,
      actorRole: "anonymous",
      action: "AUTH_SIGN_UP_BLOCKED",
      entityType: "auth_session",
      afterData: {
        method: "POST",
        path: joined,
        attempted_email: typeof body?.email === "string" ? body.email.trim().toLowerCase() : null,
      },
      request,
    });
    return blockedResponse();
  }

  const isSignIn = joined === "sign-in/email" || joined.startsWith("sign-in/");
  const isSignOut = joined === "sign-out";
  const isChangePassword = joined === "change-password";
  const isResetRequest = joined === "request-password-reset" || joined === "forget-password";
  const isResetConfirm = joined === "reset-password";

  const preBody =
    isSignIn || isChangePassword || isResetRequest ? await request.clone().json().catch(() => null) : null;
  const preUser = isSignOut || isChangePassword ? await lookupCurrentFleetUser() : null;

  const response = await handlers.POST(request, context);

  if (isSignIn) {
    const email = typeof preBody?.email === "string" ? preBody.email.trim().toLowerCase() : null;
    const matchedUser = await lookupFleetUserByEmail(email).catch(() => null);
    if (response.ok) {
      await safeAudit({
        actorId: matchedUser?.id ?? null,
        actorRole: matchedUser?.role ?? "anonymous",
        action: "AUTH_SIGN_IN",
        entityType: "auth_session",
        entityId: matchedUser?.id ?? null,
        afterData: {
          email: matchedUser?.email ?? email,
          full_name: matchedUser?.full_name ?? null,
          method: joined,
          outcome: "authenticated",
        },
        request,
      });
    } else {
      await safeAudit({
        actorId: matchedUser?.id ?? null,
        actorRole: matchedUser?.role ?? "anonymous",
        action: "AUTH_SIGN_IN_FAILED",
        entityType: "auth_session",
        entityId: matchedUser?.id ?? null,
        afterData: {
          email,
          method: joined,
          http_status: response.status,
          outcome: "failed",
        },
        request,
      });
    }
  } else if (isSignOut && response.ok) {
    const signoutReason = request.headers.get("x-uhas-signout-reason")?.trim() || "user_sign_out";
    await safeAudit({
      actorId: preUser?.id ?? null,
      actorRole: preUser?.role ?? "anonymous",
      action: "AUTH_SIGN_OUT",
      entityType: "auth_session",
      entityId: preUser?.id ?? null,
      afterData: {
        email: preUser?.email ?? null,
        full_name: preUser?.full_name ?? null,
        reason: signoutReason,
      },
      request,
    });
  } else if (isChangePassword && response.ok) {
    await safeAudit({
      actorId: preUser?.id ?? null,
      actorRole: preUser?.role ?? "anonymous",
      action: "PASSWORD_CHANGE",
      entityType: "user",
      entityId: preUser?.id ?? null,
      afterData: {
        email: preUser?.email ?? null,
        full_name: preUser?.full_name ?? null,
        revoke_other_sessions: Boolean(preBody?.revokeOtherSessions),
      },
      request,
    });
  } else if (isResetRequest && response.ok) {
    const email = typeof preBody?.email === "string" ? preBody.email.trim().toLowerCase() : null;
    const matchedUser = await lookupFleetUserByEmail(email).catch(() => null);
    await safeAudit({
      actorId: matchedUser?.id ?? null,
      actorRole: matchedUser?.role ?? "anonymous",
      action: "PASSWORD_RESET_REQUEST",
      entityType: "auth_session",
      entityId: matchedUser?.id ?? null,
      afterData: { email },
      request,
    });
  } else if (isResetConfirm && response.ok) {
    await safeAudit({
      actorId: null,
      actorRole: "anonymous",
      action: "PASSWORD_RESET",
      entityType: "auth_session",
      afterData: { outcome: "password_reset_completed" },
      request,
    });
  }

  return toSessionOnlyCookies(response);
}

export async function PUT(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpBlocked(path)) return blockedResponse();
  return handlers.PUT(request, context);
}

export async function PATCH(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpBlocked(path)) return blockedResponse();
  return handlers.PATCH(request, context);
}

export async function DELETE(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpBlocked(path)) return blockedResponse();
  return handlers.DELETE(request, context);
}
