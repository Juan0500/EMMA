const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
export function guideLayout({viewport,anchor,size}){
 const vw=viewport.w,vh=viewport.h;
 const w=clamp(Number(size.w)||350,250,Math.min(460,vw-16)),h=clamp(Number(size.h)||480,200,Math.max(200,vh-100));
 const small=w<=320&&h<=260;
 if(small){const left=anchor.x-w-12,right=anchor.x+anchor.size+12;const x=left>=8?left:right+w<=vw-8?right:null;
  if(x!==null)return {mode:'float',panel:{x,y:clamp(anchor.y,76,vh-h-8),w,h},pet:{x:anchor.x,y:anchor.y,size:anchor.size},reserveWidth:0,reserveHeight:0};
 }
 if(vw>=1000){const petSize=88,reserveWidth=w+petSize+40;return {mode:'dock',panel:{x:vw-w-12,y:76,w,h:Math.min(h,vh-92)},pet:{x:vw-w-petSize-24,y:88,size:petSize},reserveWidth,reserveHeight:0};}
 const petSize=64,panelW=Math.max(180,vw-petSize-32),panelH=Math.min(h,Math.max(170,Math.floor(vh*.4)));
 return {mode:'stack',panel:{x:8,y:vh-panelH-8,w:panelW,h:panelH},pet:{x:vw-petSize-8,y:vh-panelH+4,size:petSize},reserveWidth:0,reserveHeight:panelH+20};
}
export const intersects=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
