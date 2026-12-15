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
 * Center-crops and compresses a face photo to standard 3:4 passport proportions (600x800 JPEG).
 * Slight top-bias keeps the face framed naturally while stripping EXIF metadata.
 */
export async function compressPassportPhoto(
  file: File,
  options: { targetWidth?: number; targetHeight?: number; quality?: number } = {}
): Promise<CompressedImageResult> {
  const targetWidth = options.targetWidth ?? 600;
  const targetHeight = options.targetHeight ?? 800;
  const quality = options.quality ?? 0.82;
  const targetRatio = targetWidth / targetHeight;

  const bitmap = await createImageBitmap(file);
  try {
    const srcRatio = bitmap.width / bitmap.height;
    let sx = 0;
    let sy = 0;
    let sw = bitmap.width;
    let sh = bitmap.height;

    if (srcRatio > targetRatio) {
      sw = bitmap.height * targetRatio;
      sx = (bitmap.width - sw) / 2;
    } else if (srcRatio < targetRatio) {
      sh = bitmap.width / targetRatio;
      // Bias slightly upward so faces in full/half-body portraits stay centered in frame
      sy = (bitmap.height - sh) * 0.22;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable.");
    }
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);

    const mimeType = "image/jpeg";
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Passport photo compression failed."))),
        mimeType,
        quality
      );
    });

    return {
      blob,
      mimeType,
      width: targetWidth,
      height: targetHeight,
      byteSize: blob.size,
    };
  } finally {
    bitmap.close();
  }
}
