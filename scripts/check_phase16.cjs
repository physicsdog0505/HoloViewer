// Offline comparison with the Phase 15 PR head. No account, API or WebSocket.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const base = process.argv[2] || "4116a033846b27a5564c1e5977f31e7a91ee03af";
function versions(name) {
  const path = "site/assets/" + name + ".js";
  return [execFileSync("git", ["show", base + ":" + path], {encoding:"utf8"}), fs.readFileSync(path,"utf8")];
}
function cut(src,a,b) {
  const i = src.indexOf(a), j = src.indexOf(b,i+1);
  assert.ok(i>=0 && j>i,a);
  return src.slice(i,j);
}
function run(src,deps) {
  return new Function(...Object.keys(deps),src)(...Object.values(deps));
}
function dom() {
  const counts = {nodes:0,siblings:0,heights:0};
  function node(tag) {
    counts.nodes++;
    return {
      tag, children:[], dataset:{}, className:"", text:"", clientHeight:100, scrollTop:0,
      get scrollHeight() { counts.heights++; return this.children.length*30; },
      get firstElementChild() { return this.children[0] || null; },
      get nextElementSibling() {
        counts.siblings++;
        const list=this.parent.children;
        return list[list.indexOf(this)+1] || null;
      },
      set textContent(t) { this.text=t; this.replaceChildren(); },
      replaceChildren(...kids) { this.children=[]; this.append(...kids); },
      append(...kids) { for(const child of kids) this.appendChild(child); },
      appendChild(child) { this.insertBefore(child,null); },
      insertBefore(child,next) {
        if (child.parent) child.remove();
        child.parent=this;
        this.children.splice(next ? this.children.indexOf(next) : this.children.length,0,child);
      },
      remove() { this.parent.children.splice(this.parent.children.indexOf(this),1); this.parent=null; },
      replaceWith(child) { this.parent.insertBefore(child,this); this.remove(); },
      find(test) {
        if(test(this)) return this;
        for(const c of this.children) { const hit=c.find(test); if(hit) return hit; }
      },
      querySelector(sel) { return this.find(c=>sel==="input" ? c.tag===sel : c.className.split(" ").includes(sel.slice(1))); },
      setAttribute(){}, addEventListener(){}, focus(){}, select(){}
    };
  }
  return {counts,node};
}
function discussion(src) {
  const {counts,node}=dom();
  const listEl=node("list"), jumpLatestBtn={}, emptyEl={};
  const code=cut(src,"  var messagesById","  var isSubmitting")+
    cut(src,"  function isNearBottom","  var MOCK_SESSION_KEY")+
    "return (msgs,mode)=>[mergeAndRender(msgs,mode),latestKnownId];";
  const merge=run(code,{listEl,jumpLatestBtn,emptyEl,olderBarEl:{},createPushNode(msg){
    const row=node("article"); row.text=msg.id+" "+msg.body; return row;
  }});
  const result=[];
  function update(ids,mode) {
    const rows=ids.map(id=>typeof id==="number"?{id,body:"original"}:id);
    result.push([merge(rows,mode),listEl.children.map(r=>r.text),listEl.scrollTop,
      jumpLatestBtn.hidden,emptyEl.hidden,listEl.hidden]);
  }
  update([],"initial");
  update(Array.from({length:1000},(_,i)=>i+100),"initial");
  counts.siblings=counts.heights=0;
  listEl.scrollTop=40;
  update([1103,1101,1101,1102],"poll");
  update([99,98,95,99,100],"older");
  update([1100,{id:101,body:"changed"},97,{id:97,body:"last"},null],"poll");
  update([],"poll");
  update([1104],"post");
  update([1105],"poll");
  update([1105],"poll");
  return {result,counts};
}
function radio(src,candidate) {
  const {counts,node}=dom();
  const panel=node("panel");
  const $=id=>id==="mzRadioChatPanel"?panel:panel.find(c=>c.id===id);
  const user={authenticated:true,user:{id:1,name:"Test"}};
  const radioState={activeRoom:{id:1,is_host:true},chatMessages:[],chatEditingName:false};
  const actions=[];
  const render=run(cut(src,"  function el(","  function formatDurationShort")+
    cut(src,"  function formatChatTime","  function onChatTabVisible")+"return renderRadioChatPanel;",
    {radioState,$,document:{createElement:node},isAuthenticated:()=>user.authenticated,
      root:{HoloUser:{getState:()=>user}},makeRadioSvg:()=>node("svg"),sendWsJson:x=>actions.push(x)});
  const result=[];
  function snapshot(n) {return [n.tag,n.className,n.text,n.src,n.children.map(snapshot)];}
  function update(force=false) {
    render(force);
    const list=panel.firstElementChild;
    result.push([snapshot(list),list.scrollTop]);
  }
  const msg=id=>({id,text:"text "+id,author:"user",ts:1700000000000,avatar:id%2?"avatar":"",role:id%4?"listener":"host"});
  update();
  radioState.chatMessages=Array.from({length:50},(_,i)=>msg(i+1));
  update(true);
  const list=panel.firstElementChild;
  list.scrollTop=123;
  const retained=list.children[1];
  const composer=panel.querySelector(".mz-radio-chat-input");
  composer.value="draft";
  counts.nodes=0;
  for(let i=51;i<=150;i++) {
    radioState.chatMessages.shift();
    radioState.chatMessages.push(msg(i));
    update();
    if(candidate && i===51) assert.equal(list.firstElementChild,retained);
  }
  const nodes=counts.nodes;
  assert.equal(panel.querySelector(".mz-radio-chat-input").value,"draft");
  list.querySelector(".mz-radio-chat-del").onclick();
  radioState.chatMessages.splice(10,1);
  update();
  radioState.activeRoom.is_host=false;
  update();
  assert.ok(!list.querySelector(".mz-radio-chat-del"));
  radioState.chatMessages=[{...msg(150),text:"replacement"},msg(150)];
  update(true);
  if(candidate) {
    const bar=$("mzRadioChatIdentityBar");
    bar.children[1].onclick();
    const input=bar.firstElementChild;
    input.value="editing";
    render(false);
    assert.equal(bar.firstElementChild,input);
    assert.equal(input.value,"editing");
    user.user.id=2;
    render(false);
    assert.notEqual(bar.firstElementChild,input);
    const secondInput=bar.firstElementChild;
    radioState.activeRoom={id:2};
    render(false);
    assert.notEqual(bar.firstElementChild,secondInput);
    user.authenticated=false;
    render(false);
    assert.equal(bar.hidden,true);
  }
  return {result,actions,nodes};
}
const [a,b]=versions("discuss").map(discussion);
assert.deepEqual(b.result,a.result);
assert.ok(b.counts.siblings<a.counts.siblings);
console.log("Discussion",a.counts,b.counts);
const [c,d]=versions("music-radio").map((src,i)=>radio(src,i===1));
assert.deepEqual(d.result,c.result);
assert.deepEqual(d.actions,c.actions);
assert.deepEqual(d.actions,[{type:"chat_delete",id:101}]);
assert.ok(d.nodes<c.nodes);
console.log("Radio nodes for 100 appends",c.nodes,d.nodes);
