// Explicit integration gate. NOT part of the default simulated regression suite.
// No DB, private documents, physical printer or shop-agent connection is used.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ClamAvScanner,unixClamTransport,IsolatedDocumentConverter,preflightPrintFile} from '../dist/runtime.mjs';
import {testPdf,testPng} from '../../api-server/tests/helpers/go-print-files.mjs';
import {createHash} from 'node:crypto';
if(process.platform!=='linux'||process.env.GO_PRINT_REAL_SECURITY_TESTS!=='1')throw Error('Real integration requires the dedicated Linux host and GO_PRINT_REAL_SECURITY_TESTS=1; no simulated success.');
const scanner=new ClamAvScanner(unixClamTransport(process.env.GO_PRINT_CLAMAV_SOCKET??''),(process.env.GO_PRINT_CLAMAV_APPROVED_VERSIONS??'').split(',').filter(Boolean)),converter=new IsolatedDocumentConverter(process.env.GO_PRINT_CONVERTER_IMAGE??'');
test('real maintained ClamAV and offline rootless converter process synthetic PDF and PNG',async()=>{
 for(const [bytes,mime] of [[testPdf(),'application/pdf'],[testPng(),'image/png']]){
  preflightPrintFile(bytes,mime);const scan=await scanner.scan(bytes,AbortSignal.timeout(30000));assert.equal(scan.verdict,'clean');
  const result=await converter.convert(bytes,mime,AbortSignal.timeout(120000));assert.equal(result.metadata.pages.length,1);assert.equal(result.metadata.source_sha256,createHash('sha256').update(bytes).digest('hex'));
  for(const file of [result.pdf,...result.previews])assert.equal((await scanner.scan(file,AbortSignal.timeout(30000))).verdict,'clean');
 }
});
test('real scanner detects the standard harmless EICAR test string; never send it to a converter or printer',async()=>{
 // EICAR is an antivirus test, not executable malware; generated only in memory.
 const eicar=Buffer.from('X5O!P%@AP[4'+String.fromCharCode(92)+'PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');
 assert.equal(eicar.length,68);assert.equal((await scanner.scan(eicar,AbortSignal.timeout(30000))).verdict,'infected');eicar.fill(0);
});
