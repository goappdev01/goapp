import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {auditWindowSources,currentWindowAudit} from '../check-go-window-close.mjs';
const require=createRequire(import.meta.url),ts=require(process.env.GO_WINDOW_TYPESCRIPT_MODULE||'typescript');
const root='artifacts/go-app-mobile';
test('all current windows have a common presenter, safe callback and no independent vertical close',()=>{const result=currentWindowAudit(root);assert.deepEqual(result.violations,[]);assert.ok(result.windows.length>=129);});
for(const [name,source]of [
 ['native','import {Modal} from "react-native";export const X=()=> <Modal onRequestClose={()=>{}}/>;'],
 ['decorative','export const X=()=> <CalendarCloseGuide/>;'],
 ['no-callback','import {GoScreenModal} from "@/components/ui/GoScreenModal";export const X=()=> <GoScreenModal/>;'],
 ['tool','export const X=()=> <GoToolPanel handedness="right"/>;'],
 ['custom-pan','const swipe=PanResponder.create({onPanResponderRelease:(e,g)=>{if(g.dy>80)onClose();}});'],
 ['disabled','import {GoScreenModal} from "@/components/ui/GoScreenModal";export const X=()=> <GoScreenModal closeGesture="disabled" onRequestClose={()=>{}}/>;'],
])test('future incompatible window is rejected: '+name,()=>assert.ok(auditWindowSources(new Map([['components/Future.tsx',source]])).violations.length));
test('future ordinary window inherits the standard and an explicit contextual tool is accepted',()=>{const source='import {GoScreenModal} from "@/components/ui/GoScreenModal";export const X=()=> <GoScreenModal onRequestClose={back}><GoToolPanel handedness="right" onGradientClose={back} closeGestureEnabled={!saving}/></GoScreenModal>';assert.deepEqual(auditWindowSources(new Map([['components/Future.tsx',source]])).violations,[]);});
const normalize=s=>s.replace(/\r\n/g,'\n');
for(const file of ['lib/calendarCloseResponder.ts','lib/screenCloseGesture.ts','components/ui/CalendarCloseGuide.tsx'])test('approved Calendar reference remains byte-equivalent: '+file,()=>{const old=execFileSync('git',['show','0c30c614:'+root+'/'+file],{encoding:'utf8',maxBuffer:32*1024*1024});assert.equal(normalize(fs.readFileSync(root+'/'+file,'utf8')),normalize(old));});
function calendar(source){const ast=ts.createSourceFile('index.tsx',source,99,true,4);let text;function walk(n){if(ts.isJsxElement(n)&&n.openingElement.attributes.properties.some(a=>a.name?.text==='calendarWatermark'))text=n.getText(ast);ts.forEachChild(n,walk);}walk(ast);assert.ok(text);return normalize(text);}
test('the entire approved Calendar modal, controls and navigation are unchanged',()=>{const old=execFileSync('git',['show','0c30c614:'+root+'/app/index.tsx'],{encoding:'utf8',maxBuffer:32*1024*1024});assert.equal(calendar(fs.readFileSync(root+'/app/index.tsx','utf8')),calendar(old));});
