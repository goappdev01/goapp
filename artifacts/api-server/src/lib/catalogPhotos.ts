import { catalogExampleIds } from "./catalogExampleIds";

export const CATALOG_PHOTO_BUCKET = "go-catalog-photos";
export const CATALOG_PHOTO_MAX_BYTES = 270_000;

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ownPhoto = new RegExp(`^catalog-photo:(${uuid})/(${uuid})\\.jpg$`, "i");

/** An opaque catalogue reference, never a caller-supplied URL or data URI. */
export function catalogPhotoObjectPath(value: unknown, businessId: string): string | null {
  if (typeof value !== "string") return null;
  const match = ownPhoto.exec(value);
  return match && match[1].toLowerCase() === businessId.toLowerCase()
    ? `${match[1].toLowerCase()}/${match[2].toLowerCase()}.jpg` : null;
}

export function catalogPhotoReference(businessId: string, photoId: string): string {
  return `catalog-photo:${businessId}/${photoId}.jpg`;
}

export function allowedCatalogPhotoReference(value: unknown, businessId: string): boolean {
  if (value === undefined || value === "none") return true;
  if (typeof value !== "string") return false;
  if (value.startsWith("demo-catalog:")) return catalogExampleIds.has(value.slice("demo-catalog:".length));
  return catalogPhotoObjectPath(value, businessId) !== null;
}

export function allowedConfiguredPhotos(payload: Record<string, unknown>, businessId: string): boolean {
  for (const key of ["services", "catalogProducts"]) {
    const items = payload[key];
    if (items === undefined) continue;
    if (!Array.isArray(items)) return false;
    for (const item of items) {
      if (!item || typeof item !== "object" || Array.isArray(item)
        || !allowedCatalogPhotoReference((item as Record<string, unknown>).photoUri, businessId)) return false;
    }
  }
  return true;
}

/** Reject malformed or oversized camera data and drop JPEG metadata segments. */
export function cleanCatalogJpeg(input: Buffer): Buffer | null {
  if (input.length < 32 || input.length > CATALOG_PHOTO_MAX_BYTES
    || input[0] !== 0xff || input[1] !== 0xd8) return null;
  const segments: Buffer[] = [input.subarray(0, 2)];
  let pos = 2, width = 0, height = 0, foundScan = false;
  while (pos + 4 <= input.length) {
    if (input[pos] !== 0xff) return null;
    let markerPos = pos + 1;
    while (input[markerPos] === 0xff) markerPos++;
    const marker = input[markerPos];
    if (marker === undefined || marker === 0x00 || marker === 0xd8 || marker === 0xd9) return null;
    const sizePos = markerPos + 1;
    if (sizePos + 2 > input.length) return null;
    const size = input.readUInt16BE(sizePos);
    const next = sizePos + size;
    if (size < 2 || next > input.length) return null;
    if (marker === 0xda) {
      if (!width || !height || input[input.length - 2] !== 0xff || input[input.length - 1] !== 0xd9) return null;
      segments.push(input.subarray(pos));
      foundScan = true;
      break;
    }
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (size < 8) return null;
      height = input.readUInt16BE(sizePos + 3);
      width = input.readUInt16BE(sizePos + 5);
    }
    // APPn and COM may contain EXIF, geolocation, comments or profiles.
    if (!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe)
      segments.push(input.subarray(pos, next));
    pos = next;
  }
  if (!foundScan || width < 1 || height < 1 || width > 4096 || height > 4096) return null;
  const output = Buffer.concat(segments);
  return output.length <= CATALOG_PHOTO_MAX_BYTES ? output : null;
}
