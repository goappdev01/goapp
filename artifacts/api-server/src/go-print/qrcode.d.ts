declare module "qrcode" {
 const qr:{create(value:string,options:{errorCorrectionLevel:string}):{modules:{size:number;get(x:number,y:number):number}}};
 export default qr;
}
