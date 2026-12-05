const lifecycle=require('./react-lifecycle.cjs');
function animationRuntime(){
 const pending=[],commands=[];
 class Value{constructor(value){this.value=value;this.revision=0;}setValue(value){this.value=value;}stopAnimation(callback){this.revision++;callback?.(this.value);}interpolate(config){return{source:this,...config};}}
 const Animated={Value,View:'Animated.View',timing(value,config){
  commands.push(config);
  return {start(callback){
   const revision=++value.revision;
   pending.push(()=>{const finished=revision===value.revision;if(finished)value.setValue(config.toValue);callback?.({finished});});
  }};
 }};
 return{Animated,commands,pending,flush(){const batch=pending.splice(0);batch.forEach(run=>run());}};
}
function motionFixture(options={}){
 const runtime=animationRuntime(),native={Animated:runtime.Animated,Dimensions:{get:()=>({width:options.width??390,height:844})}};
 const api=lifecycle.evaluate('components/landing/goPageTurnMotion.ts',{'react-native':native});
 let state={index:0,total:3,key:'synthetic-items',enabled:true,...options.state};const selected=[];
 const turn=api.createGoPageTurn(()=>({state:()=>state,threshold:options.threshold??20,select:index=>{selected.push(index);state={...state,index};}}));turn.setReduced(options.reduced??false);
 return{turn,selected,runtime,native,api,get state(){return state;},update(patch){state={...state,...patch};},close(){turn.dispose();}};
}
function pageTurnModule(native){
 const runtime=animationRuntime();
 const rn={...native,Dimensions:typeof native.Dimensions?.get==='function'?native.Dimensions:{get:()=>({width:390,height:844})},Animated:{...runtime.Animated,View:native.View},AccessibilityInfo:{isReduceMotionEnabled:async()=>true,addEventListener:()=>({remove(){}})}};
 const logic=lifecycle.evaluate('components/landing/goPageTurnMotion.ts',{'react-native':rn});
 return lifecycle.evaluate('components/landing/GoPageTurn.tsx',{'react-native':rn,'./goPageTurnMotion':logic});
}
module.exports={animationRuntime,motionFixture,pageTurnModule};
