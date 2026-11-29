import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function fixture(reservation) {
  class Element {
    children=[];
    append(...items){this.children.push(...items);}
    setAttribute(){}
    addEventListener(){}
  }
  const elements=new Map(), requests=[];
  const document={
    getElementById(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},
    createElement(){return new Element();},
    addEventListener(){},
  };
  const context=vm.createContext({
    document, location:{pathname:'/remote/'}, window:{confirm:()=>false},
    Option:class {constructor(text,value){this.text=text;this.value=value;}},
    setInterval(){}, fetch:()=>new Promise(()=>{}),
  });
  vm.runInContext(readFileSync(new URL('../orbit-v2.js',import.meta.url),'utf8'),context);
  context.requests=requests;
  context.reservation=reservation;
  vm.runInContext(`
    state={operational:{reservation,wheel:{enabled:false}}};
    api=async(route,body)=>{requests.push({route,body});return {};};
    refresh=async()=>{};
  `,context);
  context.box=new Element();
  vm.runInContext('renderTeamSelection(box,state.operational)',context);
  return {context,requests,select:context.box.children[0].children[0]};
}

test('computer selection uses the existing team route and keeps Codex account independent',async()=>{
  const f=fixture({state:'available',selected_team:'PC1'});
  assert.equal(f.select.children[0].text,'PC1 — RAÚL');
  assert.equal(f.select.children[1].text,'PC2 — TESO');
  f.select.value='PC2';
  await f.select.onchange();
  assert.deepEqual(f.requests.map(r=>r.route),['team']);
  assert.equal(f.requests[0].body.team,'PC2');
});

test('held reservations disable switching computers',()=>{
  for(const state of ['producing','stopping','recovery']){
    const f=fixture({state,active_team:'PC1',selected_team:'PC1'});
    assert.equal(f.select.disabled,true);
  }
});

test('unverified stop and lost communication stay visibly blocked',()=>{
  for(const [reservation,label] of [
    [{state:'stopping'},'DETENIENDO'],
    [{state:'recovery'},'PARADO'],
    [{state:'producing',communication_uncertain:true},'PARADO'],
  ]){
    const f=fixture(reservation);
    assert.equal(vm.runInContext('factoryMode({reservation,wheel:{enabled:true}})[1]',f.context),label);
  }
});

test('an authenticated ready PC2 can display the active production state',()=>{
  const reservation={state:'producing',selected_team:'PC2',active_team:'PC2',worker_ready:true};
  const f=fixture(reservation);
  assert.equal(vm.runInContext('factoryMode({reservation,wheel:{enabled:true}})[1]',f.context),'ACTIVO');
});
