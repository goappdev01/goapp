export type QrCameraRuntime = {
  secure:boolean; media?:Pick<MediaDevices,"getUserMedia">;
  frame:(video:HTMLVideoElement)=>string|null|Promise<string|null>;
  schedule:(fn:FrameRequestCallback)=>number; cancel:(id:number)=>void;
};
let decoder:Promise<typeof import("jsqr")>|undefined;
export async function decodeQrPixels(data:Uint8ClampedArray,width:number,height:number) {
  const {default:jsQR}=await(decoder??=import("jsqr"));
  return jsQR(data,width,height,{inversionAttempts:"attemptBoth"})?.data??null;
}
function cameraFrames() {
 let canvas:HTMLCanvasElement;
 return (video:HTMLVideoElement)=>{
  canvas??=document.createElement("canvas"); const scale=Math.min(1,960/video.videoWidth);
  canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx||!canvas.width||!canvas.height)return null;
  ctx.drawImage(video,0,0,canvas.width,canvas.height);
  const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
  return decodeQrPixels(frame.data,frame.width,frame.height);
 };
}
// No upload, recording or external decoder. Closing also cancels late permission grants.
export function startQrCamera(video:HTMLVideoElement,onValue:(value:string)=>void,onError:(name:string)=>void,
  runtime:QrCameraRuntime={secure:isSecureContext,media:navigator.mediaDevices,frame:cameraFrames(),schedule:fn=>window.requestAnimationFrame(fn),cancel:id=>window.cancelAnimationFrame(id)}) {
  let active=true,stream:MediaStream|null=null,scheduled=0,last=0;
  const stop=()=>{active=false;runtime.cancel(scheduled);stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;};
  if(!runtime.secure||!runtime.media){queueMicrotask(()=>{if(active)onError(runtime.secure?"NotSupportedError":"InsecureContext");});return stop;}
  void(async()=>{
    try {
      const next=await runtime.media!.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      if(!active){next.getTracks().forEach(t=>t.stop());return;}
      stream=next;video.srcObject=stream;await video.play();
      const tick:FrameRequestCallback=async(now)=>{
        if(!active)return;
        try {
          if(now-last>=150 && video.readyState>=2){last=now;const value=await runtime.frame(video);if(!active)return;if(value){stop();onValue(value);return;}}
          scheduled=runtime.schedule(tick);
        } catch {stop();onError("NotReadableError");}
      };
      if(active)scheduled=runtime.schedule(tick);
    } catch(error){if(active){stop();onError((error as Error).name);}}
  })();
  return stop;
}
