import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const {React,createRoot,document}=require('./helpers/react-lifecycle.cjs');
const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('theme/businessActivityTheme.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:key=>{assert.equal(key,'react');return React},Map,WeakMap});
const {businessActivityTheme,businessActivityPresentation,useBusinessActivityPresentation,BusinessActivityThemeContext}=exports;
test('activity palette uses configured colors, travel green and cached white on-color button text',()=>{
 for(const [id,color]of [['restauracion','#f97316'],['belleza','#eab308'],['salud','#1e40af'],['deportes','#15803d'],['hoteles','#7c3aed']]){const theme=businessActivityTheme(id,color);assert.equal(theme.accent,color);assert.equal(businessActivityTheme(id,color),theme);}
 assert.equal(businessActivityTheme('viajes').accent,'#0d9488');assert.equal(businessActivityTheme('viaje').accent,'#0d9488');assert.equal(businessActivityTheme('restauracion','#f97316').foreground,'#ffffff');assert.equal(businessActivityTheme('belleza','#eab308').foreground,'#ffffff');assert.equal(businessActivityTheme('salud','#1e40af').foreground,'#ffffff');
});
test('decoration follows activity without mutating styles or replacing confirmation, error and warning colors',()=>{
 const base=Object.freeze({header:Object.freeze({borderColor:'#4A80BD55',color:'#7C69BE',backgroundColor:'#8B5CF611'}),success:Object.freeze({color:'#3D9A84'}),error:Object.freeze({color:'#EF4444'}),warning:Object.freeze({color:'#C4883A',backgroundColor:'#FFF4BF'}),geometry:Object.freeze({padding:12,borderRadius:14,minHeight:44})});const before=JSON.stringify(base),theme=businessActivityTheme('restauracion','#f97316'),p=businessActivityPresentation(base,theme);assert.equal(p.styles.header.borderColor,'#f9731655');assert.equal(p.styles.header.color,'#f97316');assert.equal(p.styles.header.backgroundColor,'#f9731611');assert.equal(JSON.stringify(p.styles.success),JSON.stringify(base.success));assert.equal(JSON.stringify(p.styles.error),JSON.stringify(base.error));assert.equal(JSON.stringify(p.styles.warning),JSON.stringify(base.warning));assert.equal(JSON.stringify(p.styles.geometry),JSON.stringify(base.geometry));assert.equal(JSON.stringify(base),before);assert.equal(p,businessActivityPresentation(base,theme));assert.equal(p.color('#CDE4FB','25'),'#f9731625');assert.equal(p.color('rgba(74,128,189,0.10)'),'#f973161a');assert.equal(businessActivityPresentation(base,null).styles,base);
});
test('real React context scopes shared widgets to the wizard and updates hue without leaking to sibling screens',async()=>{
 const base={button:{backgroundColor:'#4A80BD'}},seen={};function Probe({id}){seen[id]=useBusinessActivityPresentation(base);return React.createElement('div');}const root=createRoot(document.createElement('div'));const render=theme=>React.act(()=>root.render(React.createElement(React.Fragment,null,React.createElement(BusinessActivityThemeContext.Provider,{value:theme},React.createElement(Probe,{id:'inside'})),React.createElement(Probe,{id:'outside'}))));try{await render(businessActivityTheme('restauracion','#f97316'));assert.equal(seen.inside.styles.button.backgroundColor,'#f97316');assert.equal(seen.outside.styles,base);await render(businessActivityTheme('belleza','#eab308'));assert.equal(seen.inside.styles.button.backgroundColor,'#eab308');assert.equal(seen.outside.styles,base);}finally{await React.act(()=>root.unmount());}
});
