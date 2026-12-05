import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{React,createRoot,document,rn,ts}=require('./helpers/react-lifecycle.cjs');
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
const treeScope={exports:{}};vm.runInNewContext(compile(fs.readFileSync('../../lib/api-zod/src/go-roadmap.ts','utf8')),treeScope);
const canonical=treeScope.exports.GO_ROADMAP_TREE;
const flat=nodes=>nodes.flatMap(n=>[n,...flat(n.children??[])]),plain=value=>JSON.parse(JSON.stringify(value));
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
freeze(canonical);
const code=compile(fs.readFileSync('components/empresa/GoRoadmapScreen.tsx','utf8'))+'\nexports.tree=ROADMAP_TREE;';
function moduleFor(tree=canonical,overrides={}){
 const modules={react:React,'react-native':rn,'@workspace/api-zod':{GO_ROADMAP_TREE:tree},'@/components/ui/GoCloseButton':{GoCloseButton:()=>null},'@expo/vector-icons':{Feather:()=>null},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34,left:0,right:0})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@/components/DraggableFAB':{DraggableFAB:()=>null},'./GoEticaScreen':{GoEticaScreen:()=>null},'./GoEthicsPillarsScreen':{GoEthicsPillarsScreen:()=>null},'@/lib/ethicsPillars':{ETHICS_PILLARS_KEY:'pilaresEticos',ETHICS_PILLARS_TITLE:'Pilares fundamentales de ética'},'../financial/FinancialPlanScreen':{FinancialPlanScreen:()=>null},...overrides};
 const scope={exports:{},require:name=>{if(!(name in modules))throw Error('Unexpected import '+name);return modules[name];},setTimeout,clearTimeout};vm.runInNewContext(code,scope);return scope.exports;
}

test('Compras is preserved exactly once, with its stable key, location, order and existing progress',()=>{
 const before=JSON.stringify(canonical),{tree}=moduleFor();
 const old=canonical.find(n=>n.key==='social'),social=tree.find(n=>n.key==='social');
 assert.equal(social.children.filter(n=>n.key==='compras').length,1);
 assert.equal(social.children.find(n=>n.key==='compras'),old.children.find(n=>n.key==='compras'));
 assert.deepEqual(plain(social.children.filter(n=>n.key!=='go_calculator')),plain(old.children));
 assert.equal(JSON.stringify(canonical),before);
});

test('only the minimal local GoCalculator reference is added, pending integral validation, without new capabilities',()=>{
 const {tree}=moduleFor(),calc=flat(tree).filter(n=>n.key==='go_calculator');assert.equal(calc.length,1);
 assert.equal(calc[0].label,'Calculadora GO');assert.equal(calc[0].progress,0);
 assert.match(calc[0].desc,/GoCalculator.*pendiente de validación integral/);
 assert.match(calc[0].desc,/sin habilitación comercial/);assert.equal(calc[0].children,undefined);
 assert.deepEqual(plain(tree.map(n=>({...n,...(n.children?{children:n.children.filter(c=>c.key!=='go_calculator')}:{})}))),plain(canonical));
 const component=fs.readFileSync('components/landing/GoCalculator.tsx','utf8');assert.match(component,/calculateGoExpression/);
 assert.ok(!calc[0].desc.includes('Proyecciones'),'the existing financial tools are not the arithmetic calculator');
});

test('a repeated projection or an existing reference elsewhere never duplicates or reclassifies the module',()=>{
 const first=moduleFor().tree;assert.equal(moduleFor(first).tree,first);
 const elsewhere=plain(canonical);elsewhere.find(n=>n.key==='ia').children.push({key:'go_calculator',label:'Existing approved name',progress:20,emoji:'🧮',color:'#fff',desc:'Existing approved reference'});
 assert.equal(moduleFor(elsewhere).tree,elsewhere);assert.equal(flat(moduleFor(elsewhere).tree).filter(n=>n.key==='go_calculator').length,1);
});

const text=n=>Array.isArray(n)?n.map(text).join(''):n&&typeof n==='object'?text(n.props?.children):typeof n==='string'||typeof n==='number'?String(n):'';
const dom=n=>n?[n,...n.childNodes.flatMap(dom)]:[];
for(const lang of ['es','en'])test('real ADMIN Roadmap navigates to both entries and their information in '+lang,async()=>{
 const records=new Map();let sequence=0;
 function host(kind){return p=>{const key=React.useRef(++sequence).current;records.set(key,{kind,props:p});return React.createElement(kind==='Text'?'span':'div',{'data-native':kind},p.children);};}
 const native={...rn,View:host('View'),Text:host('Text'),ScrollView:host('ScrollView'),TouchableOpacity:host('TouchableOpacity'),Modal:p=>{if(p.visible)records.set('info-modal',{kind:'Modal',props:p});return p.visible?React.createElement('div',{},p.children):null;}};
 const ui=moduleFor(canonical,{'react-native':native,'@/contexts/LanguageContext':{useLanguage:()=>({lang})}});
 function Host(){const [navStack,setNavStack]=React.useState([]);return React.createElement(ui.GoRoadmapScreen,{navStack,setNavStack});}
 const container=document.createElement('div'),root=createRoot(container);
 try{
  await React.act(()=>root.render(React.createElement(Host)));
  const social=[...records.values()].find(n=>n.kind==='TouchableOpacity'&&text(n.props.children).includes('GO SOCIAL'));assert.ok(social);
  await React.act(()=>social.props.onPress({stopPropagation(){}}));
  assert.ok(container.textContent.includes(lang==='es'?'Compras':'Shopping'));
  const label=lang==='es'?'Calculadora GO':'GO Calculator';
  const span=dom(container).find(n=>n.nodeName==='SPAN'&&n.textContent===label);assert.ok(span);
  const card=span.parentNode.parentNode.parentNode;
  assert.ok(card.textContent.includes(lang==='es'?'Pendiente':'Pending'));
  assert.ok(!card.textContent.includes(lang==='es'?'Terminado':'Done'));
  const info=[...records.values()].filter(n=>n.kind==='TouchableOpacity'&&text(n.props.children)==='i').at(-1);assert.ok(info);
  await React.act(()=>info.props.onPress({stopPropagation(){}}));
  assert.ok(records.has('info-modal'));
  assert.ok(text(records.get('info-modal').props.children).includes(lang==='es'?'Módulo pendiente de validación integral':'Module validation pending'));
 }finally{await React.act(()=>root.unmount());}
});
