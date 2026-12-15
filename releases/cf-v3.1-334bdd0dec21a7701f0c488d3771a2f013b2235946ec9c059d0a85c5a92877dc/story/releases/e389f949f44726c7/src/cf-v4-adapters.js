import {createDramatization} from './cf-v4-dramatization.js';
import {createFinaleProgression,CREATURE_CLASSROOM_ECHO,SAFE_LOWER_SECONDS,SAFE_CUT_TAIL_SECONDS,SAFE_END_SECONDS} from './cf-v4-finale.js';
import {createV4EncounterAdapter} from './cf-v4-encounter-adapter.js';
import {runCleanups} from '../../../../shared/runtime/resource-scope.js';
import {interviewReturnContext,isInterviewReturnPose} from './cf-story-memory.js';
import {PROLOGUE_WALK_STRIDE,samplePrologueMotion} from './prologue-motion.js';
import {samplePrologueDriving} from './prologue-driving.js';
import {angle,ease,mix,smooth,sampleV31Exit,V31_EXIT_SECONDS,EXIT_SECONDS,PROLOGUE_OPENING} from './prologue-performance.js';
import {createPrologueTimeline} from './prologue-script.js';
import {moveBody} from './maze.js';
import {wetGroundHeight} from './environment-materials.js';
import {BINDINGS,COMPOSITE_CUES,STAGE_ANCHORS,actorBindingsFor,GLENDA_ENTRANCE_SECONDS,sampleGlendaEntrance} from './scene-behaviors.js';
import {CRUISER_STANDOFF_LINES,DASHBOARD_RADIO_OFF,DISPATCH_CALL_LINES,DISPATCH_RADIO_READY,FARM_DOG_SETTLED,FARM_FRONT_DOOR_OPENED,OPENING_SOUND_GAPS} from './cf-v4-scenes.js';
import {V31_VOICES} from './cf-v4-voice-manifest.js';
import {ROADSIDE_DOG,ROADSIDE_DOG_SOUND} from './roadside-dog.js';
const RADIO_RAISE_SECONDS=.48;
const RADIO_STOW_SECONDS=.36;
const DASHBOARD_CLICK_GAP=.14;
const DASHBOARD_PREFETCH_GRACE=4;
const SOUND_CUE_LENGTH=.69;
const recordedSeconds=lines=>lines.reduce((total,id)=>total+V31_VOICES[id].duration,0);
const STANDOFF_END=PROLOGUE_OPENING.musicLead+DASHBOARD_CLICK_GAP+recordedSeconds(CRUISER_STANDOFF_LINES)+2*SOUND_CUE_LENGTH;
const APPROACH_END=STANDOFF_END+recordedSeconds(DISPATCH_CALL_LINES)+RADIO_RAISE_SECONDS+RADIO_STOW_SECONDS+1.2;
const legacyBraking=createPrologueTimeline().chapters.find(chapter=>chapter.id==='emergence');
// Keep the authored brake/parking path and pace the approach for the actual recordings.
export const V31_RIDE_PARK_SECONDS=APPROACH_END+legacyBraking.end-legacyBraking.start;
const RIDE_TIMELINE={chapters:[
  {id:'car',start:0,end:STANDOFF_END},
  {id:'dispatch',start:STANDOFF_END,end:APPROACH_END},
  {id:'emergence',start:APPROACH_END,end:V31_RIDE_PARK_SECONDS}
]};
const RIDE_CHAPTERS=RIDE_TIMELINE.chapters;
const MIKE_TRANSMISSIONS=['CF-S01-D03','CF-S01-D05'];
const STANDOFF_COMPLETE=`line:${CRUISER_STANDOFF_LINES.at(-1)}:complete`;
const DOG_BRACE_SECONDS=.42,DOG_RECOVERY_SECONDS=.48;
const DOG_WALK_SPEED=2.22,DOG_NOTICE_DISTANCE=1.52;
const [dogX,,dogZ]=ROADSIDE_DOG.position;
const FARM_EXIT_SIDE_STEP=.8;
const parkedDriver=sampleV31Exit(V31_EXIT_SECONDS);
const [parkedX,,parkedZ]=parkedDriver.position;
const FARM_EXIT_FLOOR_CHANGE=wetGroundHeight(parkedX+FARM_EXIT_SIDE_STEP,parkedZ)-wetGroundHeight(parkedX,parkedZ);
const FARM_DOG_YAW=Math.atan2(parkedX+FARM_EXIT_SIDE_STEP-dogX,parkedZ-dogZ);
const FARM_WATCH_POSE=Object.freeze({x:2.80,z:1.12,yaw:-2.78,pitch:-.255});
const FARM_WATCH_SECONDS=2.9;
const FARM_FRONT_DOOR_LINE_COMPLETE='line:CF-S03-D06:complete';
// The first point is the driver's last visible pose. The route clears the
// fender, the front bumper, the open passenger door and the tethered space.
const DOG_PATH=[[parkedDriver.driver[0],parkedDriver.driver[2]],[-1.56,-1.08],[-1.56,-2.22],[3.02,-2.22],[3.23,2.85]];
const DOG_LEGS=DOG_PATH.slice(1).map(([x,z],index)=>{
  const [fromX,fromZ]=DOG_PATH[index];
  return {x:fromX,z:fromZ,dx:x-fromX,dz:z-fromZ,length:Math.hypot(x-fromX,z-fromZ),yaw:Math.atan2(x-fromX,z-fromZ)};
});
const DOG_PATH_LENGTH=DOG_LEGS.reduce((total,leg)=>total+leg.length,0);
const DOG_STRIDE=PROLOGUE_WALK_STRIDE.clarence;
const soundGapsByLine=new Map(Object.values(OPENING_SOUND_GAPS).map(({after,cue})=>[`line:${after}:complete`,cue]));

function approachDog(distance){
  let remaining=distance,yaw=parkedDriver.driverYaw;
  for(const leg of DOG_LEGS){
    if(remaining<=leg.length){
      const fraction=remaining/leg.length,x=leg.x+leg.dx*fraction,z=leg.z+leg.dz*fraction;
      let facing=angle(yaw,leg.yaw,smooth(remaining/.42));
      if(leg===DOG_LEGS.at(-1))facing=angle(facing,Math.atan2(dogX-x,dogZ-z),smooth((remaining-leg.length+.45)/.45));
      return {x,z,yaw:facing};
    }
    remaining-=leg.length;yaw=leg.yaw;
  }
  const [x,z]=DOG_PATH.at(-1);
  return {x,z,yaw:Math.atan2(dogX-x,dogZ-z)};
}

function farmDogFrame(dog){
  const {phase,elapsed,distance}=dog,position=approachDog(distance);
  const back=phase==='bark'?.30*smooth(elapsed/.34):['recover','settled'].includes(phase)?.30:0;
  let recoil=0;
  if(phase==='bark')recoil=smooth(elapsed/.18)*(1-.28*smooth((elapsed-.36)/.48));
  if(phase==='recover')recoil=.72-.22*smooth(elapsed/DOG_RECOVERY_SECONDS);
  if(phase==='settled')recoil=.50*(1-smooth(elapsed/.95));
  const x=position.x-Math.sin(position.yaw)*back,z=position.z-Math.cos(position.yaw)*back;
  const approachGait=smooth(distance/.42)*smooth((DOG_PATH_LENGTH-distance)/.42);
  const retreatGait=phase==='bark'&&elapsed<.38?Math.sin(elapsed/.38*Math.PI)*.58:0;
  const gait=phase==='approach'?approachGait:retreatGait;
  const traveled=distance+back;
  return {phase,seconds:elapsed,clarence:{x,y:wetGroundHeight(x,z),z,yaw:position.yaw,distance:traveled,
    phase:traveled/DOG_STRIDE*Math.PI,gait,recoil}};
}
function farmWatchPose(start,time){
  if(time>=FARM_WATCH_SECONDS)return FARM_WATCH_POSE;
  // Clear the passenger door on its road side before stepping toward the dog.
  const clearDoor=ease(time,0,.8),advance=ease(time,.8,2.45),settle=ease(time,2.45,FARM_WATCH_SECONDS);
  const look=ease(time,.2,FARM_WATCH_SECONDS);
  return {
    x:mix(mix(start.x,3.15,clearDoor),FARM_WATCH_POSE.x,settle),
    z:mix(mix(start.z,.95,advance),FARM_WATCH_POSE.z,settle),
    yaw:angle(start.yaw,FARM_WATCH_POSE.yaw,look),
    pitch:mix(start.pitch,FARM_WATCH_POSE.pitch,look)
  };
}
export function sampleV31Arrival(elapsed,{exitSeconds=null,yaw=0,pitch=0,reduced=false,driveRate=1}={}) {
  const time=Math.max(0,elapsed),driveTime=Math.min(V31_RIDE_PARK_SECONDS,time);
  const c=RIDE_CHAPTERS.find(c=>driveTime<c.end)||RIDE_CHAPTERS.at(-1);
  const exiting=exitSeconds!==null,progress=exiting?Math.min(1,Math.max(0,exitSeconds)/EXIT_SECONDS):0;
  const frame={v31Arrival:true,chapter:exiting?'exit':c.id,chapterTime:exiting?Math.min(EXIT_SECONDS,Math.max(0,exitSeconds)):driveTime-c.start,chapterProgress:exiting?progress:(driveTime-c.start)/(c.end-c.start),time,elapsed:time,player:{yaw,pitch},reduced,radioOffAt:0};
  frame.driving=samplePrologueDriving(exiting?{chapter:'exit',time,reduced}:frame,{timeline:RIDE_TIMELINE});
  frame.driving.speed*=driveRate;
  frame.driving.honk=false;
  frame.exitProgress=progress;
  frame.exitPose=exiting?sampleV31Exit(exitSeconds,{sideStep:FARM_EXIT_SIDE_STEP}):null;
  if(frame.exitPose){
    // The walking set expects the original CAR_EXIT eye height above ground.
    frame.exitPose.position[1]+=FARM_EXIT_FLOOR_CHANGE*ease(exitSeconds,EXIT_SECONDS,V31_EXIT_SECONDS);
  }
  return frame;
}
// CF-V3.1 T01-C foundation: one token-owned presentation lease, no route state.
// This is not a playable-route receipt. Dialogue staging, memory/trial payloads,
// movement and legacy renderer readiness remain explicit integration boundaries.
const sid=scene=>scene.source_scene_id||scene.scene_id;
const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
const finitePoint = p => !!p && ['x','y','z'].every(k => Number.isFinite(p[k]));
const planarOffset = (player,point) => {const dx=point.x-player.x,dz=point.z-player.z;return {dx,dz,distance:Math.hypot(dx,dz)};};
const facingDot = (player,offset) => (-Math.sin(player.yaw)*offset.dx-Math.cos(player.yaw)*offset.dz)/offset.distance;
const inspectionActions = {
  ENVELOPE: ['INSPECT_ENVELOPE', 'Inspect envelope'],
  PHOTOS: ['INSPECT_PHOTOS', 'Inspect photographs'],
  PAPERS: ['INSPECT_PAPERS', 'Inspect papers'],
};
const keys = [...new Set(Object.values(BINDINGS).map(b => b[0]))];
// The narrative view owns placement; this stateless shim preserves moveBody's
// subdivision and axis ordering without allocating an empty maze every tick.
const movementRow = new Proxy({}, {get:()=>0});
const movementGrid = new Proxy({}, {get:()=>movementRow});
const movementMaze = {grid:movementGrid};

export function createV4Adapters({view,prologueView,prologueAudio,survivalView,audio,weather,input,getGame,replaceTrialGame,ui,reducedMotion=false,getReducedMotion=()=>reducedMotion,hordeDensity='standard'} = {}) {
  // Reserved dependencies are deliberately not invoked before their frozen seams
  // exist. In particular: never drive legacy story clocks to manufacture readiness.
  void prologueView; void survivalView; void audio; void replaceTrialGame;
  let owner = null, trialAttempt = 0, arrivalHandoff = null, retainedArrival = null, rideContinuation = null;
  const prepareView=presentation=>typeof view.prepare==='function'?view.prepare(presentation):view.render(presentation);
  const preparePrologue=frame=>typeof prologueView.prepare==='function'?prologueView.prepare(frame):prologueView.render(frame);
  const clearInput = () => {
    if (typeof input?.quarantine === 'function') input.quarantine();
    else input?.clear?.();
    input?.clearEdges?.();
  };
  function makeAdapter(key) {
    let lease = null;
    const live = item => item && lease === item && owner === item && !item.exited;
    function stopHandSound(item) {
      if (!item?.handSound) return;
      try { item.handSound.stop(); } catch {}
      item.handSound = null;
    }
    function stopRoomSound(item) {
      for(const source of item.roomSounds||[])try{source?.stop();}catch{}
      item.roomSounds=null;
    }
    function stopContactSound(item) {
      try{item.contactSound?.stop();}catch{}
      item.contactSound=null;
    }
    function stopOpeningSound(item){
      for(const source of item.openingSound?.sources||[])try{source?.stop();}catch{}
      if(item.openingSound)item.openingSound.sources=[];
    }
    function playOpeningSound(item,{cue=null,door=false,park=false}={}){
      stopOpeningSound(item);
      const player=getGame?.()?.player;
      const target=door?view.frame()?.interactionTargets?.find(target=>target.id==='BACK_DOOR'):null;
      const pan=target&&player?(audio?.pan?.(target.position,player)||0):.22;
      const volume=door?1.15:.88,filter=door?.72:1;
      const play=options=>audio?.sound?.({...options,pan,bus:audio.master});
      const tap=(delay,gain)=>[
        play({noise:true,delay,duration:.060,filter:2100*filter,gain:gain*volume}),
        play({freq:242,end:155,delay,duration:.085,filter:650,gain:gain*volume*.53})
      ];
      const sources=[...tap(0,.106),...tap(.135,.088)];
      if(!park)sources.push(play({noise:true,delay:.365,duration:.23,filter:1120*filter,gain:.086*volume}));
      const duration=park?.29:SOUND_CUE_LENGTH;
      item.openingSound={cue,until:item.time+duration,sources};
      item.soundCaption={text:park?'[Two taps.]':door?'[Two taps. A scrape.]':'[Two taps. A rattle.]',until:item.time+duration};
    }
    function tickFarmDog(item,dt,player){
      const dog=item.farmDog;
      if(!dog||item.doorEntered||dog.phase==='settled'&&dog.elapsed>=1)return;
      dog.elapsed+=dt;
      if(dog.phase==='approach'){
        prologueAudio?.prepareBark?.();
        dog.distance=Math.min(DOG_PATH_LENGTH,Math.max(0,dog.elapsed-.24)*DOG_WALK_SPEED);
        const position=approachDog(dog.distance);
        if(Math.hypot(dogX-position.x,dogZ-position.z)<=DOG_NOTICE_DISTANCE){
          dog.phase='brace';dog.elapsed=0;
        }
      }else if(dog.phase==='brace'&&dog.elapsed>=DOG_BRACE_SECONDS){
        dog.phase='bark';dog.elapsed=0;dog.watchdog=0;
        dog.audio=prologueAudio?.playFarmBark?.(player)||null;
      }else if(dog.phase==='bark'){
        dog.watchdog+=dt;
        const sample=dog.audio?.sample(player);
        if(sample)dog.elapsed=Math.max(0,sample.seconds);
        else if(dog.audio){dog.audio.stop();dog.audio=null;}
        if(sample?.ended||dog.elapsed>=ROADSIDE_DOG_SOUND.durationSeconds||dog.watchdog>=ROADSIDE_DOG_SOUND.durationSeconds+.5){
          dog.audio?.stop();dog.audio=null;dog.phase='recover';dog.elapsed=0;
        }
      }else if(dog.phase==='recover'&&dog.elapsed>=DOG_RECOVERY_SECONDS){
        dog.phase='settled';dog.elapsed=0;semantic(item,FARM_DOG_SETTLED);
      }
      dog.frame=farmDogFrame(dog);
      const step=Math.floor(dog.frame.clarence.distance/DOG_STRIDE);
      if(step>dog.step){
        dog.step=step;
        const clarence=dog.frame.clarence;
        const gain=.23/(1+Math.hypot(player.x-clarence.x,player.z-clarence.z)*.35);
        audio?.footstep?.({actor:'clarence',surface:'soft',owner:'farm-dog',bus:audio.master,gain,pan:audio.pan?.(clarence,player)||0});
      }
    }
    function roomSound(item) {
      const set=item.descriptor?.setId;
      const horde=key==='revelation';
      if(!horde&&!['HISTORICAL_CAFE','HISTORICAL_LUNCH','HISTORICAL_STORE'].includes(set))return;
      if(audio?.muted||audio?.ctx?.state!=='running'){stopRoomSound(item);return;}
      if(horde&&item.reveal?.stillAt!=null)return;
      if(horde&&item.reveal?.lowerAt!=null&&item.time-item.reveal.lowerAt>=SAFE_LOWER_SECONDS-.3){stopRoomSound(item);return;}
      if(item.time<(item.nextRoomSound||0))return;
      stopRoomSound(item);item.nextRoomSound=item.time+2.5;
      if(horde){
        const gathered=item.reveal?.tugAt!=null;
        item.roomSounds=[
          audio.sound?.({noise:true,duration:2.5,gain:.033,filter:255,bus:audio.master}),
          ...(gathered?[
            audio.sound?.({noise:true,duration:2.5,gain:.018,filter:420,pan:-.62,bus:audio.master}),
            audio.sound?.({noise:true,duration:2.5,gain:.014,filter:315,pan:.65,bus:audio.master})
          ]:[])
        ];
        return;
      }
      if(set==='HISTORICAL_STORE'&&sid(item.scene)==='CF-S27'&&item.actionPending){
        item.roomSounds=[audio.sound?.({noise:true,duration:2.45,gain:.043,filter:1550,pan:audio.pan?.({x:.4,z:0},item.player||getGame().player)||0,bus:audio.master})];return;
      }
      // Quiet original room texture and incidental dishes or counter sounds.
      // No contemporary broadcasts, recorded crowd speech or storm audio.
      item.roomSounds=[
        audio.sound?.({noise:true,duration:2.45,gain:.026,filter:set==='HISTORICAL_STORE'?390:325,bus:audio.master}),
        audio.sound?.({freq:set==='HISTORICAL_STORE'?306:840,end:set==='HISTORICAL_STORE'?120:560,duration:.10,gain:.014,pan:-.45,filter:900,bus:audio.master})
      ];
    }
    function exit({recoverable=false,discardRetained=false}={}) {
      const item = lease;
      if (!item || item.exited) {
        if(discardRetained&&retainedArrival){prologueView?.release?.();retainedArrival=null;}
        if(discardRetained&&rideContinuation){prologueView?.release?.();rideContinuation=null;}
        return;
      }
      item.exited = true;item.finaleProgress?.dispose();stopHandSound(item);stopRoomSound(item);stopContactSound(item);stopOpeningSound(item);
      item.farmDog?.audio?.stop();if(item.farmDog)audio?.footsteps?.stop('farm-dog');
      if(item.glendaEntrance)audio?.footsteps?.stop('family-interview');
      lease = null;
      const ownsInput = owner === item;
      if (ownsInput) owner = null;
      // releaseSet is token-scoped; never dispose the shared renderer or assets.
      try { if (item.setRequested) view.releaseSet(item.token);
        if(item.retainedExterior){
          if(recoverable&&!discardRetained&&prologueView.parkArrival?.(item.token))retainedArrival={runId:item.token.runId,retained:true};
          else {prologueView.releaseArrival?.(item.token);retainedArrival=null;}
        }
        else if(!discardRetained&&key==='call'&&(item.completing||item.completionAccepted)){
          rideContinuation={runId:item.token.runId,elapsed:item.rideElapsed,driveRate:item.rideRate,player:copy(item.legacyFrame.player)};
        }
        else if(!discardRetained&&key==='cruiser'&&item.carExited&&prologueView?.retainArrival&&prologueView?.adoptArrival){
          rideContinuation=null;
          retainedArrival=prologueView.retainArrival({runId:item.token.runId});
        }
        else if(item.legacyFrame){prologueView?.release?.();if(key==='call'||key==='cruiser'&&!recoverable)rideContinuation=null;} }
      finally { if (ownsInput) clearInput(); }
    }
    async function applySet(item,binding) {
      const scene = item.scene;
      if (binding[1]) {
          if (!view || ['enterSet','releaseSet','setCue'].some(name => typeof view[name] !== 'function')) throw new Error(`${scene.scene_id}: V3.1 view contract unavailable`);
          item.setRequested = true;
          const handoff=sid(scene)==='CF-S03'&&binding[1]==='FARM_FRONT'&&arrivalHandoff?.runId===item.token.runId?arrivalHandoff:null;
          const anchorId=handoff&&binding[1]==='FARM_FRONT'?'CAR_EXIT':binding[2];
          const retained=!!handoff&&!!retainedArrival&&retainedArrival.runId===item.token.runId;
          if(retained&&!item.retainedExterior){prologueView.adoptArrival(item.token);item.retainedExterior=true;}
          const actors=actorBindingsFor(sid(scene),binding,scene.scene_id);
          const revealDensity=scene.scene_id==='CF-S21'?(item.checkpoint.entryFixture?.hordeDensity||hordeDensity):undefined;
          const descriptor = await view.enterSet({setId:binding[1],anchorId,period:scene.perspective?.period,actors,collisionOnly:retained,token:item.token,sourceSceneId:sid(scene),hordeDensity:revealDensity});
          if (!live(item)) return;
          if (descriptor?.token && (descriptor.token.runId !== item.token.runId || descriptor.token.sceneId !== item.token.sceneId || descriptor.token.entryId !== item.token.entryId)) throw new Error(`${scene.scene_id}: stale view descriptor`);
          if (descriptor?.ready !== true || descriptor.setId !== binding[1] || !finitePoint(descriptor.anchor?.position) || !Number.isFinite(descriptor.anchor?.eyeHeight) || !Array.isArray(descriptor.colliders)) throw new Error(`${scene.scene_id}: safe geometry/camera not ready`);
          if (descriptor.cameraApplied !== true && descriptor.readiness?.cameraApplied !== true) throw new Error(`${scene.scene_id}: view did not apply existing camera`);
          if (typeof ui?.isReady !== 'function' || ui.isReady() !== true || typeof ui.showIdentity !== 'function') throw new Error(`${scene.scene_id}: required narrative UI unavailable`);
          const player = ['schoolMemory','childMemory'].includes(key) ? (item.memoryPlayer ||= {x:0,z:0,yaw:0,pitch:0}) : getGame?.()?.player, anchor = descriptor.anchor;
          if (!player || !['x','z','yaw','pitch'].every(field => Number.isFinite(player[field])) || !finitePoint(anchor.lookTarget)) throw new Error(`${scene.scene_id}: existing body/anchor unavailable`);
          const dx = anchor.lookTarget.x-anchor.position.x, dz = anchor.lookTarget.z-anchor.position.z;
          const yaw = handoff?.player.yaw??Math.atan2(-dx,-dz), pitch = handoff?.player.pitch??Math.atan2(anchor.lookTarget.y-anchor.position.y-anchor.eyeHeight,Math.hypot(dx,dz));
          const x=handoff?.player.x??anchor.position.x,z=handoff?.player.z??anchor.position.z;
          player.x=x; player.z=z; player.yaw=yaw; player.pitch=pitch;
          item.floorY=handoff?.player.y??anchor.position.y;
          if(handoff){item.arrivalHandoff=copy(handoff);item.floorY=handoff.player.y;prepareView({token:item.token,player:copy(handoff.player),eyeHeight:handoff.eyeHeight});}
          // Legacy body has no y field: floor height remains the view anchor.
          ui.showIdentity({scene,token:item.token});
          if (!live(item)) return;
          if (ui.isReady() !== true || player.x !== x || player.z !== z || player.yaw !== yaw || player.pitch !== pitch) throw new Error(`${scene.scene_id}: presentation application failed`);
          item.presentationReady={token:item.token,environmentId:binding[1],anchorId,geometryReady:true,uiReady:true,bodyApplied:true,cameraApplied:true};
          item.descriptor = copy({setId:descriptor.setId,anchor:descriptor.anchor,colliders:descriptor.colliders,bounds:descriptor.bounds,missingAssets:descriptor.missingAssets || [],composition:descriptor.composition || null});
          item.continuousHomecoming=descriptor.continuousHomecoming===true;
          item.inspectionPresented=undefined;
          if(item.retainedExterior&&binding[1]!=='FARM_FRONT'){prologueView.releaseArrival(item.token);retainedArrival=null;item.retainedExterior=false;}
        }
    }
    async function enter({scene,token,checkpoint,emit,playtestReentry=false} = {}) {
      const binding = scene?.binding||BINDINGS[scene?.scene_id];
      if (!binding || binding[0] !== key || scene.adapter_key !== key) throw new Error(`Adapter/scene mismatch: ${key}`);
      if (!token || token.sceneId !== scene.scene_id || !Number.isInteger(token.entryId) || token.entryId < 1 || !Number.isInteger(token.runId) || token.runId < 1) throw new Error('Invalid adapter entry token');
      if (typeof emit !== 'function' || !checkpoint || scene.entry?.checkpoint !== `CP-${scene.scene_id.slice(-2)}`) throw new Error('Invalid adapter entry contract');
      if (owner && owner !== lease) throw new Error('Previous adapter lease must exit before entry');
      exit();
      if(playtestReentry){arrivalHandoff=null;rideContinuation=null;}
      if(retainedArrival&&(scene.scene_id!=='CF-S03'||retainedArrival.runId!==token.runId)){prologueView.release?.();retainedArrival=null;}
      if(rideContinuation&&(scene.scene_id!=='CF-S02'||rideContinuation.runId!==token.runId)){
        rideContinuation=null;
        if(!retainedArrival)prologueView.release?.();
      }
      // Missing transfer channels must fail visibly, not silently lose adult state.



      const item = {token:Object.freeze({...token}),scene,emit,exited:false,ready:false,setRequested:false,entryEmitted:false,time:0,descriptor:null,received:new Set(),actorPhases:new Set(),lastCue:null,checkpoint:copy(checkpoint),finalAcknowledged:!scene.line_ids.length,drama:createDramatization(scene.scene_id),completionAccepted:false,queuedCues:[],pendingSemantic:new Set()};
      lease = owner = item;if(scene.finale)item.finaleProgress=createFinaleProgression({sceneId:scene.scene_id,token});
      try {
        if (!!scene.memory_return) {
          const c=item.checkpoint.return_context,source=scene.memory_return.source_scene_id;
          if (!(c?.schema_version===1 && c.run_id===token.runId && c.source_scene_id===source && c.target_scene_id===scene.scene_id && c.consumed===false && isInterviewReturnPose(c) && typeof c.camera_preset==='string' && typeof c.control_mode==='string' && typeof c.modern_state?.objective==='string' && typeof c.modern_state.weapon_visible==='boolean' && typeof c.modern_state.health_visible==='boolean')) throw new Error(`${scene.scene_id}: invalid saved memory context`);
        }
        clearInput();
        if (['call','cruiser','projector','sky'].includes(key)) {
          if(!prologueView?.render || !prologueView?.diagnostics || !ui?.isReady?.())throw new Error('Legacy presentation dependency unavailable');
          const ride=['call','cruiser'].includes(key),continued=key==='cruiser'?rideContinuation:null;
          item.legacyFrame=ride?sampleV31Arrival(continued?.elapsed||0,{yaw:continued?.player.yaw||0,pitch:continued?.player.pitch||0,reduced:!!getReducedMotion(),driveRate:continued?.driveRate??1}):{chapter:key==='sky'?'rupture':'redroom',chapterTime:key==='projector'?2:0,chapterProgress:key==='projector'?2/12.4:0,time:0,player:{yaw:0,pitch:0},reduced:true};
          if(ride){
            arrivalHandoff=null;
            item.rideElapsed=continued?.elapsed||0;
            item.rideRate=continued?.driveRate??1;
            item.rideExitSeconds=null;
            item.continuedRide=!!continued;
            item.legacyFrame.stagedFarmDog=true;
            if(key==='call'){
              item.legacyFrame.v31WakeSeconds=0;
              item.dashboardTime=0;
              item.legacyFrame.dashboardRadioTime=0;
              prologueAudio?.prepareDashboardRadio?.();
            }
          }
          if(key==='sky'){item.legacyFrame.v31Sky=true;item.legacyFrame.motion=samplePrologueMotion({chapter:'rupture',chapterProgress:0,time:0},{worldAvailable:true});}
          preparePrologue(item.legacyFrame);
          const d=prologueView.diagnostics(),p=d.camera;
          if(!d.live || !p || !['x','y','z','yaw','pitch'].every(k=>Number.isFinite(p[k])) || (key==='projector'&&d.environment!=='red room'))throw new Error('Legacy camera/environment not applied');
          const body=getGame?.()?.player;if(!body)throw new Error('Legacy body unavailable');
          Object.assign(body,{x:p.x,z:p.z,yaw:p.yaw,pitch:p.pitch});if(ride)item.rideCamera=copy(p);ui.showIdentity({scene,token:item.token});
          if(!ui.isReady())throw new Error('Legacy UI unavailable');
          item.presentationReady={token:item.token,environmentId:ride?'CRUISER':key==='sky'?'SKY_FIELD_EDGE':'PROJECTOR',anchorId:ride?'EXISTING_PASSENGER_SEAT':key==='sky'?'FIELD_EDGE':'EXISTING_PROJECTOR_ROOM',geometryReady:true,uiReady:true,bodyApplied:true,cameraApplied:true};
        } else if (key==='trial') {
          if(typeof replaceTrialGame!=='function')throw new Error('Trial replacement bridge unavailable');
          const started=await replaceTrialGame({checkpoint:copy(checkpoint),trialAttempt:++trialAttempt,token:item.token,scene,isCurrent:()=>live(item)});
          if(!live(item))return;
          const game=getGame?.();
          if(!started?.trialStartRecipe || started.trialGameRunId!==game?.runId || started.trialAttempt!==trialAttempt || game.survivalEnding?.remaining!==180)throw new Error('Invalid fresh trial bridge result');
          if(!started.presentationReady?.cameraApplied || !started.presentationReady?.bodyApplied || !started.presentationReady?.uiReady)throw new Error('Applied trial presentation readiness missing');
          item.trialStart={trialStartRecipe:copy(started.trialStartRecipe),trialGameRunId:started.trialGameRunId,trialAttempt};
          item.presentationReady=copy(started.presentationReady); item.trialReceipts=new Set();
        } else await applySet(item,binding);
        if(live(item)&&scene.scene_id==='CF-S03'){
          const {x,z,yaw,pitch}=getGame().player;
          item.farmWatch={x,z,yaw,pitch};
          const dog=item.farmDog={phase:'approach',elapsed:0,distance:0,step:0,audio:null};
          dog.frame=farmDogFrame(dog);
          prologueAudio?.prepareBark?.();
        }
        if(key==='childMemory')item.memoryStart={x:item.memoryPlayer.x,z:item.memoryPlayer.z};
        if (!!scene.memory_return) {
          if(!live(item))return;
          const c=item.checkpoint.return_context,p=c.player,body=getGame?.()?.player;
          const replace=scene.memory_return.policy==='replace';
          if(!replace){
            prepareView({token:item.token,player:copy(p),eyeHeight:item.descriptor.anchor.eyeHeight});
            if(!live(item))return;
            const applied=view.frame()?.cameraPose;
            if(!applied || !['x','y','z','yaw','pitch'].every(k=>Math.abs(applied[k]-p[k])<1e-9))throw new Error(`${scene.scene_id}: saved camera pose not applied`);
            for(const field of ['x','z','yaw','pitch'])body[field]=p[field];
            item.floorY=p.y;
          }
          item.memoryRestore={mode:replace?'replacement':'saved',token:item.token,targetSceneId:scene.scene_id,environmentId:item.presentationReady.environmentId,anchorId:item.presentationReady.anchorId,bodyApplied:true,cameraApplied:true,sourceRunId:c.run_id,sourceSceneId:c.source_scene_id};
        }
        if (live(item)) {
          if(['CF-S04','CF-S07','CF-S08','CF-S09'].includes(scene.scene_id)){
            const {x,z,yaw,pitch}=getGame().player;
            item.interviewLock={x,z,yaw,pitch};
          }
          if(scene.scene_id==='CF-S04')item.glendaEntrance={startedAt:null,frame:null,step:0};
          if(key==='revelation')item.reveal={classroomEcho:true};
          if (scene.scene_id==='CF-S25'||scene.scene_id==='CF-S27') {
            item.actionPending=true;
            item.actionPrompt=scene.scene_id==='CF-S25'?'Walk to Diego’s table.':'Walk down the aisle to hear the forecast.';
          }
          if(scene.scene_id==='CF-S31'){item.bedtimePhase='parents';item.actionPending=true;item.actionPrompt='Walk down the passage to your parents.';}
          item.ready = true;
          return item.presentationReady ? {presentationReady:copy(item.presentationReady),continuousView:item.continuedRide===true||item.retainedExterior===true||item.continuousHomecoming||['CF-S28','CF-S29'].includes(scene.scene_id),...(item.trialStart?{trialStart:copy(item.trialStart)}:{}),...(item.memoryRestore?{memoryRestore:copy(item.memoryRestore)}:{})} : undefined;
        }
      } catch (error) {
        if (!live(item)) return; // Late failures cannot poison the next entry.
        const failures=runCleanups([()=>exit({recoverable:true})]);
        if(failures.length)throw new AggregateError([error,...failures],`${error.message} (Scene cleanup also failed.)`);
        throw error;
      }
    }
    function semantic(item,cue) {
      item.received.add(cue);
      const result=item.emit({type:'cue',...item.token,cueId:cue});
      if(live(item)&&!result?.accepted&&result?.reason!=='duplicate-cue')item.pendingSemantic.add(cue);
    }
    function arrivalWalkFrame(item) {
      return {v31ExteriorWalk:true,token:item.token,player:{...getGame().player,y:item.floorY},
        eyeHeight:item.arrivalHandoff.eyeHeight,time:item.time,elapsed:item.arrivalHandoff.worldSeconds+item.time,
        reduced:!!getReducedMotion(),stagedFarmDog:true,doorInvitation:item.doorInvitedAt==null?null:item.time-item.doorInvitedAt,farmDog:!item.skipRequested?item.farmDog?.frame:null};
    }
    function callRadioFrame(item) {
      if(item.skipRequested)return null;
      const raise=item.radioLowerAt!=null
        ? 1-Math.min(1,(item.time-item.radioLowerAt)/RADIO_STOW_SECONDS)
        : item.radioLiftAt==null?0:Math.min(1,(item.time-item.radioLiftAt)/RADIO_RAISE_SECONDS);
      return {raise,transmitting:item.radioTransmit||null,
        phase:item.radioLowerAt!=null?(raise===0?'stowed':'lowering'):raise===1?'raised':item.radioLiftAt!=null?'lifting':'rest'};
    }
    function stageCallRadio(item,id) {
      if(id===STANDOFF_COMPLETE&&item.radioLiftAt==null){
        item.radioLiftAt=item.time;
        item.soundCaption={text:'[Radio chirp]',until:item.time+RADIO_RAISE_SECONDS};
      }
      for(const lineId of MIKE_TRANSMISSIONS){
        if(id===`line:${lineId}:start`)item.radioTransmit=lineId;
        if(id===`line:${lineId}:complete`)item.radioTransmit=null;
      }
      if(id==='line:CF-S01-D05:complete'&&item.radioLiftAt!=null)item.radioLowerAt??=item.time;
      item.legacyFrame.callRadio=callRadioFrame(item);
    }
    function updateDashboard(item,dt,controls){
      if(item.skipRequested)return;
      // Let the file decode before the lead begins, with a bounded silent path.
      if(item.dashboardTime===0&&item.time<DASHBOARD_PREFETCH_GRACE&&audio?.ctx?.state==='running'&&!audio.muted&&audio.volume!==0&&
        prologueAudio?.prepareDashboardRadio?.()==='loading')return;
      item.dashboardTime=Math.min(PROLOGUE_OPENING.musicLead+1.45,item.dashboardTime+dt);
      if(item.dashboardTime+1e-8>=PROLOGUE_OPENING.musicLead+DASHBOARD_CLICK_GAP&&controls.dashboardOffPresented===true&&!item.received.has(DASHBOARD_RADIO_OFF)){
        semantic(item,DASHBOARD_RADIO_OFF);
      }
    }
    function updateRide(item,dt,controls={}) {
      // Approach the shoulder gradually in manual caption mode. The car only
      // enters the braking path after the call hands off to the arrival.
      if(key==='call'){
        const distance=Math.max(0,APPROACH_END-item.rideElapsed);
        item.rideRate=Math.min(1,distance/3);
        item.rideElapsed+=Math.min(dt*item.rideRate,Math.max(0,distance-.001));
      }else{
        item.rideRate=Math.min(1,item.rideRate+dt*2);
        item.rideElapsed+=dt*item.rideRate;
      }
      const parked=item.rideElapsed>=V31_RIDE_PARK_SECONDS;
      if(parked&&!item.rideParked){item.rideParked=true;if(key==='cruiser')semantic(item,'PARKED');}
      const prior=item.legacyFrame.player;
      let yaw=Number.isFinite(controls.yaw)?controls.yaw:prior.yaw;
      const pitch=Number.isFinite(controls.pitch)?Math.max(-1.25,Math.min(1.25,controls.pitch)):prior.pitch;
      if(key==='cruiser'&&parked&&item.finalAcknowledged&&controls.interact&&item.rideExitSeconds===null&&!item.openingSound){
        item.rideExitSeconds=0;
        item.exitTurn=angle(yaw,FARM_DOG_YAW,1)-yaw;
      }
      if(item.rideExitSeconds!==null){
        const previous=item.rideExitSeconds;
        item.rideExitSeconds=Math.min(V31_EXIT_SECONDS,previous+dt);
        // A deliberate look releases the guided turn for the rest of this exit.
        if(controls.lookDelta>4)item.exitTurn=0;
        const turn=seconds=>ease(seconds,.38,V31_EXIT_SECONDS);
        yaw+=(item.exitTurn||0)*(turn(item.rideExitSeconds)-turn(previous));
      }
      item.legacyFrame=sampleV31Arrival(item.rideElapsed,{exitSeconds:item.rideExitSeconds,yaw,pitch,reduced:!!getReducedMotion(),driveRate:item.rideRate});
      item.legacyFrame.stagedFarmDog=true;
      if(key==='cruiser'&&item.legacyFrame.driving.parked&&item.finalAcknowledged&&!item.parkSoundPlayed&&!item.skipRequested){
        item.parkSoundPlayed=true;
        playOpeningSound(item,{park:true});
      }
      if(key==='call'){
        item.legacyFrame.v31WakeSeconds=item.time;
        updateDashboard(item,dt,controls);
        if(!item.skipRequested)item.legacyFrame.dashboardRadioTime=item.dashboardTime;
        item.legacyFrame.callRadio=callRadioFrame(item);
        if(item.legacyFrame.callRadio?.phase==='raised'&&controls.callRadioPresented===true&&!item.received.has(DISPATCH_RADIO_READY)){
          semantic(item,DISPATCH_RADIO_READY);
        }
      }
      preparePrologue(item.legacyFrame);
      const camera=prologueView.diagnostics().camera;
      if(!camera||!['x','y','z','yaw','pitch'].every(k=>Number.isFinite(camera[k])))throw Error('Cruiser camera unavailable');
      item.rideCamera=copy(camera);Object.assign(getGame().player,{x:camera.x,z:camera.z,yaw:camera.yaw,pitch:camera.pitch});
      if(key==='cruiser'&&item.rideExitSeconds===V31_EXIT_SECONDS&&!item.carExited){
        item.carExited=true;const y=wetGroundHeight(camera.x,camera.z);
        arrivalHandoff={runId:item.token.runId,sourceSceneId:'CF-S02',coordinateFrame:'V31_ROADSIDE_LOCAL',player:{x:camera.x,y,z:camera.z,yaw:camera.yaw,pitch:camera.pitch},camera:copy(camera),eyeHeight:camera.y-y,worldSeconds:item.rideElapsed,parked:true,exitComplete:true,reduced:!!getReducedMotion(),skipped:!!item.skipRequested};
        item.arrivalHandoff=copy(arrivalHandoff);semantic(item,'EXIT_CAR');
      }
    }
    function tick(dt,controls={}) {
      const item = lease;
      if (!live(item) || !item.ready || !Number.isFinite(dt) || dt < 0) return;
      if(item.finaleProgress&&(controls.hidden===true||controls.loading===true||controls.focused===false)){
        stopRoomSound(item);stopContactSound(item);return;
      }
      for(const cue of [...item.pendingSemantic]){const result=item.emit({type:'cue',...item.token,cueId:cue});if(!live(item))return;if(result?.accepted||result?.reason==='duplicate-cue')item.pendingSemantic.delete(cue);}
      if(controls.paused===true||controls.hidden===true||controls.loading===true||controls.focused===false)return;
      item.time += dt;
      for(const action of item.drama.tick(dt)){
        if(action==='WEDDING_MEMORY_ENTER'){
          item.memoryChanging=true;item.ready=false;
          applySet(item,['historical','HISTORICAL_TABLE','HISTORICAL_TABLE']).then(()=>{
            if(!live(item))return;item.memoryChanging=false;item.ready=true;
            item.actionPrompt='Inspect the envelope and the farm photographs.';
            item.actionPending=true;
            semantic(item,'WEDDING_MEMORY_READY');
          }).catch(error=>{if(live(item))item.emit({type:'asset-failure',message:String(error.message||error)});});
        }else semantic(item,action);
      }
      if(item.glendaEntrance?.startedAt!=null&&item.glendaEntrance.frame?.phase!=='settled'){
        const entrance=item.glendaEntrance,previous=entrance.frame;
        entrance.frame=sampleGlendaEntrance(item.time-entrance.startedAt);
        const player=getGame().player,pose=entrance.frame;
        const step=Math.floor(pose.distance/.42);
        if(step>entrance.step){
          entrance.step=step;
          audio?.footstep?.({actor:'glenda',surface:'hard',owner:'family-interview',bus:audio.master,gain:.16,pan:audio.pan?.(pose,player)||0});
        }
        if(previous?.seconds<2.9&&pose.seconds>=2.9){
          item.roomSounds??=[];
          item.roomSounds.push(audio?.sound?.({noise:true,duration:.12,filter:430,gain:.035,pan:.2,bus:audio.master}));
        }
        if(pose.seconds>=GLENDA_ENTRANCE_SECONDS)semantic(item,'GLENDA_IN_POSITION');
        if(!live(item))return;
      }
      if(item.openingSound&&item.time>=item.openingSound.until){
        const {cue}=item.openingSound;
        item.openingSound=null;
        if(cue){semantic(item,cue);if(!live(item))return;}
      }
      if(key==='call'||key==='cruiser')updateRide(item,dt,controls);
      if(item.legacyFrame && (key==='projector'||key==='sky'&&!item.skyStarted)) {
        if(Number.isFinite(controls.yaw))item.legacyFrame.player.yaw=controls.yaw;
        if(Number.isFinite(controls.pitch))item.legacyFrame.player.pitch=Math.max(-1.25,Math.min(1.25,controls.pitch));
      }

      if(item.descriptor) {
        const body=item.memoryPlayer||getGame?.()?.player, prior=body&&{x:body.x,z:body.z,yaw:body.yaw,pitch:body.pitch};
        if(body) {
          const candidate={...prior,radius:.25};
          if(item.farmWatch)Object.assign(candidate,farmWatchPose(item.farmWatch,item.time));
          else if(item.interviewLock)Object.assign(candidate,item.interviewLock);
          else if(item.closetCheckPose){
            const {x,z,yaw,pitch}=item.closetCheckPose;
            const dx=2-x,dz=-3-z,u=getReducedMotion?.()?1:ease(item.time-item.closetCheckAt,0,.55);
            candidate.yaw=angle(yaw,Math.atan2(-dx,-dz),u);
            candidate.pitch=mix(pitch,Math.atan2(1.05-item.descriptor.anchor.eyeHeight,Math.hypot(dx,dz)),u);
          }
          else {
            if(Number.isFinite(controls.yaw))candidate.yaw=controls.yaw;
            if(Number.isFinite(controls.pitch))candidate.pitch=Math.max(-1.25,Math.min(1.25,controls.pitch));
            if((['search','hand','historical','childMemory'].includes(key)||sid(item.scene)==='CF-S03')&&/WALK/.test(item.scene.controls)) {
              const f=Number.isFinite(controls.forward)?Math.max(-1,Math.min(1,controls.forward)):0,r=Number.isFinite(controls.strafe)?Math.max(-1,Math.min(1,controls.strafe)):0,step=Math.min(dt,.05)*1.5/Math.max(1,Math.hypot(f,r));
              // Existing movement subdivision; exact environment collision/bounds
              // remain validated by the owning view before committing this body.
              moveBody(movementMaze,candidate,(-Math.sin(candidate.yaw)*f+Math.cos(candidate.yaw)*r)*step,(-Math.cos(candidate.yaw)*f-Math.sin(candidate.yaw)*r)*step);
            }
          }
          const outside=['FARM_FRONT','FARM_YARD','SEARCH_TRAIL'].includes(item.descriptor.setId);
          const placement=point=>({token:item.token,player:{x:point.x,y:outside?wetGroundHeight(point.x,point.z):0,z:point.z,yaw:point.yaw,pitch:point.pitch},eyeHeight:item.descriptor.anchor.eyeHeight});
          if(typeof view.canPlaceBody==='function'&&!view.canPlaceBody(placement(candidate))){
            // Preserve look while resolving each blocked translation component.
            // The view owns the same terrain, body radius, solids and bounds.
            const desiredX=candidate.x,desiredZ=candidate.z;
            candidate.x=prior.x;candidate.z=prior.z;
            if(view.canPlaceBody(placement({...candidate,x:desiredX})))candidate.x=desiredX;
            if(view.canPlaceBody(placement({...candidate,z:desiredZ})))candidate.z=desiredZ;
          }
          const pose=placement(candidate);
          try {
            prepareView(pose);
            Object.assign(body,{x:candidate.x,z:candidate.z,yaw:candidate.yaw,pitch:candidate.pitch});item.floorY=pose.player.y;
            if(['CF-S11','CF-S12'].includes(sid(item.scene)))item.walked=(item.walked||0)+Math.hypot(candidate.x-prior.x,candidate.z-prior.z);
            if(sid(item.scene)==='CF-S03'&&!item.farmWatch){
              const distance=Math.hypot(candidate.x-prior.x,candidate.z-prior.z);
              if(item.doorEntered)item.insideWalk=(item.insideWalk||0)+distance;
              else item.outsideWalk=(item.outsideWalk||0)+distance;
            }
          }
          catch(error){if(!/unsafe|outside safe body|bounds|collid|floor/i.test(String(error.message)))throw error;}
        }
      }

      if(sid(item.scene)==='CF-S03') {
        const p=getGame?.()?.player;
        if(p&&!item.skipRequested)tickFarmDog(item,dt,p);
        if(controls.interact && interaction(item)?.action==='open-front-door' && !item.doorOpening) {
          item.doorOpening=true;item.ready=false;clearInput();
          applySet(item,['farm','FARM_INTERIOR','INTERVIEW_ENTRY']).then(()=>{
            if(!live(item))return;
            item.doorEntered=true;item.insideWalk=0;item.ready=true;
            item.actionPrompt='Walk through the foyer to the interview position.';
            view.setCue({cueId:'AFTER_D06',lineId:'CF-S03-D06',token:item.token});
            semantic(item,'AFTER_D06');
            semantic(item,FARM_FRONT_DOOR_OPENED);
          }).catch(error=>{if(live(item))item.emit({type:'asset-failure',message:String(error.message||error)});});
        }
        if(item.doorEntered&&!item.interviewArrived&&p&&(item.insideWalk||0)>=.7&&p.x>=8.72&&Math.abs(p.z-7)<=.92){
          item.interviewArrived=true;item.actionPending=false;item.actionPrompt=null;
          const anchor=view.setAnchor('INTERVIEW'),dx=anchor.lookTarget.x-anchor.position.x,dz=anchor.lookTarget.z-anchor.position.z;
          item.descriptor.anchor=copy(anchor);
          item.interviewLock={x:anchor.position.x,z:anchor.position.z,yaw:Math.atan2(-dx,-dz),pitch:Math.atan2(anchor.lookTarget.y-anchor.position.y-anchor.eyeHeight,Math.hypot(dx,dz))};
          Object.assign(p,item.interviewLock);prepareView({token:item.token,player:{...p,y:item.floorY},eyeHeight:anchor.eyeHeight});clearInput();
        }
      }

      if(item.retainedExterior&&item.descriptor?.setId==='FARM_FRONT')preparePrologue(arrivalWalkFrame(item));

      if(key==='childMemory' && item.memoryArmed && !item.memoryRevealed) {
        const p=item.memoryPlayer,dx=-p.x,dz=-3.5-p.z,d=Math.hypot(dx,dz);
        const toward=d>0?(-Math.sin(p.yaw)*dx-Math.cos(p.yaw)*dz)/d:1;
        if(Math.hypot(p.x-item.memoryStart.x,p.z-item.memoryStart.z)>=.75 && Math.abs(p.x)<=1.25 && p.z<=1.8 && p.z>=.3 && toward>=.5) {
          item.memoryRevealed=true;item.memoryRevealPosition={x:p.x,z:p.z};item.actionPending=false;
          view.setCue({cueId:'REVEAL',lineId:null,token:item.token});semantic(item,'REVEAL');
        }
      }
      if(key==='childMemory' && item.memoryRevealed && !item.memoryRetreated) {
        const p=item.memoryPlayer,r=item.memoryRevealPosition;
        if(p.z>=r.z+1 && Math.hypot(p.x,p.z+3.5)>=Math.hypot(r.x,r.z+3.5)+.8) {
          item.memoryRetreated=true;item.actionPending=false;view.setCue({cueId:'RETREAT',lineId:null,token:item.token});semantic(item,'RETREAT');
        }
      }

      // Search progression is grounded in the body that survived view collision checks.
      if(sid(item.scene)==='CF-S11') {
        const p=getGame?.()?.player;
        if(p && item.descriptor?.setId==='FARM_INTERIOR' && controls.interact && backDoorTarget(item)) {
          item.ready=false;clearInput();
          applySet(item,['search','FARM_YARD','YARD_EXIT']).then(()=>{if(live(item)){item.yardEntered=true;item.ready=true;semantic(item,'YARD_ENTERED');}}).catch(error=>{if(live(item))item.emit({type:'asset-failure',message:String(error.message||error)});});
          return;
        }
        if(p && item.searchBriefed && !item.trailEntered && item.descriptor?.setId==='FARM_YARD' && p.x>=19 && Math.hypot(p.x-19,p.z-7)<=.65 && (item.walked||0)>=4.5) {
          const crossing={x:p.x,z:p.z,yaw:p.yaw,pitch:p.pitch};
          item.ready=false;clearInput();
          applySet(item,['search','SEARCH_TRAIL','FIELD_EDGE']).then(()=>{
            if(!live(item))return;
            // Both existing bounds overlap here; retain the real crossing pose.
            prepareView({token:item.token,player:{...crossing,y:wetGroundHeight(crossing.x,crossing.z)},eyeHeight:item.descriptor.anchor.eyeHeight});
            Object.assign(getGame().player,crossing);item.trailEntered=true;item.ready=true;semantic(item,'SEARCH_TRAIL_ENTERED');
          }).catch(error=>{if(live(item))item.emit({type:'asset-failure',message:String(error.message||error)});});
          return;
        }
        if(p && item.trailEntered && !item.searchArrived && (item.walked||0)>=8.5 && Math.hypot(p.x-24,p.z-7)<=.75) {
          item.searchArrived=true;semantic(item,'SEARCH_ARRIVED');
        }
      }
      if(sid(item.scene)==='CF-S12' && controls.interact && !item.handExamined) {
        const target=handTarget(item);
        if(target){item.handExamined=true;view.setCue({cueId:'HAND_EXAMINED',lineId:null,token:item.token});semantic(item,'HAND_EXAMINED');}
      }
      if(key==='hand') {
        const target=view.frame()?.interactionTargets?.find(t=>t.id==='HAND_APPROACH');
        const player=getGame?.()?.player;
        const offset=player&&target&&planarOffset(player,target.position);
        item.handIntensity=offset&&!item.skipRequested?Math.max(0,1-offset.distance/11):0;
        if(!item.handExamined&&item.handIntensity>.18&&item.time>=(item.nextHandSound||0)){
          const intensity=item.handIntensity;
          const pan=(Math.cos(player.yaw)*offset.dx-Math.sin(player.yaw)*offset.dz)/Math.max(.01,offset.distance);
          stopHandSound(item);
          item.handSound=audio?.sound?.({noise:true,filter:360+900*intensity,duration:.58+.55*intensity,gain:(.035+.1*intensity)*(getReducedMotion()?.6:1),pan,bus:audio.master});
          item.nextHandSound=item.time+4.2-2.5*intensity;
        }
      }

      if(!item.finaleProgress && controls.interact && sid(item.scene)==='CF-S21' && !item.inspected) {
        const p=getGame?.()?.player,target=(view.frame()?.interactionTargets||[]).find(t=>/envelope/i.test(t.id));
        if(p&&target&&planarOffset(p,target.proximityPoint||target.position).distance<=target.radius){item.inspected=true;view.setCue({cueId:'INSPECT_ENVELOPE',lineId:null,token:item.token});item.emit({type:'cue',...item.token,cueId:'INSPECT_ENVELOPE'});}
      }
      if(sid(item.scene)==='CF-S20'&&item.time>=2.5&&!item.titleHeld){const r=item.emit({type:'cue',...item.token,cueId:'TITLE_HOLD'});if(r?.accepted)item.titleHeld=true;}
      if(item.finalAcknowledged&&['CF-S20','CF-S24'].includes(sid(item.scene))&&!item.exitPresented){const r=item.emit({type:'cue',...item.token,cueId:'EXIT'});if(r?.accepted)item.exitPresented=true;}

      if (!item.entryEmitted && (item.scene.cues || []).includes('ENTRY')) {
        const result = item.emit({type:'cue',...item.token,cueId:'ENTRY'});
        if (!live(item)) return;
        if (result?.accepted === true) {
          item.entryEmitted = true;
          if (item.setRequested) view.setCue({cueId:'ENTRY',lineId:null,token:item.token});
        }
      }
      if(key==='trial' && item.trialStart) {
        if(!item.playEmitted && (item.entryLineAcknowledged || item.checkpoint.trial_snapshot?.entry_line_delivered)) {const r=item.emit({type:'cue',...item.token,cueId:'PLAY'});if(r?.accepted)item.playEmitted=true;}
        const game=getGame?.();
        if(game?.runId===item.trialStart.trialGameRunId && game.mode==='playing' && game.player.health>0)for(const receipt of game.events || []) {
          if(receipt.type!=='trial_complete' || item.trialReceipts.has(receipt.id))continue;
          const result=item.emit({type:'trial-event',receipt:copy(receipt),trialGameRunId:game.runId,trialAttempt:item.trialStart.trialAttempt});
          if(!live(item))return;
          if(result?.accepted)item.trialReceipts.add(receipt.id);
        }
      }
      if(item.finaleProgress){
        roomSound(item);
        if(key==='revelation'&&!item.skipRequested){
          if(item.time>=CREATURE_CLASSROOM_ECHO.glimpse+.68&&!item.echoSound){
            item.echoSound=true;
            item.contactSound=audio?.sound?.({buffer:audio?.samples?.growl,noise:true,duration:.9,filter:710,gain:.24,bus:audio.master});
            item.soundCaption={text:'[Low growls]',until:item.time+1.1};
          }
          if(item.time>=CREATURE_CLASSROOM_ECHO.complete&&!item.received.has('CLASSROOM_ECHO_COMPLETE'))semantic(item,'CLASSROOM_ECHO_COMPLETE');
        }
        if(item.scene.scene_id==='CF-S29'&&!item.stormTail&&item.stormForecastStarted){
          item.stormTail=true;
          item.contactSound=audio?.sound?.({noise:true,duration:.65,gain:.038,filter:240,bus:audio.master});
        }
        if(key==='revelation'&&item.reveal?.lowerAt!=null){
          const lowering=item.time-item.reveal.lowerAt;
          if(lowering>=SAFE_LOWER_SECONDS&&item.finaleProgress.cue('SAFE_LATCHED',item.token)){
            item.reveal.latchedAt=item.time;
            item.soundCaption={text:'[Metal latch clangs]',until:item.time+SAFE_CUT_TAIL_SECONDS};
            item.contactSound=audio?.sound?.({noise:true,freq:180,end:54,duration:.21,gain:.12,filter:630,bus:audio.master});
          }
        }
        const p=getGame?.()?.player,targets=view.frame()?.interactionTargets||[];
        const interactEdge=controls.interact&&!item.finaleInteractHeld;
        const inspection=interactEdge&&historicalInspection(item,controls.interactionTarget??item.inspectionPresented);
        item.finaleInteractHeld=!!controls.interact;
        if(inspection&&item.finaleProgress.cue(inspection.action,item.token)){
          view.setCue({cueId:inspection.action,lineId:null,token:item.token});
          item.inspectionPresented=undefined;
        }
        if(interactEdge&&item.lullabyDone&&(!controls.interactionTarget||controls.interactionTarget===`vigil-${item.finaleProgress.snapshot().vigilAction}`))item.finaleProgress.activateVigil(item.token);
        if(p&&item.bedtimePhase==='bed'&&p.z<2)item.bedroomReturned=true;
        if(p)for(const t of targets){
          const q=t.proximityPoint||t.position;
          if(!q||Math.hypot(p.x-q.x,p.z-q.z)>t.radius)continue;
          const action={LUNCH_TABLE:'REACH_LUNCH_TABLE',STORE_AISLE:'REACH_STORE_AISLE',PARENTS:'REACH_PARENTS',BED:'RETURN_TO_BED'}[t.id];
          if(!action||item.received.has(action)||action==='RETURN_TO_BED'&&!item.bedroomReturned)continue;
          if(!item.finaleProgress.cue(action,item.token))continue;
          if(action==='REACH_PARENTS'){
            item.bedtimePhase='parents';
            item.actionPending=false;
            item.actionPrompt='Talk with your parents.';
          }else if(action==='RETURN_TO_BED'){
            item.bedtimePhase='returned';item.closetCheckAt=item.time;
            const {x,z,yaw,pitch}=p;item.closetCheckPose={x,z,yaw,pitch};
            clearInput();
          }
        }
        if(item.closetCheckAt!=null&&item.time-item.closetCheckAt>=1.45&&!item.received.has('CLOSET_CHECKED'))semantic(item,'CLOSET_CHECKED');
        const fs=item.finaleProgress.tick(dt,{token:item.token,ready:item.ready,stayAfterLullaby:controls.stayAfterLullaby===true});
        for(const action of fs.actions)if(!item.received.has(action))semantic(item,action);
        item.finaleFade=fs.fade;
        if(item.lullabyDone)item.actionPending=!fs.complete;
        else if(key==='revelation'&&item.reveal?.latchedAt!=null){
          const sinceLatch=item.time-item.reveal.latchedAt;
          item.reveal.black=sinceLatch+1e-8>=SAFE_CUT_TAIL_SECONDS;
          item.finaleFade=item.reveal.black?1:0;
          item.actionPending=sinceLatch+1e-8<SAFE_END_SECONDS;
          if(!item.actionPending)item.actionPrompt=null;
        }else if(fs.complete){
          item.actionPending=false;item.actionPrompt=null;
        }
      }
      // A recap's last line can occur before the normal final line. The moving
      // call must finish its actual D05 before handing the same ride to S02.
      const openingComplete=item.skipRequested?item.recapAcknowledged:
        item.finalAcknowledged&&(item.radioLowerAt==null||item.legacyFrame?.callRadio?.phase==='stowed');
      if ((key!=='revelation'||!item.actionPending) && (item.skipRequested||item.drama.frame().complete)&&!item.memoryChanging&&(!item.finaleProgress||item.finaleProgress.snapshot().complete) && (key==='call'?openingComplete:item.finalAcknowledged || item.recapAcknowledged) && !item.completionAccepted && (item.skipRequested&&item.recapAcknowledged || (key!=='cruiser'||item.carExited)&&(sid(item.scene)!=='CF-S03'||item.interviewArrived)&&(sid(item.scene)!=='CF-S11'||item.searchArrived)&&(sid(item.scene)!=='CF-S12'||item.handExamined))) {
        const event={type:'completion',...item.token,transitionId:`${item.scene.scene_id}:exit`,reason:key==='trial'?'trial-success':'normal'};
        if (item.scene.memory_capture) event.memoryCapture=interviewReturnContext(item.scene,item.token.runId,getGame?.()?.player);
        // Route completion can synchronously exit this lease inside emit().
        // Mark the real transition before exit so it can transfer the ride.
        item.completing=true;let result;
        try{result=item.emit(event);}finally{if(live(item))item.completing=false;}
        if(live(item)&&result?.accepted)item.completionAccepted=true;
      }
      // No hardware reads, combat, or timer-derived success in this bridge.
    }
    function onCue(event) {
      const item = lease;
      if (!live(item) || event?.runId !== item.token.runId || event?.sceneId !== item.token.sceneId || event?.entryId !== item.token.entryId) return;
      if(!item.ready){if(item.queuedCues.length>=256)throw new Error('Scene cue queue exceeded');item.queuedCues.push({...event});return;}
      const id = event.cueId;item.drama.cue(id);if(item.finaleProgress&&id==='line:CF-V4-S32-D01:complete'){item.finaleProgress.cue('LULLABY_COMPLETE',item.token);item.lullabyDone=true;item.actionPending=true;}
      if(item.scene.scene_id==='CF-S09'&&id==='line:CF-S06-D11:start')view.setCue({cueId:'SCHOOL_NOTEBOOK',lineId:null,token:item.token});
      if (!(item.scene.cues || []).includes(id) || item.received.has(id)) return;
      if(!item.skipRequested&&item.glendaEntrance&&id==='line:CF-S04-D01:complete'&&item.glendaEntrance.startedAt==null){
        item.glendaEntrance.startedAt=item.time;item.glendaEntrance.frame=sampleGlendaEntrance(0);
        item.roomSounds=[audio?.sound?.({noise:true,duration:.42,filter:480,gain:.035,pan:.2,bus:audio.master})];
        item.soundCaption={text:'[A door opens. Footsteps.]',until:item.time+GLENDA_ENTRANCE_SECONDS};
      }
      if(key==='call'&&!item.skipRequested)stageCallRadio(item,id);
      if(!item.skipRequested&&(key==='call'||item.scene.scene_id==='CF-S04')){
        const cue=soundGapsByLine.get(id);
        if(cue)playOpeningSound(item,{cue,door:item.scene.scene_id==='CF-S04'});
      }
      if(key==='revelation'){
        item.reveal??={};
        if(id==='line:CF-DR-S21-01:start'&&item.reveal.tugAt==null){
          item.reveal.tugAt=item.time;
          item.nextRoomSound=item.time;
        }
        if(id==='line:CF-S19-D06:start'){
          item.reveal.stillAt??=item.time;
          stopRoomSound(item);
        }
        if(id==='line:CF-S19-D06:complete'){
          item.reveal.lowerAt??=item.time;
          item.actionPending=true;
        }
      }
      if(item.scene.scene_id==='CF-S17'&&id==='line:CF-S14-D14:complete'&&!item.knockPlayed){
        item.knockPlayed=true;
        item.contactSound=audio?.sound?.({noise:true,duration:.12,filter:640,gain:.16,pan:.28,bus:audio.master});
        view.setCue({cueId:'MIKE_ENTERS_KITCHEN',lineId:null,token:item.token});
      }
      if(item.scene.scene_id==='CF-S24'&&id==='line:CF-DR-S24-01:complete'&&!item.finaleProgress.snapshot().complete){
        item.actionPending=true;item.actionPrompt='Walk to the desk and inspect the papers.';
      }
      if(item.scene.scene_id==='CF-S31'&&id==='line:CF-DR-S31-03:complete'&&item.bedtimePhase!=='returned'){
        item.bedtimePhase='bed';item.bedtimeReturnStarted=item.time;
        item.actionPending=true;
        item.actionPrompt='Walk back to your bedroom with Stanley.';
      }
      const actorLine=/^line:((?:CF-S\d{2}|CF-V4-S\d{2})-D\d{2}|CF-DR-S\d{2}-\d{2}):(start|complete)$/.exec(id);
      if(actorLine&&item.scene.line_ids.includes(actorLine[1])){
        if(item.actorPhases.has(id))return;item.actorPhases.add(id);
        if(item.scene.scene_id==='CF-S29'&&actorLine[2]==='start')item.stormForecastStarted=true;
        if(item.setRequested)view.setCue({cueId:id,lineId:actorLine[1],token:item.token});
      }
      if(key==='childMemory') {
        const started=/^line:(CF-S09-D\d{2}):start$/.exec(id);
        if(started)item.memoryCurrentLine=started[1];
        if(!item.skipRequested&&id==='line:CF-S09-D02:start'&&!item.memoryRevealed){item.memoryArmed=true;item.actionPending=true;}
      }
      if (!(item.scene.cues || []).includes(id) || item.received.has(id)) return;
      if(key==='childMemory'&&!item.skipRequested&&id==='line:CF-S09-D04:complete'&&item.memoryRevealed&&!item.memoryRetreated)item.actionPending=true;
      if(!item.skipRequested&&item.farmWatch&&id===FARM_FRONT_DOOR_LINE_COMPLETE){
        item.farmWatch=null;item.doorInvitedAt=item.time;
        clearInput();
        item.received.add(id);item.actionPending=true;item.actionPrompt='Walk to the front door and open it.';return;
      }
      if (id === `line:${item.scene.line_ids.at(-1)}:complete`) item.finalAcknowledged=true;
      if(id==='line:CF-S18-D01:complete')item.entryLineAcknowledged=true;
      if(id===`line:${item.scene.recap_line_ids?.at(-1)}:complete`)item.recapAcknowledged=true;
      const line = /^line:((?:CF-S\d{2}|CF-V4-S\d{2})-D\d{2}|CF-DR-S\d{2}-\d{2}):(start|complete)$/.exec(id);
      let cue = id, lineId = null;
      if (line) {
        lineId = line[1];
        if (!item.scene.line_ids.includes(lineId)) return;
        const short = lineId.slice(-3);
        if(item.scene.scene_id==='CF-S12'&&line[2]==='complete'){
          if(lineId==='CF-S10-D10')item.searchDeparted=true;
          if(lineId==='CF-S11-D02')item.searchBriefed=true;
          if(lineId==='CF-DR-S12-01')item.searchRadioComplete=true;
        }
        // Auto dialogue completion is never an accessibility action. Keep the
        // explicit cut-based alternative available until a real Continue input.
        if(key==='childMemory' && line[2]==='start' && short==='D04')item.memoryRetreatOffered=true;
        cue = line[2] === 'complete' ? `AFTER_${short}` : COMPOSITE_CUES[sid(item.scene)]?.[short] || short;
        if (!(item.scene.cue_bindings || []).some(binding => binding.bound_cue === cue)) return;
      }
      if(key==='sky' && ['D02','AFTER_D03'].includes(cue)) {
        item.skyStarted=true;
        item.legacyFrame.chapter=cue==='D02'?'rupture':'solid_return';
        item.legacyFrame.chapterTime=cue==='D02'?5.5:4;
        item.legacyFrame.chapterProgress=cue==='D02'?5.5/12:1;
        preparePrologue(item.legacyFrame);
        const p=prologueView.diagnostics()?.camera;
        if(!p||!['x','y','z','yaw','pitch'].every(k=>Number.isFinite(p[k])))throw new Error('Sky camera application failed');
      }
      // These V4 conversations stage the cast inside their original room.
      const fixedRoom=item.scene.scene_id==='CF-S08'||item.scene.scene_id==='CF-S17';
      const stage = item.finaleProgress||fixedRoom?null:STAGE_ANCHORS[sid(item.scene)]?.[cue];
      if (stage && (stage[0] !== item.descriptor?.setId || stage[1] !== item.descriptor?.anchor?.id)) {
        item.received.add(id); item.ready=false; clearInput();
        applySet(item,[key,...stage]).then(()=>{
          if (!live(item)) return;
          item.ready=true; item.lastCue={cueId:cue,lineId};
          view.setCue({cueId:cue,lineId,token:item.token});
          if(line)semantic(item,cue);
          while(live(item)&&item.ready&&item.queuedCues.length)onCue(item.queuedCues.shift());
        }).catch(error=>{if(live(item))item.emit({type:'asset-failure',message:String(error.message||error)});});
        return;
      }
      item.received.add(id);
      item.lastCue = {cueId:cue,lineId};
      if (item.setRequested) view.setCue({cueId:cue,lineId,token:item.token});
      if(line && cue!=='TRIAL_COMPLETE')semantic(item,cue);
      // Never echo incoming lifecycle cues or derive trial success from staging.
    }
    function backDoorTarget(item) {
      if(!item?.ready || sid(item.scene)!=='CF-S11' || !item.searchDeparted || item.descriptor?.setId!=='FARM_INTERIOR' || (item.walked||0)<2.5)return null;
      const p=getGame?.()?.player,target=(view.frame()?.interactionTargets||[]).find(t=>t.id==='BACK_DOOR');
      if(!p||!target||planarOffset(p,target.position).distance>target.radius)return null;
      const offset=planarOffset(p,target.position);
      return !target.requiresFacing||offset.distance<.001||facingDot(p,offset)>=.55?target:null;
    }
    function handTarget(item) {
      if(!item?.ready || sid(item.scene)!=='CF-S12' || (item.walked||0)<4)return null;
      const p=getGame?.()?.player,target=(view.frame()?.interactionTargets||[]).find(t=>t.id==='HAND_APPROACH'),at=target?.proximityPoint||target?.position;
      if(!p || !target || planarOffset(p,at).distance>target.radius)return null;
      const offset=planarOffset(p,target.position);
      if(target.requiresFacing && offset.distance>.001 && facingDot(p,offset)<.55)return null;
      return target;
    }
    function searchAction(item) {
      if(item.skipRequested)return {actionPending:false,actionPrompt:''};
      if(sid(item.scene)==='CF-S12'&&!item.handExamined)return {actionPending:true,actionPrompt:'Walk to the gray hand and inspect it.'};
      if(sid(item.scene)==='CF-S11') {
        if(!item.yardEntered&&item.searchDeparted)return {actionPending:true,actionPrompt:'Follow Mike to the back door.'};
        if(item.searchBriefed&&!item.trailEntered)return {actionPending:true,actionPrompt:'Walk across the yard to the corn path.'};
        if(item.searchRadioComplete&&!item.searchArrived)return {actionPending:true,actionPrompt:'Follow the corn path to the first bend.'};
      }
      return {actionPending:false,actionPrompt:''};
    }
    function interaction(item) {
      if(key==='cruiser'&&item?.ready&&item.rideParked&&item.finalAcknowledged&&!item.carExited&&item.rideExitSeconds===null&&!item.openingSound)return {canInteract:true,interactionPrompt:'Exit cruiser'};
      if(item&&sid(item.scene)==='CF-S11'&&backDoorTarget(item))return {canInteract:true,interactionPrompt:'Open back door'};
      if(item&&sid(item.scene)==='CF-S12'&&!item.handExamined&&handTarget(item))return {canInteract:true,interactionPrompt:'Inspect'};
      if(item?.ready&&sid(item.scene)==='CF-S03'&&item.actionPending&&!item.doorEntered){
        const p=getGame?.()?.player,t=(view.frame()?.interactionTargets||[]).find(t=>t.id==='FRONT_DOOR'),at=t&&(t.proximityPoint||t.position);
        if(p&&at){const offset=planarOffset(p,at),distance=offset.distance,facing=distance<.05||facingDot(p,offset)>=.2;
          if((item.outsideWalk||0)>=.4&&distance<=Math.min(t.radius,.75)&&facing)return {canInteract:true,interactionPrompt:'Open front door',action:'open-front-door'};
        }
        return null;
      }
      if(item?.finaleProgress){
        const vigilAction=item.finaleProgress.snapshot().vigilAction;
        if(vigilAction)return {canInteract:true,interactionPrompt:vigilAction==='stay'?'Stay a little longer':'Finish',id:`vigil-${vigilAction}`};
        const inspection=historicalInspection(item);
        return inspection?{canInteract:true,interactionPrompt:inspection.prompt,id:inspection.target.id}:null;
      }
      if(!item?.ready || item.inspected || sid(item.scene)!=='CF-S21')return null;
      const p=getGame?.()?.player,target=(view.frame()?.interactionTargets||[]).find(t=>t.id==='ENVELOPE');
      const at=target&&(target.proximityPoint||target.position);
      return p&&at&&planarOffset(p,at).distance<=target.radius ? {canInteract:true,interactionPrompt:'Inspect envelope and photographs'} : null;
    }
    function historicalInspection(item,selectedId) {
      if(!item.ready||!item.finaleProgress)return null;
      const player=getGame?.()?.player;
      if(!player)return null;
      const completed=item.finaleProgress.snapshot().actions;
      let nearest=null;
      for(const target of view.frame()?.interactionTargets||[]){
        if(selectedId&&target.id!==selectedId)continue;
        const [action,prompt]=inspectionActions[target.id]||[];
        if(!action||!item.scene.required_actions?.includes(action)||completed.includes(action))continue;
        const range=planarOffset(player,target.proximityPoint||target.position).distance;
        const facing=planarOffset(player,target.position);
        if(range>target.radius||(target.requiresFacing&&facing.distance>.001&&facingDot(player,facing)<.2))continue;
        if(!nearest||range<nearest.range)nearest={target,action,prompt,range};
      }
      return nearest;
    }
    function onContinue(){
      const item=lease;if(!live(item)||!item.ready||key!=='childMemory'||!item.memoryRetreatOffered||!item.memoryRevealed||item.memoryRetreated)return false;
      item.memoryRetreated=true;item.actionPending=false;view.setCue({cueId:'RETREAT',lineId:null,token:item.token});semantic(item,'RETREAT');return true;
    }
    function status(item,search=searchAction(item)){
      return {ready:item.ready,renderer:item.retainedExterior||item.legacyFrame?'prologue':key==='trial'?'gameplay':item.setRequested?'v31-view':'overlay',
        actionPending:!item.skipRequested&&(!!item.actionPending||search.actionPending||(key==='cruiser'&&item.finalAcknowledged&&!item.carExited))};
    }
    function readStatus(){return live(lease)?status(lease):null;}
    function frame(copyFrame=true) {
      const item = lease;
      if (!live(item)) return null;
      const search=searchAction(item),state=status(item,search),target=interaction(item);
      const dog=item.farmDog&&!item.skipRequested&&!item.doorEntered?item.farmDog.frame:null;
      if(item.finaleProgress)item.inspectionPresented=target?.id;
      const presentation={adapterKey:key,sceneId:item.scene.scene_id,token:item.token,ready:state.ready,time:item.time,
        renderer:state.renderer,legacyFrame:item.retainedExterior&&item.descriptor?arrivalWalkFrame(item):item.legacyFrame,
        continuousOpening:item.continuedRide===true||item.retainedExterior===true,recoveryNote:item.recoveryNote,player:item.legacyFrame?item.legacyFrame.player:item.descriptor?{...(item.memoryPlayer||getGame?.()?.player),y:item.floorY??item.descriptor.anchor.position.y}:null,eyeHeight:item.descriptor?.anchor.eyeHeight,set:item.descriptor,
        dramatization:item.drama.frame(),fade:Math.max(item.finaleFade||0,item.scene.scene_id==='CF-S13'?Math.max(0,((item.drama.frame().beats.find(b=>b.id==='hand-recognition')?.progress||0)-.55)/.45):0),bedtimeReturnStarted:item.bedtimeReturnStarted,returnedToBed:item.received.has('RETURN_TO_BED'),vigilStarted:item.finaleProgress?.snapshot().vigilStarted,reveal:item.reveal,handIntensity:item.handIntensity||0,background:item.setRequested?null:'black',controls:item.scene.controls,
        weaponVisible:false,healthVisible:false,trialHudVisible:false,
        identity:item.scene.perspective,titleCard:item.scene.title_card,objective:item.bedtimePhase==='bed'?'Return to your bedroom':item.bedtimePhase==='returned'?'Back in your bedroom':item.farmWatch?'Watch Clarence and the dog.':item.scene.objective,
        actionPending:state.actionPending,closetCheckAt:item.closetCheckAt,doorInvitation:item.doorInvitedAt==null?null:item.time-item.doorInvitedAt,farmDog:dog,stagedFarmDog:!!item.farmDog&&!item.doorEntered,
        soundCaption:dog?.phase==='bark'?'[Frantic barking]':item.soundCaption?.until>=item.time?item.soundCaption.text:null,
        actionPrompt:(key==='cruiser'&&item.finalAcknowledged&&!item.carExited?(item.rideParked?'Use Exit cruiser to step out.':'Riding to the Yates farm…'):null)||search.actionPrompt||(key==='childMemory'?(item.memoryRevealed&&!item.memoryRetreated?'Back away from the figure, or use Continue memory for a cut-based retreat.':item.memoryArmed&&!item.memoryRevealed?'Walk toward the rustling bushes to see the figure.':''):item.actionPrompt||null),
        canContinue:!state.actionPending,
        explicitContinue:key==='childMemory'&&!!item.memoryRetreatOffered&&!!item.memoryRevealed&&!item.memoryRetreated,continueLabel:key==='childMemory'&&item.memoryRetreatOffered&&item.memoryRevealed&&!item.memoryRetreated?'Step back':'Continue',
        narrativeUI:{continue:!state.actionPending,skip:item.scene.skip_allowed!==false&&!item.scene.required_actions?.length&&key!=='trial'},canInteract:!!target,interactionPrompt:target?.interactionPrompt||null,interactionTarget:target?.id,
        ride:item.legacyFrame?.v31Arrival?{phase:item.carExited?'exited':item.rideExitSeconds!==null?'exiting':item.rideParked?'parked':item.legacyFrame.chapter==='emergence'?'braking':'driving',elapsed:item.rideElapsed,position:item.legacyFrame.driving.position,speed:item.legacyFrame.driving.speed,parked:!!item.rideParked,exitProgress:item.legacyFrame.exitProgress,exited:!!item.carExited,coordinateFrame:'V31_ROADSIDE_LOCAL',camera:item.rideCamera||null,radio:item.legacyFrame.callRadio||null,
          dashboardRadio:key==='call'&&!item.skipRequested?{seconds:item.dashboardTime,on:item.dashboardTime<PROLOGUE_OPENING.musicLead}:null}:null,
        actionResults:{carExited:!!item.carExited,arrivalHandoff:item.arrivalHandoff||null,doorEntered:!!item.doorEntered,interviewArrived:!!item.interviewArrived,outsideWalk:item.outsideWalk||0,insideWalk:item.insideWalk||0,memoryRevealed:!!item.memoryRevealed,memoryRetreated:!!item.memoryRetreated,yardEntered:!!item.yardEntered,trailEntered:!!item.trailEntered,searchArrived:!!item.searchArrived,handExamined:!!item.handExamined,inspected:!!item.inspected,walked:item.walked||0,documentInspection:view?.frame?.()?.documentInspection||null},
        trial:item.trialStart?{gameRunId:getGame?.()?.runId,trialAttempt:item.trialStart.trialAttempt,status:getGame?.()?.player?.health<=0?'dead':getGame?.()?.mode}:null,
        interview:item.interviewLock?{locked:true,glenda:item.glendaEntrance?.frame||null}:null,
        lastCue:item.lastCue,implementationStage:'functional-integration',lookEnabled:!item.farmWatch&&!item.interviewLock&&!item.closetCheckPose,
        movementEnabled:!item.farmWatch&&!item.interviewLock&&!item.closetCheckPose&&(['search','hand','historical','childMemory'].includes(key)||sid(item.scene)==='CF-S03')&&/WALK/.test(item.scene.controls),stagingComplete:false};
      return copyFrame?copy(presentation):presentation;
    }
    function onSkip(){
      if(!live(lease))return;
      stopHandSound(lease);stopOpeningSound(lease);lease.openingSound=null;lease.soundCaption=null;
      lease.farmDog?.audio?.stop();if(lease.farmDog)audio?.footsteps?.stop('farm-dog');
      if(lease.glendaEntrance){stopRoomSound(lease);audio?.footsteps?.stop('family-interview');lease.glendaEntrance=null;}
      lease.skipRequested=true;lease.actionPending=false;lease.farmWatch=null;
      if(key==='call'){lease.legacyFrame.callRadio=null;delete lease.legacyFrame.dashboardRadioTime;lease.soundCaption=null;}
      if(key==='cruiser'){lease.rideElapsed=V31_RIDE_PARK_SECONDS;lease.rideExitSeconds=V31_EXIT_SECONDS;updateRide(lease,0,{});}
    }
    function pause(){
      if(!lease)return;
      stopHandSound(lease);stopRoomSound(lease);stopContactSound(lease);stopOpeningSound(lease);
      audio?.footsteps?.stop('family-interview');
      const dog=lease.farmDog;
      if(!dog)return;
      audio?.footsteps?.stop('farm-dog');
      if(dog.audio){
        const player=getGame?.()?.player;
        const sample=player&&dog.audio.sample(player);
        dog.audio.stop();dog.audio=null;
        dog.resumeBark=dog.phase==='bark'&&sample&&!sample.ended;
        if(dog.resumeBark){dog.elapsed=sample.seconds;dog.frame=farmDogFrame(dog);}
      }
    }
    function resumeAudio(){
      const dog=lease?.farmDog,player=getGame?.()?.player;
      if(!live(lease)||!dog||!player||!dog.resumeBark||dog.phase!=='bark')return;
      dog.resumeBark=false;
      dog.audio=prologueAudio?.playFarmBark?.(player,dog.elapsed)||null;
      if(dog.audio)dog.watchdog=dog.elapsed;
    }
    return Object.freeze({enter,tick,frame,readStatus,peekFrame:()=>frame(false),exit,pause,resumeAudio,onCue,onContinue,onSkip});
  }
  return Object.freeze({...Object.fromEntries(keys.map(key => [key,makeAdapter(key)])),v4Encounter:createV4EncounterAdapter({view,input,audio,weather,getGame,ui,getReducedMotion})});
}
