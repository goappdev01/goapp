import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ts=require(process.env.GO_WINDOW_TYPESCRIPT_MODULE||'typescript');
import {fileURLToPath} from 'node:url';
export const nativeExceptions={
 'components/ui/GoScreenModal.tsx':'Único presentador nativo del contenedor transversal.',
 'components/debug/OwnerContextIndicator.tsx':'Únicamente Calendario aprobado: mantiene su presentador y el mismo motor común.',
 'components/ErrorFallback.tsx':'Recuperación tras error de JavaScript: no depende de la capa potencialmente averiada; conserva cierre nativo explícito.',
};
export const gestureExceptions={
 'components/AgendaOperativa.tsx:handlePan':'Calendario aprobado: expansión y colapso interno de Agenda, no cierre de una ventana nativa.',
 'components/booking/GoReservasConfigScreen.tsx:swipeGestureRef':'Navegación horizontal entre módulos; se conserva como exige la tarjeta.',
};
export function auditWindowSources(files){const windows=[],violations=[];
 for(const [file,source]of files){const ast=ts.createSourceFile(file,source,99,true,file.endsWith('.tsx')?4:3),aliases=new Map();
  for(const n of ast.statements)if(ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)){for(const e of n.importClause?.namedBindings?.elements??[]){const imported=e.propertyName?.text??e.name.text;if(['Modal','GoScreenModal','OwnerContextModal','GoScreenHost'].includes(imported)){aliases.set(e.name.text,{module:n.moduleSpecifier.text,imported});if(imported==='Modal'&&n.moduleSpecifier.text==='react-native'&&!nativeExceptions[file])violations.push(file+': importación Modal nativa sin contenedor común.');}}}
  // Conditional aliases such as ScreenSurface and Presenter still resolve to their existing common presenter.
  function collectAliases(n){if(ts.isVariableDeclaration(n)&&n.initializer){const names=[...aliases.keys()].filter(a=>new RegExp('\\b'+a+'\\b').test(n.initializer.getText(ast)));if(names.length&&/Presenter|Surface/.test(n.name.getText(ast)))aliases.set(n.name.getText(ast),aliases.get(names[0]));}ts.forEachChild(n,collectAliases);}collectAliases(ast);
  function visit(n){
   if(ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n)){const tag=n.tagName.getText(ast),alias=aliases.get(tag),attrs=new Map(n.attributes.properties.filter(ts.isJsxAttribute).map(a=>[a.name.getText(ast),a.initializer?.getText(ast)??'true']));
    if(alias||['BottomSheet','GoScreenCloseSurface','GoToolPanel','SpaceAsyncBoundary'].includes(tag)){const line=ast.getLineAndCharacterOfPosition(n.getStart()).line+1,spread=n.attributes.properties.some(ts.isJsxSpreadAttribute),callback=attrs.get('onGradientClose')??attrs.get('onRequestClose')??attrs.get('onClose')??attrs.get('onBack')??(spread?'Propagado por props':null);
     windows.push({file,line,tag,source:alias?.module??'componente común',callback,guard:attrs.get('closeGestureEnabled')??attrs.get('enabled')??'Ventana activa',exception:nativeExceptions[file]??null});
     if(tag==='GoToolPanel'&&(!attrs.has('onGradientClose')||!attrs.has('closeGestureEnabled')))violations.push(file+': herramientas sin cierre contextual o protección de actividad.');
     if(alias&&alias.imported!=='GoScreenHost'&&!callback&&!nativeExceptions[file])violations.push(file+':'+line+' ventana sin callback de cierre.');
     if(attrs.get('closeGesture')==='"disabled"'&&!attrs.has('closeGestureReason'))violations.push(file+': cierre desactivado sin motivo.');
    }
    if(tag==='CalendarCloseGuide'&&file!=='components/ui/GoScreenCloseSurface.tsx')violations.push(file+': degradado independiente.');
   }
   if(ts.isVariableDeclaration(n)&&n.initializer){const init=n.initializer.getText(ast),name=n.name.getText(ast);
    if(/PanResponder\.create|Gesture\.Pan\(/.test(init)&&/\.dy|translationY|velocityY/.test(init)&&/onClose\b|\w+CloseRef\.current|closeAllOverlays|setLateSheetGo\(null\)/.test(init)
      &&!gestureExceptions[file+':'+name]&&!(file==='app/index.tsx'&&['monthGridGestureRef','calTopSwipeRef'].includes(name)))violations.push(file+': reconocedor independiente '+name);
   }
   if(ts.isCallExpression(n)&&n.expression.getText(ast)==='createScreenCloseGesture'&&!['app/index.tsx','components/ui/GoScreenCloseSurface.tsx'].includes(file))violations.push(file+': motor de cierre fuera del adaptador común.');
   if(ts.isCallExpression(n)&&n.expression.getText(ast)==='createCalendarCloseResponder'&&file!=='lib/screenCloseGesture.ts')violations.push(file+': reconocedor de Calendario duplicado.');
   ts.forEachChild(n,visit);
  }visit(ast);
 }
 return {windows,violations:[...new Set(violations)]};
}
export const routePolicies={
 'app/_layout.tsx':'Navegador raíz, sin cierre de aplicación.',
 'app/index.tsx':'Landing: solo se cierran sus capas contextuales, no la aplicación.',
 'app/+not-found.tsx':'Recuperación de ruta del sistema.',
 'app/b/[code].tsx':'Entrada de enlace y verificación; delega el contenido al flujo existente.',
 'app/espacios.tsx':'SpaceSectorEntry y sus SpaceAsyncBoundary comunes.',
 'app/go-visual.tsx':'GoVisualPlayground utiliza GoScreenCloseSurface.',
 'app/go-visual-generar.tsx':'CatalogueGenerationScreen utiliza GoScreenCloseSurface.',
 'app/reservation-right.tsx':'ReservationVerificationPanel utiliza el presentador común.',
};
export function currentWindowAudit(root){const files=new Map();for(const folder of ['app','components','lib'])for(const name of fs.readdirSync(path.join(root,folder),{recursive:true}).filter(n=>/\.tsx?$/.test(n))){const file=folder+'/'+name.replaceAll('\\','/');files.set(file,fs.readFileSync(path.join(root,file),'utf8'));}const result=auditWindowSources(files);for(const [file,source]of files)if(file.startsWith('app/')&&!routePolicies[file]&&!/GoScreenCloseSurface|GoScreenModal/.test(source))result.violations.push('Ruta nueva sin contenedor común: '+file);const reference=JSON.parse(fs.readFileSync(new URL('./go-calendar-close-reference.json',import.meta.url),'utf8'));for(const [file,hash]of Object.entries(reference.hashes)){let text=files.get(file);if(file==='calendar-modal'){const ast=ts.createSourceFile('index.tsx',files.get('app/index.tsx'),99,true,4);const walk=n=>{if(ts.isJsxElement(n)&&n.openingElement.attributes.properties.some(a=>a.name?.text==='calendarWatermark'))text=n.getText(ast);ts.forEachChild(n,walk);};walk(ast);}if(!text||crypto.createHash('sha256').update(text.replace(/\r\n/g,'\n')).digest('hex')!==hash)result.violations.push('Referencia de Calendario modificada: '+file);}return result;}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=path.resolve('artifacts/go-app-mobile'),result=currentWindowAudit(root);if(process.argv.includes('--write')){fs.mkdirSync('docs/development',{recursive:true});fs.writeFileSync('docs/development/GO_WINDOW_CLOSE_INVENTORY_20261206.json',JSON.stringify(result,null,2)+'\n');}
 console.log(JSON.stringify({windows:result.windows.length,violations:result.violations},null,2));if(result.violations.length)process.exitCode=1;
}
