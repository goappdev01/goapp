import {z} from 'zod';
import type {NormalizedDocumentMetadata} from './security';
import {PrintRuleError} from './rules';

export const printPageRangeSchema=z.object({from:z.number().int().positive(),to:z.number().int().positive()}).strict().refine(r=>r.from<=r.to,{message:'INVALID_PRINT_PAGE_RANGE'});
export function selectedPrintPages(total:number,range:unknown){
 if(!Number.isSafeInteger(total)||total<1)throw new PrintRuleError('DOCUMENT_PAGE_COUNT_UNAVAILABLE');
 if(range==null)return {from:1,to:total,count:total};
 const parsed=printPageRangeSchema.safeParse(range);if(!parsed.success||parsed.data.to>total)throw new PrintRuleError('INVALID_PRINT_PAGE_RANGE');
 return {...parsed.data,count:parsed.data.to-parsed.data.from+1};
}

const mm=z.number().finite().min(0).max(1500);
export const printLayoutSettingsSchema=z.object({
 mode:z.enum(['fit','actual','scale']).default('fit'),scale_percent:z.number().finite().min(10).max(400).default(100),
 margins_mm:z.object({top:mm,right:mm,bottom:mm,left:mm}).strict().default({top:0,right:0,bottom:0,left:0}),
 centered:z.boolean().default(true),offset_x_mm:z.number().finite().min(-1500).max(1500).default(0),offset_y_mm:z.number().finite().min(-1500).max(1500).default(0),
 page_range:printPageRangeSchema.nullable().optional(),
}).strict();
export type PrintLayoutSettings=z.infer<typeof printLayoutSettingsSchema>;
export const paperRectSchema=z.object({x:mm,y:mm,width:z.number().positive().max(1500),height:z.number().positive().max(1500)}).strict();
export const printPaperProfileSchema=z.object({
 name:z.string().min(1).max(40),width_mm:z.number().positive().max(1270),height_mm:z.number().positive().max(1270),
 imageable:paperRectSchema.nullable(),verified:z.boolean(),printer_id:z.string().uuid().nullable(),
 device_configuration_hash:z.string().regex(/^[a-f0-9]{64}$/).nullable(),
}).strict().superRefine((p,c)=>{if(p.verified&&!p.imageable||p.imageable&&(p.imageable.x+p.imageable.width>p.width_mm+.05||p.imageable.y+p.imageable.height>p.height_mm+.05))c.addIssue({code:'custom',message:'Invalid printable paper profile'});});
export type PrintPaperProfile=z.infer<typeof printPaperProfileSchema>;
export type PrintLayoutPlan={version:1;paper:PrintPaperProfile;settings:PrintLayoutSettings;source_page_count?:number;orientation:'portrait'|'landscape';sides:'single'|'double';binding:'long_edge'|'short_edge';actual_size_verified:boolean;color_mode:'color'|'black_white';area:{x:number;y:number;width:number;height:number};sheets_per_copy:number;pages:{number:number;source_page?:number;sheet:number;face:'front'|'back';source_width_mm:number;source_height_mm:number;content:{x:number;y:number;width:number;height:number};scale:number;warnings:string[]}[];warnings:string[]};
const round=(n:number)=>Math.round(n*1e6)/1e6;
/** Geometry only. Accepts already verified page metadata; never opens a file. */
export function preparePrintLayout(metadata:Pick<NormalizedDocumentMetadata,'pages'>,paperInput:PrintPaperProfile,settingsInput:unknown,options:{orientation?:'portrait'|'landscape';sides:'single'|'double';duplex_binding?:'long_edge'|'short_edge';color_mode:'color'|'black_white'}):PrintLayoutPlan{
 const paper=printPaperProfileSchema.parse(paperInput),settings=printLayoutSettingsSchema.parse(settingsInput??{}),m=settings.margins_mm;
 if(!metadata.pages.length||metadata.pages.length>100)throw Error('INVALID_DOCUMENT_PAGE');
 const a=paper.imageable??{x:0,y:0,width:paper.width_mm,height:paper.height_mm},area={x:round(Math.max(a.x,m.left)),y:round(Math.max(a.y,m.top)),width:0,height:0};
 area.width=round(Math.min(a.x+a.width,paper.width_mm-m.right)-area.x);area.height=round(Math.min(a.y+a.height,paper.height_mm-m.bottom)-area.y);
 if(area.width<.1||area.height<.1)throw Error('PRINT_LAYOUT_MARGINS_INVALID');
 const selection=selectedPrintPages(metadata.pages.length,settings.page_range),selected=metadata.pages.slice(selection.from-1,selection.to);
 const actual_size_verified=selected.every(p=>p.size_basis==='document_points'||p.size_basis==='image_dpi');if(settings.mode==='actual'&&!actual_size_verified)throw Error('SOURCE_SIZE_UNVERIFIED');
 const pages=selected.map((p,i)=>{if(!Number.isFinite(p.width_pt)||!Number.isFinite(p.height_pt)||p.width_pt<=0||p.height_pt<=0)throw Error('INVALID_DOCUMENT_PAGE');
  const sw=p.width_pt*25.4/72,sh=p.height_pt*25.4/72,scale=settings.mode==='fit'?Math.min(area.width/sw,area.height/sh):settings.mode==='actual'?1:settings.scale_percent/100;
  const width=round(sw*scale),height=round(sh*scale),x=round(area.x+(settings.centered?(area.width-width)/2:0)+settings.offset_x_mm),y=round(area.y+(settings.centered?(area.height-height)/2:0)+settings.offset_y_mm),warnings:string[]=[];
  if(Math.abs(sw-paper.width_mm)>.5||Math.abs(sh-paper.height_mm)>.5)warnings.push('PAPER_SIZE_DIFFERS');
  if(scale<.75||scale>1.25)warnings.push('SIGNIFICANT_SCALING');
  if(x<area.x-.05||y<area.y-.05||x+width>area.x+area.width+.05||y+height>area.y+area.height+.05)warnings.push('POSSIBLE_CROP');
  return {number:i+1,...(settings.page_range?{source_page:selection.from+i}:{}),sheet:options.sides==='double'?Math.floor(i/2)+1:i+1,face:(options.sides==='double'&&i%2?'back':'front') as 'front'|'back',source_width_mm:round(sw),source_height_mm:round(sh),content:{x,y,width,height},scale:round(scale),warnings};
 });
 return {version:1,paper,settings,...(settings.page_range?{source_page_count:metadata.pages.length}:{}),orientation:options.orientation??'portrait',sides:options.sides,binding:options.duplex_binding??'long_edge',color_mode:options.color_mode,actual_size_verified,area,sheets_per_copy:Math.ceil(pages.length/(options.sides==='double'?2:1)),pages,warnings:[...new Set([...(!paper.verified?['PRINTABLE_AREA_UNVERIFIED']:[]),...pages.flatMap(p=>p.warnings)])]};
}
export type PrintResultView={document_id:string;configuration_hash:string;state:string;ready:boolean;reason:string|null;plan:PrintLayoutPlan|null;plan_hash:string|null;render_id:string|null;render_sha256:string|null;preview_path:string|null;viewed_pages?:number[];preview_choice?:'preview'|'skip'};
export type PrintResultReview={policy:'optional_result_v1';decision:'preview'|'skip'|null;ready:boolean;confirmation_hash:string;documents:PrintResultView[];confirmed_at:string|null};
export const printResultDecisionSchema=z.object({decision:z.enum(['preview','skip'])}).strict();
