#!/usr/bin/env node
/** Prepare a separate incremental workspace; never overwrite existing geometry or media. */
import{readFile,writeFile,mkdir,cp,copyFile,access}from'node:fs/promises';
import{constants}from'node:fs';
import{join,resolve}from'node:path';
import{createHash}from'node:crypto';
import{tmpdir}from'node:os';
const[baseArg,outputArg]=process.argv.slice(2),base=resolve(baseArg),output=resolve(outputArg);
if(!baseArg||!outputArg||base===output||output.startsWith(base+'/')||output.startsWith(base+'\\'))throw Error('Use a separate new workspace.');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const colmap=process.env.GO_COLMAP_PATH||join(tmpdir(),'go-salon-colmap','bin','colmap.exe');
const videoTools=process.env.GO_VIDEO_TOOLS_DIR||join(tmpdir(),'go-salon-tools','ffmpeg-9.1-essentials_build','bin');
await access(colmap);await access(join(videoTools,'ffmpeg.exe'));
const recordings=JSON.parse(await readFile(join(base,'recordings.json'),'utf8'));
if(recordings.room!=='SALÓN'||recordings.spaceId!=='5111d445-783c-44e4-be07-0360014ae4af'||recordings.awaitingAudits?.length)throw Error('The previous verified room is required.');
for(const suffix of ['-wal','-journal']){
 try{await access(join(base,'database.db'+suffix));throw Error('Database journal present; stop and inspect before copying.');}
 catch(error){if(error.code!=='ENOENT')throw error;}
}
for(const recording of recordings.recordings)if(hash(await readFile(recording.source))!==recording.sourceSha256)throw Error('Changed original video.');
const db=await readFile(join(base,'database.db')),dbSha256=hash(db);
const existingCameraPoses=Number((await readFile(join(base,'sparse-final','0','images.bin'))).readBigUInt64LE(0));
await mkdir(output); // No replacement, reset or cleanup on an existing directory.
await copyFile(join(base,'database.db'),join(output,'database.db'),constants.COPYFILE_EXCL);
await cp(join(base,'images'),join(output,'images'),{recursive:true,errorOnExist:true,force:false});
await cp(join(base,'sparse-final','0'),join(output,'sparse-base'),{recursive:true,errorOnExist:true,force:false});
for(const recording of recordings.recordings){
 await copyFile(join(base,recording.sourceId+'.frames.json'),join(output,recording.sourceId+'.frames.json'),constants.COPYFILE_EXCL);
 try{await copyFile(join(base,recording.sourceId+'.rgb32'),join(output,recording.sourceId+'.rgb32'),constants.COPYFILE_EXCL);}
 catch(error){if(error.code!=='ENOENT')throw error;}
}
await copyFile(join(base,'recordings.json'),join(output,'recordings.json'),constants.COPYFILE_EXCL);
if(hash(await readFile(join(output,'database.db')))!==dbSha256||hash(await readFile(join(base,'database.db')))!==dbSha256)throw Error('Database copy mismatch.');
const plan={version:1,room:'SALÓN',spaceId:recordings.spaceId,baseDirectory:base,baseDatabaseSha256:dbSha256,
 existingRecordings:recordings.recordings.map(row=>({id:row.sourceId,sha256:row.sourceSha256,selectedFrames:row.selected.length})),
 reusedNativeFrames:recordings.selected.length,existingCameraPoses,newOriginalPending:true,
 environment:{GO_VIDEO_TOOLS_DIR:videoTools,GO_COLMAP_PATH:colmap},
 newOriginalValidation:['Keep the immutable recovered MOV/MP4 and its SHA-256','Verify resolution, orientation and decode without errors','Visually verify SALÓN; do not merge other rooms','Extract useful native-resolution frames into a new source folder; reuse old per-source receipts'],
 nextCommands:[
  ['colmap','feature_extractor','--database_path',join(output,'database.db'),'--image_path',join(output,'images'),'--ImageReader.single_camera_per_folder','1','--FeatureExtraction.use_gpu','0','--FeatureExtraction.num_threads','1','--FeatureExtraction.max_image_size','1600'],
  ['node','artifacts/go-app-mobile/scripts/pair-room-recordings.mjs',output],
  ['colmap','matches_importer','--database_path',join(output,'database.db'),'--match_list_path',join(output,'candidate-pairs.txt'),'--match_type','pairs','--FeatureMatching.use_gpu','0','--FeatureMatching.num_threads','2'],
  ['colmap','mapper','--database_path',join(output,'database.db'),'--image_path',join(output,'images'),'--input_path',join(output,'sparse-base'),'--output_path',join(output,'sparse-complement'),'--Mapper.fix_existing_frames','1','--Mapper.num_threads','2'],
 ].map(command=>command[0]==='colmap'?[colmap,...command.slice(1)]:command),
 downstream:'Review registration/support, then densify and texture as a NEW version. Never migrate previous incidents without verified correspondence.',
 previousModelsPreserved:true,previousIncidentsMigrated:false,reconstructionStarted:false,paidCalls:false,cloudWrites:false};
await writeFile(join(output,'COMPLEMENT_PLAN.json'),JSON.stringify(plan,null,2),{flag:'wx'});
console.log(JSON.stringify({output,baseDatabaseSha256:dbSha256,reusedNativeFrames:plan.reusedNativeFrames,existingRecordings:plan.existingRecordings.length,newOriginalPending:true,reconstructionStarted:false}));
