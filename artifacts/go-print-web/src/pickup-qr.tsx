import { useEffect, useState } from "react";
import { printIdSchema } from "@workspace/api-zod/go-print";
import { ApiError } from "./api";
import type { Lang } from "./types";
export function pickupPayload(business: string, code: string) {
  printIdSchema.parse(business);
  if (!/^[A-F\d]{16}$/.test(code))
    throw new ApiError("INVALID_PICKUP_CODE", 400);
  return JSON.stringify({ go_print_pickup: 1, business, code });
}
export function pickupInput(value: string, business: string) {
  if (!value.trim().startsWith("{")) return value;
  try {
    const payload = JSON.parse(value);
    if (
      payload.go_print_pickup !== 1 ||
      payload.business !== business ||
      Object.keys(payload).sort().join(",") !== "business,code,go_print_pickup"
    )
      throw Error();
    pickupPayload(business, payload.code);
    return payload.code as string;
  } catch {
    throw new ApiError("INVALID_PICKUP_CODE", 400);
  }
}
export function PickupQr({
  business,
  code,
  lang,
}: {
  business: string;
  code: string;
  lang: Lang;
}) {
  const [image, setImage] = useState("");
  useEffect(() => {
    let alive = true;
    import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(pickupPayload(business, code), {
          width: 180,
          margin: 3,
          errorCorrectionLevel: "M",
        }),
      )
      .then((url) => {
        if (alive) setImage(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [business, code]);
  return image ? (
    <img
      className="pickup-qr"
      src={image}
      width="180"
      height="180"
      alt={
        lang === "es"
          ? "QR de recogida. No contiene el enlace privado del pedido."
          : "Collection QR. It does not contain the private order link."
      }
    />
  ) : null;
}
