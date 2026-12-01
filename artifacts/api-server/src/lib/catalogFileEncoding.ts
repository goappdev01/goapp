/** Linear, bounded validation. Repeated Base64 quartets in a RegExp overflow V8's stack for real phone files. */
export function decodeCatalogBase64(value: unknown, maximum: number): Buffer | null {
  if (typeof value !== "string" || !value.length || value.length % 4 !== 0
    || value.length > Math.ceil(maximum / 3) * 4) return null;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  if (value.length / 4 * 3 - padding > maximum) return null;
  for (let i = 0; i < value.length - padding; i++) {
    const c = value.charCodeAt(i);
    if (!(c >= 65 && c <= 90 || c >= 97 && c <= 122 || c >= 48 && c <= 57 || c === 43 || c === 47)) return null;
  }
  const bytes = Buffer.from(value, "base64");
  return bytes.length && bytes.toString("base64") === value ? bytes : null;
}
