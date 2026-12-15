import {patchBlock} from './patch-block.js';
import project from './patch.json';
import {createSierra,scenes,lights} from './src/sierra.js';

const canvas=document.querySelector('#scene');
let stage,raf=0,last=0,lost=false,sound=false,ready=false;
let pending=null;
const pointers=new Map();
const block=patchBlock({
  ...project.recipe.block,
  onSet(id,value){stage.set({[id]:value})},
  onPreset(_,values){stage.set(values)},
  onTrigger(id){if(id==='reset')stage.recenter()},
  onVisible:activity
});

function tick(now){
  raf=0;
  if(!ready||document.hidden||!block.visible||lost)return;
  // With no hardware WebGL, let the previous frame finish instead of
  // filling the software queue and freezing pointer and message events.
  const gl=stage.ctx.renderer.getContext();
  if(pending){
    if(gl.clientWaitSync(pending,0,0)===gl.TIMEOUT_EXPIRED){
      raf=requestAnimationFrame(tick);
      return;
    }
    gl.deleteSync(pending);pending=null;
  }
  const dt=last?(now-last)*.001:0;
  last=now;
  stage.frame(dt);
  if(stage.ctx.software){
    pending=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    gl.flush();
  }
  raf=requestAnimationFrame(tick);
}
function activity(){
  cancelAnimationFrame(raf);raf=last=0;
  pointers.clear();
  stage?.ctx.nav.clearInput();
  const draw=ready&&!lost&&!document.hidden&&block.visible;
  if(sound)stage.ctx.audio.setEnabled(draw);
  if(draw)raf=requestAnimationFrame(tick);
}
function change(values){
  stage.set(values);
  block.state(values);
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;pending=null;activity()});
canvas.addEventListener('webglcontextrestored',()=>{
  lost=false;stage?.ctx.water.invalidate();stage?.resize();activity();
});
document.addEventListener('visibilitychange',activity);
window.addEventListener('resize',()=>{if(stage?.ctx.game.active)stage.ctx.game.fitChase()});
window.addEventListener('keydown',e=>{
  if(!ready||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
  const key=e.key.toLowerCase();
  if(/^[1-5]$/.test(key))change({scene:scenes[Number(key)-1]});
  if(key==='r')stage.recenter();
  if(key==='t')change({light:lights[(lights.indexOf(block.values.light)+1)%lights.length]});
  if(key==='m')sound=stage.ctx.audio.setEnabled(!sound);
  if(key.startsWith('arrow'))e.preventDefault();
});

canvas.addEventListener('pointerdown',e=>{
  if(!ready||e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);
  if(pointers.size)for(const p of pointers.values())p.tap=false;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,beginX:e.clientX,beginY:e.clientY,tap:!pointers.size});
});
canvas.addEventListener('pointermove',e=>{
  const p=pointers.get(e.pointerId);
  if(!p)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  if(Math.hypot(e.clientX-p.beginX,e.clientY-p.beginY)>4)p.tap=false;
  const {game}=stage.ctx;
  if(game.active){
    if(pointers.size===1)game.orbit(dx,dy);
    else {
      const other=[...pointers.values()].find(q=>q!==p);
      const dist=(x,y)=>Math.max(1,Math.hypot(x-other.x,y-other.y));
      game.zoom(820*Math.log(dist(p.x,p.y)/dist(e.clientX,e.clientY)));
    }
  }
  p.x=e.clientX;p.y=e.clientY;
});
canvas.addEventListener('pointerup',e=>{
  const p=pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if(!p?.tap)return;
  const box=canvas.getBoundingClientRect();
  stage.ripple((e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height);
});
for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>pointers.delete(e.pointerId));
canvas.addEventListener('wheel',e=>{
  if(!stage?.ctx.game.active)return;
  e.preventDefault();stage.ctx.game.zoom(e.deltaY);
},{passive:false});

async function start(){
  stage=await createSierra(canvas,{progress:block.progress,canDraw:()=>!lost&&block.visible&&!document.hidden});
  ready=true;
  if(import.meta.env.DEV)window.sierra=stage;
  block.ready();
  document.body.dataset.ready='true';
  activity();
}
start().catch(error=>{
  console.error(error);
  document.body.dataset.error=error.message;
  const alert=document.getElementById('error');
  alert.hidden=false;
  alert.textContent='Sierra needs WebGL 2 and hardware acceleration. Check your browser settings and reload.';
});
