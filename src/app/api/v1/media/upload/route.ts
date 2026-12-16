import { NextResponse } from "next/server";
import { ADMIN_MANAGER_ROLES, requireAuthUser } from "@/lib/auth/rbac";
import { recordAuditLog } from "@/lib/audit";
import { isValidMediaPurpose, MAX_MEDIA_BYTES, putPrivateMedia } from "@/lib/storage";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authResult = await requireAuthUser();
  if (!authResult.ok) return authResult.response;

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Expected multipart/form-data payload." }, { status: 400 });
  }

  const file = formData.get("file");
  const purpose = formData.get("purpose");
  const requestedOwnerId = formData.get("owner_user_id");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file field is required." }, { status: 400 });
  }
  if (!isValidMediaPurpose(purpose)) {
    return NextResponse.json(
      { error: "purpose must be 'fuel_receipt', 'expense_receipt', 'driver_passport', 'user_passport', or 'incident_photo'." },
      { status: 400 }
    );
  }
  if (file.size === 0 || file.size > MAX_MEDIA_BYTES) {
    return NextResponse.json({ error: "Image must be non-empty and at most 2 MB." }, { status: 400 });
  }

  let ownerUserId = authResult.user.id;
  if (typeof requestedOwnerId === "string" && requestedOwnerId.trim()) {
    if (!ADMIN_MANAGER_ROLES.includes(authResult.user.role)) {
      return NextResponse.json({ error: "Forbidden: cannot upload media on behalf of another user." }, { status: 403 });
    }
    if (!isUuid(requestedOwnerId.trim())) {
      return NextResponse.json({ error: "Invalid owner_user_id." }, { status: 400 });
    }
    ownerUserId = requestedOwnerId.trim();
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const stored = await putPrivateMedia({
      purpose,
      ownerUserId,
      mimeType: file.type || "image/jpeg",
      buffer,
    });
    await recordAuditLog({
      actorId: authResult.user.id,
      actorRole: authResult.user.role,
      action: "MEDIA_UPLOAD",
      entityType: "media",
      entityId: ownerUserId,
      afterData: {
        purpose,
        object_key: stored.objectKey,
        owner_user_id: ownerUserId,
        mime_type: stored.mimeType,
        byte_size: stored.byteSize,
        backend: stored.backend,
      },
      request,
    });
    return NextResponse.json(
      {
        object_key: stored.objectKey,
        byte_size: stored.byteSize,
        mime_type: stored.mimeType,
        backend: stored.backend,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to store media." },
      { status: 400 }
    );
  }
}
