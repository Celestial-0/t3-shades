import sharp from "sharp";
import { MAX_BACKGROUND_BYTES, MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS } from "../constants.js";

export interface RasterInfo { format: ".png" | ".jpg" | ".webp"; width: number; height: number; pages: number }

/** Decode every frame before installation; headers/hashes alone do not prove integrity. */
export async function validateBackgroundImage(bytes: Uint8Array, filename: string): Promise<RasterInfo> {
  if (!bytes.length || bytes.length > MAX_BACKGROUND_BYTES) throw new Error("Background exceeds the 16 MB limit or is empty.");
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let format: RasterInfo["format"];
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    if (b.length < 33 || !b.subarray(-8).equals(Buffer.from([73, 69, 78, 68, 174, 66, 96, 130]))) throw new Error("Truncated PNG image.");
    format = ".png";
  } else if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    if (b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) throw new Error("Truncated JPEG image.");
    format = ".jpg";
  } else if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    if (b.length < 20 || b.readUInt32LE(4) + 8 !== b.length) throw new Error("Truncated WebP image.");
    format = ".webp";
  } else throw new Error("Background is not a supported raster image.");
  const ext = /\.[^.]+$/.exec(filename)?.[0].toLowerCase().replace(/^\.jpeg$/, ".jpg");
  if (ext !== format) throw new Error(`Image extension mismatch: ${filename} contains ${format} data.`);
  const image = sharp(b, { animated: true, failOn: "warning", limitInputPixels: MAX_IMAGE_PIXELS, sequentialRead: true }).timeout({ seconds: 5 });
  const metadata = await image.metadata();
  const width = metadata.width, height = metadata.pageHeight ?? metadata.height, pages = metadata.pages ?? 1;
  if (!width || !height || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || pages > 256 || width * height * pages > MAX_IMAGE_PIXELS) throw new Error("Image exceeds dimension, frame or pixel limits.");
  // The raw output is bounded by the aggregate pixel limit; force decoding, not just metadata inspection.
  await image.raw().toBuffer();
  return { format, width, height, pages };
}
