const fs=require('fs')
const N=40,T=90,root='motion/'
const glyphs=[
['.....b....','....bb....','...bcb....','...bcb....','...bccb.b.','.b.bccb.b.','.bbccccbcb','bcbccaccbb','bcccaaccbb','bccaaawacb','.bcawwwab.','.dbcaacbd.','..ddbbdd..'],
['...b......','...bb.....','....bb....','....bcb...','...bccb...','..bbccb.b.','..bccccbbb','.bccaccbcb','bbccaacccb','bccawwaacb','.bcawwwab.','.dbcaacbd.','..ddbbdd..'],
['..........','...b......','..bb......','..bcb.....','..bccbb.b.','b..bccb.b.','bb.bccbbcb','bcbccacccb','bccaacaccb','bcaawwaacb','.bcawwwab.','.dbcaacbd.','..ddbbdd..'],
['..........','.....b....','....bb....','...bcb....','...bccb...','.b.bccbb.b','.bbbcccbbb','bcbccacbcb','bcccaacccb','bccawwaacb','.bcawwwab.','.dbcaacbd.','..ddbbdd..'],
['......b...','.....bb...','....bcb...','....bcb...','...bccb...','..bbccbb..','b.bccccbbb','bbbccacbcb','bccaaccccb','bcaawwaacb','.bcawwwab.','.dbcaacbd.','..ddbbdd..']]
function fire(k,v){
const colors={d:'#B18AD7',b:'#C8A8ED',c:'#E3CEF9',a:'#FAEAFF',w:'#FFFFFF'}
let paths={}
function add(c,x,y,w=1){paths[c]=(paths[c]||'')+'M'+x+' '+y+'h'+w+'v1h-'+w+'Z'}
const rows=glyphs[k]
for(let y=0;y<rows.length;y++)for(let x=0;x<10;){
 const color=rows[y][x]; if(color==='.'){x++;continue}
 const start=x;while(rows[y][x]===color)x++
 if(v)add('j',start+1,y+1,x-start)
 add(color,start,y,x-start)
}
return [...'jdbcaw'].filter(c=>paths[c]).map(c=>'<path fill="'+(colors[c]||'#9F7AC6')+'" d="'+paths[c]+'"/>').join('')
}
const fix=x=>+x.toFixed(3)
function make(v,t){
let n=v?24:20,sz=v?.5:.417,id=v?'oniV':'oniP',width=v?340:360,html='',css='',ctr=0
const og=fs.readFileSync('static/mascot_10_poyoyo'+(v?'_voxel':'')+'.svg','utf8')
const sprite=og.slice(og.indexOf('>')+1,-6)
function animate(prop,fn,body){
 const name=id+(ctr++),val=x=>prop==='scale'?'scale('+x+')':prop==='transform'?'translate('+x[0]+'px,'+x[1]+'px)':x
 if(t!==null){
 const x=fn(t)
 if(prop==='opacity')return x?body:'';if(prop==='scale')return x?'<g transform="scale('+x+')">'+body+'</g>':''
 return '<g transform="translate('+x.join(' ')+')">'+body+'</g>'
 }
 let keys=new Map(),last
 for(let i=0;i<N;i++){let x=val(fn(i));if(x!==last){if(!keys.has(x))keys.set(x,[]);keys.get(x).push(i*100/N+'%');last=x}}
 if(prop==='scale'){let scaleval=x=>'scale('+x+')';prop='transform';css+='.'+name+'{transform:'+scaleval(fn(0))+';animation:'+name+' 3600ms steps(1,end) infinite}@keyframes '+name+'{'+[...keys].map(([x,at])=>at.join(',')+'{transform:'+x+'}').join('')+'}';return '<g class="'+name+'">'+body+'</g>'}css+='.'+name+'{'+prop+':'+val(fn(0))+';animation:'+name+' 3600ms steps(1,end) infinite}@keyframes '+name+'{'+[...keys].map(([x,at])=>at.join(',')+'{'+prop+':'+x+'}').join('')+'}'
 return '<g class="'+name+'">'+body+'</g>'
}
for(let side of [-1,1]){
 const l=side<0,age=i=>(i+(l?7:5))%N
 const growth=[.14,.31,.57,.81,1.02,.94,.88,.96,1,.92,.83,.77,.64,.48,.35,.22,.12,0]
 const size=i=>growth[age(i)]||0
 const position=i=>{
 let a=age(i)
 let y=(v?10.15:8.35)+(l?-0.65:0.55)-.073*a-.036*Math.max(0,a-10)**2
 let x=l?(v?-.88:-1.56):(v?24.92:21.84)
 return [fix(x+side*.2*Math.sin(a*.57)),fix(y)]
 }
 let flame=''
 for(let k=0;k<5;k++){
 flame+=animate('opacity',i=>+(size(i)>0 && Math.floor((age(i)+(l?0:3))/1.5)%5===k),fire(k,v))
 }
 flame=animate('scale',size,'<g transform="translate(-5 -13)">'+flame+'</g>')
 let embers=''
 for(let j=0;j<3;j++){
 const step=i=>age(i)-[5,9,13][j]
 let dot='<rect width="1" height="1" fill="'+['#C9AEEC','#DCAEF2','#C3AAEA'][j]+'"/>'
 dot=animate('opacity',i=>+(step(i)>=0&&step(i)<6),dot)
 embers+=animate('transform',i=>{
 let r=Math.min(5,Math.max(0,step(i)))
 return [fix([-3,3,-1][j]+Math.sin(r*.9+j)*1.15),fix([-10,-9,-5][j]-.74*r)]
 },dot)
 }
 const body='<g transform="scale('+sz*(l?1:-1)+' '+sz+')">'+flame+embers+'</g>'
 html+=animate('transform',position,body)
}
const style=t===null?'<style>'+css+'@media (prefers-reduced-motion:reduce){.'+id+' g{animation:none!important}}</style>':''
return '<svg xmlns="http://www.w3.org/2000/svg" class="'+id+'" viewBox="'+(v?'-5 -2.4 34 28.8':'-5 -2 30 24')+'" shape-rendering="crispEdges" width="'+width+'" height="288">'+style+html+sprite+'</svg>'
}
fs.writeFileSync(root+'Poyoyo_onibi_v2_2D.svg',make(false,null))
