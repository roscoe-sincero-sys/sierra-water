// A complete Three.js stage. For just the physics import createHydro from
// hydro.js. The engine below has no dependency on Patch or its controls.
import * as T from 'three';
import BedWorker from './bed.worker.js?worker';
import {createStage} from './stage.js';
import {createHydro} from './hydro.js';
import {createNavigation} from './views.js';
import {createLandscape} from './landscape.js';
import {createForest} from './forest.js';
import {createAquatic} from './aquatic.js';
import {createWater} from './water.js';
import {createGame} from './kayak.js';
import {createEffects} from './effects.js';
import {createAudio} from './audio.js';
import {coveStart} from './cove-track.js';
import {setMedium} from './waterline.js';
import {surfaceLevel,marginDepth} from './river-level.js';
import {occludesWater} from './pick-bed.js';
import {ZMIN,ZMAX} from './world.js';

const nextTask=()=>new Promise(resolve=>setTimeout(resolve,0));
// Do not queue multiple full-world passes while the first shaders are
// compiling. Give the browser time to present each warm-up frame and let
// the host process its controls. Never block in a synchronous GPU wait.
async function finishWarmFrame(gl){
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!fence)return !gl.isContextLost();
  // The browser may replace the context while a warm-up draw is in
  // flight. A sync object is only valid on the context that issued it.
  let lost=false;
  const cancel=()=>{lost=true};
  gl.canvas.addEventListener('webglcontextlost',cancel);
  gl.flush();
  try{
    while(!lost&&!gl.isContextLost()&&gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED){
      await new Promise(resolve=>setTimeout(resolve,16));
    }
    return !lost&&!gl.isContextLost();
  }finally{
    gl.canvas.removeEventListener('webglcontextlost',cancel);
    if(!lost&&!gl.isContextLost())gl.deleteSync(fence);
  }
}
export const scenes=['cove','inlet','lake','kayak','cruise'];
export const lights=['morning','noon','dusk'];

export async function createSierra(canvas,{progress=()=>{},worker=true,canDraw=()=>true}={}){
  const report=async (n,label)=>{progress(n,label);await nextTask()};
  await report(.05,'Setting up WebGL');
  const ctx=createStage(canvas);
  const {camera,renderer}=ctx;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  ctx.reducedMotion=motion.matches;
  const params=ctx.params={flow:1,speed:1,sediment:1,fromLake:true,wind:.5,weather:'morning',
    view:'natural',erosion:true,paused:false,blur:motion.matches?0:.49,drops:!motion.matches,
    warm:0,noon:0,storm:0,haze:1,clarity:1,polar:false};
  // Start one loading batch before yielding between construction stages.
  // Otherwise the first group of maps can finish before the next is queued.
  const assets=ctx.assets=new T.LoadingManager();
  const missing=[];
  const loaded=new Promise(resolve=>{assets.onLoad=resolve});
  assets.onError=path=>missing.push(path);
  assets.itemStart('scene');
  await report(.12,'Mapping the channel');
  const sim=ctx.sim=createHydro({narrows:'table'});
  if(worker && typeof Worker!=='undefined'){
    try{sim.background(new BedWorker())}
    catch{console.warn('Continuing with the main-thread solver.')}
  }
  const nav=ctx.nav=createNavigation(ctx,canvas);
  nav.go(3);
  await report(.22,'Growing the valley');
  ctx.landscape=createLandscape(ctx);
  ctx.forest=createForest(ctx);
  ctx.aquatic=createAquatic(ctx);
  ctx.landscape.group.add(ctx.aquatic.group);
  await report(.36,'Preparing the water');
  ctx.water=createWater(ctx);
  const game=ctx.game=createGame(ctx,nav);
  ctx.effects=createEffects(ctx);
  ctx.audio=createAudio(ctx);
  assets.itemEnd('scene');
  await loaded;
  if(missing.length)throw Error('Could not load '+missing.join(', '));
  let time=0,scene='cove';
  function place(name){
    if(!scenes.includes(name))throw new RangeError('Unknown view '+name);
    scene=name;
    nav.clearInput();
    game.setDeck(false);
    game.active=false;
    nav.go(name==='inlet'?6:3);
    if(name==='cove'||name==='cruise'){
      game.fitChase(true);
      game.startLaunch(name==='cove'?{...coveStart,fixed:true}:undefined);
    }else if(name==='kayak'){
      game.fitChase(false);
      game.startLake();
    }
    ctx.water.clearStones();
    ctx.water.clearFoam?.();
    ctx.invalidate(true);
  }
  function set(values){
    const {light,wind,clarity,flow,polar}=values;
    if(light!==undefined){
      if(!lights.includes(light))throw new RangeError('Unknown light '+light);
      Object.assign(params,{weather:light,warm:Number(light==='dusk'),noon:Number(light==='noon')});
    }
    if(Number.isFinite(wind))params.wind=T.MathUtils.clamp(wind,0,150)/100;
    if(Number.isFinite(clarity))params.clarity=T.MathUtils.clamp(clarity,40,160)/100;
    if(Number.isFinite(flow))params.flow=T.MathUtils.clamp(flow,24,120)/60;
    if(typeof polar==='boolean')params.polar=polar;
    if(values.scene!==undefined)place(values.scene);
    else ctx.invalidate(light!==undefined);
  }
  function frame(seconds){
    if(!Number.isFinite(seconds))throw new TypeError('A finite timestep in seconds is required');
    const dt=Math.min(.08,Math.max(0,seconds));
    if(dt>0)ctx.measure(dt*1000);
    nav.update(dt);
    time+=dt;
    if(dt>0)sim.update(dt,params);
    ctx.landscape.update(dt,time);
    game.update(dt);
    ctx.forest.update(dt,time);
    ctx.aquatic.update(dt,time);
    setMedium(ctx,dt);
    ctx.water.update(dt,time);
    ctx.effects.update(dt,time);
    ctx.audio.update(dt,time);
    ctx.draw(ctx,time);
  }
  function ripple(u,v){
    // Raymarch the same surface profile used for buoyancy. Reject hits
    // hidden by a nearer piece of shore, including the gravel bars.
    const ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*u-1,1-2*v),camera);
    const p=new T.Vector3();
    for(let d=.25;d<280;d+=.5){
      ray.ray.at(d,p);
      if(p.y>surfaceLevel(sim,p.z,p.x))continue;
      let a=Math.max(0,d-.5),b=d;
      for(let j=0;j<8;j++){
        const m=(a+b)/2;
        ray.ray.at(m,p);
        if(p.y>surfaceLevel(sim,p.z,p.x))a=m;else b=m;
      }
      if(p.z<ZMIN||p.z>ZMAX||marginDepth(sim,p.x,p.z)!==null||occludesWater(ctx,ray,b-.1))return false;
      sim.disturb(p.x,p.z);
      ctx.water.splash(p.x,p.z);
      ctx.water.stir(p.x,p.z);
      ctx.invalidate();
      return true;
    }
    return false;
  }
  // Compile against the terrain target, which uses the same linear
  // working space as the water pass. A default-framebuffer warm-up
  // would compile a second, unused set of output transforms.
  place('cove');
  // A GPU handoff can happen during texture decoding or any progress
  // callback. Never allocate render targets on a lost context. Three
  // replaces its GL property maps when the context comes back.
  async function waitForGraphics(){
    while(renderer.getContext().isContextLost()||!canDraw()){
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }
  for(const [group,fraction,label] of [
    [ctx.landscape.group,.41,'Shading granite'],
    [ctx.forest.group,.44,'Lighting the forest'],
    [ctx.water.group,.47,'Compiling reflections']
  ]){
    await report(fraction,label);
    await waitForGraphics();
    const oldTarget=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(ctx.refraction);
      if(renderer.extensions.has('KHR_parallel_shader_compile')){
        await renderer.compileAsync(group,camera,ctx.scene);
      }else{
        renderer.compile(group,camera,ctx.scene);
      }
    }finally{renderer.setRenderTarget(oldTarget)}
  }
  // Warm the visible materials, both hulls and their reflected passes.
  // Leave the buffer on the mooring, with the water column already moving.
  for(const [name,n,label] of [['cove',.51,'Lighting the lake'],['kayak',.74,'Warming the paddle'],['inlet',.86,'Drawing the river'],['cove',.95,'Mooring the boat']]){
    await report(n,label);
    await waitForGraphics();
    for(;;){
      place(name);
      frame(.016);
      if(await finishWarmFrame(renderer.getContext()))break;
      await waitForGraphics();
      ctx.water.invalidate();
      ctx.resize();
    }
  }
  return {ctx,frame,set,ripple,get scene(){return scene},recenter(){place(scene)},
    get elapsed(){return time},
    resize(){ctx.resize();if(game.active)game.fitChase(game.launch);ctx.invalidate(true)}};
}
