import { manipulateAsync, SaveFormat } from "expo-image-manipulator";

/** Decode the selected asset natively (including iOS HEIC); send bounded JPEG pixels, never its URI/EXIF. */
export async function prepareCatalogImage(asset: { uri: string; width: number; height: number }) {
  if (!asset.uri || !Number.isFinite(asset.width) || !Number.isFinite(asset.height) || asset.width < 100 || asset.height < 100)
    throw new Error("La fotografía no tiene dimensiones válidas. Prueba otra captura.");
  const longest = Math.max(asset.width, asset.height);
  const actions = longest > 2600 ? [{ resize: asset.width >= asset.height ? { width: 2600 } : { height: 2600 } }] : [];
  const image = await manipulateAsync(asset.uri, actions, { compress: 0.85, format: SaveFormat.JPEG, base64: true });
  if (!image.base64?.startsWith("/9j/") || image.base64.length > Math.ceil(5 * 1024 * 1024 / 3) * 4)
    throw new Error("No se pudo preparar la fotografía en JPG de hasta 5 MB. Prueba una página más próxima.");
  return { source: "image" as const, mime: "image/jpeg", content_base64: image.base64 };
}
