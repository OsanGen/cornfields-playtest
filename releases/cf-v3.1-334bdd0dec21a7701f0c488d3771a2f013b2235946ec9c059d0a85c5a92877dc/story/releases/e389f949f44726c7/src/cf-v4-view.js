import * as THREE from 'three';
import {createV31View as createLegacyView} from './cf-v31-view.js';
import {V4_SCENES} from './cf-v4-scenes.js';
import {createWoodlandView} from './cf-v4-woodland-view.js';
import {BICYCLE_FIELD_LAYOUT,DARLENE_HOME,WOODLAND_LAYOUT} from './cf-v4-woodland.js';
import {createSchoolHallSet,createSchoolSet} from './cf-v4-school-set.js';
import {createClassroomEcho,createCreatureRevelation,createHorrorSet} from './cf-v4-horror-view.js';
import {createMorgueView} from './cf-v4-morgue-view.js';
import {createDarleneHome} from './cf-v4-home-view.js';
import {CREATURE_CLASSROOM_ECHO,createV4BedtimeSet} from './cf-v4-finale.js';
import {canOccupy} from './cf-v4-evasion-geometry.js';
import {wetGroundHeight} from './environment-materials.js';
import {GAME_CONFIG} from './game-config.js';
import {canOccupy as canOccupyMaze} from './maze.js';
import {blocksFor} from './game.js';
const clone=v=>v==null?v:structuredClone(v);
const same=(a,b)=>!!a&&!!b&&a.runId===b.runId&&a.sceneId===b.sceneId&&a.entryId===b.entryId;
const customIds=new Set(['V4_WOODLAND','V4_SCHOOL','V4_SCHOOL_HALL','V4_WAYNE','V4_DARLENE_HOME','BEDTIME_HOME']);
/** Existing renderer/camera owner, token-remapping facade and native V4 set host.
 * Geometry-ready is not a visual QA receipt. All new native art needs owner QA.
 */
export function createV31View(options={}){
 const {renderer,camera,scenes=V4_SCENES}=options,base=createLegacyView(options);let active=null,serial=0,disposed=false,fadeLayer=null,retainedMorgue=null,retainedHome=null;
 function drawFade(value){if(!renderer||!(value>0))return;if(!fadeLayer){const scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial({color:0x000000,transparent:true,depthTest:false,depthWrite:false}),geometry=new THREE.PlaneGeometry(2,2);scene.add(new THREE.Mesh(geometry,material));fadeLayer={scene,material,geometry,camera:new THREE.OrthographicCamera(-1,1,1,-1,0,1)};}fadeLayer.material.opacity=Math.max(0,Math.min(1,value));const auto=renderer.autoClear;renderer.autoClear=false;try{renderer.render(fadeLayer.scene,fadeLayer.camera);}finally{renderer.autoClear=auto;}}
 function publicFrame(frame){if(!frame||!active)return null;const {group,resources,...safe}=frame;const out={...safe,token:clone(active.token),readiness:frame.readiness?{...frame.readiness,token:clone(active.token)}:undefined};if(active.eyeOverride){out.anchor={...out.anchor,eyeHeight:active.eyeOverride};if(out.cameraPose)out.cameraPose={...out.cameraPose,eyeHeight:active.eyeOverride};}if(active.contactCamera)out.cameraPose=clone(active.contactCamera);return out;}
 function frame(){if(!active||disposed)return null;if(!active.custom)return publicFrame(base.frame());const {group,...safe}=active.descriptor;return {...safe,token:clone(active.token),cameraPose:clone(active.cameraPose),cameraFov:camera?.fov};}
 function releaseSet(token,{retainMorgue=false,retainHome=false}={}){
  if(!active||!same(token,active.token))return false;
  const previous=active;releaseCornRun(token);active=null;serial++;
  previous.patrolCast?.dispose();previous.preparedHome?.dispose();
  if(previous.morgue&&retainMorgue){retainedMorgue?.helper.dispose();retainedMorgue={runId:token.runId,helper:previous.helper,group:previous.group};}
  else if(previous.setId==='V4_DARLENE_HOME'&&retainHome){retainedHome?.helper.dispose();retainedHome={runId:token.runId,helper:previous.helper};}
  else if(previous.custom)previous.helper?.dispose();
  else{previous.overlay?.dispose();previous.revelation?.dispose();previous.echo?.dispose();base.releaseSet(previous.baseToken);}
  return true;
 }
 function prepareHomecoming(token){
  if(!same(token,active?.token)||token.sceneId!=='CF-S06'||active.setId!=='V4_WOODLAND')return false;
  active.preparedHome??=createDarleneHome();
  return true;
 }
 async function bindCornRun(token,game){
  if(!same(token,active?.token))return false;
  const owner=active;
  await options.prepareCornRun?.(game);
  if(active!==owner||disposed)return false;
  owner.fieldGame=game;return true;
 }
 function releaseCornRun(token){if(same(token,active?.token)&&active.fieldGame){active.fieldGame=null;options.releaseCornRun?.();}}
 function setAnchor(id){if(!active)throw new Error('V4 view has no active set');if(!active.custom){const a=base.setAnchor(id);if(active.eyeOverride){camera.position.y=a.position.y+active.eyeOverride;camera.updateMatrixWorld?.(true);return {...a,eyeHeight:active.eyeOverride};}return a;}
  const anchors=active.helper.anchors||[],anchor=anchors.find(a=>a.id===id)||((active.helper.anchor?.id===id||!id)?active.helper.anchor:null);
  if(!anchor)throw new Error(`Unknown V4 anchor ${id}`);if(!camera?.position?.set||!camera?.lookAt)throw new Error('Existing camera required');
  camera.rotation.order='YXZ';camera.position.set(anchor.position.x,anchor.position.y+anchor.eyeHeight,anchor.position.z);camera.lookAt(anchor.lookTarget.x,anchor.lookTarget.y,anchor.lookTarget.z);camera.updateMatrixWorld?.(true);
  active.cameraPose={...anchor.position,yaw:camera.rotation.y,pitch:camera.rotation.x,eyeHeight:anchor.eyeHeight};
  active.descriptor.anchor=clone(anchor);active.descriptor.cameraApplied=true;active.descriptor.readiness={geometryReady:true,cameraApplied:true,token:clone(active.token),environmentId:active.setId,anchorId:id};return clone(anchor);
 }
 async function enterSet({setId,anchorId,period,actors=[],token,collisionOnly=false,hordeDensity,timedBicycle=false,fieldGame=null,morgue=false,morgueContinuation=false,...rest}){
  if(disposed)throw new Error('V4 view disposed');if(!token||!Number.isInteger(token.runId)||!Number.isInteger(token.entryId)||!/^CF-S(?:0[1-9]|[12][0-9]|3[0-2])$/.test(token.sceneId))throw new Error('Invalid V4 token');
  const preparedHome=setId==='V4_DARLENE_HOME'&&same(token,active?.token)?active.preparedHome:null;
  if(preparedHome)active.preparedHome=null;
  if(active)releaseSet(active.token);const generation=++serial,scene=scenes[token.sceneId];
  const carriedMorgue=morgue&&morgueContinuation&&retainedMorgue?.runId===token.runId?retainedMorgue:null;
  if(retainedMorgue&&!carriedMorgue)retainedMorgue.helper.dispose();retainedMorgue=null;
  const carriedHome=setId==='V4_DARLENE_HOME'&&token.sceneId==='CF-S07'&&retainedHome?.runId===token.runId?retainedHome.helper:null;
  if(retainedHome&&!carriedHome)retainedHome.helper.dispose();retainedHome=null;
  if(fieldGame&&setId==='CORNFIELD'){
   const {x,z,yaw,pitch}=fieldGame.player,eyeHeight=fieldGame.unarmed?WOODLAND_LAYOUT.eyeHeight:GAME_CONFIG.player.eyeHeight;
   const anchor={id:anchorId,position:{x,y:0,z},lookTarget:{x:x-Math.sin(yaw),y:eyeHeight,z:z-Math.cos(yaw)},eyeHeight};
   const entry={token:clone(token),custom:true,setId,cameraPose:{x,y:0,z,yaw,pitch,eyeHeight},
    descriptor:{setId,period,anchor,colliders:[],interactionTargets:[],ready:false}};
   active=entry;
   try{
    if(!await bindCornRun(token,fieldGame))throw new Error('Cornfield entry superseded');
    if(['CF-S18','CF-S19'].includes(token.sceneId)&&!collisionOnly){
     const cast=await base.preparePatrolCast();
     if(active!==entry||disposed){cast.dispose();throw Error('Patrol cast entry superseded');}
     entry.patrolCast=cast;
    }
    entry.descriptor.ready=true;return frame();
   }catch(error){if(active===entry)releaseSet(token);throw error;}
  }
  if(!customIds.has(setId)){
   const baseToken={...token,sceneId:scene?.source_scene_id||token.sceneId};const entry={token:clone(token),baseToken,custom:false,setId,eyeOverride:Number.isFinite(scene?.eye_height)?scene.eye_height:null};active=entry;
   const openingCompanion=['CF-S03','CF-S04'].includes(token.sceneId);
   const sourceActors=actors.length?actors:(token.sceneId==='CF-S03'&&setId==='FARM_FRONT'?[{role:'MIKE',anchorId:'MIKE_FRONT'},{role:'STANLEY',anchorId:'STANLEY_FRONT'}]:[]);
   const visibleActors=openingCompanion?sourceActors.map(a=>String(a.role).toUpperCase()==='MIKE'?{...a,role:'CLARENCE',anchorId:token.sceneId==='CF-S04'?'CLARENCE_INTERVIEW':a.anchorId}:a):sourceActors;
   const encounterKind=token.sceneId==='CF-S21'?'revelation':scene?.encounter_kind;
   try{const result=await base.enterSet({setId,anchorId,period,actors:visibleActors,token:baseToken,collisionOnly,encounterKind,v4SceneId:token.sceneId,...rest});if(disposed||active!==entry||serial!==generation)throw new Error('V4 view entry superseded');
    if(!collisionOnly&&['patrol','randall'].includes(scene?.encounter_kind)){
     const ambushers=scene.encounter_kind==='randall'?base.creatureActors():[];
     entry.overlay=createHorrorSet({kind:scene.encounter_kind,ambushers,patrolBounds:result.bounds});
     result.group.add(entry.overlay.group);
    }
    if(!collisionOnly&&encounterKind==='revelation'){
     entry.revelation=createCreatureRevelation(result.group,base.creatureActors(),{getQuality:options.getQuality,density:hordeDensity});
     entry.echo=createClassroomEcho(options.getCorn);
    }
    if(entry.eyeOverride&&camera?.position){camera.position.y=result.anchor.position.y+entry.eyeOverride;camera.updateMatrixWorld?.(true);}return publicFrame(result);
   }catch(error){if(active===entry)releaseSet(token);throw error;}
  }
  const home=setId==='V4_DARLENE_HOME'?(preparedHome||carriedHome||createDarleneHome()):null;
  const group=home?.group||carriedMorgue?.group||new THREE.Scene();
  if(!home){group.name=`${setId} native V4`;group.background=new THREE.Color(setId==='V4_WOODLAND'?0x050b0e:0x17191a);}
  let helper;
  if(setId==='V4_WOODLAND'){
   const layout=timedBicycle?BICYCLE_FIELD_LAYOUT:WOODLAND_LAYOUT;
   const forest=timedBicycle?await options.prepareForestAssets?.():null;
   if(disposed||serial!==generation)throw Error('Woodland entry superseded');
   group.background.set(0x101a18);group.fog=new THREE.FogExp2(0x101a18,.065);helper=createWoodlandView({THREE,parent:group,layout,assetBindings:options.assetBindings,getCorn:options.getCorn,forest});
   const anchor={id:anchorId||'WOODLAND_START',position:{...layout.spawn,y:0},lookTarget:{x:0,y:.95,z:0},eyeHeight:.95};helper.anchor=anchor;helper.anchors=[anchor];helper.targets=[helper.interactionTarget];
  }else if(setId==='V4_SCHOOL'){
   helper=createSchoolSet({assetBindings:collisionOnly?undefined:options.assetBindings});group.add(helper.group);const sourceAnchor=scene?.encounter_kind==='schoolSetup'?helper.setupAnchor:helper.anchor;helper.anchor={...sourceAnchor,id:anchorId||'SCHOOL_START'};helper.anchors=[helper.anchor,{...helper.setupAnchor,id:'SCHOOL_CLASSROOM'}];helper.targets=[];
  }else if(setId==='V4_SCHOOL_HALL'){
   group.background.set(0x232624);group.fog=new THREE.FogExp2(0x232624,.047);
   helper=createSchoolHallSet({assetBindings:collisionOnly?undefined:options.assetBindings});group.add(helper.group);
   helper.anchor.id=anchorId||'SCHOOL_HALL_START';helper.anchors=[helper.anchor];helper.targets=[];
  }else if(setId==='V4_WAYNE'){
   helper=morgue?carriedMorgue?.helper||createMorgueView():createHorrorSet({kind:'wayne'});if(!carriedMorgue)group.add(helper.group);if(anchorId)helper.anchor={...helper.anchor,id:anchorId};helper.anchors=[helper.anchor];helper.targets=helper.targets||helper.interactionTargets||[];
  }else if(home){helper=home;
  }else{helper=createV4BedtimeSet(THREE);group.add(helper.group);if(!Array.isArray(helper.anchors))helper.anchors=Object.entries(helper.anchors).map(([id,a])=>({id,...a}));if(!helper.anchor)helper.anchor=helper.anchors.find(a=>a.id===anchorId)||helper.anchors[0];}
  const colliders=typeof helper.colliders==='function'?helper.colliders():helper.colliders||[];
  active={token:clone(token),custom:true,setId,morgue,helper,group,descriptor:{setId,period,token:clone(token),group,colliders,bounds:helper.bounds,interactionTargets:helper.targets||helper.interactionTargets||[],collisionRadius:.25,missingAssets:[],ready:false,requiresVisualQA:true,assetStatus:[{kind:'native-geometry',status:'BUILT_NOT_RENDER_VERIFIED'}]}};
  if(carriedHome)active.descriptor.continuousHomecoming=true;
  try{
   setAnchor(anchorId||helper.anchor.id);
   if(fieldGame&&!await bindCornRun(token,fieldGame))throw new Error('Cornfield entry superseded');
   active.descriptor.ready=true;return frame();
  }catch(error){releaseSet(token);throw error;}
 }
 function inward(p){return {...p,token:active.baseToken,...(active.eyeOverride&&p.player?{eyeHeight:base.frame().anchor.eyeHeight}:{})};}
 function canPlaceBody(p){if(!active||disposed||!same(p?.token,active.token))return false;if(!active.custom){if(active.eyeOverride&&Math.abs(p.eyeHeight-active.eyeOverride)>1e-6)return false;if(active.token.sceneId==='CF-S21'){if(!p.player)return false;const a=base.frame()?.anchor?.position;if(!a||Math.hypot(p.player.x-a.x,p.player.z-a.z)>1e-6)return false;}return base.canPlaceBody(inward(p));}
  const body=p.player,anchor=active.descriptor.anchor;
  if(!body||!['x','y','z','yaw','pitch'].every(k=>Number.isFinite(body[k]))||Math.abs(body.pitch)>Math.PI/2||!Number.isFinite(p.eyeHeight))return false;
  const homeArrival=active.setId==='V4_DARLENE_HOME'&&active.token.sceneId==='CF-S06';
  if(homeArrival){
   if(body.y<-.02||body.y>DARLENE_HOME.floor||p.eyeHeight<.95||p.eyeHeight>1.36)return false;
  }else if(Math.abs(body.y-anchor.position.y)>=1e-6||Math.abs(p.eyeHeight-anchor.eyeHeight)>=1e-6)return false;
  if(active.setId==='V4_SCHOOL_HALL'&&active.fieldGame){
   const game=active.fieldGame;
   return canOccupyMaze(game.maze,body.x,body.z,game.player.radius,blocksFor(game));
  }
  if(active.token.sceneId==='CF-S32')return Math.hypot(body.x-anchor.position.x,body.z-anchor.position.z)<1e-6;
  return canOccupy(body,{bounds:active.descriptor.bounds,colliders:active.descriptor.colliders},.25);
 }
 function render(p,{draw=true}={}){
  if(p?.encounterOptions)p={...p,...p.encounterOptions,reduced:p.encounterOptions.reducedEffects??p.reduced};
  if(!active||disposed||!same(p?.token,active.token))return false;
  const snapshot=p.encounterSnapshot||p.encounter||p.v4Snapshot||{};
  active.contactCamera=null;
  if(active.echo&&p.reveal?.classroomEcho&&p.time>=CREATURE_CLASSROOM_ECHO.glimpse&&p.time<CREATURE_CLASSROOM_ECHO.return){
   const echo=active.echo,a=echo.anchor,age=p.time-CREATURE_CLASSROOM_ECHO.glimpse,field=age>=CREATURE_CLASSROOM_ECHO.fieldAge;
   const yaw=-1.94-(p.reduced?0:THREE.MathUtils.clamp((age-.4)*.18,0,.25));
   camera.position.set(a.position.x-(p.reduced?.45:.45+.26*Math.min(age,1.8)),.90,a.position.z-.21);
   camera.rotation.set(p.reduced?.03:field?.12:.07,yaw,0,'YXZ');
   camera.updateMatrixWorld?.(true);
   active.contactCamera={x:camera.position.x,y:0,z:camera.position.z,yaw,pitch:camera.rotation.x,eyeHeight:.90};
   if(draw&&renderer){echo.update(age,!!p.reduced);renderer.render(echo.scene,camera);drawFade(Math.max(0,1-age/.22,(p.time-(CREATURE_CLASSROOM_ECHO.return-.25))/.25));}
   return true;
  }
  if(draw&&active.echo&&p.time>=CREATURE_CLASSROOM_ECHO.complete){
   active.echo.dispose();active.echo=null;
  }
  if(p.fieldVisible&&active.fieldGame){
   const body=active.fieldGame.player;
   let castVisible=false;
   if(active.patrolCast){
    if(snapshot.cinematic){active.patrolCast.update(snapshot.cinematic,{time:snapshot.cinematic.seconds,reduced:!!p.reduced,speechLine:p.speechLine});castVisible=true;}
    else if(['retreat','medic','complete'].includes(snapshot.phase)){
     const origin=p.player,yaw=origin.yaw,forward={x:-Math.sin(yaw),z:-Math.cos(yaw)},right={x:Math.cos(yaw),z:-Math.sin(yaw)};
     const approach=snapshot.phase==='retreat'?THREE.MathUtils.smoothstep(snapshot.phaseTime,0,.85):1;
     const bradRange=THREE.MathUtils.lerp(4.4,2.2,approach),dogRange=bradRange+.5;
     const brad={x:origin.x+forward.x*bradRange+right.x*.65,z:origin.z+forward.z*bradRange+right.z*.65,yaw:yaw+Math.PI,gait:approach<1?1:0,distance:2.2*approach};
     const dog={x:origin.x+forward.x*dogRange-right.x*.7,z:origin.z+forward.z*dogRange-right.z*.7,yaw:yaw+Math.PI,gait:approach<1?1:0,distance:2.2*approach};
     active.patrolCast.pile.visible=false;
     active.patrolCast.update({brad,dog,visible:true},{time:p.time,reduced:!!p.reduced,speechLine:p.speechLine});castVisible=true;
    }
   }
   if(draw&&options.renderCornRun){
    const school=active.setId==='V4_SCHOOL_HALL';
    options.renderCornRun(active.fieldGame,!!p.reduced,{
     eyeHeight:p.eyeHeight,bike:p.fieldBike,biteAge:castVisible&&!snapshot.cinematic?null:p.fieldBiteAge,cast:castVisible?active.patrolCast?.group:null,cinematic:!!snapshot.cinematic||castVisible,
     school,schoolExit:school&&snapshot.exitUnlocked,schoolScare:school&&['scream','rush'].includes(snapshot.phase)
    });
    drawFade(p.fade);
   }
   else{camera.position.set(body.x,p.eyeHeight,body.z);camera.rotation.set(body.pitch,body.yaw,0,'YXZ');camera.updateMatrixWorld?.(true);}
   active.contactCamera={x:camera.position.x,y:camera.position.y-p.eyeHeight,z:camera.position.z,yaw:camera.rotation.y,pitch:camera.rotation.x,eyeHeight:p.eyeHeight};
   return true;
  }
  if(active.token.sceneId==='CF-S19'&&p.player&&snapshot.contact){
   active.overlay?.update(snapshot,{player:p.player,time:p.time||0,reducedEffects:!!p.reduced,speechLine:p.speechLine});
   const result=base.prepare(inward(p));
   if(!result)return false;
   const origin=snapshot.contact,seconds=snapshot.phaseTime||0;
   const ankle=origin.attacker==='flanker',medic=snapshot.phase==='medic';
   const fall=ankle?THREE.MathUtils.clamp((snapshot.elapsed-origin.at)/.30,0,1):0;
   const yawOffset=Math.atan2(Math.sin(p.player.yaw-origin.yaw),Math.cos(p.player.yaw-origin.yaw));
   const lookAtBrad=medic?THREE.MathUtils.clamp(seconds/.36,0,1):0;
   camera.position.y-=.58*fall;
   camera.position.x+=Math.sin(origin.yaw)*.24;
   camera.position.z+=Math.cos(origin.yaw)*.24;
   camera.rotation.y=origin.yaw-.73*lookAtBrad+THREE.MathUtils.clamp(yawOffset,-.14,.14);
   camera.rotation.x=THREE.MathUtils.lerp(ankle?-.62*fall:-.22,.16,lookAtBrad)+THREE.MathUtils.clamp(p.player.pitch,-.08,.08);
   if(!p.reduced&&snapshot.phase==='grab')camera.rotation.z=Math.sin(seconds*15)*.022*(snapshot.struggleFeedback||0);
   camera.updateMatrixWorld?.(true);
   active.contactCamera={x:camera.position.x,y:camera.position.y-p.eyeHeight,z:camera.position.z,yaw:camera.rotation.y,pitch:camera.rotation.x,roll:camera.rotation.z,eyeHeight:p.eyeHeight};
   if(!draw)return true;
   const drawn=base.render({...inward(p),player:undefined});drawFade(p.fade);return drawn;
  }
  if(!active.custom){active.overlay?.update(snapshot,{player:p.player,time:p.time||0,reducedEffects:!!p.reduced,speechLine:p.speechLine});if(draw)active.revelation?.update(p);let result;if(active.eyeOverride&&p.player){if(!canPlaceBody(p))throw new Error('V4 fixed POV body/eye contract failed');
   if(active.token.sceneId==='CF-S21')p={...p,player:{...p.player,yaw:Math.max(-.38,Math.min(.38,p.player.yaw)),pitch:Math.max(-.24,Math.min(.27,p.player.pitch))}};
   result=base.prepare(inward(p));camera.position.y=p.player.y+active.eyeOverride;camera.updateMatrixWorld?.(true);if(draw)result=base.render({...inward(p),player:undefined});}else result=draw?base.render(inward(p)):base.prepare(inward(p));if(draw){
    const fade=p.reveal?.classroomEcho&&p.time>=CREATURE_CLASSROOM_ECHO.return&&p.time<CREATURE_CLASSROOM_ECHO.complete?
     1-(p.time-CREATURE_CLASSROOM_ECHO.return)/(CREATURE_CLASSROOM_ECHO.complete-CREATURE_CLASSROOM_ECHO.return):
     p.reveal?.classroomEcho&&p.time<CREATURE_CLASSROOM_ECHO.glimpse?Math.max(0,(p.time-CREATURE_CLASSROOM_ECHO.glimpse+.22)/.22):0;
    drawFade(Math.max(p.fade||0,fade));
   }return result;}
  const helper=active.helper;
  if(active.setId==='V4_SCHOOL'){
   active.descriptor.colliders=helper.colliders(snapshot.doors,snapshot.exitUnlocked);
   helper.update(snapshot,{phase:p.phase||(scenes[active.token.sceneId]?.encounter_kind==='schoolSetup'?'normal':'nightmare'),time:p.time||0,reducedMotion:!!p.reduced,transition:p.schoolTransition,bell:p.schoolBell,leaving:active.token.sceneId==='CF-S10'});
  }else if(active.setId==='V4_SCHOOL_HALL'){
   active.descriptor.colliders=helper.colliders(snapshot.exitUnlocked);
   helper.update(snapshot,{phase:p.phase,time:p.time,reducedMotion:!!p.reduced,player:p.player});
  }else if(active.setId==='V4_WAYNE'){if(active.morgue)active.descriptor.colliders=helper.colliders(snapshot);helper.update(snapshot,{player:p.player,time:p.time||0,reducedEffects:!!p.reduced,prelude:!!p.prelude});}
  else if(active.setId==='V4_DARLENE_HOME')helper.update?.(p);
  else if(active.setId==='BEDTIME_HOME')helper.update?.({sceneId:active.token.sceneId,returnStartedAt:p.bedtimeReturnStarted,returnedToBed:p.returnedToBed,closetCheckAt:p.closetCheckAt,player:p.player,time:p.time||0,speechLine:p.speechLine,reducedEffects:!!p.reduced});
  let pose=p.player,eye=p.eyeHeight??active.descriptor.anchor.eyeHeight,eyeDrop=0;
  if(active.token.sceneId==='CF-S07'&&pose&&!p.reduced){
   const time=p.time||0,glance=THREE.MathUtils.smoothstep(time,0,.48)*(1-THREE.MathUtils.smoothstep(time,1.25,2.15));
   pose={...pose,pitch:THREE.MathUtils.lerp(pose.pitch,-.70,glance)};
  }
  const classroomReturn=['V4_SCHOOL','V4_SCHOOL_HALL'].includes(active.setId)&&p.phase==='reorientation';
  if(classroomReturn){const a=helper.setupAnchor,dx=a.lookTarget.x-a.position.x,dz=a.lookTarget.z-a.position.z;pose={...a.position,yaw:Math.atan2(-dx,-dz),pitch:Math.atan2(a.lookTarget.y-a.position.y-a.eyeHeight,Math.hypot(dx,dz))};eye=a.eyeHeight;}
  if(active.setId==='V4_WOODLAND'){
   const safeSnapshot={state:'searching',elapsed:0,escapeElapsed:0,enemy:{...WOODLAND_LAYOUT.enemySpawn},...snapshot};
   eyeDrop=THREE.MathUtils.clamp(safeSnapshot.cameraDrop||0,0,.24)*(p.reduced?.35:1);
   const ride=helper.update(safeSnapshot,{player:p.player,flashlight:p.flashlight!==false,reduced:!!p.reduced,eyeDrop});
   if(ride){pose={...ride.position,yaw:ride.yaw,pitch:ride.pitch};eye=ride.eyeHeight;}
  }
  if(active.morgue)eyeDrop=Math.min(.16,snapshot.cameraDrop||0);
  if(pose){
   const cinematic=active.setId==='V4_WOODLAND'&&['mounted','escaped'].includes(snapshot.state);
   if(!cinematic&&!classroomReturn&&!canPlaceBody({...p,player:pose,eyeHeight:eye}))throw new Error('V4 camera outside safe body contract');
   if(!camera?.position?.set||!camera?.rotation?.set)throw new Error('Existing camera required');camera.position.set(pose.x,pose.y+eye-eyeDrop,pose.z);camera.rotation.set(pose.pitch,pose.yaw,0,'YXZ');camera.updateMatrixWorld?.(true);active.cameraPose={...pose,eyeHeight:eye-eyeDrop};
  }
  if(draw&&renderer){
   if(active.setId==='V4_WAYNE'&&snapshot.phase==='fatal'){
    renderer.setClearColor?.(0x000000,1);
    renderer.clear();
   }else{
    renderer.render(active.group,camera);
    drawFade(active.setId==='V4_WAYNE'&&snapshot.phase==='capture'?Math.max(p.fade||0,THREE.MathUtils.clamp((snapshot.captureProgress-.78)/.22,0,1)):p.fade);
   }
  }
  return true;
 }
 function setCue(event){if(!active||!same(event?.token,active.token))return false;if(!active.custom)return base.setCue({...event,token:active.baseToken});active.descriptor.cue={cueId:event.cueId,lineId:event.lineId||null};return true;}
 return {enterSet,setAnchor,setCue,frame,render,prepareHomecoming,bindCornRun,releaseCornRun,combatEvent:options.combatEvent,groundHeight:(x,z)=>active&&['FARM_FRONT','FARM_YARD','SEARCH_TRAIL'].includes(active.setId)?wetGroundHeight(x,z):0,prepare:p=>render(p,{draw:false}),canPlaceBody,releaseSet,assetCacheDiagnostics:()=>base.assetCacheDiagnostics(),dispose(){if(disposed)return;if(active)releaseSet(active.token);retainedMorgue?.helper.dispose();retainedMorgue=null;retainedHome?.helper.dispose();retainedHome=null;disposed=true;serial++;base.dispose();fadeLayer?.geometry.dispose();fadeLayer?.material.dispose();fadeLayer=null;}};
}
export {createV31View as createV4View};
