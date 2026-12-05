import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const ts=createRequire(import.meta.url)('typescript');
function load(file,imports={}){const context={exports:{},require:name=>{if(name in imports)return imports[name];throw Error('Unexpected '+name);}};
 vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);return context.exports;}

test('chat Markdown renders emphasis, headings, lists and fenced code without markup residue',()=>{
 const {parseChatMarkdown,chatMarkdownPlainText}=load('lib/chatMarkdown.ts');
 const lines=parseChatMarkdown('# Resumen\n- **Tinte** · 45 €\n1. *Confirmar*\n```\nvalor = 2\n```\n[Detalles](https://example.invalid)');
 assert.equal(lines[0].kind,'heading');assert.equal(lines[1].kind,'bullet');assert.equal(lines[1].segments[1].style,'bold');
 assert.equal(lines[2].kind,'bullet');assert.equal(lines[2].segments[1].style,'italic');assert.equal(lines[3].kind,'code');
 assert.equal(lines[4].segments[0].text,'Detalles');assert.equal(lines[4].segments[0].href,'https://example.invalid');
 assert.equal(chatMarkdownPlainText('**Hola**\n- `código`'),'Hola\n• código');
 assert.ok(!JSON.stringify(lines).includes('**Tinte**'));
});

test('central chat uses one minimal header, equal 90 percent bubble limits and the common header notice',()=>{
 const screen=readFileSync('components/booking-assistant/BookingAssistantScreen.tsx','utf8');
 assert.match(screen,/central-ai-minimal-header/);assert.match(screen,/maxWidth:"90%",paddingHorizontal:14,paddingVertical:10/);
 assert.match(screen,/<GoAiLimitNotice presentationKey=\{consultation\?\.scopeKey\}/);
 assert.match(screen,/central-ai-pending-message/);assert.match(screen,/central-ai-preparing/);
 assert.match(screen,/followEnd\.current=true/);
});
