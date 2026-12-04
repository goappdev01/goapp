export type ShoppingShortcutText = {search:number;lists:number;searchWord:number;listWord:number};

/** Conservative first frame only; native Text measurements replace these values. */
export function initialShoppingShortcutText(fontScale:number):ShoppingShortcutText{
  const glyph=13*.65*fontScale;
  return {search:16*glyph,lists:10*glyph,searchWord:9*glyph,listWord:6*glyph};
}

export type ShoppingLandingText=ShoppingShortcutText&{actionList:number;actionAdd:number};
export function initialShoppingLandingText(fontScale:number):ShoppingLandingText{
  return {...initialShoppingShortcutText(fontScale),actionList:5*14*.65*fontScale,actionAdd:6*14*.65*fontScale};
}

/** Two full-width rows. Move icons above labels before squeezing their words. */
export function shoppingLandingRows(width:number,text:ShoppingLandingText){
  const half=Math.max(44,(width-5)/2),shortcutIconAbove=Math.max(text.searchWord,text.listWord)+35>half;
  const decoration=shortcutIconAbove?12:35;
  const actionWidth=Math.max(44,(width-68-14)/2);
  return {shortcutIconAbove,searchLines:text.search+decoration<=half?1:2,
    listLines:text.lists+decoration<=half?1:2,
    actionsIconAbove:Math.max(text.actionList,text.actionAdd)+21+5+16>actionWidth};
}

/** Reserve the existing icon, padding and gap, then keep complete words legible. */
export function shoppingShortcutLayout(width:number,text:ShoppingShortcutText){
  const decoration=18+5+12,half=Math.max(0,(width-8)/2);
  const columns=Math.max(text.searchWord,text.listWord)+decoration<=half?2:1;
  const buttonWidth=columns===2?half:width;
  return {columns,searchLines:text.search+decoration<=buttonWidth?1:2,
    listLines:text.lists+decoration<=buttonWidth?1:2};
}

type Rect={x:number;y:number;width:number;height:number};
/** Scroll content outside its native viewport must not obstruct the floating dock. */
export function clipShoppingContent(content:Rect,viewport:Rect):Rect{
  const x=Math.max(content.x,viewport.x),y=Math.max(content.y,viewport.y);
  return {x,y,width:Math.max(0,Math.min(content.x+content.width,viewport.x+viewport.width)-x),
    height:Math.max(0,Math.min(content.y+content.height,viewport.y+viewport.height)-y)};
}

/** Equal circles on one regular ring; short menus stay compact and mirror with handedness. */
export function shoppingListOrbitLayout(availableWidth:number,count:number,handedness:"left"|"right"){
  const width=Math.max(160,Math.min(400,availableWidth)),diameter=Math.max(44,Math.min(104,width*.315));
  const radius=(width-diameter)/2,height=count<=2?diameter+16:width;
  const points=Array.from({length:count},(_,index)=>{
    const angle=-Math.PI/2+index*2*Math.PI/count;
    const x=count===1?(width-diameter)/2:count===2?(width-diameter*2-12)/2+index*(diameter+12):radius+radius*Math.cos(angle);
    const y=count<=2?8:radius+radius*Math.sin(angle);
    return {x:handedness==="left"?width-diameter-x:x,y};
  });
  // Keep the rectangular native press targets disjoint too, including the central GO.
  const nearestAxis=Math.min(...points.map(p=>Math.max(Math.abs(p.x+diameter/2-width/2),Math.abs(p.y+diameter/2-height/2))));
  const centerDiameter=Math.max(44,Math.min(96,nearestAxis*2-diameter-8));
  return {width,height,diameter,points,center:{x:(width-centerDiameter)/2,y:(height-centerDiameter)/2,diameter:centerDiameter}};
}

/** Tight conservative bands protect circular hit areas without excluding their entire square. */
export function shoppingCircleObstacles(circle:Rect):Rect[]{
  const radius=Math.min(circle.width,circle.height)/2,cx=circle.x+circle.width/2,cy=circle.y+circle.height/2;
  if(radius<=0)return [];
  return Array.from({length:6},(_,index)=>{
    const y=cy-radius+index*radius/3,height=radius/3;
    const nearest=Math.max(0,Math.max(y-cy,cy-y-height)),halfWidth=Math.sqrt(Math.max(0,radius**2-nearest**2));
    return {x:cx-halfWidth,y,width:halfWidth*2,height};
  });
}
