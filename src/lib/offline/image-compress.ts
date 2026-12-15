"use client";

export interface CompressedImageResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
}

/**
 * Resizes and compresses a camera/gallery photo in the browser via Canvas.
 * Re-encoding onto Canvas strips EXIF metadata and keeps uploads lightweight (~100-250 KB).
 */
export async function compressImageFile(
  file: File,
  options: { maxWidth?: number; quality?: number } = {}
): Promise<CompressedImageResult> {
  const maxWidth = options.maxWidth ?? 1200;
  const quality = options.quality ?? 0.75;

  const bitmap = await createImageBitmap(file);
  try {
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable.");
    }
    ctx.drawImage(bitmap, 0, 0, width, height);

    const mimeType = "image/jpeg";
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Image compression failed."))),
        mimeType,
        quality
      );
    });

    return {
      blob,
      mimeType,
      width,
      height,
      byteSize: blob.size,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Scales and compresses any user profile photo while preserving its natural aspect ratio.
 * Re-encoding onto Canvas strips EXIF metadata without forcing a passport crop.
 */
export async function compressProfilePhoto(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<CompressedImageResult> {
  const maxDimension = options.maxDimension ?? 1024;
  const quality = options.quality ?? 0.86;

  const bitmap = await createImageBitmap(file);
  try {
    const longestSide = Math.max(bitmap.width, bitmap.height);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable.");
    }
    ctx.drawImage(bitmap, 0, 0, width, height);

    const mimeType = "image/jpeg";
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Profile photo compression failed."))),
        mimeType,
        quality
      );
    });

    return {
      blob,
      mimeType,
      width,
      height,
      byteSize: blob.size,
    };
  } finally {
    bitmap.close();
  }
}
