export const GO_SOCIAL_NETWORKS = [
 {id:"instagram",label:"Instagram",icon:"instagram",color:"#D62976",url:"https://www.instagram.com/",androidPackage:"com.instagram.android"},
 {id:"facebook",label:"Facebook",icon:"facebook-f",color:"#1877F2",url:"https://www.facebook.com/",androidPackage:"com.facebook.katana"},
 {id:"whatsapp",label:"WhatsApp",appUrl:"whatsapp://app",icon:"whatsapp",color:"#128C42",url:"https://web.whatsapp.com/",androidPackage:"com.whatsapp"},
 {id:"telegram",label:"Telegram",appUrl:"tg://",icon:"telegram",color:"#168AC1",url:"https://web.telegram.org/",androidPackage:"org.telegram.messenger"},
 {id:"linkedin",label:"LinkedIn",icon:"linkedin-in",color:"#0A66C2",url:"https://www.linkedin.com/feed/",androidPackage:"com.linkedin.android"},
 {id:"tiktok",label:"TikTok",icon:"tiktok",color:"#111827",url:"https://www.tiktok.com/",androidPackage:"com.zhiliaoapp.musically"},
 {id:"x",label:"X",icon:"x-twitter",color:"#111827",url:"https://x.com/",androidPackage:"com.twitter.android"},
 {id:"youtube",label:"YouTube",icon:"youtube",color:"#E62117",url:"https://www.youtube.com/",androidPackage:"com.google.android.youtube"},
] as const;
export type GoSocialId=typeof GO_SOCIAL_NETWORKS[number]["id"];
type Ports={platform:string;openURL:(url:string)=>Promise<unknown>;openApplication?:(packageName:string)=>Promise<boolean>};
/** Explicit user-selected launch only. No account linking, app inventory, personal payload or automatic sharing. */
export async function openGoSocial(id:GoSocialId,ports:Ports):Promise<void>{
 const network=GO_SOCIAL_NETWORKS.find(n=>n.id===id);
 if(!network)throw Error("SOCIAL_UNKNOWN_TARGET");
 if(ports.platform==="android"&&ports.openApplication){try{if(await ports.openApplication(network.androidPackage))return;}catch{/* The same selected destination can still open on the web. */}}
 if(ports.platform!=="web"&&"appUrl" in network){try{await ports.openURL(network.appUrl);return;}catch{/* Open the official web destination if this native handler is absent. */}}
 // Universal/App Links let the OS use the installed application where its official
 // association and the user's preferences permit; otherwise HTTPS opens the website.
 await ports.openURL(network.url);
}
