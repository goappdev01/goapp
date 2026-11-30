import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { isIP } from "node:net";

/** Node's HTTPS client can request all DNS answers. Its lookup callback then
 * requires an array, even when we intentionally pin a single public address. */
export function pinnedPublicLookup(address: string) {
  return (_hostname: string, options: { all?: boolean }, callback: (...args: any[]) => void) => {
    if (options.all) callback(null, [{ address, family: 4 }]);
    else callback(null, address, 4);
  };
}

/** KIRI supplies a short-lived signed URL, sometimes on a CDN. Pin a resolved
 * public IPv4 address so a redirect or DNS rebinding cannot read private hosts. */
export function publicAssetIpv4(value: string) {
  if (isIP(value) !== 4) return false;
  const [a, b, c] = value.split(".").map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2))))
    || (a === 198 && (b === 18 || b === 19))
    || (a === 203 && b === 0 && c === 113));
}

export async function downloadKiriArchive(url: URL): Promise<Uint8Array> {
  if (url.protocol !== "https:" || url.port || url.username || url.password || isIP(url.hostname)
    || !url.hostname.includes(".") || url.hostname.endsWith(".local"))
    throw Error("KIRI returned an unsafe archive URL");
  const answers = await lookup(url.hostname, { family: 4, all: true });
  if (!answers.length || answers.some(row => !publicAssetIpv4(row.address)))
    throw Error("KIRI archive host did not resolve to public IPv4");
  const pinned = answers[0];
  return new Promise<Uint8Array>((resolve, reject) => {
    const request = get(url, { timeout: 90_000,
      lookup: pinnedPublicLookup(pinned.address) }, response => {
      if (response.statusCode !== 200 || Number(response.headers["content-length"] ?? 0) > 40_000_000) {
        response.destroy(); reject(Error("KIRI archive unavailable or too large")); return;
      }
      const parts: Buffer[] = [];
      let total = 0;
      response.on("data", (part: Buffer) => {
        total += part.length;
        if (total > 40_000_000) {
          response.destroy(Error("KIRI archive exceeds private storage limit")); return;
        }
        parts.push(part);
      });
      response.once("error", reject);
      response.once("end", () => resolve(Uint8Array.from(Buffer.concat(parts, total))));
    });
    request.once("timeout", () => request.destroy(Error("KIRI archive timed out")));
    request.once("error", reject);
  });
}
