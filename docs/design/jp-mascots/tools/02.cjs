const fs=require('fs')
const root='motion/', read=f=>fs.readFileSync(f,'utf8')
const N=40,T=90, pngsize=240
const sq=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>'
const p=(d,c)=>'<path d="'+d+'" fill="'+c+'"/>'
function make(vox,t){
const id=vox?'rcv':'rcp',n=vox?24:20,src=read('static/mascot_02_robosa'+(vox?'_voxel':'')+'.svg')
const base=src.slice(src.indexOf('>')+1,-6),mat=vox?src.match(/<g transform="[^"]+">/)[0]:''
let css='',count=0
function anim(prop,fn,body,normal){
 let seq=Array.from({length:N},(_,i)=>fn(i)),name=id+(count++)
 if(t!==null) {
 let val=seq[t]
 if(prop==='opacity')return val===0?'':val===1?body:'<g opacity="'+val+'">'+body+'</g>'
 return '<g transform="translate(0 '+val+')">'+body+'</g>'
 }
 let val=x=>prop==='transform'?'translateY('+x+'px)':x
 let keys={}
 seq.forEach((x,i)=>{if(!i||x!==seq[i-1])(keys[x]??=[]).push(i*100/N+'%')})
 css+='.'+name+'{'+prop+':'+val(normal)+';animation:'+name+' '+N*T+'ms steps(1,end) infinite}@keyframes '+name+'{'+Object.entries(keys).map(([x,a])=>a.join(',')+'{'+prop+':'+val(x)+'}').join('')+'}'
 return '<g class="'+name+'">'+body+'</g>'
}
const vis=(fn,body,rest=0)=>anim('opacity',i=>+fn(i),body,rest)
const full=i=>i>=23&&i<35
const beats=[4,12,20]
const since=i=>Math.min(...beats.map(a=>i<a?99:i-a))
const on=i=>since(i)<3
let inside=''
for(let j=0;j<3;j++){
 let x=(vox?4:6)+3*j,y=vox?15:14
 inside+=sq(x,y,2,2,'#232133')+sq(x,y,2,1,'#565169')
 function cell(top,bottom){return sq(x,y,2,1,top)+sq(x,y+1,2,1,bottom)}
 inside+=vis(i=>i>=beats[j]&&i<35,cell('#FFF493','#FFBD34'))
 inside+=vis(full,cell('#AEFFCC','#39DF9D'),1)
 inside+=vis(i=>i===beats[j]||i===beats[j]+1||i===24+j||i===25+j,cell('#FFFFFF','#FFFBD0'))
}
let bolt=vox?p('M8 0V-3H11V-5H13V-2H10V0Z','#FFFEB3')+p('M8 -3l1-1H11V-3ZM11 -5l1-1H14l-1 1Z','#fff'):
sq(10,1,2,1,'#fff')+sq(9,2,2,1,'#FFFFB0')+sq(8,3,2,1,'#FFFFB0')+sq(11,2,1,1,'#FFC73C')+sq(10,3,1,1,'#FFC73C')
inside+=vis(i=>on(i)||full(i),bolt)
let eye='',blink=''
for(let x of (vox?[3,11]:[6,12])){
 let clear=sq(x,7,2,3,vox?'#DFDDE0':'#E5E2E6')
 blink+=clear+sq(x,9,2,1,'#DE941F')
 eye+=clear+sq(x-.5,8,1,1,'#DD841F')+sq(x+1.5,8,1,1,'#DD841F')+sq(x+.5,7,1,1,'#FFBB25')
}
inside+=vis(i=>i===1||i===2||i===22||i===34,blink)
inside+=vis(i=>i>=23&&i<=32,eye)
inside+=vis(i=>on(i)||full(i),sq(vox?6:9,vox?12:11,2,2,'#FF5972')+sq(vox?6:9,vox?12:11,1,1,'#FFF1B9'))
let sprite=base+mat+inside+(vox?'</g>':'')
let lift=i=>i===22?.3:i===23?-.25:i===24||i===25?-.6:i===26?-.35:i===27?-.15:0
sprite=anim('transform',lift,sprite,0)
let fx=''
const gold='#FFBA26',yellow='#FFE34C',pale='#FFF89B'
function star(x,y,size,c){
 return size===1?sq(x,y,1,1,c):sq(x,y-1,1,3,c)+sq(x-1,y,3,1,c)+sq(x,y,1,1,pale)
}
let cx=vox?12:10,cy=vox?3:2
for(let side of [-1,1]){
 let x=side===-1?cx-5:cx+4
 fx+=vis(i=>since(i)===0||since(i)===1,sq(x,cy+1,1,1,gold))
 fx+=vis(i=>since(i)===1||since(i)===2,sq(x+side,cy,1,1,yellow))
}
for(let [x,y,start] of [[2,6,22],[n-3,5,24],[n-6,2,27],[5,3,29]]){
 fx+=vis(i=>i===start,star(x,y+1,1,gold))
 fx+=vis(i=>i===start+1||i===start+2||i===start+3,star(x,y,3,gold))
 fx+=vis(i=>i===start+4||i===start+5,star(x,y-1,1,yellow))
}
const style=t===null?'<style>'+css+'@media (prefers-reduced-motion:reduce){.'+id+' g{animation:none!important}}</style>':''
return '<svg xmlns="http://www.w3.org/2000/svg" class="'+id+'" viewBox="0 0 '+n+' '+n+'" shape-rendering="crispEdges"'+(t===null?'':' width="240" height="240"')+'>'+style+sprite+fx+'</svg>'
}
fs.writeFileSync(root+'Robosa_charging_2D.svg',make(false,null))
