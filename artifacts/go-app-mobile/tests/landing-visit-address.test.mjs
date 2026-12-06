import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { createRequire } from "node:module";
const require=createRequire(path.join(process.cwd(),"package.json")),ts=require("typescript");
const source=fs.readFileSync("components/landing/LandingVisitAddressDisclosure.tsx","utf8");
const ctx={exports:{},require(name){
  if(name==="react")return {};
  if(name==="react-native")return {};
  if(name==="@react-native-async-storage/async-storage")return {default:{}};
  if(name==="@expo/vector-icons")return {Feather(){}};
  if(name==="@/components/ui/GoPressable")return {GoPressable(){}};
  throw Error("Unexpected import: "+name);
}};
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,ctx);

test("address expansion preference is isolated by authenticated user and safely encoded",()=>{
  const key=ctx.exports.landingVisitAddressPreferenceKey;
  assert.notEqual(key("user-a"),key("user-b"));
  assert.equal(key("user/a"),"go_landing_visit_address_v1:user%2Fa");
  assert.equal(key(null),key(undefined));
});

test("address disclosure loads and saves only the current user's expanded state",()=>{
  assert.match(source,/AsyncStorage\.getItem\(key\)/);
  assert.match(source,/AsyncStorage\.setItem\(key, next \? "1" : "0"\)/);
  assert.match(source,/generation\.current === request/);
  assert.match(source,/testID="landing-visit-address-full"/);
  const fullAddress=source.match(/<Text testID="landing-visit-address-full"([\s\S]*?)>\s*\{address\}/);
  assert.ok(fullAddress,"expanded address is rendered from the stored value");
  assert.doesNotMatch(fullAddress[1],/numberOfLines|ellipsizeMode/);
});
