import QRCode from "qrcode";
import { createHash } from "node:crypto";
import { demoRaster, demoFixturePdf, type DemoRaster } from "@workspace/api-zod/go-print";
export function createDemoAsset(kind:"shop_qr"|"test_page"|"fixture_pdf",url:string|null):{raster:DemoRaster;hash:string}{
 const matrix=kind==="shop_qr"?QRCode.create(url!,{errorCorrectionLevel:"M"}).modules:undefined;
 const raster=demoRaster(kind,matrix);return {raster,hash:createHash("sha256").update(raster.pixels).digest("hex")};
}
export {demoFixturePdf};
