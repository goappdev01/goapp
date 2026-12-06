type Rect = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
/** Independent corner controls only; never reads or transforms the orbital group. */
export function landingApprovedCornerControls({preset,qr,admin,qrSize,qrHit,physicalBottom,leftEdge,preserveQrPosition=false}:{
  preset:string;qr:Point;admin:Rect|null;qrSize:number;qrHit:number;physicalBottom:number;leftEdge?:number;preserveQrPosition?:boolean;
}):{qr:Point;admin:Rect|null}{
  const touchBottom=qr.y+qrSize+qrHit;
  const drop=preset==="grande"&&!preserveQrPosition?Math.min(8,Math.max(0,physicalBottom-8-touchBottom)):0;
  const nextQr=drop?{...qr,y:qr.y+drop}:qr;
  if(!admin)return {qr:nextQr,admin:null};
  const axis=leftEdge===undefined?qr.x+qrSize/2:leftEdge+(qrSize+2*qrHit)/2;
  const sharedColumn=leftEdge===undefined||Math.abs(qr.x-qrHit-leftEdge)<.001;
  const aligned=Math.abs(admin.x+admin.width/2-axis)<.001;
  const stacked=admin.y+admin.height<=qr.y-qrHit-2;
  // Already aligned large controls keep exactly their gap and share the same small descent.
  const nextAdmin=preset==="grande"&&sharedColumn&&aligned&&stacked?{...admin,y:admin.y+drop}:
    {...admin,x:axis-admin.width/2,y:sharedColumn?nextQr.y-qrHit-8-admin.height:nextQr.y+qrSize+qrHit-admin.height};
  // Only the large ADMIN descends a little further; QR and every other anchor stay unchanged.
  const lowerLimit=sharedColumn?Math.min(physicalBottom-8-nextAdmin.height,nextQr.y-qrHit-2-nextAdmin.height):physicalBottom-8-nextAdmin.height;
  const adminDrop=preset==="grande"?Math.min(6,Math.max(0,lowerLimit-nextAdmin.y)):0;
  return {qr:nextQr,admin:adminDrop?{...nextAdmin,y:nextAdmin.y+adminDrop}:nextAdmin};
}
