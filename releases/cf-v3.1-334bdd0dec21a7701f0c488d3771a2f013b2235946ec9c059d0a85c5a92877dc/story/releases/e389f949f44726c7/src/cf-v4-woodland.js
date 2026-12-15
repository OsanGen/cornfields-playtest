import {canOccupy,hasLineOfSight,findWaypointPath,moveBounded,stepPath} from './cf-v4-evasion-geometry.js';
import {GAME_CONFIG} from './game-config.js';
const clone=v=>JSON.parse(JSON.stringify(v));
const wall=(id,minX,maxX,minZ,maxZ)=>({id,minX,maxX,minZ,maxZ});
export const WOODLAND_LAYOUT=Object.freeze({
  provenance:'NEW native woodland substitute; original requested refuge not established by bounded lookup',
  bounds:{x:[-12,12],z:[-14,12]},spawn:{x:0,z:10},bike:{x:8,z:-10,radius:1.45},enemySpawn:{x:-8,z:-10},eyeHeight:.95,
  colliders:[wall('refuge-west',-5.2,-4.8,-3,3),wall('refuge-east',.8,1.2,-3,3),wall('refuge-north-left',-5,-3,-3.2,-2.8),wall('refuge-north-right',-1,1,-3.2,-2.8),wall('refuge-south-left',-5,-3,2.8,3.2),wall('refuge-south-right',-1,1,2.8,3.2),wall('rock-east',4,6,-1,1)],
  nodes:[{id:'sw',x:-7,z:5},{id:'south',x:-2,z:5},{id:'inside',x:-2,z:0},{id:'north',x:-2,z:-5},{id:'nw',x:-7,z:-5},{id:'ne',x:3,z:-5},{id:'se',x:3,z:5},{id:'east',x:8,z:3},{id:'bike',x:8,z:-10}],
  patrol:[{x:-2,z:5},{x:-2,z:0},{x:-2,z:-5},{x:8,z:-10},{x:8,z:5}],
});
export const WOODLAND_ESCAPE_SECONDS=3.6;
export const WOODLAND_REVEAL_SECONDS=1.2;
export const BICYCLE_FIELD_LAYOUT=Object.freeze({
  ...WOODLAND_LAYOUT,
  provenance:'Yates corn rows at the wooded trail',
  bounds:{x:[-16,16],z:[-15,15]},spawn:{x:0,z:13},enemySpawn:{x:-12.6,z:-9},
  entryZ:9.3,
  colliders:[
    wall('corn-west',-15.8,-13.7,-11,10),wall('corn-west-north',-11.7,-8,-12,-2),
    wall('corn-west-south',-11.7,-8,.2,9),wall('corn-middle-west',-5.4,-1.6,-7.6,6.8),
    wall('corn-middle-east',1.55,5,-11.3,3.6),wall('corn-middle-south',1.55,5,5.9,9),
    wall('corn-east',10,14,-8.1,9),wall('corn-north',-8,5,-14.8,-13.2)
  ],
  nodes:[
    [0,11],[-6.8,10.5],[-12.7,10.8],[-12.7,-1],[-7,-1],[-6.6,-9.5],
    [-6.6,-12.7],[0,-10.2],[0,-8.8],[0,7.8],[3.2,4.75],[7.45,4.75],
    [7.45,10.6],[8,-10],[8,-12.4],[11,-10],[14.9,-10],[14.9,10.7]
  ].map(([x,z],i)=>({id:`row-${i}`,x,z})),
  patrol:[{x:-12.6,z:-1},{x:-6.8,z:-1},{x:-6.6,z:9.3},{x:0,z:7.8},{x:7.45,z:10.6},{x:8,z:-9},{x:0,z:-9.2}],
});
const {targetPresses,inputReadyGrace,fullHealthSeconds}=GAME_CONFIG.grapple;
const pushSeconds=inputReadyGrace+fullHealthSeconds;
const pushHoldSeconds=.85;
const revealAt=.48, backstepAt=.83, faceBikeAt=2.06, runAt=2.58;
const grabSeconds=.4, shoveSeconds=.75;
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const heading=(from,to)=>Math.atan2(from.x-to.x,from.z-to.z);
const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
function slide(from,to,t,layout){
  return moveBounded(from,{x:(to.x-from.x)*t,z:(to.z-from.z)*t},layout);
}
function offset(from,toward,meters,layout){
  const length=distance(from,toward);
  return length>1e-6?slide(from,toward,meters/length,layout):{x:from.x,z:from.z};
}
export function canMountWoodlandBike(player,layout=WOODLAND_LAYOUT){
  return canOccupy(player,layout)&&Math.hypot(player.x-layout.bike.x,player.z-layout.bike.z)<=layout.bike.radius&&hasLineOfSight(player,layout.bike,layout.colliders);
}
const same=(a,b)=>a&&b&&a.runId===b.runId&&a.sceneId===b.sceneId&&a.entryId===b.entryId;
export function createWoodlandEncounter({token,layout=WOODLAND_LAYOUT,survivalSeconds=0}={}){
  if(!token||!Number.isInteger(token.runId)||!Number.isInteger(token.entryId)||typeof token.sceneId!=='string')throw new Error('Woodland requires scene token');
  const owner=Object.freeze({...token});let disposed=false,state='searching',elapsed=0,escapeElapsed=0,enemy={...layout.enemySpawn},lastKnown=null,patrol=0,interactHeld=true,active=false,events=[];
  let phaseStarted=0,script=null,scriptedPlayer=null,presses=0,lastPushAt=-Infinity,holdTime=0,holdStarted=false;
  let survivedSeconds=0,inRows=false,heardUntil=0,path=[],nextPath=0;
  const survivalRemaining=()=>Math.max(0,survivalSeconds-survivedSeconds);
  const phaseTime=()=>elapsed-phaseStarted;
  const emit=(type,position)=>events.push({type,token:{...owner},...(position&&{position:{...position}})});
  function releasePush(){holdStarted=false;holdTime=0;}
  function enter(next){state=next;phaseStarted=elapsed;}
  function result(accepted,reason){return {accepted,reason};}
  function capture(candidate=owner){
    if(disposed||!active||!same(candidate,owner)||!['searching','struggle',...(survivalSeconds?['fleeing','free']:[])].includes(state))return result(false,'inactive-stale-or-terminal');
    enter('captured');emit('captured');return result(true,'captured');
  }
  function mount(player,candidate=owner){
    if(disposed||!active||!same(candidate,owner)||state!=='free')return result(false,'inactive-stale-or-terminal');
    if(survivalRemaining()>1e-8||!canMountWoodlandBike(player,layout))return result(false,'bike-not-reachable');
    enter('mounted');escapeElapsed=0;emit('mounted');return result(true,'mounted');
  }
  function pose(player){
    return {...player,y:player.y||0,yaw:Number.isFinite(player.yaw)?player.yaw:heading(player,layout.bike),pitch:player.pitch||0};
  }
  function startScare(player){
    const origin=pose(player);
    const point=[0,.62,-.62,1.2,-1.2,Math.PI].map(angle=>({
      x:origin.x+Math.sin(origin.yaw+angle)*2.5,z:origin.z+Math.cos(origin.yaw+angle)*2.5,
    })).find(candidate=>canOccupy(candidate,layout)&&hasLineOfSight(origin,candidate,layout.colliders));
    const from=point||offset(origin,layout.bike,1.9,layout);
    script={origin,from,contact:offset(from,origin,distance(from,origin)-1.2,layout),retreat:offset(origin,from,-1,layout)};
    enemy={...from};scriptedPlayer=origin;path=[];nextPath=0;enter('scare');emit('behind',enemy);
  }
  function scare(previousAge){
    const age=phaseTime(),{origin,from,contact,retreat}=script;
    enemy=slide(from,contact,ease((age-revealAt)/.25),layout);
    const player=slide(origin,retreat,clamp((age-backstepAt)/(faceBikeAt-backstepAt)),layout);
    const towardThreat=turn(origin.yaw,heading(player,enemy),ease(age/revealAt));
    const facingBike=ease((age-faceBikeAt)/(runAt-faceBikeAt));
    scriptedPlayer={...origin,...player,yaw:turn(towardThreat,heading(player,layout.bike),facingBike),
      pitch:mix(mix(origin.pitch,.25,ease(age/revealAt)),0,facingBike)};
    if(previousAge<revealAt&&age>=revealAt)emit('scare',enemy);
    if(age>=runAt)enter('fleeing');
  }
  function startGrab(player){
    const origin=pose(player),from={...enemy};
    const contact=offset(from,origin,distance(from,origin)-.9,layout);
    script={origin,from,contact};enter('grab');emit('grab',enemy);
  }
  function grab(){
    const t=ease(phaseTime()/grabSeconds),{origin,from,contact}=script;
    enemy=slide(from,contact,t,layout);
    scriptedPlayer={...origin,yaw:turn(origin.yaw,heading(origin,contact),t),pitch:mix(origin.pitch,.21,t)};
    if(phaseTime()>=grabSeconds){script.origin=scriptedPlayer;enter('struggle');}
  }
  function struggle({count,held,mode,previousAge,dt}){
    scriptedPlayer=script.origin;
    if(previousAge>=pushSeconds){capture();return;}
    const previousPresses=presses;
    if(mode==='hold'){
      if(!held)releasePush();
      else if(count>0)holdStarted=true;
      if(holdStarted)holdTime=Math.min(pushHoldSeconds,holdTime+Math.min(dt,pushSeconds-previousAge));
      presses=Math.floor(targetPresses*holdTime/pushHoldSeconds);
    }else if(count>0){
      presses=mode==='single'?targetPresses:Math.min(targetPresses,presses+count);
    }
    if(presses>previousPresses){lastPushAt=elapsed;emit('push');}
    if(presses===targetPresses){
      script.from={...enemy};
      script.retreat=offset(enemy,script.origin,-1.95,layout);
      enter('shove');emit('shove');
    }else if(phaseTime()>=pushSeconds)capture();
  }
  function shove(){
    const t=clamp(phaseTime()/shoveSeconds),{origin,from,retreat}=script;
    enemy=slide(from,retreat,ease(t/.72),layout);
    const release=ease((t-.45)/.55);
    scriptedPlayer={...origin,yaw:turn(origin.yaw,heading(origin,layout.bike),release),pitch:mix(origin.pitch,0,release)};
    if(t===1)enter('free');
  }
  function snapshot(){
    const age=phaseTime();
    const cameraDrop=state==='grab'?.24*ease(age/grabSeconds):state==='struggle'?.24:state==='shove'?.24*(1-ease(age/shoveSeconds)):0;
    return {token:{...owner},state,elapsed,phaseTime:age,escapeElapsed,enemy:{...enemy},bike:{...layout.bike},eyeHeight:layout.eyeHeight,
      canMove:['searching','fleeing','free'].includes(state),scareVisible:state!=='scare'||age>=revealAt,
      scriptedPlayer:scriptedPlayer?{...scriptedPlayer}:null,cameraDrop,presses,targetPresses,pushImpulse:clamp(1-(elapsed-lastPushAt)/.24),
      equipment:['flashlight'],captureEnabled:!disposed&&active&&state==='searching',events:clone(events),disposed,
      ...(survivalSeconds?{inRows,remaining:survivalRemaining(),bikeReady:survivalRemaining()<=1e-8}: {})};
  }
  function huntInRows(player,dt,moving,flashlight){
    const gap=distance(enemy,player),clear=hasLineOfSight(enemy,player,layout.colliders);
    const visible=gap<(flashlight?13:7)&&clear;
    if(visible||moving&&gap<4.4){lastKnown={x:player.x,z:player.z};heardUntil=elapsed+5;}
    if(elapsed>=heardUntil)lastKnown=null;
    const target=lastKnown||layout.patrol[patrol%layout.patrol.length];
    if(elapsed>=nextPath){
      path=findWaypointPath(enemy,target,layout,.25);
      nextPath=elapsed+.28;
    }
    const moved=stepPath(enemy,path,dt*(visible?1.22:1.02),layout,.25);
    enemy=moved.position;path=moved.path;
    if(distance(enemy,target)<.3){if(!lastKnown)patrol++;nextPath=0;}
    if(distance(enemy,player)<.66&&hasLineOfSight(enemy,player,layout.colliders))capture();
  }
  function update(dt,{player,active:isActive=true,paused=false,hidden=false,loading=false,interact=false,pushPresses=0,pushHeld=false,pushReady=true,pushMode='repeat',moving=false,flashlight=true}={}){
    events=[];active=!!isActive&&!paused&&!hidden&&!loading&&!disposed;
    if(!active||!Number.isFinite(dt)||dt<0){releasePush();return snapshot();}
    scriptedPlayer=null;
    const edge=!!interact&&!interactHeld;interactHeld=!!interact;
    if(state==='captured'||state==='escaped')return snapshot();
    if(state==='mounted'){
      escapeElapsed=Math.min(WOODLAND_ESCAPE_SECONDS,escapeElapsed+dt);
      if(escapeElapsed>=WOODLAND_ESCAPE_SECONDS){enter('escaped');emit('escaped');}
      return snapshot();
    }
    if(!canOccupy(player,layout))return snapshot();
    if(state==='struggle'&&!pushReady){scriptedPlayer=script.origin;releasePush();return snapshot();}
    const previousAge=phaseTime();
    elapsed+=dt;
    if(survivalSeconds){
      if(state==='scare'){scare(previousAge);return snapshot();}
      if(!inRows&&player.z<=layout.entryZ){inRows=true;emit('entered-rows');}
      if(inRows){
        const before=survivalRemaining();survivedSeconds=Math.min(survivalSeconds,survivedSeconds+dt);
        if(before>1e-8&&survivalRemaining()<=1e-8)emit('bike-ready',layout.bike);
      }
      if(state==='searching'&&distance(player,layout.bike)<=5.1&&hasLineOfSight(player,layout.bike,layout.colliders)){
        startScare(player);return snapshot();
      }
      if(state==='fleeing'&&survivalRemaining()<=1e-8)enter('free');
      if(state==='free'&&edge&&mount(player).accepted)return snapshot();
      if(inRows&&survivedSeconds>=2)huntInRows(player,dt,moving,flashlight);
      return snapshot();
    }
    if(state==='scare')scare(previousAge);
    else if(state==='grab')grab();
    else if(state==='struggle')struggle({count:(Number.isSafeInteger(pushPresses)?Math.max(0,pushPresses):0)+Number(edge),held:pushHeld,mode:pushMode,previousAge,dt});
    else if(state==='shove')shove();
    else if(state==='free'&&edge)mount(player);
    else if(state==='fleeing'){
      const path=findWaypointPath(enemy,player,layout,.25);
      const step=Math.min(dt,.15)*4.9;
      const travel=hasLineOfSight(enemy,player,layout.colliders)?Math.min(step,Math.max(0,distance(enemy,player)-.9)):step;
      enemy=stepPath(enemy,path,travel,layout,.25).position;
      if(phaseTime()>=.8&&(distance(enemy,player)<=1.05||canMountWoodlandBike(player,layout))&&hasLineOfSight(enemy,player,layout.colliders))startGrab(player);
    }else if(state==='searching'&&distance(player,layout.bike)<=5.1&&hasLineOfSight(player,layout.bike,layout.colliders))startScare(player);
    if(state!=='searching')return snapshot();
    if(elapsed<WOODLAND_REVEAL_SECONDS)return snapshot();
    // Bounded simulation advances only active time; no arbitrary survival deadline.
    let remaining=Math.min(dt,1);
    while(remaining>0&&state==='searching'){
      const step=Math.min(.05,remaining);remaining-=step;
      const visible=Math.hypot(player.x-enemy.x,player.z-enemy.z)<=18&&hasLineOfSight(enemy,player,layout.colliders);
      if(visible)lastKnown={x:player.x,z:player.z};
      const target=lastKnown||layout.patrol[patrol%layout.patrol.length];
      const path=findWaypointPath(enemy,target,layout,.25);
      const moved=stepPath(enemy,path,step*(visible?1.35:1.05),layout,.25);enemy=moved.position;
      if(Math.hypot(enemy.x-target.x,enemy.z-target.z)<.3){if(lastKnown)lastKnown=null;else patrol++;}
      if(Math.hypot(player.x-enemy.x,player.z-enemy.z)<.65&&hasLineOfSight(enemy,player,layout.colliders))capture(owner);
    }return snapshot();
  }
  return {update,tick:update,snapshot,capture,mount,releasePush,dispose(){disposed=true;active=false;events=[];script=null;scriptedPlayer=null;},layout};
}
export function sampleWoodlandEscape(seconds,{lookYaw,lookPitch}={}){
  const t=Math.max(0,Math.min(1,seconds/WOODLAND_ESCAPE_SECONDS)),ease=t*t*(3-2*t);
  const position={x:WOODLAND_LAYOUT.bike.x+ease*1.7,y:0,z:WOODLAND_LAYOUT.bike.z-ease*14};
  const travelYaw=Math.atan2(-1.7,14),travelPitch=-.04;
  const yaw=Number.isFinite(lookYaw)?lookYaw:travelYaw;
  const pitch=Number.isFinite(lookPitch)?Math.max(-1.2,Math.min(1.2,lookPitch)):travelPitch;
  return {position,eyeHeight:1.05,yaw,pitch,travelYaw,travelPitch,wheelRotation:-ease*14/.32,progress:t,complete:t===1};
}

export const DARLENE_HOME=Object.freeze({
  floor:.32,brake:4.2,park:5.25,latch:6.55,greet:7.50,enter:3.05,
  table:{x:.04,z:-1.90},motherAtTable:{x:.29,z:-3.82},
  bounds:{x:[-22,27],z:[-6,16]}
});
const easeHome=t=>{const n=Math.max(0,Math.min(1,t));return n*n*(3-2*n);};
const angleBetween=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const approach=[[-15.6,7.83],[-5.3,7.95],[-1.6,6.2],[-1.17,2.04]];
function bikeApproach(time){
  const u=1-Math.pow(1-Math.min(1,time/DARLENE_HOME.brake),1.55),v=1-u;
  function axis(index){
    const [a,b,c,d]=approach.map(p=>p[index]);
    return {p:v*v*v*a+3*v*v*u*b+3*v*u*u*c+u*u*u*d,d:v*v*(b-a)+2*v*u*(c-b)+u*u*(d-c)};
  }
  const x=axis(0),z=axis(1);
  return {x:x.p,z:z.p,yaw:Math.atan2(-x.d,-z.d),distance:Math.hypot(x.p-approach[0][0],z.p-approach[0][1])};
}
function pointAt(position,eyeHeight,lookTarget){
  const dx=lookTarget.x-position.x,dz=lookTarget.z-position.z;
  return {...position,yaw:Math.atan2(-dx,-dz),pitch:Math.atan2(lookTarget.y-position.y-eyeHeight,Math.hypot(dx,dz))};
}
export function sampleDarleneArrival(seconds,walkSeconds=null,{reduced=false}={}){
  const {floor,brake,park,latch,greet,enter,table,motherAtTable}=DARLENE_HOME;
  const t=Math.max(0,Math.min(greet,seconds));
  const dismount=easeHome((t-brake)/(park-brake)),porch=easeHome((t-park)/(latch-park));
  const walk=walkSeconds===null?0:Math.max(0,Math.min(1,walkSeconds/enter));
  const through=easeHome(walk/.52),settle=easeHome((walk-.45)/.55),door=easeHome((t-latch)/(greet-latch));
  const bike=bikeApproach(t);
  bike.lean=dismount*.30;
  const bikeGaze=angleBetween(bike.yaw,Math.atan2(bike.x,bike.z+.2),.19);
  let position={x:mix(bike.x,-.36,dismount),y:floor*porch,z:mix(bike.z,2.24,dismount)};
  position.x=mix(position.x,table.x,porch);
  position.z=mix(position.z,.78,porch);
  position.z=mix(mix(position.z,-.93,through),table.z,settle);
  const eyeHeight=mix(1.36,.95,dismount);
  const mother={
    x:mix(mix(.25,.21,door),1.47,through),
    z:mix(-.64,-2.35,through),
    yaw:angleBetween(0,Math.PI,Math.sin(walk*Math.PI)),
    moving:walk>0&&walk<1
  };
  mother.x=mix(mother.x,motherAtTable.x,settle);
  mother.z=mix(mother.z,motherAtTable.z,settle);
  const aim=pointAt(position,eyeHeight,{x:mix(mother.x,motherAtTable.x,settle),y:floor+1.42,z:mix(mother.z,motherAtTable.z,settle)});
  aim.yaw=angleBetween(bikeGaze,aim.yaw,dismount);
  aim.pitch=mix(-.12,aim.pitch,dismount);
  const glance=easeHome((t-brake)/.44)*(1-easeHome((t-park+.08)/.59));
  aim.yaw+=.53*glance;aim.pitch=mix(aim.pitch,-.41,glance*.80);
  if(!reduced&&t<brake)aim.y+=Math.sin(t*9.5)*.008;
  return {player:aim,eyeHeight,bike,door,mother,walk,
    phase:t<brake?'riding':t<park?'parking':t<latch?'porch':t<greet?'door':walkSeconds===null?'greeting':walk<1?'entering':'table'};
}
