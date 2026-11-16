import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ast, find, declaration, transpile } from './helpers/calendar-container-fixture.mjs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
const booking=find(n=>ts.isJsxElement(n)&&n.openingElement.tagName.getText(ast)==='TouchableOpacity'&&n.openingElement.attributes.properties.some(a=>a.name?.getText(ast)==='onPress'&&a.initializer?.getText(ast)==='{openCalendarReservation}'));
const dictionary={exports:{}};vm.runInNewContext(transpile(fs.readFileSync('i18n/translations.ts','utf8')),dictionary);
function render(lang='es'){let booked=0,diagnostic=0,initialDate='2030-01-07';const scope={exports:{},React:{createElement:(type,props,...children)=>({type,props,children})},TouchableOpacity:'Button',Text:'Text',GO_ASSISTANT_LABEL:{color:'#ffffff'},t:key=>dictionary.exports.translations[lang][key],Haptics:{impactAsync:async()=>{},ImpactFeedbackStyle:{Medium:'medium',Heavy:'heavy'}},setBookingInitialDateISO:value=>{initialDate=value;},setShowBookingFromCal:value=>{assert.equal(value,true);booked++;},setDiagBookingOpen:()=>diagnostic++};
 vm.runInNewContext(transpile('const openCalendarReservation='+declaration('openCalendarReservation')+';exports.button=('+booking.getText(ast)+');'),scope);return{button:scope.exports.button,counts:()=>[booked,diagnostic],initialDate:()=>initialDate};}
test('the complete booking label stays on one fitted line, centered, with both existing actions',()=>{
 for(const [lang,visual,accessible] of [['es','RESERVAR +','Iniciar otra reserva'],['en','BOOK +','Start another booking']]){
 const {button,counts,initialDate}=render(lang);button.props.onPress({nativeEvent:{}});button.props.onLongPress();assert.deepEqual(counts(),[1,1]);assert.equal(initialDate(),null,'A new booking clears the previous initial date and ignores the press event');
 const text=button.children.find(c=>c?.type==='Text');assert.equal(text.children.join(''),visual);assert.equal(button.props.accessibilityLabel,accessible);assert.equal(button.props.accessibilityRole,'button');assert.equal(text.props.numberOfLines,1);assert.equal(text.props.adjustsFontSizeToFit,true);
 assert.equal(text.props.style.textAlign,'center');assert.equal(text.props.style.textAlignVertical,'center');assert.equal(button.props.style.alignItems,'center');assert.equal(button.props.style.justifyContent,'center');assert.ok(text.props.style.fontSize>12);
 assert.equal(dictionary.exports.translations[lang].biz_book_btn,lang==='es'?'Reservar':'Book','Confirmation labels keep their existing meaning');
 }
});
test('the real Inter Black glyph widths fit the unchanged 104-point iPhone button',()=>{
 const font=fs.readFileSync('node_modules/@expo-google-fonts/inter/900Black/Inter_900Black.ttf'),tables={};
 for(let i=0;i<font.readUInt16BE(4);i++){const p=12+16*i;tables[font.toString('ascii',p,p+4)]=font.readUInt32BE(p+8);}
 const units=font.readUInt16BE(tables.head+18),metrics=font.readUInt16BE(tables.hhea+34),cmap=tables.cmap;let sub;
 for(let i=0;i<font.readUInt16BE(cmap+2);i++){const at=cmap+font.readUInt32BE(cmap+4+8*i+4);if(font.readUInt16BE(at)===4){sub=at;break;}}assert.ok(sub);
 const segments=font.readUInt16BE(sub+6)/2;
 const width=(value,size,spacing)=>[...value].reduce((sum,char)=>{const code=char.codePointAt(0);let glyph=0;for(let i=0;i<segments;i++){
  const end=font.readUInt16BE(sub+14+2*i),start=font.readUInt16BE(sub+16+2*segments+2*i);if(code<start||code>end)continue;
  const delta=font.readInt16BE(sub+16+4*segments+2*i),pos=sub+16+6*segments+2*i,range=font.readUInt16BE(pos);
  glyph=range?font.readUInt16BE(pos+range+2*(code-start)):(code+delta)&65535;if(range&&glyph)glyph=(glyph+delta)&65535;break;
 }assert.ok(glyph);return sum+font.readUInt16BE(tables.hmtx+4*Math.min(glyph,metrics-1))/units*size+spacing;},0);
 const {button}=render(),label=button.children.find(c=>c?.type==='Text'),s=button.props.style,p=label.props;
 for(const label of ['RESERVAR +','BOOK +'])for(const buttonWidth of [104,120,180]){
 const available=buttonWidth-2*s.paddingHorizontal-2*s.borderWidth;
 assert.ok(width(label,p.style.fontSize,p.style.letterSpacing)<=available,'Fits without shrinking at the minimum actual width');
 for(const systemScale of [1,1.2,2,3])assert.ok(width(label,p.style.fontSize*Math.min(systemScale,p.maxFontSizeMultiplier)*p.minimumFontScale,p.style.letterSpacing)<=available,'Fits at enlarged system font sizes using local text fitting');
 }
 assert.equal(s.minWidth,104);assert.equal(s.maxWidth,180);assert.equal(s.flexGrow,1);assert.equal(s.flexShrink,1);assert.equal(s.height,52);assert.equal(s.backgroundColor,'#15803d');
 const luminance=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
 assert.ok((luminance(p.style.color)+0.05)/(luminance(s.backgroundColor)+0.05)>=4.5,'White text has at least 4.5:1 contrast on the positive action green');
});
