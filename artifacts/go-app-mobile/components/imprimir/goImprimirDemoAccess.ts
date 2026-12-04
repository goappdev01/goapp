const DEMO_HEALTH = "GO Imprimir V2 · Orden 24 · demostracion sintetica";

export function getGoImprimirDemoOrigin(configured: string | undefined, development: boolean): string | null {
  if (!development) return null;
  const match = /^(https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net(?::8443)?)\/?$/.exec(configured?.trim() ?? "");
  return match?.[1] ?? null;
}

export function canNavigateGoImprimirDemo(destination: string, origin: string): boolean {
  if (!destination.startsWith(origin + "/") || /[\\\s]/.test(destination)) return false;
  const pathname = destination.slice(origin.length).split(/[?#]/, 1)[0];
  return /^\/imprimir(?:\/(?:demo-opciones(?:\/panel)?|cuenta))?\/?$/.test(pathname);
}

export async function verifyGoImprimirDemoHost(origin: string, signal: AbortSignal): Promise<boolean> {
  const expected = origin + "/demo/salud";
  const response = await fetch(expected, {
    signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
  });
  return response.ok && response.url === expected && await response.text() === DEMO_HEALTH;
}
