import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync,execFileSync} from 'node:child_process';
const compiler=spawnSync('javac',['-version'],{encoding:'utf8'});
test('the actual Android Java WAV assembler preserves 20 minutes of PCM, handles metadata and rejects mismatched/truncated/cancelled files', {skip:compiler.error?'javac not installed':false},()=>{
 const directory=mkdtempSync(join(tmpdir(),'go-wav-assembler-'));
 try {
  const harness=join(directory,'WavAssemblerCheck.java');
  writeFileSync(harness,String.raw`import java.io.*;
import java.nio.file.*;
import java.util.*;
import go.modules.speechaudio.WavAssembler;
import go.modules.speechaudio.SpeechTextChunks;
public class WavAssemblerCheck {
 static void le(RandomAccessFile out,long n)throws Exception{out.writeInt(Integer.reverseBytes((int)n));}
 static File fixture(File root,String name,int seconds,int rate,int sample)throws Exception{
  File f=new File(root,name);long bytes=(long)seconds*rate*2;
  try(RandomAccessFile out=new RandomAccessFile(f,"rw")){
   out.writeBytes("RIFF");le(out,48+bytes);out.writeBytes("WAVEJUNK");le(out,3);out.write(new byte[]{1,2,3,0});
   out.writeBytes("fmt ");le(out,16);out.write(new byte[]{1,0,1,0});le(out,rate);le(out,rate*2);out.write(new byte[]{2,0,16,0});
   out.writeBytes("data");le(out,bytes);byte[] block=new byte[8192];Arrays.fill(block,(byte)sample);
   for(long n=bytes;n>0;n-=Math.min(n,block.length))out.write(block,0,(int)Math.min(n,block.length));
  }return f;
 }
 static void check(boolean yes)throws Exception{if(!yes)throw new AssertionError("WAV check failed");}
 static void rejected(List<File>parts,File out)throws Exception{try{WavAssembler.assemble(parts,out,()->false);throw new AssertionError("Must reject invalid audio");}catch(IOException expected){check(!out.exists());}}
 public static void main(String[] args)throws Exception{
  String text=("Respuesta completa con emoji "+new String(Character.toChars(0x1F30D))+" y salto\n").repeat(1500);
  List<String> chunks=SpeechTextChunks.split(text,3999);check(String.join("",chunks).equals(text));for(String chunk:chunks){check(chunk.length()<=3999);check(!Character.isHighSurrogate(chunk.charAt(chunk.length()-1)));}
  File root=new File(args[0]),a=fixture(root,"a.wav",600,16000,17),b=fixture(root,"b.wav",600,16000,34),out=new File(root,"joined.wav");
  WavAssembler.assemble(Arrays.asList(a,b),out,()->false);
  try(RandomAccessFile input=new RandomAccessFile(out,"r")){
   input.seek(4);check(Integer.toUnsignedLong(Integer.reverseBytes(input.readInt()))+8==out.length());
   input.seek(40);long data=Integer.toUnsignedLong(Integer.reverseBytes(input.readInt()));check(data==1200L*16000*2);check(out.length()==data+44);
   input.seek(44+600L*16000*2-1);check(input.readUnsignedByte()==17);check(input.readUnsignedByte()==34);input.seek(out.length()-1);check(input.readUnsignedByte()==34);
  }
  File other=fixture(root,"other.wav",1,22050,1);rejected(Arrays.asList(a,other),new File(root,"mismatch.wav"));
  File broken=fixture(root,"broken.wav",1,16000,1);try(RandomAccessFile f=new RandomAccessFile(broken,"rw")){f.setLength(60);}rejected(Arrays.asList(broken),new File(root,"broken-out.wav"));
  File cancelled=new File(root,"cancelled.wav");final int[] calls={0};try{WavAssembler.assemble(Arrays.asList(a,b),cancelled,()->++calls[0]>2);throw new AssertionError("Must cancel");}catch(InterruptedIOException expected){check(!cancelled.exists());}
  System.out.println("20-minute PCM + metadata + mismatched format + truncation + cancellation: passed");
 }
}
`);
  execFileSync('javac',['-d',directory,resolve('modules/go-speech-audio/android/src/main/java/go/modules/speechaudio/WavAssembler.java'),resolve('modules/go-speech-audio/android/src/main/java/go/modules/speechaudio/SpeechTextChunks.java'),harness],{encoding:'utf8',timeout:30000});
  const output=execFileSync('java',['-cp',directory,'WavAssemblerCheck',directory],{encoding:'utf8',timeout:30000});assert.match(output,/20-minute PCM.*passed/);
 } finally {const resolved=resolve(directory);assert.ok(resolved.startsWith(resolve(tmpdir())+requirePathSeparator()));rmSync(resolved,{recursive:true,force:true});}
});
function requirePathSeparator(){return process.platform==='win32'?'\\':'/';}
