import * as THREE from 'three';
import {paintedFinish,softPatch} from './ps2-style.js';
import {CREATURE_CLASSROOM_ECHO,SAFE_LOWER_SECONDS} from './cf-v4-finale.js';
import {PATROL_LANDMARK,SEARCH_TRAIL_BOUNDS,patrolLead} from './cf-v4-patrol-layout.js';
import {sampleCrawlingHand,sampleWayneHandPath,RANDALL_AMBUSH_SITE} from './cf-v4-scripted-horror.js';
import {wetGroundHeight} from './environment-materials.js';
import {sampleSpeech} from './prologue-speech.js';
import {createSchoolSet} from './cf-v4-school-set.js';

const unit=value=>Math.max(0,Math.min(1,value));

// Tapered sections along -Z. Nails, creases and skin share one draw per joint.
export function createV4CrawlingHand({color=0x747875,gray=color===0x747875} = {}) {
  const root=new THREE.Group();root.name='V4_GRAY_HAND';
  const material=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.92});
  const geometries=new Set(),fingers=[];
  const skin=new THREE.Color(color),crease=skin.clone().multiplyScalar(gray?.37:.7);
  const vein=new THREE.Color(0x454c51),nail=new THREE.Color(gray?0x99896f:0xb9876d);
  function section(name,parent,x,y,z,rings,detail){
    const pos=[],rgb=[];
    function tri(a,b,c,col){pos.push(...a,...b,...c);for(let i=0;i<3;i++)rgb.push(col.r,col.g,col.b);}
    const pt=([l,w,h],i)=>[w*Math.cos(i*Math.PI/4),h*Math.sin(i*Math.PI/4),-l];
    for(let n=1;n<rings.length;n++){
      const r=rings[n-1],s=rings[n];
      for(let i=0;i<8;i++){
        const tint=(s[3]||skin).clone().multiplyScalar(i<4?1.05-i*.04:.69);
        const a=pt(r,i),b=pt(r,i+1),c=pt(s,i+1),d=pt(s,i);
        tri(a,d,c,tint);tri(a,c,b,tint);
      }
    }
    detail?.(tri);
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));geo.computeVertexNormals();geometries.add(geo);
    const mesh=new THREE.Mesh(geo,material);mesh.position.set(x,y,z);mesh.name=name;mesh.receiveShadow=true;
    parent.add(mesh);return mesh;
  }
  const palm=section('palm',root,0,.045,.15,[[0,0,0],[.012,.042,.024,crease],[.07,.049,.029],[.15,.081,.033],[.212,.084,.031],[.24,.069,.022],[.25,0,0]],tri=>{
    for(let i=0;i<4;i++){
      const x=-.056+i*.038,k=x*.44;
      tri([k,.032,-.079],[x-.006,.034,-.209],[x+.006,.034,-.209],skin.clone().multiplyScalar(1.27));
      if(gray){
        tri([k,.036,-.082],[x-.008,.035,-.175],[x-.012,.035,-.166],vein);
        tri([x-.01,.036,-.17],[x+.012,.036,-.151],[x-.002,.036,-.16],crease);
      }
    }
  });
  for(let i=0;i<5;i++){
    const thumb=i===0,L=[.101,.144,.164,.148,.117][i],w=[.021,.018,.0185,.017,.014][i];
    const finger=new THREE.Group();finger.name='finger-'+i;
    finger.position.set(thumb?-.062:-.057+(i-1)*.038,0,thumb?-.145:-.226+(i===4?.014:0));
    finger.rotation.y=[1.02,.16,.025,-.09,-.24][i];palm.add(finger);
    const len=L*.56;
    section('proximal',finger,0,0,0,[[-.01,0,0],[0,w*1.1,w*1.3],[.019,w,w],[len*.79,w*.77,w*.82],[len*.84,w*.82,w*.93,crease],[len,w,w],[len+.006,0,0]]);
    const tip=new THREE.Group();tip.position.z=-len;finger.add(tip);
    const l=L-len;
    section('distal',tip,0,0,0,[[-.006,0,0],[0,w,w],[l*.38,w*.8,w*.82],[l*.43,w*.83,w*.86,crease],[l*.88,w*.72,w*.71],[l,0,0]],tri=>{
      const h=w*.9,a=[-w*.57,h,-l*.55],b=[w*.57,h,-l*.55],c=[w*.42,h*.79,-l*.95],d=[-w*.47,h*.79,-l*(gray?.84:.95)];
      tri(a,b,c,nail);tri(c,d,a,nail);
      if(gray)tri([0,h,-l*.62],[w*.24,h,-l*.9],[w*.1,h,-l*.96],vein);
    });
    fingers.push({finger,tip});
  }
  let disposed=false;
  function update({activeSeconds=0,moving=false,captureProgress=0,reducedEffects=false,position=null,yaw=0}={}) {
    if(disposed)return;
    const pose=sampleCrawlingHand(activeSeconds,{captureProgress,reducedEffects});
    if(position&&['x','y','z'].every(k=>Number.isFinite(position[k])))root.position.set(position.x,position.y,position.z);
    root.rotation.y=Number.isFinite(yaw)?yaw:0;
    root.rotation.x=moving?pose.lunge*.85:0;
    for(let i=0;i<fingers.length;i++) {
      const bend=moving?.14+pose.fingers[i]*.5+(gray&&!reducedEffects?.31*Math.sin(activeSeconds*12+i*2.45):0):.02;
      fingers[i].finger.rotation.x=bend;
      fingers[i].tip.rotation.x=moving?-.65-.46*Math.max(0,bend)-captureProgress*.38:-.28;
    }
    palm.position.y=.045+(moving&&!reducedEffects?.007*Math.sin(activeSeconds*12):0);
    palm.rotation.z=moving&&!reducedEffects?.07*Math.sin(activeSeconds*6):0;
    root.userData.v4Hand={moving,pose,requiresVisualQA:true};
    return pose;
  }
  function dispose() {
    if(disposed)return;disposed=true;root.removeFromParent();
    for(const g of geometries)g.dispose();material.dispose();
  }
  update();return {root,update,dispose};
}

// Native functional encounter staging. Patrol props use existing SEARCH_TRAIL
// world coordinates and do not create a replacement cornfield or gameplay loop.
export function createHorrorSet({kind='wayne',ambushers=[],patrolBounds=SEARCH_TRAIL_BOUNDS} = {}) {
  if(!['wayne','patrol','randall','hand'].includes(kind))throw new TypeError('Unknown horror set');
  const group=new THREE.Group();group.name=`V4_${kind.toUpperCase()}_SET`;
  const geometries=new Set(),materials=new Map(),colliders=[],cleanups=[];
  let disposed=false;
  function material(color){if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color,roughness:.92}));return materials.get(color);}
  function box(name,w,h,d,x,y,z,color=0x747875,solid=false,parent=group){
    const g=new THREE.BoxGeometry(w,h,d);geometries.add(g);const m=new THREE.Mesh(g,material(color));m.name=name;m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);
    if(solid)colliders.push({id:name,minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});return m;
  }
  function sphere(name,r,x,y,z,color,parent=group){const g=new THREE.IcosahedronGeometry(r,1);geometries.add(g);const m=new THREE.Mesh(g,material(color));m.name=name;m.position.set(x,y,z);parent.add(m);return m;}
  const hand=createV4CrawlingHand();cleanups.push(()=>hand.dispose());group.add(hand.root);
  let bounds,anchor,interactionTargets=[],brad=null,dog=null,coolerHinge=null,pistol=null,bradMouth=null,encounterLight=null,shotLight=null;
  let handScuffs=null;
  const scuffTimes=[4.5,8,11.5,15,18.5,22,25.5];
  const bradLegs=[],dogLegs=[];
  if(kind==='wayne') {
    bounds={x:[-3.7,3.7],z:[-5.7,3.7]};
    anchor={id:'WAYNE_LAB_ENTRY',position:{x:0,y:0,z:2.8},lookTarget:{x:0,y:.9,z:.2},eyeHeight:1.58};
    box('lab floor',8,.12,10,0,-.06,-1,0x777c75);
    box('lab ceiling',8,.12,10,0,2.85,-1,0xc4c2ad);
    for(const x of [-4,4])box('outer lab wall',.15,2.8,10,x,1.4,-1,0xa1aaa1,true);
    for(const z of [-6,4])box('outer lab end',8,2.8,.15,0,1.4,z,0xa1aaa1,true);
    // Main lab z>-1, connector -3<z<-1, bathroom z<-3. Two
    // offset openings make hiding spatially readable without a maze subsystem.
    box('lab divider left',3,2.8,.14,-2.5,1.4,-1,0xa1aaa1,true);
    box('lab divider right',3,2.8,.14,2.5,1.4,-1,0xa1aaa1,true);
    box('lab door lintel',2,.6,.14,0,2.5,-1,0xa1aaa1);
    box('bathroom divider left',5,2.8,.14,-1.5,1.4,-3,0xb8b9ac,true);
    box('bathroom divider right',1,2.8,.14,3.5,1.4,-3,0xb8b9ac,true);
    box('bathroom lintel',2,.6,.14,2,2.5,-3,0xb8b9ac);
    box('examination table',1.5,.10,.9,0,.83,.25,0x8a9690,true);
    for(const x of [-.65,.65])for(const z of [-.1,.6])box('table leg',.07,.8,.07,x,.4,z,0x535d59);
    box('transport cooler',.48,.30,.36,0,1.03,.25,0xadb9b1);
    coolerHinge=new THREE.Group();coolerHinge.position.set(0,1.20,.055);group.add(coolerHinge);
    box('cooler lid',.51,.05,.39,0,0,.195,0x435952,false,coolerHinge);
    box('case notebook',.24,.025,.30,.5,.90,.25,0xc1bd9d);
    box('examination overhead lamp',.65,.10,.38,0,2.4,.25,0xe5dec0);
    box('storage cabinet',.7,1.65,1,-3.45,.825,1.8,0x697970,true);
    box('bathroom sink',.65,.95,.55,-2.8,.475,-5.2,0xc2c4bb,true);
    box('sink backing',.75,.65,.04,-2.8,1.38,-5.68,0x84958e);
    box('toilet base',.55,.5,.72,.3,.25,-5.2,0xc2c4bb,true);
    box('toilet tank',.6,.65,.25,.3,.68,-5.55,0xc2c4bb);
    box('bathroom concealment fixture',.8,1.45,.8,3.15,.725,-4.85,0x737d74,true);
    const light=new THREE.HemisphereLight(0xe8e3c9,0x333a38,1.6);group.add(light);
    const scuffGeometry=new THREE.BoxGeometry(.045,.002,.19);
    geometries.add(scuffGeometry);
    handScuffs=new THREE.InstancedMesh(scuffGeometry,material(0x505852),scuffTimes.length);
    handScuffs.name='Hand trail scuffs';
    const scratch=new THREE.Object3D();
    for(const [index,time] of scuffTimes.entries()){
      const p=sampleWayneHandPath(time),next=sampleWayneHandPath(time+.1);
      scratch.position.set(p.x,.004,p.z);
      scratch.rotation.y=Math.atan2(next.x-p.x,next.z-p.z)+.22;
      scratch.updateMatrix();
      handScuffs.setMatrixAt(index,scratch.matrix);
    }
    handScuffs.computeBoundingSphere();
    handScuffs.count=0;group.add(handScuffs);
    cleanups.push(()=>handScuffs.dispose());
    interactionTargets=[{id:'wayne-container',action:'examine-container',position:{x:0,y:1,z:.25},proximityPoint:{x:0,y:0,z:1.2},radius:1.25}];
    hand.update({position:{x:0,y:1.19,z:.25}});
  } else {
    bounds=patrolBounds;
    anchor={id:'RANDALL_PATROL',position:{x:24,y:0,z:7},lookTarget:{x:27,y:1.58,z:10},eyeHeight:1.58};
    // The containing view supplies original cornfield geometry and terrain.
    hand.root.visible=kind==='hand';
    hand.update({position:{x:28.7,y:.03,z:9.4}});
    if(kind==='patrol'){
      const {x,z}=PATROL_LANDMARK,y=wetGroundHeight(x,z);
      const stake=box('Split field marker',.085,1.15,.08,x,y+.575,z,0x60554a);
      stake.rotation.z=-.11;
      const cloth=box('Torn cloth on field marker',.19,.12,.02,x+.04,y+1.02,z,0xafae8a);
      cloth.rotation.set(.17,.7,-.32);
    }
    if(kind!=='hand'){
      brad=new THREE.Group();brad.name='BRAD_IRIS';group.add(brad);
      box('Brad uniform torso',.43,.6,.24,0,1.12,0,0x263c4d,false,brad);
      sphere('Brad face',.15,0,1.59,0,0xa98268,brad);
      bradMouth=box('Brad mouth',.072,.016,.013,0,1.54,-.134,0x392523,false,brad);
      box('Brad cap',.34,.1,.3,0,1.75,0,0x263c4d,false,brad);
      box('Brad cap brim',.29,.033,.16,0,1.72,-.18,0x263c4d,false,brad);
      for(const x of [-.058,.058])box('Brad eye',.034,.017,.014,x,1.61,-.128,0x332b24,false,brad);
      for(const side of [-1,1]){
        const leg=new THREE.Group();leg.position.set(side*.11,.81,0);brad.add(leg);bradLegs.push(leg);
        box('Brad leg',.14,.7,.15,0,-.35,0,0x263c4d,false,leg);
        box('Brad shoe',.16,.1,.28,0,-.74,-.045,0x252422,false,leg);
        const arm=new THREE.Group();arm.position.set(side*.29,1.38,0);brad.add(arm);
        box('Brad arm',.12,.6,.12,0,-.3,0,0x263c4d,false,arm);
        if(side===1){pistol=box('Brad service pistol',.08,.14,.24,0,-.63,-.05,0x262727,false,arm);pistol.visible=false;}
      }
      dog=new THREE.Group();dog.name='OLIVE_BLOODHOUND_NATIVE';group.add(dog);
      box('Olive body',.32,.35,.65,0,.45,0,0x805d3d,false,dog);
      box('Olive head',.25,.3,.32,0,.62,-.43,0x805d3d,false,dog);
      box('Olive muzzle',.2,.13,.20,0,.53,-.64,0x352b23,false,dog);
      for(const side of [-1,1]){
        box('Olive drooping ear',.08,.36,.19,side*.17,.49,-.42,0x563f2c,false,dog);
        for(const z of [-.25,.25]){
          const leg=new THREE.Group();leg.position.set(side*.12,.34,z);dog.add(leg);dogLegs.push(leg);
          box('Olive leg',.08,.34,.09,0,-.17,0,0x805d3d,false,leg);
        }
      }
      if(kind==='randall'){
        encounterLight=new THREE.PointLight(0xc6d4c0,1.9,6,2);group.add(encounterLight);
        shotLight=new THREE.PointLight(0xffb478,0,4,2);group.add(shotLight);
      }
      brad.position.set(25.2,0,7.2);dog.position.set(25.7,0,7.6);
    }
  }
  function update(snapshot={}, {player=null,reducedEffects=false,time=0,prelude=false,speechLine=null}={}) {
    if(disposed)return;
    if(kind==='wayne'){
      const elapsed=Number.isFinite(snapshot.elapsed)?snapshot.elapsed:0;
      const phase=snapshot.phase||'prelude';const hunting=!prelude&&['hunt','capture'].includes(phase);
      if(!hunting)handScuffs.count=0;
      else{
       while(handScuffs.count>0&&scuffTimes[handScuffs.count-1]>elapsed)handScuffs.count--;
       while(handScuffs.count<scuffTimes.length&&scuffTimes[handScuffs.count]<=elapsed)handScuffs.count++;
      }
      const target=player&&Number.isFinite(player.x)&&Number.isFinite(player.z)?player:{x:2,z:-4};
      const base=sampleWayneHandPath(elapsed);
      if(phase==='capture'){
        const progress=snapshot.captureProgress||0, approach=unit(progress/.72);
        const path=[base];
        if(target.z>-3)path.push({x:2,z:-3});
        if(target.z>-1)path.push({x:0,z:-1});
        const yaw=target.yaw||0;
        path.push({x:target.x-Math.sin(yaw)*.36,z:target.z-Math.cos(yaw)*.36});
        const step=approach*(path.length-1), index=Math.min(path.length-2,Math.floor(step)),from=path[index],to=path[index+1];
        base.x=THREE.MathUtils.lerp(from.x,to.x,step-index);
        base.z=THREE.MathUtils.lerp(from.z,to.z,step-index);
        base.y=.03+1.45*unit((progress-.62)/.38);
      }
      const open=!prelude||phase==='examined';
      coolerHinge.rotation.x=open?-1.46:0;
      hand.root.visible=open&&phase!=='fatal';
      const drop=Number.isFinite(snapshot.dropAt)?unit((time-snapshot.dropAt)/.42):0;
      hand.update({activeSeconds:prelude?time:elapsed,moving:hunting||drop>=1,captureProgress:snapshot.captureProgress||0,reducedEffects,position:hunting?base:{x:.48*drop,y:1.19-1.16*drop*drop,z:.25+.38*drop},yaw:drop*.65});
    }else if(brad){
      const phase=snapshot.phase||'patrol',seconds=snapshot.phaseTime||0,origin=snapshot.contact||player;
      const attackers=snapshot.attackers||[];
      const contact=snapshot.contact,ankle=contact?.attacker==='flanker';
      const down=ankle?unit((snapshot.elapsed-contact.at)/.3):0;
      const target=attackers[ankle?1:0];
      for(const [index,{root,rig}] of ambushers.entries()){
        const actor=attackers[index];root.visible=!!actor?.visible;
        if(!root.visible)continue;
        root.scale.setScalar(index===0?1.04:.88);
        const low=index===1?down*(phase==='retreat'?1-unit(seconds/.5):1):0;
        const attached=contact?.attacker===actor.id&&phase!=='retreat'&&phase!=='medic';
        root.position.set(actor.x,wetGroundHeight(actor.x,actor.z)-.05*low,actor.z);
        root.rotation.set(.22*low,actor.yaw+Math.PI,0,'YXZ');
        const interaction=attached?{phase:phase==='grab'?'standing_grab':'qte',phaseStartedAt:contact.at,presses:snapshot.struggleCount||0,targetPresses:4}:null;
        rig.update({enemy:{...actor,state:actor.moving?'chase':'cinematic_idle',stateStartedAt:0},interaction},time,{reduced:reducedEffects});
      }
      const trailProgress=origin?unit((origin.x-24+origin.z-7)/6):0;
      const inEncounter=kind==='randall'&&!!origin;
      const patrolBrad=kind==='patrol'&&player?patrolLead(bounds.polyline,player,1.3):null;
      const patrolDog=kind==='patrol'&&player?patrolLead(bounds.polyline,player,1.9):null;
      const yaw=origin?.yaw||0,forwardX=-Math.sin(yaw),forwardZ=-Math.cos(yaw),rightX=Math.cos(yaw),rightZ=-Math.sin(yaw);
      const bradX=patrolBrad?.x??(inEncounter?origin.x+forwardX+rightX*.93:THREE.MathUtils.lerp(25.2,RANDALL_AMBUSH_SITE.x-.9,trailProgress));
      const bradZ=patrolBrad?.z??(inEncounter?origin.z+forwardZ+rightZ*.93:THREE.MathUtils.lerp(7.2,RANDALL_AMBUSH_SITE.z+.65,trailProgress));
      brad.position.set(bradX,wetGroundHeight(bradX,bradZ),bradZ);
      const aim=target&&(phase==='grab'||phase==='run'&&seconds<.65||['command','bite','retreat'].includes(phase));
      brad.rotation.y=patrolBrad?.yaw??(aim?Math.atan2(bradX-target.x,bradZ-target.z):phase==='medic'?Math.atan2(bradX-origin.x,bradZ-origin.z):-Math.PI*.7);
      pistol.visible=!!aim;pistol.parent.rotation.x=aim?(ankle?1.05:1.38):0;
      const speaking=speechLine?.speaker==='BRAD_IRIS'&&speechLine.playing;
      bradMouth.scale.y=speaking&&!reducedEffects?1+sampleSpeech(speechLine.id,speechLine.offsetSeconds)*1.8:1;
      if(encounterLight&&origin){
        encounterLight.position.set(origin.x,wetGroundHeight(origin.x,origin.z)+1.85,origin.z);
        shotLight.position.copy(brad.position);shotLight.position.y+=1.29;
        shotLight.intensity=!reducedEffects&&['run','retreat'].includes(phase)?9*(1-unit(seconds/.11)):0;
      }
      const lunge=phase==='ankle'?Math.sin(Math.PI*unit(seconds/.72)):0;
      const dogOffset=ankle?.98-.49*lunge:.8;
      const dogX=patrolDog?.x??(inEncounter?origin.x+forwardX*.81-rightX*dogOffset:THREE.MathUtils.lerp(25.7,RANDALL_AMBUSH_SITE.x+.85,trailProgress));
      const dogZ=patrolDog?.z??(inEncounter?origin.z+forwardZ*.81-rightZ*dogOffset:THREE.MathUtils.lerp(7.6,RANDALL_AMBUSH_SITE.z-.45,trailProgress));
      dog.position.set(dogX,wetGroundHeight(dogX,dogZ)+lunge*.17,dogZ);
      dog.rotation.y=patrolDog?.yaw??(ankle&&target?Math.atan2(dogX-target.x,dogZ-target.z):-Math.PI*.65);
      const stride=reducedEffects?.12:.4;
      const gait=phase==='patrol'?(snapshot.walked||0)*9:phase==='run'?seconds*12:0;
      if(kind==='patrol'&&phase==='alert'){
        const drift=reducedEffects?1:unit((snapshot.alertSeconds||0)/1.15);
        brad.position.x+=drift*1.45;brad.position.z+=drift*1.9;
        dog.position.x+=drift*1.65;dog.position.z+=drift*2.1;
        brad.visible=dog.visible=drift<.86;
      }else brad.visible=dog.visible=true;
      bradLegs.forEach((leg,index)=>{leg.rotation.x=Math.sin(gait+index*Math.PI)*stride;});
      dogLegs.forEach((leg,index)=>{leg.rotation.x=Math.sin(gait+lunge*3+index*Math.PI*.5)*stride;});
    }
  }
  function dispose(){if(disposed)return;disposed=true;for(const fn of cleanups)fn();for(const g of geometries)g.dispose();for(const m of materials.values())m.dispose();group.removeFromParent();}
  return {group,bounds,anchor,anchors:[anchor],colliders,interactionTargets,hand,update,dispose,requiresVisualQA:true};
}

function crowdGeometry(variant=0){
  const positions=[],colors=[];
  function part(geometry,color,x,y,z,sx=1,sy=1,sz=1,tilt=0){
    const shape=geometry.index?geometry.toNonIndexed():geometry;
    shape.scale(sx,sy,sz).rotateZ(tilt).translate(x,y,z);
    const vertices=shape.getAttribute('position'),tint=new THREE.Color(color);
    for(let i=0;i<vertices.count;i+=3){
      const shade=.78+.20*((i*17)%13)/12;
      for(let j=i;j<i+3;j++){
        positions.push(vertices.getX(j),vertices.getY(j),vertices.getZ(j));
        colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      }
    }
    shape.dispose();if(shape!==geometry)geometry.dispose();
  }
  const [broad,back,lean,reach,tilt]=[
    [1,.08,.00,.83,.03],[1.42,.27,.1,.92,-.07],[.68,-.12,-.11,1.11,.08],
    [.89,.36,.16,1.09,.29],[1.13,.21,-.18,.79,-.22],[.79,.04,.12,1.19,-.15]
  ][variant];
  const head=1.91-back,forward=.13+back*.62;
  part(new THREE.IcosahedronGeometry(.49,0),0x34212c,0,1.22-back*.38,0,.8*broad,1.34-back,.62,-lean*.6);
  part(new THREE.IcosahedronGeometry(.22,0),0x70413f,lean,head,forward,.84,1.21,.85,tilt);
  part(new THREE.OctahedronGeometry(.10,0),0x3c2527,lean,head-.12,forward+.1,.95,1.29,.81,tilt);
  for(const side of [-1,1]){
    const shoulder=side*.34*broad;
    part(new THREE.BoxGeometry(.18,.90,.22),0x251923,side*.16,.44,0,1,1,1,side*.095);
    part(new THREE.BoxGeometry(.15,reach,.16),0x462729,shoulder,1.38-reach*.38+tilt*side,.03,1,1,1,side*.18+tilt);
    part(new THREE.ConeGeometry(.078,.25,4).rotateX(Math.PI),0x75433c,shoulder+(.09*side+tilt*.46),1.39-reach*.94+tilt*side,.08,1,1,1,tilt);
    part(new THREE.PlaneGeometry(.052,.026),0xff5126,lean+side*.061,head+.023+side*.056*tilt,forward+.198);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geometry;
}

export function createClassroomEcho(getCorn){
  const room=createSchoolSet(),scene=new THREE.Scene(),field=new THREE.Group();
  scene.add(room.group,field);
  scene.fog=new THREE.FogExp2(0x431c20,.043);
  const moon=new THREE.HemisphereLight(0xf0a194,0x311e24,1.9);scene.add(moon);
  const roomLight=new THREE.DirectionalLight(0xffe0ad,1.04);roomLight.position.set(2,4,-5);scene.add(roomLight);
  const glare=new THREE.DirectionalLight(0xfc4942,1.4);glare.position.set(7,4,-4);scene.add(glare);
  const normal=new THREE.Color(0x34312a),night=new THREE.Color(0x441a20);
  scene.background=normal.clone();
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(47,44),new THREE.MeshStandardMaterial({color:0x362925,roughness:1}));
  ground.rotation.x=-Math.PI/2;ground.position.set(8,-.02,-6);field.add(ground);
  const source=getCorn?.()?.[0],ownedGeometry=source?null:new THREE.ConeGeometry(.24,2.65,5).translate(0,1.32,0);
  const ownedMaterial=source?null:new THREE.MeshStandardMaterial({color:0x625342,roughness:1});
  const plants=new THREE.InstancedMesh(source?.geometry||ownedGeometry,source?.material||ownedMaterial,360);
  const pose=new THREE.Object3D();let count=0;
  for(let z=-22;z<=14;z+=1.31)for(const x of [-5,-4.2,-1.7,1.25,10,10.7,13,13.8,16,17,19,21]){
    if(count===plants.count)break;
    pose.position.set(x+.33*Math.sin(count*18),0,z+.27*Math.sin(count*7));pose.rotation.y=count*1.9;
    pose.scale.setScalar(.80+.3*Math.sin(count*6)**2);pose.updateMatrix();plants.setMatrixAt(count++,pose.matrix);
  }
  plants.count=count;plants.computeBoundingSphere();field.add(plants);
  const geometry=crowdGeometry(),material=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const people=[room.ordinaryTeacher,...room.pupils.children];
  const creatures=people.map((person,i)=>{
    const mesh=new THREE.Mesh(geometry,material);mesh.name=`Classroom creature ${i+1}`;
    mesh.position.copy(person.position);mesh.rotation.y=-Math.PI/2;scene.add(mesh);return mesh;
  });
  const anchor=room.setupAnchor;
  return {scene,anchor,update(age,reduced){
    room.update({}, {time:age,reducedMotion:reduced});
    const out=age>=CREATURE_CLASSROOM_ECHO.fieldAge;
    room.group.visible=!out;field.visible=out;moon.visible=glare.visible=out;roomLight.visible=!out;
    scene.background.copy(out?night:normal);
    for(const [i,mesh] of creatures.entries()){
      const onset=.55+i*.16,blend=unit((age-onset)/.36);
      people[i].visible=age<onset;mesh.visible=age>=onset;
      mesh.scale.setScalar((i===0?.84:.57)+blend*(i===0?.16:.19));
      mesh.rotation.set(reduced?0:.14*(1-blend),-Math.PI/2+(reduced?0:Math.sin(age*6+i)*.20),reduced?0:(out?.12:.38)*(1-blend)*Math.sin(age*19+i),'YXZ');
    }
  },dispose(){
    room.dispose();geometry.dispose();material.dispose();ground.geometry.dispose();ground.material.dispose();
    plants.dispose();ownedGeometry?.dispose();ownedMaterial?.dispose();scene.clear();
  }};
}

// A cylindrical painted horizon covers the full range of Sadie's constrained look.
// The far ranks and sunset are baked once into the same little texture.
function gatheringHorizon(){
  const w=768,h=224,data=new Uint8Array(w*h*4);
  const noise=(x,y)=>{const v=Math.sin(37.5*x+87.27*y)*31944.9;return v-Math.floor(v);};
  const ink=(x,y,r,g,b)=>{
    if(x<0||x>=w||y<0||y>=h)return;
    const i=(y*w+x)*4;data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=255;
  };
  for(let x=0;x<w;x++)for(let y=0;y<h;y++){
    const dx=(x-w*.557)*1.13,dy=y-149;
    const radius=Math.hypot(dx,dy);
    const cloud=Math.sin(y*.33+x*.024)+.6*Math.sin(y*.84-x*.04)+noise(x>>3,y>>1)*.85;
    const grain=6*noise(x,y)+3*cloud;
    const band=Math.max(0,1-Math.abs(y-115+cloud*1.4)/84);
    const sun=radius<14?1:Math.exp(-(radius-14)/12)*.48;
    ink(x,y,Math.min(255,27+142*band**2+grain+129*sun),11+28*band+grain+105*sun,26+13*band+grain+48*sun);
  }
  for(let layer=0;layer<4;layer++)for(let x=0;x<w;x+=1+Math.floor(noise(x,layer)*2)){
    const n=noise(x,29+layer),y=Math.floor(120+Math.sin(x*.023)*3+Math.cos(x*.1)+n*5-layer*3);
    const red=95-layer*17+13*n;
    for(let j=0;j<19;j++)for(let k=-1;k<=1;k++)if(j>2||!k)ink(x+k,y-j,red,17+8*n,29+7*n);
    if(n>.84)ink(x,y-1,244,90,36);
  }
  const map=new THREE.DataTexture(data,w,h);map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  const sky=new THREE.Mesh(new THREE.CylinderGeometry(32,32,52,64,1,true),
    new THREE.MeshBasicMaterial({side:THREE.BackSide,map,toneMapped:false,fog:false}));
  sky.name='Painted dusk and distant ranks';sky.position.set(0,1,3);
  return sky;
}

// Folded corn leaves, with a sunlit vein and two differently lit faces.
function shelter(side){
  const pos=[],rgb=[];
  const add=(a,b,c,col)=>{
    pos.push(...a,...b,...c);
    const tint=new THREE.Color(col);for(let n=0;n<3;n++)rgb.push(tint.r,tint.g,tint.b);
  };
  for(let j=0;j<4;j++){
    const x=side*(.95+.34*j),z=1.87-.57*j,h=1.81+.24*Math.sin(j*3+side);
    add([x-.03,0,z],[x+.03,0,z],[x+.054*side,h,z],0x100e12);
    for(let i=0;i<8;i++){
      const start=.13+i*.21,len=.42+.16*Math.cos(j+i),dir=i%2?side:-side;
      const point=(u,w)=>[x+dir*len*u+side*.025*i/8,start+u*(1.15+.25*Math.sin(j+i)-u)+w*Math.sin(Math.PI*u)*.065,z+u*.16+w*.05];
      for(let k=0;k<6;k++){
        const u=k/6,v=(k+1)/6;
        for(const edge of [-1,1]){
          const color=edge>0?(k===1?0x5e3724:0x332121):0x120f13;
          add(point(u,0),point(v,0),point(v,edge),color);
          add(point(u,0),point(v,edge),point(u,edge),color);
        }
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.name=(side<0?'left':'right')+' foreground cover';return mesh;
}

export function createCreatureRevelation(scene,actors,{getQuality=()=>null,density='standard'}={}){
  const group=new THREE.Group();group.name='Creature safe and horde';scene.add(group);
  const skyline=gatheringHorizon(),leaves=[shelter(-1),shelter(1)];
  group.add(skyline,...leaves);
  const material=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const clock={value:0},lightFront={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.crowdTime=clock;shader.uniforms.lightFront=lightFront;
    shader.vertexShader='uniform float crowdTime; uniform float lightFront;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float phase = instanceMatrix[3].x * 1.31 + instanceMatrix[3].z * .71;
      transformed.x += sin(crowdTime * 1.3 + phase) * .067 * position.y;
      transformed.z += cos(crowdTime * 1.1 + phase) * .048 * position.y;
      float wake = smoothstep(-1.,1.,lightFront + instanceMatrix[3].z);
      float eye = step(.7, color.r);
      float ember = step(.38,fract(phase));
      vColor.rgb *= mix(.36,1.0,wake);
      if(eye>.5) vColor.rgb=mix(vec3(.055,.009,.01),vec3(1.,.083,.01),ember*wake);
    `);
  };
  const pose=new THREE.Object3D(),tint=new THREE.Color();
  const jitter=seed=>((Math.sin(seed*91.713)*43758.5453)%1+1)%1;
  const total=density==='maximum'?312:density==='dense'?260:208;
  const portion=(n,i)=>Math.floor((n+5-i)/6);
  const batches=Array.from({length:6},(_,variant)=>{
    const count=portion(total,variant);
    const pool=new THREE.InstancedMesh(crowdGeometry(variant),material,count);
    pool.name='Gathered shape '+variant;pool.userData.horde=true;
    for(let i=0;i<count;i++){
      const seed=i*6+variant;
      // Interleave depths: the first 128 entries still cover the whole field.
      const band=(i+variant*3)%9,t=seed*2.39996323;
      const angle=(Math.sin(t)*.77+(jitter(seed+1)-.5)*.48);
      const radius=7.7+band*1.45+jitter(seed+55)*1.05;
      const x=Math.sin(angle)*radius,z=3-Math.cos(angle)*radius;
      const height=.88+jitter(seed+210)*.48;
      pose.position.set(x,Math.max(0,radius-8)*.188,z);
      pose.rotation.set(-.08+jitter(seed+550)*.2,-angle+(jitter(seed+770)-.5)*.87,(jitter(seed+9)-.5)*.19);
      pose.scale.set(.8+jitter(seed+330)*.46,height,.88);
      pose.updateMatrix();pool.setMatrixAt(i,pose.matrix);
      const tone=.64+.55*jitter(seed+18);
      pool.setColorAt(i,tint.setRGB(tone,.81*tone,.88*tone));
    }
    pool.computeBoundingSphere();pool.boundingSphere.radius+=.34;
    group.add(pool);return pool;
  });
  const bank=new THREE.Mesh(new THREE.CylinderGeometry(26,8,3.38,48,1,true),new THREE.MeshBasicMaterial({color:0x23151c,side:THREE.DoubleSide}));
  bank.position.set(0,1.67,3);group.add(bank);
  scene.background=new THREE.Color(0x411423);scene.fog=new THREE.FogExp2(0x9f2320,.036);
  const sky=scene.getObjectByName('Shared narrative sky');if(sky)sky.visible=false;
  const rim=new THREE.PointLight(0xff4b26,22,13,1.65);rim.position.set(1.3,2.7,-3.75);group.add(rim);
  const fill=new THREE.PointLight(0xffdbad,5.5,7,2);fill.position.set(-.55,1.65,.65);group.add(fill);
  const steel=new THREE.MeshStandardMaterial({color:0x826d62,roughness:.62,flatShading:true,map:paintedFinish('metal')});
  const edge=new THREE.MeshStandardMaterial({color:0xbd9470,roughness:.46,metalness:.22,flatShading:true});
  const contact=[softPatch(group,'Buried rim',0x0b050a,.95,3.6,2.9,0,.012,-2.31),
    softPatch(group,'Leader shadow',0x100511,.86,1.4,2.1,-.91,.014,-1.15),
    softPatch(group,'Prisoner shadow',0x160812,.83,1,1.85,.6,.015,-1.12)];
  const dark=new THREE.MeshBasicMaterial({color:0x10090c});
  const props=[];
  function box(name,w,h,d,x,y,z,mat=steel,parent=group){
    const shape=new THREE.BoxGeometry(w,h,d),mesh=new THREE.Mesh(shape,mat);
    mesh.name=name;mesh.position.set(x,y,z);parent.add(mesh);props.push(shape);return mesh;
  }
  box('safe shaft',2.05,.03,1.15,0,.015,-2.32,dark);
  // The visible mouth opens into a forty-foot vault, seven feet below grade.
  // These shared-material panels convey scale without an explorable new set.
  box('forty foot underground safe',2.05,.03,12.192,0,-2.1336,-7.716,dark);
  for(const side of [-1,1])box('long buried vault wall',.08,2.1336,12.192,side*1.06,-1.0668,-7.716);
  for(const side of [-1,1])box('safe side rail',.15,.17,1.38,side*1.03,.09,-2.32);
  for(const z of [-3.02,-1.62])box('safe cross rail',2.2,.17,.17,0,.09,z);
  const hinge=new THREE.Group();hinge.name='Safe lid hinge';hinge.position.set(0,.17,-3.02);group.add(hinge);
  box('heavy safe lid',2.24,.09,1.41,0,0,.705,steel,hinge);
  box('latch handle',.34,.09,.15,0,.08,1.19,steel,hinge);
  for(const side of [-1,1]){
    box('Lid flange',.069,.14,1.4,side*1.05,0,.70,edge,hinge);
    box('Rear knuckle',.38,.19,.18,side*.73,.20,-3.02,edge);
    box('Front catch',.19,.21,.09,side*.64,.13,-1.49,edge);
    box('Grip socket',.065,.12,.08,side*.18,.10,1.21,edge,hinge);
  }
  box('Oxidized lip',2.18,.118,.069,0,0,1.38,edge,hinge);
  box('Latch plate',.42,.15,.07,0,.12,-1.52,dark);
  box('Latch bar',.42,.056,.079,0,.165,1.21,edge,hinge);
  const bolts=new THREE.InstancedMesh(new THREE.CylinderGeometry(.034,.034,.15,6),edge,14);
  for(let i=0;i<14;i++){
    pose.position.set((i%7-3)*.295,0,i<7?.142:1.28);pose.rotation.set(0,0,0);
    pose.scale.setScalar(1);pose.updateMatrix();bolts.setMatrixAt(i,pose.matrix);
  }
  hinge.add(bolts);
  // Alternating metal links, attached to the original animated hand and collar.
  const rope=new THREE.Group();rope.name='vermin restraint';group.add(rope);
  const chain=new THREE.InstancedMesh(new THREE.TorusGeometry(.022,.006,4,8),edge,24);
  chain.frustumCulled=false;rope.add(chain);
  const along=new THREE.Vector3(),axis=new THREE.Vector3(1,0,0);
  const [leader,prisoner,left,right]=actors;
  const leadHand=leader?.rig.model.getObjectByName('Bip01_R_Hand')||leader?.rig.model.getObjectByName('Bip01 R Hand');
  const a=new THREE.Vector3(),b=new THREE.Vector3();
  const lerp=THREE.MathUtils.lerp;
  let disposed=false;
  function update({time=0,reveal=null,reduced=false,speechLine=null}={}){
    if(disposed)return;
    const lowQuality=(getQuality()?.pixelRatio??1)<1;
    for(const [index,pool] of batches.entries())pool.count=portion(lowQuality?128:total,index);
    const freezeAt=reveal?.stillAt??time;
    clock.value=reduced?0:Math.min(time,freezeAt);
    lightFront.value=reveal?.tugAt==null?5:5+17*unit((freezeAt-reveal.tugAt)/1.6);
    const tug=reveal?.tugAt==null?0:Math.sin(Math.PI*unit((time-reveal.tugAt)/.75));
    rim.intensity=22+(reduced?0:5*tug);
    const sinceLower=reveal?.lowerAt==null?0:Math.max(0,time-reveal.lowerAt);
    const closeStart=1.73;
    const slide=unit(sinceLower/.78),sink=unit((sinceLower-.62)/1.19),close=unit((sinceLower-closeStart)/(SAFE_LOWER_SECONDS-closeStart));
    hinge.rotation.x=lerp(-2.18,0,close*close);
    if(!leader||!prisoner)return;
    leader.root.position.set(-.86-.13*tug,0,-1.37-slide*.28);
    leader.root.rotation.set(.13*tug+.24*slide,1.04,0,'YXZ');
    if(speechLine?.speaker==='CREATURE_LEADER'&&speechLine.playing)leader.root.rotation.x+=sampleSpeech(speechLine.id,speechLine.offsetSeconds)*.045;
    prisoner.root.position.set(lerp(.58,.08,slide)-.15*tug,-1.66*sink,lerp(-1.23,-2.28,slide));
    const speaking=speechLine?.speaker==='LEASHED_CREATURE'&&speechLine.playing;
    const pleading=speaking&&!reduced?sampleSpeech(speechLine.id,speechLine.offsetSeconds)*.065:0;
    prisoner.root.scale.set(.84,.69,.84);
    prisoner.root.rotation.set(.14+.18*tug+pleading+.28*sink,.05-.45*slide,-.13*tug,'YXZ');
    prisoner.root.visible=sink<1;
    if(left&&right){
      left.root.position.x=-1.74+.28*slide;right.root.position.x=1.68-.37*slide;
      left.root.rotation.x=.17*slide;right.root.rotation.x=.23*slide;
      if(speechLine?.speaker==='CREATURE_PACK'&&speechLine.playing)left.root.rotation.x+=sampleSpeech(speechLine.id,speechLine.offsetSeconds)*.055;
    }
    const lead=leader.root.position;
    if(leadHand)leadHand.getWorldPosition(a);
    else a.set(lead.x+.29,lead.y+.93,lead.z+.17);
    prisoner.rig.getEyeWorld('left',b);b.y-=.16;
    rope.visible=close<.25;
    contact[2].visible=sink<.4;
    const sag=.17-.138*tug;
    for(let i=0;i<chain.count;i++){
      const u=(i+.5)/chain.count;
      pose.position.lerpVectors(a,b,u);pose.position.y-=4*sag*u*(1-u);
      along.subVectors(b,a);along.y-=4*sag*(1-2*u);
      pose.scale.set(Math.max(.85,along.length()/(chain.count*.034)),1,1);
      pose.quaternion.setFromUnitVectors(axis,along.normalize());pose.rotateX(i%2?.37:1.67);
      pose.updateMatrix();chain.setMatrixAt(i,pose.matrix);
    }
    chain.instanceMatrix.needsUpdate=true;
  }
  update();
  return {update,dispose(){if(disposed)return;disposed=true;group.removeFromParent();for(const pool of batches){pool.dispose();pool.geometry.dispose();}
    for(const obj of [skyline,bank,chain,bolts,...leaves,...contact]){obj.geometry.dispose();if(obj.material!==edge){obj.material.map?.dispose();obj.material.dispose();}}
    chain.dispose();bolts.dispose();edge.dispose();material.dispose();steel.map.dispose();steel.dispose();dark.dispose();for(const shape of props)shape.dispose();}};
}
