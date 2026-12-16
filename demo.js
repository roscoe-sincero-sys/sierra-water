import {patchBlock} from './patch-block.js';
import project from './patch.json';
import {createLite} from './src/lite.js';
import {cameraWheel,embeddedPage} from './src/embed-input.js';

const ui=Object.fromEntries([...document.querySelectorAll('[id]')].map(node=>[node.id,node]));
const pad=Array.from(document.querySelectorAll('[data-hold]'));
const keys={a:'left',d:'right',w:'up',s:'down',arrowleft:'left',arrowright:'right',arrowup:'up',arrowdown:'down'};
const scenes=['cove','inlet','lake','kayak','cruise','drain','race'];
const lights=['morning','noon','dusk'];
const touch=matchMedia('(pointer:coarse), (hover:none), (max-width:640px)');
if(window.parent!==window)document.body.classList.add('framed');
const controller=new AbortController();
let canvas=ui.scene,stage,ready=false,lite=false,raf=0,lost=false,last=0,sound=false,pending=null;
let quietTimer,repaint=false,waiting=0,attempt=0,slowFrames=0;
function soundEngine(){return stage?.ctx?.audio||stage?.audio}
function setSound(request){
  try{sound=!!soundEngine()?.setEnabled(request)}
  catch{sound=false}
  ui.listen.setAttribute('aria-pressed',String(sound));
  ui.listen.setAttribute('aria-label',sound?'Mute sound':'Turn sound on');
  ui.listen.title=sound?'Mute (M)':'Sound (M)';
}
ui.listen.onclick=()=>setSound(!sound);
const pointers=new Map(),held=new Map();
const active=()=>!document.hidden&&block.visible;
const block=patchBlock({
  ...project.recipe.block,
  onSet:(id,value)=>change({[id]:value},false),
  onPreset:(_,values)=>change(values,false),
  onTrigger(id){if(id==='reset')restart()},
  onVisible:activity
});

function clearInput(){
  pointers.clear();held.clear();
  stage?.ctx?.nav.clearInput();
  stage?.steer.clear();
  for(const button of pad)button.classList.remove('held');
}
function activity(){
  cancelAnimationFrame(raf);raf=last=slowFrames=0;
  clearInput();
  const draw=ready&&!lost&&active();
  if(sound)soundEngine()?.setEnabled(draw);
  if(draw){repaint=true;raf=requestAnimationFrame(tick)}
}
function tick(now){
  raf=0;
  if(!ready||lost||!active())return;
  try{
    const gl=stage.ctx?.renderer.getContext();
    if(pending){
      if(gl.clientWaitSync(pending,0,0)===gl.TIMEOUT_EXPIRED){
        raf=requestAnimationFrame(tick);return;
      }
      gl.deleteSync(pending);pending=null;
    }
    const dt=last?Math.max(0,now-last)*.001:0;
    last=now;
    const story=stage.story;
    if(!story?.paused||repaint||story.dirty){
      repaint=false;
      stage.frame(dt);
      if(story)readout();
      if(stage.ctx?.software){
        pending=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
      }
      // A slow hardware driver may report WebGL support yet never
      // reach a playable rate. Ignore isolated stalls at camera cuts.
      if(!lite&&ui.simple.hidden){
        slowFrames=dt>.135?slowFrames+1:Math.max(0,slowFrames-2);
        if(slowFrames>=8)ui.simple.hidden=false;
      }
    }
    raf=requestAnimationFrame(tick);
  }catch(error){fallback(error)}
}
function readout(){
  const s=stage.story;
  if(!s)return;
  if(ui.result.textContent!==s.status)ui.result.textContent=s.status;
  const label=s.time>=s.duration?'Play again':s.paused?'Play':'Pause';
  if(ui.toggle.textContent!==label){
    ui.toggle.textContent=label;ui.toggle.setAttribute('aria-label',label);
  }
  ui.again.hidden=s.time>=s.duration;
  ui.nudges.hidden=stage.scene!=='race'||s.paused||s.finished;
  ui.view.textContent=s.wide?'Follow':'Wide';
  if(stage.scene==='drain'){
    const hint=s.paused&&s.time<s.duration
      ?(s.wide&&!lite?'Play to resume · Follow for close-up':'Play to resume · Drag to set level')
      :'Drag the slider to drain or refill';
    if(ui.hint.textContent!==hint)ui.hint.textContent=hint;
    if(!s.dirty)ui.waterline.value=String(100*s.fullness);
    ui.waterline.setAttribute('aria-valuetext',s.status);
  }
}
function describe(){
  const scene=stage.scene,story=stage.story,driving=scene==='cruise'||scene==='kayak';
  const hints={
    cove:embeddedPage()?
      (touch.matches?'Swipe up for activities':(lite?'Tap for ripples':'Drag to look · Tap for ripples')+' · Scroll down for activities'):
      (lite?'Tap the lake for ripples':'Drag to look · Tap water for ripples'),
    cruise:touch.matches?'Hold the arrows to steer':'A / D steer · W faster · S brake',
    kayak:touch.matches?'Hold the arrows to steer':'A / D steer · W paddle · S brake',
    drain:'Drag the slider to drain or refill',
    race:'Tap left or right to nudge the red boat',
    free:lite?'Tap the water to make ripples':touch.matches?'Drag to look · Pinch to zoom · Tap for ripples':'Drag to look · WASD to move · Q / E for height'
  };
  const hint=hints[scene]||hints.free;
  ui.hint.textContent=scene==='race'?'':hint;
  ui.nudges.hidden=true;
  ui.cast.hidden=scene!=='cove';
  document.body.toggleAttribute('data-cove',scene==='cove');
  ui.throttle.textContent=scene==='kayak'?'Paddle':'Faster';
  ui.listen.classList.toggle('small',!!story||driving);
  ui.helm.hidden=!driving;
  document.body.toggleAttribute('data-helm',driving);
  ui.transport.hidden=!story;
  ui.view.hidden=lite;
  ui.waterControl.hidden=scene!=='drain';
  if(story)document.body.dataset.story=scene;
  else delete document.body.dataset.story;
  canvas.setAttribute('aria-label',(scene==='cove'?'Press W or cast off to drive. ':'')+hint);
  ui.instruction.classList.remove('quiet');
  clearTimeout(quietTimer);
  if(scene!=='cove'&&scene!=='drain')quietTimer=setTimeout(()=>ui.instruction.classList.add('quiet'),6000);
  readout();
  repaint=true;
}
function change(values,report=true){
  if(!ready)return;
  if(values.scene)clearInput();
  // Switching through Patch's single Activity selector should give a
  // complete course even if a previous slider left the river in flood.
  if(values.scene==='race'&&values.flow===undefined){
    values={...values,flow:30};report=true;
  }
  stage.set(values);
  if(report)block.state(values);
  if(values.scene){
    describe();
    if(!touch.matches)canvas.focus({preventScroll:true});
  }
  repaint=true;
}
function restart(){if(!ready)return;clearInput();stage.recenter();describe()}
function cast(){
  if(!ready||stage.scene!=='cove')return;
  stage.cast();
  block.state({scene:stage.scene});
  canvas.focus({preventScroll:true});
  describe();
}
function toggle(){
  const s=stage?.story;
  if(!s)return;
  if(s.time>=s.duration){s.wide=false;s.reset()}else s.pause(!s.paused);
  last=0;repaint=true;readout();
}
function toggleCamera(){
  const s=stage?.story;
  if(!s||lite)return;
  s.wide=!s.wide;s.orbit=0;s.distance=1;
  stage.ctx.invalidate(true);
  repaint=true;readout();
}
function gust(side,x=innerWidth*.5+side*90,y=innerHeight*.56){
  if(!stage.story?.nudge?.(side))return;
  ui.gust.hidden=false;
  ui.gust.style.left=x+'px';ui.gust.style.top=y+'px';
  for(const a of ui.gust.getAnimations()){a.cancel();a.play()}
}

ui.cast.onclick=cast;
ui.nudgeLeft.onclick=()=>gust(-1);
ui.nudgeRight.onclick=()=>gust(1);
ui.again.onclick=()=>{stage.story.wide=false;stage.story.reset();describe()};
ui.toggle.onclick=toggle;
ui.view.onclick=toggleCamera;
ui.waterline.oninput=()=>{
  const s=stage.story;if(!s)return;
  s.setLevel(ui.waterline.valueAsNumber/100);
  repaint=true;readout();
};
for(const button of pad){
  const direction=button.dataset.hold;
  function press(id){
    held.set(id,direction);
    button.classList.add('held');stage.steer.add(direction);
  }
  button.addEventListener('pointerdown',e=>{
    if(e.button!==0||!ready)return;
    e.preventDefault();
    canvas.focus({preventScroll:true});
    button.setPointerCapture(e.pointerId);press(e.pointerId);
  });
  const release=id=>{
    if(!held.delete(id)||[...held.values()].includes(direction))return;
    button.classList.remove('held');stage.steer.delete(direction);
  };
  for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,e=>release(e.pointerId));
  button.addEventListener('keydown',e=>{
    if(e.key!==' '&&e.key!=='Enter')return;
    e.preventDefault();if(!e.repeat)press(button);
  });
  button.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter')release(button)});
  button.addEventListener('blur',()=>release(button));
}
document.addEventListener('visibilitychange',activity);
window.addEventListener('blur',clearInput);
window.addEventListener('resize',()=>{
  if(!ready)return;
  // Wait for all resize listeners (including camera.aspect) to finish.
  requestAnimationFrame(()=>{if(lite)stage.resize();else if(stage.ctx.game.active)stage.ctx.game.fitChase(stage.ctx.game.launch);repaint=true});
});
touch.addEventListener('change',()=>{if(ready)describe()});
window.addEventListener('keydown',e=>{
  if(!ready||e.repeat||e.ctrlKey||e.altKey||e.metaKey||!active()||e.target instanceof HTMLInputElement)return;
  const key=e.key.toLowerCase();
  if(/^[1-7]$/.test(key))change({scene:scenes[Number(key)-1]});
  if(key==='r')restart();
  if(key==='h')describe();
  if(key==='t')change({light:lights[(lights.indexOf(block.values.light)+1)%lights.length]});
  if(key==='m')setSound(!sound);
  if(key==='v')toggleCamera();
  if(key===' '&&stage.story&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();toggle()}
  if(keys[key]){
    e.preventDefault();
    const dir=keys[key];
    if(dir==='up'&&stage.scene==='cove')cast();
    if(stage.scene==='race'&&(dir==='left'||dir==='right'))gust(dir==='left'?-1:1);
    if(lite)stage.steer.add(dir);
  }
});
window.addEventListener('keyup',e=>{if(lite)stage.steer.delete(keys[e.key.toLowerCase()])});

function connect(surface){
  surface.addEventListener('pointerdown',e=>{
    if(!ready||e.button!==0)return;
    surface.focus({preventScroll:true});
    surface.setPointerCapture(e.pointerId);
    for(const p of pointers.values())p.tap=false;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,beginX:e.clientX,beginY:e.clientY,tap:!pointers.size});
  });
  surface.addEventListener('pointermove',e=>{
    const p=pointers.get(e.pointerId);
    if(!p)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(Math.hypot(e.clientX-p.beginX,e.clientY-p.beginY)>5)p.tap=false;
    const game=stage.ctx?.game,story=stage.story;
    if(game?.active){
      if(pointers.size===1)game.orbit(dx,dy);
      else {
        const other=[...pointers.values()].find(q=>q!==p);
        const dist=(x,y)=>Math.max(1,Math.hypot(x-other.x,y-other.y));
        game.zoom(820*Math.log(dist(p.x,p.y)/dist(e.clientX,e.clientY)));
      }
    }else if(story?.wide&&!lite&&!p.tap){
      story.orbit-=dx*.005;
      story.distance=Math.min(1.4,Math.max(.68,story.distance+dy*.005));
      stage.ctx.invalidate();repaint=true;
    }
    p.x=e.clientX;p.y=e.clientY;
  });
  surface.addEventListener('pointerup',e=>{
    const p=pointers.get(e.pointerId);pointers.delete(e.pointerId);
    if(!p?.tap)return;
    const box=surface.getBoundingClientRect();
    const u=(e.clientX-box.left)/box.width,v=(e.clientY-box.top)/box.height;
    if(stage.scene==='race')gust(u<.5?-1:1,e.clientX,e.clientY);
    else if(stage.scene==='drain')toggle();
    else stage.ripple(u,v);
  });
  for(const name of ['pointercancel','lostpointercapture'])surface.addEventListener(name,e=>pointers.delete(e.pointerId));
  surface.addEventListener('wheel',e=>{
    if(!stage?.ctx?.game.active)return;
    const delta=cameraWheel(e);
    if(!delta)return;
    e.preventDefault();stage.ctx.game.zoom(delta);
  },{passive:false});
}

function show(engine){
  stage=engine;
  connect(canvas);
  ui.gameplay.hidden=false;
  ui.loading.hidden=true;ui.simple.hidden=!stage.ctx?.software;
  ui.restore.hidden=!lite;
  ready=true;last=0;
  document.body.dataset.mode=lite?'2d':'3d';
  document.body.dataset.ready='true';
  if(import.meta.env.DEV)window.sierra=stage;
  describe();
  if(!attempt++)block.ready();
  activity();
}
function fallback(reason){
  if(lite){
    ui.error.hidden=false;document.body.dataset.error='renderer';
    console.error(reason);return;
  }
  const values=block.values;
  if(reason)console.warn('Sierra switched to 2D.',reason.message);
  const restoreSound=sound;
  lite=true;ready=false;lost=false;sound=false;pending=null;activity();
  controller.abort();
  const surface=canvas.cloneNode(false);
  canvas.replaceWith(surface);canvas=surface;
  try{
    const simple=createLite(surface);
    simple.set(values);simple.frame(0);
    show(simple);
    if(restoreSound)setSound(true);
  }catch(error){fallback(error)}
}
ui.simple.onclick=()=>fallback();
ui.restore.onclick=()=>location.reload();
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();if(lite)return;
  lost=true;pending=null;waiting=0;activity();
});
canvas.addEventListener('webglcontextrestored',()=>{
  if(lite)return;
  lost=false;stage?.ctx.water.invalidate();stage?.resize();waiting=0;activity();
});

// Count visible time only. Offscreen embeds may stay hidden until the
// reader scrolls to them. A hung decode, graphics reset, or stalled
// shader link must always lead back to a usable play surface.
const watchdog=setInterval(()=>{
  if(lite){clearInterval(watchdog);return}
  if(!active()||ready&&!lost)return;
  waiting+=.5;
  if(waiting>=7)ui.simple.hidden=false;
  if(waiting>=(lost?8:22))fallback(new Error(lost?'Graphics reset':'3D startup timed out'));
},500);
async function start(){
  const query=new URLSearchParams(location.search);
  if(query.has('lite')||!window.WebGL2RenderingContext)return fallback();
  if(!canvas.getContext('webgl2',{powerPreference:'high-performance',antialias:false,alpha:false,depth:false}))return fallback();
  block.progress(.02,'Opening Willow Cove');
  const {createSierra}=await import('./src/sierra.js');
  if(lite)return;
  const engine=await createSierra(canvas,{
    signal:controller.signal,
    progress(value,label){ui.phase.textContent=label;ui.loading.querySelector('progress').value=value;block.progress(value,label)},
    canDraw:()=>!lost&&active()
  });
  if(!lite)show(engine);
}
start().catch(error=>{if(!lite)fallback(error)});
