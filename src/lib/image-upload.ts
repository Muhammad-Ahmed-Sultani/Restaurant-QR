"use client";

import { createClient } from "@/lib/supabase/client";
import { MENU_IMAGES_BUCKET } from "@/lib/storage";

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Shrinks the image in the browser to at most maxWidth px wide (never enlarges)
// and re-encodes it as WebP (JPEG if the browser cannot).
async function resizeImage(file: File, maxWidth: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxWidth / bitmap.width);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bitmap, 0, 0, width, height);

    const toBlob = (type: string) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
    const webp = await toBlob("image/webp");
    if (webp && webp.type === "image/webp") return webp;
    const jpeg = await toBlob("image/jpeg");
    if (!jpeg) throw new Error("encode failed");
    return jpeg;
  } finally {
    bitmap.close();
  }
}

export type UploadResult = { ok: true; url: string } | { ok: false; error: string };

// Checks, resizes and uploads one image to {restaurant_id}/{unique name}.
export async function uploadImage(
  file: File,
  restaurantId: string,
  maxWidth = 1200,
): Promise<UploadResult> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return { ok: false, error: "Please choose a JPG, PNG or WebP image." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "That image is larger than 5 MB. Please choose a smaller one." };
  }

  let blob: Blob;
  try {
    blob = await resizeImage(file, maxWidth);
  } catch {
    return { ok: false, error: "We could not read that image. Try a different file." };
  }

  const extension = blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${restaurantId}/${crypto.randomUUID()}.${extension}`;
  const supabase = createClient();
  const { error } = await supabase.storage
    .from(MENU_IMAGES_BUCKET)
    .upload(path, blob, { contentType: blob.type, cacheControl: "31536000" });
  if (error) return { ok: false, error: "The upload failed. Please try again." };

  const { data } = supabase.storage.from(MENU_IMAGES_BUCKET).getPublicUrl(path);
  return { ok: true, url: data.publicUrl };
}

// Best-effort removal of files uploaded in this session but never saved.
export async function discardUploads(urls: string[], restaurantId: string): Promise<void> {
  if (urls.length === 0) return;
  const marker = `/${MENU_IMAGES_BUCKET}/`;
  const paths = urls
    .map((url) => url.slice(url.indexOf(marker) + marker.length))
    .filter((path) => path.startsWith(`${restaurantId}/`));
  if (paths.length === 0) return;
  try {
    await createClient().storage.from(MENU_IMAGES_BUCKET).remove(paths);
  } catch {
    // Not fatal: an orphaned file costs nothing.
  }
}
