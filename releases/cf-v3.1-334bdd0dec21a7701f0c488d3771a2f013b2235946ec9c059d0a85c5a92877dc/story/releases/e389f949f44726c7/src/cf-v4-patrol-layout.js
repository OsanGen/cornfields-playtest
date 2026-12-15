// The standard trail also carries Randall's handoff and the earlier search.
import {ease,mix,angle} from './prologue-performance.js';
export const PATROL_CINEMATIC_SECONDS=25;
export const PATROL_PURSUER=Object.freeze({x:0,z:3.95,yaw:Math.PI});
export function samplePatrolCinematic(seconds){
 const t=Math.max(0,Math.min(PATROL_CINEMATIC_SECONDS,seconds));
 const walk=ease(t,2,10),leave=ease(t,19,22);
 const z=mix(3.4,8.8,walk),distance=z-3.4;
 const bradZ=mix(6.2,10.6,walk)+leave*5.3,dogZ=mix(7.6,12,walk)+leave*5.5;
 const side=ease(t,20,21.2)*(1-ease(t,22,23));
 const yaw=angle(angle(Math.PI,-Math.PI/2,side),Math.PI*2,ease(t,23,25));
 return {seconds:t,phase:t<10?'approach':t<15?'pile':t<17?'bark':t<19?'thunder':t<23?'separation':'handoff',player:{x:0,y:0,z,yaw,pitch:mix(-.06,-.18,ease(t,11,13))*(1-ease(t,22,24))},
  distance,visible:t<22,barkSeconds:t>=15&&t<17.05?t-15:null,pursuer:{...PATROL_PURSUER,visible:t>=23.5},
  brad:{x:.72+leave*4.2,z:bradZ,yaw:Math.PI-.85*ease(t,19,20.1),gait:t>2&&t<10||t>19&&t<22?1:0,distance:(bradZ-6.2)},
  dog:{x:-.65+leave*5.3,z:dogZ,yaw:Math.PI-1.1*ease(t,19,20.1),gait:t>2&&t<10||t>19&&t<22?1:0,distance:(dogZ-7.6)}};
}
const trail=(points)=>Object.freeze({polyline:Object.freeze(points.map(point=>Object.freeze(point))),halfWidth:.9});
export const SEARCH_TRAIL_BOUNDS=trail([[19,7],[24,7],[27,10],[30,10]]);
const ALTERNATE_PATROL_BOUNDS=trail([[19,7],[24,7],[25.6,7.2],[26.6,8.55],[27,10],[30,10]]);
export const PATROL_LANDMARK=Object.freeze({x:25.6,z:10.25});
export function patrolTrailBounds(layout){
 return layout==='alternate'?ALTERNATE_PATROL_BOUNDS:SEARCH_TRAIL_BOUNDS;
}

function projectOnSegment(x,z,a,b){
 const dx=b[0]-a[0],dz=b[1]-a[1];
 return Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
}
export function trailDistance(polyline,x,z){
 let nearest=Infinity;
 for(let i=1;i<polyline.length;i++){
  const a=polyline[i-1],b=polyline[i],t=projectOnSegment(x,z,a,b);
  nearest=Math.min(nearest,Math.hypot(x-a[0]-(b[0]-a[0])*t,z-a[1]-(b[1]-a[1])*t));
 }
 return nearest;
}

export function patrolLead(polyline,player,lead){
 let nearest=Infinity,nearestSegment=1,nearestT=0;
 for(let i=1;i<polyline.length;i++){
  const a=polyline[i-1],b=polyline[i],t=projectOnSegment(player.x,player.z,a,b);
  const distance=Math.hypot(player.x-a[0]-(b[0]-a[0])*t,player.z-a[1]-(b[1]-a[1])*t);
  if(distance<nearest){nearest=distance;nearestSegment=i;nearestT=t;}
 }
 for(let i=nearestSegment;i<polyline.length;i++){
  const a=polyline[i-1],b=polyline[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  const start=i===nearestSegment?nearestT:0,remaining=(1-start)*length;
  if(lead<=remaining||i===polyline.length-1){
   const t=start+Math.min(lead,remaining)/length;
   return {x:a[0]+dx*t,z:a[1]+dz*t,yaw:Math.atan2(-dx,-dz)};
  }
  lead-=remaining;
 }
 return null;
}
