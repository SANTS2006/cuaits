/**
 * Makes large photos smaller before they are uploaded, so uploads finish on a slow connection. Only
 * JPEG photos are changed (PNG pictures may be transparent), and the original is kept if anything fails.
 */
const MAX_SIDE = 1800;
const SMALL = 400 * 1024;

async function shrink(file) {
  if (file.type !== "image/jpeg" || file.size <= SMALL || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name, { type: "image/jpeg", lastModified: file.lastModified }) : file;
  } catch { return file; }
}

export async function shrinkPhotos(form) {
  const entries = [...form];
  if (!entries.some(([, value]) => value instanceof File && value.type === "image/jpeg" && value.size > SMALL)) return form;
  const result = new FormData();
  for (const [key, value] of entries) result.append(key, value instanceof File ? await shrink(value) : value);
  return result;
}
