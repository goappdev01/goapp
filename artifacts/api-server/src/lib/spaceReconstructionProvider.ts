/** Provider boundary. Video submission requires explicit per-capture consent in the GO route. */
export type ReconstructionState = "uploading" | "queued" | "processing" | "provider_ready" | "failed" | "expired";
export type ReconstructionInput = { video: Uint8Array; fileName: string; mimeType: "video/mp4";
  durationSeconds: number; width: number; height: number; consentToExternalTransfer: boolean };
export type ReconstructionTask = { provider: "kiri"; taskId: string; state: ReconstructionState };
export interface SpaceReconstructionProvider {
  balance(): Promise<number>;
  submit(input: ReconstructionInput): Promise<ReconstructionTask>;
  status(taskId: string): Promise<ReconstructionTask>;
  resultZipUrl(taskId: string): Promise<URL>;
}

type Fetcher = typeof fetch;
const KIRI_URL = "https://api.kiriengine.app/api/v1/open";
const taskIdPattern = /^[a-zA-Z0-9_-]{8,120}$/;
function checkResponse(response: Response) {
  if (!response.ok) throw Error(`El proveedor de reconstrucción respondió HTTP ${response.status}.`);
}
// The live KIRI API returns code 200 on success, while its public examples use 0.
// Never infer success from HTTP alone: require the expected payload for each call.
function successfulPayload(payload: { code?: number; ok?: boolean }) {
  return (payload.code === 0 || payload.code === 200) && payload.ok !== false;
}

/** KIRI accepts one <=3 minute, <=1080p video per task and can return a separate mesh.
 * Geometry and cross-room alignment must still pass GO review before publication. */
export function createKiriVideoAdapter(apiKey: string, fetcher: Fetcher = fetch): SpaceReconstructionProvider {
  if (!apiKey.trim()) throw Error("Falta la clave de reconstrucción del servidor.");
  const headers = { Authorization: `Bearer ${apiKey}` };
  return {
    async balance() {
      const response = await fetcher(`${KIRI_URL}/balance`, { headers, signal: AbortSignal.timeout(15_000) });
      checkResponse(response);
      const payload = await response.json() as { code?: number; ok?: boolean; data?: { balance?: number } };
      const balance = payload.data?.balance;
      if (!successfulPayload(payload))
        throw Error(`KIRI rechazó la consulta de saldo (código ${Number.isSafeInteger(payload.code) ? payload.code : "inválido"}).`);
      if (!Number.isSafeInteger(balance) || balance! < 0)
        throw Error("KIRI devolvió un saldo no válido.");
      return balance!;
    },
    async submit(input) {
      if (!input.consentToExternalTransfer) throw Error("Falta autorización para enviar el vídeo al proveedor.");
      if (input.mimeType !== "video/mp4" || !input.video.length || input.video.length > 40_000_000
        || !Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0 || input.durationSeconds > 180
        || !Number.isInteger(input.width) || !Number.isInteger(input.height)
        || input.width < 1 || input.height < 1 || input.width > 1920 || input.height > 1080)
        throw Error("El vídeo no cumple los límites técnicos del proveedor.");
      const form = new FormData();
      form.set("isMesh", "1"); form.set("isMask", "0"); form.set("fileFormat", "glb");
      form.set("videoFile", new Blob([Uint8Array.from(input.video)], { type: input.mimeType }),
        input.fileName.slice(0, 100) || "captura.mp4");
      const response = await fetcher(`${KIRI_URL}/3dgs/video`, { method: "POST", headers, body: form,
        signal: AbortSignal.timeout(180_000) });
      checkResponse(response);
      const payload = await response.json() as { code?: number; ok?: boolean; data?: { serialize?: string } };
      if (!successfulPayload(payload) || !taskIdPattern.test(payload.data?.serialize ?? ""))
        throw Error("El proveedor no confirmó la tarea de reconstrucción.");
      return { provider: "kiri", taskId: payload.data!.serialize!, state: "queued" };
    },
    async status(taskId) {
      if (!taskIdPattern.test(taskId)) throw Error("Identificador de reconstrucción inválido.");
      const response = await fetcher(`${KIRI_URL}/model/getStatus?serialize=${encodeURIComponent(taskId)}`,
        { headers, signal: AbortSignal.timeout(15_000) });
      checkResponse(response);
      const payload = await response.json() as { code?: number; ok?: boolean; data?: { serialize?: string; status?: number } };
      if (!successfulPayload(payload) || payload.data?.serialize !== taskId) throw Error("Estado de proveedor no verificable.");
      const states: Record<number, ReconstructionState> = {
        [-1]: "uploading", 0: "processing", 1: "failed", 2: "provider_ready", 3: "queued", 4: "expired",
      };
      const state = states[payload.data.status ?? NaN];
      if (!state) throw Error("Estado de proveedor desconocido.");
      return { provider: "kiri", taskId, state };
    },
    async resultZipUrl(taskId) {
      if (!taskIdPattern.test(taskId)) throw Error("Identificador de reconstrucción inválido.");
      const response = await fetcher(`${KIRI_URL}/model/getModelZip?serialize=${encodeURIComponent(taskId)}`,
        { headers, signal: AbortSignal.timeout(15_000) });
      checkResponse(response);
      const payload = await response.json() as { code?: number; ok?: boolean; data?: { serialize?: string; modelUrl?: string } };
      if (!successfulPayload(payload) || payload.data?.serialize !== taskId || !payload.data.modelUrl)
        throw Error("El proveedor no confirmó el archivo de reconstrucción.");
      const url = new URL(payload.data.modelUrl);
      if (url.protocol !== "https:" || url.username || url.password)
        throw Error("El enlace de reconstrucción no es seguro.");
      return url;
    },
  };
}
