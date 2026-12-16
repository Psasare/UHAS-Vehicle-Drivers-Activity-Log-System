import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export type MediaPurpose =
  | "fuel_receipt"
  | "expense_receipt"
  | "driver_passport"
  | "user_passport"
  | "incident_photo";

const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/png": "png",
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  webp: "image/webp",
  png: "image/png",
};

const KEY_PATTERN =
  /^(fuel_receipt|expense_receipt|driver_passport|user_passport|incident_photo)\/([0-9a-f-]{36})\/([0-9a-f-]{36})\.(jpg|webp|png)$/i;
export const MAX_MEDIA_BYTES = 2 * 1024 * 1024; // 2 MB

let cachedS3Client: S3Client | null = null;

function getS3Config() {
  const bucket = process.env.STORAGE_S3_BUCKET;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  if (!bucket || !accessKeyId || !secretAccessKey) return null;

  return {
    bucket,
    region: process.env.AWS_REGION || "auto",
    endpoint: process.env.AWS_ENDPOINT_URL_S3 || undefined,
    accessKeyId,
    secretAccessKey,
  };
}

function getS3Client(): S3Client | null {
  const cfg = getS3Config();
  if (!cfg) return null;
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      forcePathStyle: Boolean(cfg.endpoint),
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }
  return cachedS3Client;
}

function getLocalMediaRoot(): string {
  return path.resolve(process.cwd(), ".data", "media");
}

export function isValidMediaPurpose(value: unknown): value is MediaPurpose {
  return (
    value === "fuel_receipt" ||
    value === "expense_receipt" ||
    value === "driver_passport" ||
    value === "user_passport" ||
    value === "incident_photo"
  );
}

export function parseMediaKey(key: string): {
  purpose: MediaPurpose;
  ownerUserId: string;
  mimeType: string;
} | null {
  const match = KEY_PATTERN.exec(key);
  if (!match) return null;
  const ext = match[4].toLowerCase();
  return {
    purpose: match[1] as MediaPurpose,
    ownerUserId: match[2],
    mimeType: EXT_TO_MIME[ext] || "application/octet-stream",
  };
}

export async function putPrivateMedia(params: {
  purpose: MediaPurpose;
  ownerUserId: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{ objectKey: string; byteSize: number; mimeType: string; backend: "s3" | "local" }> {
  const ext = ALLOWED_MIME_EXT[params.mimeType];
  if (!ext) {
    throw new Error("Unsupported image type. Use JPEG, WebP, or PNG.");
  }
  if (params.buffer.byteLength === 0 || params.buffer.byteLength > MAX_MEDIA_BYTES) {
    throw new Error("Image must be non-empty and 2 MB or smaller.");
  }

  const objectKey = `${params.purpose}/${params.ownerUserId}/${crypto.randomUUID()}.${ext}`;
  const s3Cfg = getS3Config();
  const s3 = getS3Client();

  if (s3 && s3Cfg) {
    await s3.send(
      new PutObjectCommand({
        Bucket: s3Cfg.bucket,
        Key: objectKey,
        Body: params.buffer,
        ContentType: params.mimeType,
      })
    );
    return {
      objectKey,
      byteSize: params.buffer.byteLength,
      mimeType: params.mimeType,
      backend: "s3",
    };
  }

  // Private local disk fallback (outside public/) when S3/MinIO env vars are not yet configured
  const targetPath = path.resolve(getLocalMediaRoot(), objectKey);
  if (!targetPath.startsWith(getLocalMediaRoot())) {
    throw new Error("Invalid media path.");
  }
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, params.buffer);

  return {
    objectKey,
    byteSize: params.buffer.byteLength,
    mimeType: params.mimeType,
    backend: "local",
  };
}

export async function getPrivateMedia(objectKey: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const parsed = parseMediaKey(objectKey);
  if (!parsed) return null;

  const s3Cfg = getS3Config();
  const s3 = getS3Client();
  if (s3 && s3Cfg) {
    try {
      const res = await s3.send(new GetObjectCommand({ Bucket: s3Cfg.bucket, Key: objectKey }));
      const bytes = await res.Body?.transformToByteArray();
      if (!bytes) return null;
      return {
        buffer: Buffer.from(bytes),
        mimeType: res.ContentType || parsed.mimeType,
      };
    } catch {
      return null;
    }
  }

  const targetPath = path.resolve(getLocalMediaRoot(), objectKey);
  if (!targetPath.startsWith(getLocalMediaRoot())) return null;
  try {
    const buffer = await fs.readFile(targetPath);
    return { buffer, mimeType: parsed.mimeType };
  } catch {
    return null;
  }
}
