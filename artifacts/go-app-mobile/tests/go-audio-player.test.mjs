import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),tick=()=>new Promise(setImmediate);
function load(file,imports={}){const context={exports:{},Date,Intl,setTimeout,clearTimeout,AbortController,require:name=>{if(name in imports)return imports[name];throw Error('Unexpected '+name);}};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,context);return context.exports;}
const nodes=tree=>!tree||typeof tree!=='object'?[]:[tree,...(tree.children??[]).flat(Infinity).flatMap(nodes)];
const text=tree=>nodes(tree).flatMap(node=>node.children??[]).filter(value=>typeof value==='string').join(' ').replace(/\s+/g,' ');
function playerUI(width=390,handedness='right',timed=true){let cursor=0;const state=[],seeks=[],calls=[];
 const React={createElement:(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)}),useState:value=>{const index=cursor++;if(!(index in state))state[index]=value;return[state[index],next=>state[index]=typeof next==='function'?next(state[index]):next];}};
 const {GoAudioPlayer}=load('components/ui/GoAudioPlayer.tsx',{react:React,'react-native':{Text:'Text',View:'View',useWindowDimensions:()=>({width,height:844})},'@expo/vector-icons':{Feather:'Icon'},'./GoPressable':{GoPressable:'Button'}});
 const props={handedness,playing:true,rate:1.25,position:563,duration:948,onToggle:()=>calls.push('toggle'),onRate:()=>calls.push('rate'),onClose:()=>calls.push('close'),...(timed?{onSeek:seconds=>seeks.push(seconds)}:{})};
 return{props,seeks,calls,render(){cursor=0;return GoAudioPlayer(props);}};
}
const byId=(tree,suffix)=>nodes(tree).find(node=>node.props.testID==='go-audio-player-'+suffix);
for(const width of [320,390,844])for(const hand of ['left','right'])test('shared player has real mm:ss, circular thumb-side controls and room at '+width+'/'+hand,()=>{
 const f=playerUI(width,hand),tree=f.render(),group=byId(tree,'controls');
 assert.equal(text(byId(tree,'time')),'09:23 / 15:48');assert.equal(group.props.style.flexDirection,hand==='left'?'row-reverse':'row');assert.equal(group.props.style.alignSelf,hand==='left'?'flex-start':'flex-end');
 const buttons=group.children.filter(node=>node?.type==='Button');assert.equal(buttons.length,5);assert.equal(buttons.at(-1).props.testID,'go-audio-player-toggle');
 for(const button of buttons){const style=button.props.style;assert.ok(style.width>=48&&style.height>=48);assert.equal(style.borderRadius,style.width/2);}
 assert.ok(buttons.reduce((sum,node)=>sum+node.props.style.width,0)+16<=width-48);
 byId(tree,'back').props.onPress();byId(tree,'forward').props.onPress();assert.deepEqual(f.seeks,[548,578]);
});
test('drag previews exact destination, release and tap seek once, accessibility advances seconds',async()=>{
 const f=playerUI();f.props.duration=1200;let tree=f.render(),progress=byId(tree,'progress');progress.props.onLayout({nativeEvent:{layout:{width:300}}});tree=f.render();progress=byId(tree,'progress');
 progress.props.onResponderGrant({nativeEvent:{locationX:150}});assert.equal(text(byId(f.render(),'time')),'10:00 / 20:00');
 byId(f.render(),'progress').props.onResponderMove({nativeEvent:{locationX:225}});assert.equal(text(byId(f.render(),'time')),'15:00 / 20:00');assert.deepEqual(f.seeks,[]);
 byId(f.render(),'progress').props.onResponderRelease({nativeEvent:{locationX:225}});await tick();assert.deepEqual(f.seeks,[900]);
 byId(f.render(),'progress').props.onResponderGrant({nativeEvent:{locationX:30}});byId(f.render(),'progress').props.onResponderRelease({nativeEvent:{locationX:30}});await tick();assert.deepEqual(f.seeks,[900,120]);
 byId(f.render(),'progress').props.onAccessibilityAction({nativeEvent:{actionName:'increment'}});await tick();assert.equal(f.seeks.at(-1),578);
 assert.equal(byId(f.render(),'progress').props.accessibilityRole,'adjustable');assert.equal(byId(f.render(),'progress').props.onResponderTerminationRequest(),false,'scrubbing owns the contact instead of the screen close swipe');
});
test('untimed system speech never displays invented duration or seconds controls',()=>{const f=playerUI(320,'right',false),tree=f.render();assert.equal(byId(tree,'time'),undefined);assert.equal(byId(tree,'progress'),undefined);assert.equal(byId(tree,'back'),undefined);assert.equal(byId(tree,'controls').children.filter(node=>node?.type==='Button').length,3);});
function audioFixture({available=true,synthesize}={}){const calls=[],disposed=[],players=[];let cancels=0;
 const native={isAvailable:()=>available,synthesize:synthesize??(async options=>{calls.push(options);return{uri:'file:///private/speech.wav'};}),dispose:async uri=>disposed.push(uri),cancel:async()=>{cancels++;}};
 const createAudioPlayer=(source,options)=>{let listener;const status={currentTime:0,duration:0,playing:false,isBuffering:false,isLoaded:false,didJustFinish:false,error:null};const audio={source,options,currentStatus:status,currentTime:0,duration:0,isLoaded:false,playing:false,rates:[],seeks:[],playCalls:0,pauseCalls:0,removed:false,
   addListener:(_name,fn)=>{listener=fn;return{remove:()=>listener=null};},play(){this.playCalls++;},pause(){this.pauseCalls++;},remove(){this.removed=true;},setPlaybackRate(rate,quality){this.playbackRate=rate;this.rates.push([rate,quality]);},async seekTo(...args){this.seeks.push(args);status.currentTime=args[0];this.currentTime=args[0];},emit(patch){Object.assign(status,patch);Object.assign(this,status);listener?.({...status});}};players.push(audio);return audio;};
 const {createDeviceSpeechAudio}=load('lib/deviceSpeechAudio.ts',{expo:{requireOptionalNativeModule:()=>native},'expo-audio':{createAudioPlayer}});
 return{adapter:createDeviceSpeechAudio(),calls,disposed,players,get cancels(){return cancels;}};
}
test('native audio uses player duration and preserves one generated source through seek/rate/pause',async()=>{
 const f=audioFixture(),statuses=[],events=[];f.adapter.start('Texto local largo.',{language:'es-ES',rate:1.25},{onStart:()=>events.push('start'),onDone:()=>events.push('done'),onError:()=>events.push('error'),onPlayback:state=>statuses.push(state)});await tick();
 const audio=f.players[0];assert.equal(f.calls[0].rate,undefined,'synthesize at natural voice speed, apply playback rate once');audio.emit({duration:948,currentTime:563,isLoaded:true,playing:true});assert.equal(statuses.at(-1).duration,948);assert.equal(statuses.at(-1).position,563);assert.equal(statuses.at(-1).playing,true);
 await f.adapter.seek(578);assert.deepEqual(audio.seeks.at(-1),[578,0,0]);await f.adapter.setRate(1.5);await f.adapter.pause();assert.equal(audio.pauseCalls,1);await f.adapter.resume();assert.equal(audio.playCalls,3);
 audio.emit({currentTime:948,playing:false,didJustFinish:true});assert.equal(events.at(-1),'done');assert.equal(audio.removed,false,'ended file stays available for replay and seek');await f.adapter.seek(100);assert.equal(f.calls.length,1);assert.equal(f.players.length,1);assert.deepEqual(audio.rates,[[1.25,'high'],[1.5,'high']]);
 await f.adapter.stop();assert.equal(audio.removed,true);assert.deepEqual(f.disposed,['file:///private/speech.wav']);
});
test('missing native file synthesis keeps fallback available without creating any timed player',()=>{const f=audioFixture({available:false});assert.equal(f.adapter,null);assert.equal(f.players.length,0);});
test('closing during synthesis disposes the late private file and never starts audio',async()=>{let release;const f=audioFixture({synthesize:()=>new Promise(resolve=>release=resolve)});let error=0;f.adapter.start('Privado',{language:'es-ES',rate:1},{onStart(){throw Error('late start');},onDone(){},onError(){error++;}});await f.adapter.stop();release({uri:'file:///private/late.wav'});await tick();assert.equal(f.players.length,0);assert.deepEqual(f.disposed,['file:///private/late.wav']);assert.equal(error,0);});
const helper=require('./helpers/unified-note-fixture.cjs'),voice=helper.load('lib/centralVoicePreferences.ts'),contract=helper.load('../../lib/api-zod/src/central-assistant.ts',{zod:require('zod')}),{CentralConversation}=helper.load('lib/centralConversation.ts',{'@workspace/api-zod':contract,'./centralVoicePreferences':voice},{AbortController});
test('timed GO keeps speech activity tied to audio and seek/rate never regenerate the reply',async()=>{
 const spoken=[],seeks=[],rates=[];let callbacks,provider=0;
 const model=new CentralConversation('player',{read:async()=>null,write:async()=>{},remove:async()=>{},respond:async()=>{provider++;return{answer:'unused'};},speak:(...args)=>{spoken.push(args[0]);callbacks=args;},stop(){},pause:async()=>{},resume:async()=>{},seek:async seconds=>seeks.push(seconds),setRate:async rate=>rates.push(rate)});
 await model.restore();model.playLocalResponse('Respuesta local.');assert.equal(model.speaking,false);callbacks[4]({position:563,duration:948,playing:true,seekable:true});assert.equal(model.speaking,true);await model.seekSpeech(578);await model.changeSpeechRate(2);assert.deepEqual(seeks,[578]);assert.deepEqual(rates,[1.5]);assert.equal(spoken.length,1);assert.equal(provider,0);
 callbacks[4]({position:578,duration:948,playing:false,seekable:true});assert.equal(model.speaking,false);await model.resumeSpeech();assert.equal(model.speaking,false,'resume waits for actual player state');callbacks[1]();assert.equal(model.speaking,true);
 callbacks[4]({position:948,duration:948,playing:false,seekable:true});callbacks[2]();assert.equal(model.speechMessageIndex,'demo-result');assert.equal(model.speaking,false);await model.seekSpeech(200);assert.equal(spoken.length,1);model.stopSpeech();callbacks[4]({position:20,duration:948,playing:true,seekable:true});assert.equal(model.speaking,false);assert.equal(model.speechMessageIndex,null);
});
test('unsupported system pause honestly stops and replay begins from the start without provider calls',async()=>{const spoken=[];let callbacks;
 const model=new CentralConversation('fallback',{read:async()=>null,write:async()=>{},remove:async()=>{},respond:async()=>{throw Error('No paid/provider call');},speak:(...args)=>{spoken.push(args[0]);callbacks=args;},stop(){},pause:async()=>'restart'});await model.restore();model.playLocalResponse('Respuesta completa');callbacks[1]();await model.pauseSpeech();assert.equal(model.speaking,false);assert.equal(model.speechRestartRequired,true);await model.resumeSpeech();assert.deepEqual(spoken,['Respuesta completa','Respuesta completa']);assert.equal(model.speechRestartRequired,false);assert.equal(model.speaking,false);model.stopSpeech();
});

test('progress thumb stays completely inside both track extremes',()=>{
 const f=playerUI();f.props.duration=1200;byId(f.render(),'progress').props.onLayout({nativeEvent:{layout:{width:300}}});
 for(const position of [-50,0,563,1200,1300]){f.props.position=position;const thumb=byId(f.render(),'thumb').props.style;assert.ok(thumb.left>=0);assert.ok(thumb.left+thumb.width<=300);if(position<=0)assert.equal(thumb.left,0);if(position>=1200)assert.equal(thumb.left,282);}
});
for(const state of ['paused','ended'])test('seeking '+state+' native audio continues the same file once with the selected rate and actual mouth status',async()=>{
 const f=audioFixture(),statuses=[];let starts=0;f.adapter.start('Respuesta existente',{language:'es-ES',rate:1.25},{onStart:()=>starts++,onDone(){},onError(){throw Error('Playback failed');},onPlayback:value=>statuses.push(value)});await tick();const audio=f.players[0];
 audio.emit({isLoaded:true,duration:948,currentTime:state==='ended'?948:100,playing:false,didJustFinish:state==='ended'});await f.adapter.setRate(1.5);await f.adapter.seek(563);
 assert.equal(f.calls.length,1);assert.equal(f.players.length,1);assert.equal(audio.source.uri,'file:///private/speech.wav');assert.equal(audio.playCalls,2,'one initial playback request and one seek continuation');assert.deepEqual(audio.seeks.at(-1),[563,0,0]);assert.equal(audio.playbackRate,1.5);assert.deepEqual(audio.rates,[[1.25,'high'],[1.5,'high']]);
 assert.equal(starts,0,'seeking must not manufacture an audio-start callback');assert.equal(statuses.at(-1).playing,false);audio.emit({currentTime:563,playing:true,didJustFinish:false});assert.equal(starts,1);assert.equal(statuses.at(-1).playing,true);
 const plays=audio.playCalls;await f.adapter.seek(948);assert.equal(audio.playCalls,plays,'seeking the exact end does not restart the response');await f.adapter.stop();
});
for(const action of ['seek','resume'])test('cancellation during pending '+action+' cannot reactivate a disposed native player',async()=>{
 const f=audioFixture();f.adapter.start('Fuente anterior',{language:'es-ES',rate:1.5},{onStart(){},onDone(){},onError(){}});await tick();const audio=f.players[0];audio.emit({isLoaded:true,duration:948,currentTime:948,playing:false,didJustFinish:true});let release;audio.seekTo=(...args)=>{audio.seeks.push(args);return new Promise(resolve=>release=resolve);};
 const pending=action==='seek'?f.adapter.seek(300):f.adapter.resume();await f.adapter.stop();release();await pending;assert.equal(audio.removed,true);assert.equal(audio.playCalls,1);assert.equal(f.calls.length,1);assert.deepEqual(f.disposed,['file:///private/speech.wav']);
});
test('a replaced source cannot be restarted by completion of its old seek',async()=>{
 const f=audioFixture();f.adapter.start('Anterior',{language:'es-ES',rate:1.5},{onStart(){},onDone(){},onError(){}});await tick();const old=f.players[0];old.emit({isLoaded:true,duration:948,currentTime:100,playing:false});let release;old.seekTo=()=>new Promise(resolve=>release=resolve);const pending=f.adapter.seek(300);
 f.adapter.start('Nueva respuesta',{language:'es-ES',rate:1.25},{onStart(){},onDone(){},onError(){}});await tick();release();await pending;assert.equal(old.removed,true);assert.equal(old.playCalls,1);assert.equal(f.players.length,2);assert.equal(f.players[1].playCalls,1);await f.adapter.stop();
});
function recorderSeekFixture(){
 const source=ts.createSourceFile('index.tsx',readFileSync('app/index.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let initializer;
 function find(node){if(ts.isVariableDeclaration(node)&&node.name.getText(source)==='seekAudioTo')initializer=node.initializer;else ts.forEachChild(node,find);}find(source);assert.ok(initializer,'existing recording adapter remains wired');
 const audio={duration:948,currentTime:948,paused:true,playbackRate:1.5,playCalls:0,pauseCalls:0,async play(){this.playCalls++;},pause(){this.pauseCalls++;}},ref={current:audio},positions=[];
 const context={exports:{},audioElRef:ref,ensureAudioEl:()=>audio,setAudioCurrentTime:value=>positions.push(value)};
 vm.runInNewContext(ts.transpileModule('const seekAudioTo='+initializer.getText(source)+';exports.seek=seekAudioTo;',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
 return{audio,ref,positions,seek:context.exports.seek};
}
test('the existing web recorder also continues from a sought position with its retained rate and source',async()=>{const f=recorderSeekFixture();await f.seek(563);assert.equal(f.audio.currentTime,563);assert.equal(f.audio.playCalls,1);assert.equal(f.audio.playbackRate,1.5);assert.deepEqual(f.positions,[563]);await f.seek(948);assert.equal(f.audio.playCalls,1);assert.equal(f.audio.pauseCalls,1);});
test('disposing or replacing the recorder element before seek continuation prevents old playback',async()=>{for(const replacement of [null,{}]){const f=recorderSeekFixture(),pending=f.seek(563);f.ref.current=replacement;await pending;assert.equal(f.audio.playCalls,0);}});

test('recorder completion retains the actual end position and stale element callbacks cannot alter the next source',()=>{
 const source=ts.createSourceFile('index.tsx',readFileSync('app/index.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let initializer;function find(node){if(ts.isVariableDeclaration(node)&&node.name.getText(source)==='ensureAudioEl')initializer=node.initializer;else ts.forEachChild(node,find);}find(source);assert.ok(initializer);
 const ref={current:null},positions=[],playing=[],durations=[];class Audio{constructor(uri){this.src=uri;this.currentTime=948;this.duration=948;}}
 const context={exports:{},Platform:{OS:'web'},audioUri:'blob:recording',audioElRef:ref,playbackRate:1.5,window:{Audio},releaseAudioEl:()=>{ref.current=null;},setIsPlaying:value=>playing.push(value),setAudioCurrentTime:value=>positions.push(value),setAudioDuration:value=>durations.push(value)};
 vm.runInNewContext(ts.transpileModule('const ensureAudioEl='+initializer.getText(source)+';exports.ensure=ensureAudioEl;',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);const audio=context.exports.ensure();audio.onended();assert.deepEqual(positions,[948]);assert.deepEqual(playing,[false]);ref.current={src:'blob:replacement'};audio.onplay();audio.onpause();audio.onended();audio.ontimeupdate();audio.onloadedmetadata();audio.onerror();assert.deepEqual(positions,[948]);assert.deepEqual(playing,[false]);assert.deepEqual(durations,[]);
});
