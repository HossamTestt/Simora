/**
 * Browser-side Image Optimizer (Phase 1C)
 * - Resizes images to max 1600px on longest side
 * - Outputs WebP (with JPEG fallback if browser lacks WebP encode)
 * - Generates 400px thumbnail blob
 * - Enforces max 8 images per product
 */

export const MAX_PRODUCT_IMAGES = 8;

export async function optimizeProductImage(
  file: File,
  options: { maxSize?: number; quality?: number } = {}
): Promise<{ mainBlob: Blob; thumbBlob: Blob; ext: "webp" | "jpg" }> {
  const maxSize = options.maxSize ?? 1600;
  const quality = options.quality ?? 0.82;

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const mainCanvas = document.createElement("canvas");
  mainCanvas.width = w;
  mainCanvas.height = h;
  const ctx = mainCanvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.drawImage(bitmap, 0, 0, w, h);

  const thumbScale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
  const tw = Math.max(1, Math.round(bitmap.width * thumbScale));
  const th = Math.max(1, Math.round(bitmap.height * thumbScale));
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = tw;
  thumbCanvas.height = th;
  const tctx = thumbCanvas.getContext("2d");
  tctx?.drawImage(bitmap, 0, 0, tw, th);
  bitmap.close();

  const toBlob = (canvas: HTMLCanvasElement, type: string, q: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, q));

  let ext: "webp" | "jpg" = "webp";
  let mainBlob = await toBlob(mainCanvas, "image/webp", quality);
  if (!mainBlob || mainBlob.type !== "image/webp") {
    ext = "jpg";
    mainBlob = await toBlob(mainCanvas, "image/jpeg", quality);
  }
  const thumbBlob =
    (await toBlob(thumbCanvas, ext === "webp" ? "image/webp" : "image/jpeg", 0.75)) || mainBlob!;

  if (!mainBlob) throw new Error("Failed to encode image");
  return { mainBlob, thumbBlob, ext };
}
