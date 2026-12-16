import {level,clamp} from './world.js';
const mix=(a,b,f)=>a+(b-a)*f;
const tween=(a,b,f)=>a.map((v,i)=>mix(v,b[i],f));
const flight=(a,b,t)=>tween(a,b,.65*t+.35*t*t*(3-2*t));

// Positions and targets are in metres. Only the race rig is relative.
// It follows the actual boat's trajectory, never the other way round.
export function revealTrack(t,y,wide=false){
  if(wide)return [13,15,185,-5,y*.45-6.4,228,53];
  if(t+1e-8<6.4){
    const f=t/6.4;
    return flight([7.2,-3.85,190,-4.8,-6.72,231,51],[2.4,5.3,194,-4,-11.2,228,49],f);
  }
  if(t+1e-8<11.35){
    const f=(t-6.4)/4.95;
    const p=flight([15.2,-2.4,205,-3.5,-11.25,226,46],[6.8,-5.8,207.25,-3.7,-15.35,224,47],f);
    return p;
  }
  if(t+1e-8<14.3){
    const f=(t-11.35)/2.95;
    return flight([-1.45,-12.86,205,-10.2,-17.5,205.7,51],[-1.2,-12.95,198.7,-10.9,-17.66,205.5,47],f);
  }
  if(t+1e-8<19.2){
    const u=(t-14.3)/4.9;
    return flight([23.4,3.2,210,-5.3,-16.9,226.4,54],[7.2,27.4,191,0,-15.5,228,56],u);
  }
  return flight([1.1,5.7,194,-4,-11.32,227.9,48],[7.2,-3.85,190,-4.8,-6.72,231,51],clamp((t-19.2)/3.8,0,1));
}
export function raceTrack(t,b,wide=false){
  const x=b.x,z=b.z,y=level(z);
  let p;
  if(wide)p=[-7,17,-5,0,0,-3,53];
  else if(t+1e-8<3.8){
    const u=t/3.8,e=.38*u+.62*Math.pow(u,3);
    p=tween([.84,.464,.91,0,.107,0,31],[2.5,2.74,3.2,.22,.036,-.62,43],e);
  }else if(t+1e-8<7.75){
    p=flight([1,15,3,2.2,0,-5,47],[-3.6,19.8,-1.25,1.1,0,-5.3,47],(t-3.8)/3.95);
  }else if(t+1e-8<11.8){
    p=flight([1.8,.619,.06,0,.073,0,39],[2.2,.85,-.84,0,.09,.04,42],(t-7.75)/4.05);
  }else if(t+1e-8<16.5){
    p=flight([-2.35,1.56,-3.92,.1,.16,.32,49],[-1.1,1.13,-2.56,.06,.14,.02,46],(t-11.8)/4.7);
  }else if(t+1e-8<18.7){
    p=flight([2.82,1.13,2.98,.1,.08,.08,44],[2.22,.9,1.92,0,.09,0,47],(t-16.5)/2.2);
  }else if(t+1e-8<21.75){
    p=flight([.18,4.81,-1.5,0,0,.19,40],[-.23,3.25,-2.3,0,.04,.17,40],(t-18.7)/3.05);
  }else{
    p=flight([.6,.60,-1.2,0,.133,0,39],[-.67,.73,-1.8,.07,.19,.25,44],(t-21.75)/3.25);
  }
  return [x+p[0],y+p[1],z+p[2],x+p[3],y+p[4],z+p[5],p[6]];
}
