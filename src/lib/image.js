// A full A4 page in the PDF is 2382 x 3369 pixels, so this keeps photos sharp
// there while removing detail that is never shown.
const MAX_EDGE = 2400;
const QUALITY = 0.85;
const SMALL_FILE = 300 * 1024;

const loadImage = async (url, name) => {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error(`${name} could not be read as an image.`);
  }
  return image;
};

const toBlob = (canvas, type) =>
  new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));

/**
 * Returns a smaller copy of the photo, or the same file if it is small. With
 * `crop`, the copy has only that part: its left, top, right and bottom sides as
 * fractions of the photo.
 */
export async function compressImage(file, crop = null) {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url, file.name);
    const { left, top, right, bottom } = crop || {
      left: 0,
      top: 0,
      right: 1,
      bottom: 1,
    };
    const x = Math.round(left * image.naturalWidth);
    const y = Math.round(top * image.naturalHeight);
    const width = Math.max(1, Math.round(right * image.naturalWidth) - x);
    const height = Math.max(1, Math.round(bottom * image.naturalHeight) - y);
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    if (!crop && scale === 1 && file.size <= SMALL_FILE) return file;

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      if (crop) throw new Error(`${file.name} could not be cropped.`);
      return file;
    }
    // JPEG has no transparency; the bill is printed on white.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      x,
      y,
      width,
      height,
      0,
      0,
      canvas.width,
      canvas.height,
    );

    // Safari cannot write WebP and returns a PNG instead.
    let blob = await toBlob(canvas, "image/webp");
    if (blob?.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg");
    canvas.width = 0;
    canvas.height = 0;
    if (crop) {
      // The original shows more than was chosen, so it is never used instead.
      if (!blob) throw new Error(`${file.name} could not be cropped.`);
    } else if (!blob || blob.size >= file.size) {
      return file;
    }

    const extension = blob.type === "image/webp" ? "webp" : "jpg";
    return new File(
      [blob],
      `${file.name.replace(/\.[^.]+$/, "")}.${extension}`,
      { type: blob.type },
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
