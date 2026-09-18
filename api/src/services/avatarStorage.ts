import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { env } from "../config/env.js";
import { Errors } from "../lib/errors.js";

/**
 * Profile avatar upload pipeline (POST /auth/avatar):
 *   1. sniff the image type from magic bytes (not the client-declared MIME),
 *   2. resize + re-encode to a compact JPEG via sharp,
 *   3. upload to Supabase Storage and return the public URL.
 */

const MAX_DIMENSION = 512;

export type SniffedImage = { mime: string; ext: string };

const SIGNATURES: Array<{ mime: string; ext: string; match: (b: Buffer) => boolean }> = [
  {
    mime: "image/jpeg",
    ext: "jpg",
    match: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mime: "image/png",
    ext: "png",
    match: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  {
    mime: "image/webp",
    ext: "webp",
    match: (b) =>
      b.length >= 12 &&
      b.toString("ascii", 0, 4) === "RIFF" &&
      b.toString("ascii", 8, 12) === "WEBP",
  },
  {
    mime: "image/gif",
    ext: "gif",
    match: (b) => b.length >= 6 && b.toString("ascii", 0, 4) === "GIF8",
  },
];

/**
 * Identify a supported raster image from its leading bytes. Returns null for
 * anything that is not a recognized JPEG/PNG/WebP/GIF.
 */
export function sniffImageType(buffer: Buffer): SniffedImage | null {
  for (const sig of SIGNATURES) {
    if (sig.match(buffer)) return { mime: sig.mime, ext: sig.ext };
  }
  return null;
}

/** Resize and re-encode the raw image into a compact, EXIF-corrected JPEG. */
export async function processAvatar(input: Buffer): Promise<Buffer> {
  try {
    return await sharp(input)
      .rotate() // honor EXIF orientation
      .resize(MAX_DIMENSION, MAX_DIMENSION, {
        fit: "cover",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch {
    throw Errors.validation("Could not process that image");
  }
}

/**
 * Upload a processed image to Supabase Storage and return its public URL.
 * Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (server-only).
 */
export function avatarObjectPath(userId: string): string {
  return `${userId}.jpg`;
}

/** Remove the user's stored avatar so account deletion does not orphan PII. */
export async function deleteAvatar(userId: string, avatarUrl: string | null): Promise<void> {
  if (!avatarUrl) return;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw Errors.internal(
      "Avatar storage is not configured — cannot delete the stored profile photo",
    );
  }

  const client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.storage
    .from(env.SUPABASE_STORAGE_BUCKET)
    .remove([avatarObjectPath(userId)]);
  if (error) throw Errors.internal(`Avatar deletion failed: ${error.message}`);
}

export async function uploadAvatar(userId: string, buffer: Buffer): Promise<string> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw Errors.internal(
      "Avatar storage is not configured — set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  const client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const path = avatarObjectPath(userId);
  const { error } = await client.storage
    .from(env.SUPABASE_STORAGE_BUCKET)
    .upload(path, buffer, { contentType: "image/jpeg", upsert: true });

  if (error) {
    throw Errors.internal(`Avatar upload failed: ${error.message}`);
  }

  const { data } = client.storage.from(env.SUPABASE_STORAGE_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
