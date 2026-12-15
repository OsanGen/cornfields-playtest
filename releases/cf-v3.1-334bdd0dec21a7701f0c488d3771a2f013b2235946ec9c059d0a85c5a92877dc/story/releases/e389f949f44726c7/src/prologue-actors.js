import {defaultActorWheelMatrix,wheelGrip} from './prologue-cabin.js';
import {sampleSpeech} from './prologue-speech.js';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {reachPrologueArm} from './prologue-confrontation.js';
import {installCharacterSurfaces} from './character-surfaces.js';
import {applyPS2Materials} from './ps2-style.js';

// Original articulated playtest cast. No imported character or motion capture.
// Clothing contours and facial details are authored here; this is not MakeHuman.
export const PROLOGUE_CAST_PROVENANCE = 'Original articulated meshes and animation authored for the Cornfields prologue playtest';

function material(color, roughness = .86) { return new THREE.MeshStandardMaterial({color, roughness}); }
function shape(profile, sx = 1, sz = 1, segments = 10) {
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
  geometry.scale(sx, 1, sz); return geometry;
}
function ellipsoid(x, y, z) { return new THREE.SphereGeometry(1, 8, 6).scale(x, y, z); }
function piece(parent, geometry, mat, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, mat); mesh.position.fromArray(position); mesh.rotation.set(...rotation); parent.add(mesh); return mesh;
}
function group(parent, x, y, z) { const item = new THREE.Group(); item.position.set(x, y, z); parent.add(item); return item; }

function blink(pivot,time,phase){
  const t=(time+phase)%4.18;
  pivot.scale.y=1-.94*Math.max(0,1-Math.abs(t-.11)/.10);
}

// Combine the unmoving details of each joint into one draw per material.
function compact(parent) {
  for (const child of [...parent.children]) if (child.isGroup) compact(child);
  const sets = new Map();
  for (const child of parent.children) if (child.isMesh) {
    if (!sets.has(child.material)) sets.set(child.material, []);
    sets.get(child.material).push(child);
  }
  for (const [mat, meshes] of sets) {
    if (meshes.length < 2) continue;
    // Darlene's hair mixes indexed locks with faceted tufts. Merge like topology.
    const nonIndexed=meshes.some(mesh=>!mesh.geometry.index);
    const geometries=meshes.map(mesh=>{
      mesh.updateMatrix();
      const g=nonIndexed&&mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();
      return g.applyMatrix4(mesh.matrix);
    });
    const merged = mergeGeometries(geometries, false);
    geometries.forEach(geometry => geometry.dispose());
    if (!merged) continue;
    for (const mesh of meshes) { parent.remove(mesh); mesh.geometry.dispose(); }
    piece(parent, merged, mat);
  }
}

function posePrologueStride(legs,arms,cycle,stride,running=false,distress=0) {
  for(const {thigh,knee,sign} of legs){
    const phase=cycle+(sign>0?Math.PI:0);
    thigh.rotation.set(Math.sin(phase)*stride,0,0);
    knee.rotation.set(Math.max(0,-Math.sin(phase))*(running?.75:.33),0,0);
  }
  for(const {shoulder,elbow,hand,sign} of arms){
    const phase=cycle+(sign>0?0:Math.PI);
    shoulder.rotation.set(Math.sin(phase)*stride*.72-distress*.12,0,sign*(.045+distress*.04));
    elbow.rotation.set(-.11-(running?.65:0)-distress*.15,0,0);
    hand.rotation.set(.04,0,sign*.05);
  }
}

export function createPrologueActor({name = 'Clarence', police = true, profile = null, surfaceLoader,faceEnabled=true} = {}) {
  if(profile==='glenda')return createGlendaActor({name:name==='Clarence'?'Glenda Yates':name,surfaceLoader,faceEnabled});
  const root = new THREE.Group(); root.name = `Prologue ${name}`;
  const identity=police?'clarence':'stanley';
  root.userData.actorIdentity=identity;
  const skin = material(police ? 0x61402d : 0xc09d88, .74);
  const shade = material(police ? 0x432b22 : 0x92654e, .88);
  const cloth = material(police ? 0x202e39 : 0x625544);
  const clothEdge = material(police ? 0x17212b : 0x423e36);
  const pants = material(police ? 0x182129 : 0x394442);
  const boots = material(0x151617, .66), hair = material(police ? 0x28211f : 0x706962);
  const eyeWhite = material(0xc3bbae, .46), iris = material(police?0x483326:0x687d89, .42);
  const mouthMat = material(0x49372f), brass = material(0xb59b58, .42);
  const shirt = material(police ? 0x19212a : 0x9b9989);
  const hip = group(root, 0, .91, 0);
  piece(hip, shape([[.12,-.08],[.19,-.045],[.185,.08],[.15,.11]], 1.06, .66), pants);
  const body = group(hip, 0, .08, 0);
  piece(body, shape([[.145,0],[.169,.075],[.185,.24],[.21,.34],[.195,.40],[.095,.465]], 1.08, .63), cloth);
  piece(body, shape([[.166,-.022],[.17,.015],[.168,.036]], 1.07, .66), boots);
  piece(body, new THREE.BoxGeometry(.045,.042,.015), brass, [0,.005,.119]);
  // Shirt opening, collar, pockets, seams and shoulders give the torso clothing structure.
  piece(body, new THREE.BoxGeometry(.065,.25,.012), shirt, [0,.30,.13]);
  for (const sign of [-1,1]) {
    piece(body, new THREE.BoxGeometry(.069,.079,.022), clothEdge, [sign*.049,.399,.133], [0,0,sign*.32]);
    piece(body, new THREE.BoxGeometry(.086,.074,.015), clothEdge, [sign*.105,.27,.128]);
    piece(body, new THREE.BoxGeometry(.09,.019,.020), cloth, [sign*.105,.313,.134]);
    piece(body, ellipsoid(.085,.042,.091), cloth, [sign*.183,.373,-.002]);
    if(police) piece(body, new THREE.BoxGeometry(.075,.013,.066), clothEdge, [sign*.173,.415,-.005]);
  }
  for(let i=0;i<4;i++) piece(body, ellipsoid(.004,.004,.003), brass, [0,.11+i*.06,.145]);
  if(police) {
    piece(body, new THREE.CylinderGeometry(.028,.024,.009,6), brass, [-.102,.346,.146], [Math.PI/2,0,0]);
    piece(body, new THREE.BoxGeometry(.071,.014,.009), brass, [.10,.343,.14]);
    piece(body, new THREE.BoxGeometry(.057,.112,.047), boots, [-.15,.10,.10], [0,0,-.09]);
    piece(body, new THREE.CylinderGeometry(.012,.012,.09,7), boots, [-.15,.193,.10]);
    piece(body, new THREE.BoxGeometry(.066,.13,.055), boots, [.175,-.024,0]);
  } else {
    // Open work jacket over a faded undershirt; vertical seams and worn cuffs.
    for(const sign of [-1,1]) piece(body,new THREE.BoxGeometry(.009,.31,.008),clothEdge,[sign*.045,.20,.142],[0,0,sign*.025]);
  }
  piece(body, shape([[.049,0],[.047,.09],[.053,.13]],1,.93),skin,[0,.428,-.008]);
  const head = group(body,0,.60,0);head.name=`Fallback ${identity} head`;
  // Independent jaw/cheek silhouettes keep each role recognizable without
  // relying on wardrobe, hair or color when the optional GLB is unavailable.
  const contour=police
    ? [[.026,-.119],[.043,-.102],[.057,-.071],[.073,-.027],[.078,.029],[.076,.074],[.060,.109],[.026,.131],[0,.134]]
    : [[.049,-.110],[.074,-.090],[.087,-.057],[.097,-.017],[.094,.032],[.087,.076],[.065,.112],[.027,.131],[0,.134]];
  piece(head,shape(contour,1,police?1.055:.98),skin,[0,0,-.006]);
  for(const sign of [-1,1]) {
    piece(head,ellipsoid(.013,.028,.014),skin,[sign*(police?.075:.091),-.010,-.002]);
    piece(head,ellipsoid(.005,.017,.004),shade,[sign*(police?.084:.100),-.009,.006]);
    piece(head,ellipsoid(.027,.010,.007),shade,[sign*.031,.027,.077]);
    piece(head,ellipsoid(.020,.007,.005),eyeWhite,[sign*.030,.026,.080]);
    piece(head,ellipsoid(.006,.006,.003),iris,[sign*.030,.026,.085]);
    piece(head,ellipsoid(.003,.004,.002),boots,[sign*.030,.026,.088]);
    piece(head,ellipsoid(.024,.003,.004),hair,[sign*.031,.044,.082],[0,0,sign*(police?-.035:.11)]);
    if(!police) piece(head,ellipsoid(.022,.007,.006),shade,[sign*.037,.009,.084],[0,0,sign*.1]);
  }
  piece(head,ellipsoid(police?.008:.014,police?.031:.026,.014),skin,[0,.004,police?.092:.087],[-.13,0,0]);
  piece(head,ellipsoid(police?.011:.021,police?.009:.012,police?.015:.012),skin,[0,-.021,police?.101:.097]);
  for(const sign of [-1,1])piece(head,ellipsoid(.004,.002,.003),shade,[sign*.009,-.027,.099]);
  const jaw = group(head,0,-.063,.059);
  piece(jaw,ellipsoid(.021,.004,.004),shade);
  piece(jaw,ellipsoid(.018,.0015,.003),mouthMat,[0,-.001,.003]);
  // Hair follows the skull rather than making a detached helmet silhouette.
  piece(head,shape(police?[[.079,.024],[.079,.050],[.078,.075],[.062,.112],[.028,.134],[0,.138]]:[[.090,.074],[.087,.087],[.066,.118],[.028,.134],[0,.138]],1.045,1.08),hair,[0,0,-.006]);
  for(const sign of [-1,1])piece(head,ellipsoid(.015,.040,.059),hair,[sign*.072,.043,-.022]);
  if(!police) {
    piece(head,ellipsoid(.039,.008,.010),hair,[0,-.043,.086]);
    piece(head,ellipsoid(.050,.026,.014),hair,[0,-.089,.066]);
  }

  const arms=[],legs=[];
  for(const sign of [-1,1]) {
    const shoulder=group(body,sign*.217,.353,0);
    piece(shoulder,shape([[.041,-.315],[.058,-.27],[.068,-.13],[.068,-.045],[.051,.005]],1,.95),cloth);
    const elbow=group(shoulder,0,-.31,0);
    piece(elbow,shape([[.036,-.285],[.041,-.265],[.047,-.18],[.056,-.025],[.044,.025]],1,.95),cloth);
    piece(elbow,shape([[.041,-.291],[.042,-.269]],1,1),clothEdge);
    const hand=group(elbow,0,-.306,0);
    piece(hand,ellipsoid(.036,.057,.023),skin,[0,-.038,.004]);
    for(let finger=0;finger<4;finger++){
      const x=(finger-1.5)*.015, length=[.058,.069,.064,.047][finger];
      piece(hand,ellipsoid(.009,length*.5,.010),skin,[x,-.079-length*.28,.010],[-.16,0,0]);
      piece(hand,ellipsoid(.007,.014,.010),shade,[x,-.079-length*.55,.015],[-.4,0,0]);
    }
    piece(hand,ellipsoid(.013,.034,.014),skin,[sign*.034,-.026,.020],[.2,0,-sign*.48]);
    arms.push({shoulder,elbow,hand,sign});
    const thigh=group(hip,sign*.102,-.045,0);
    piece(thigh,shape([[.055,-.415],[.067,-.31],[.086,-.13],[.085,0],[.07,.045]],1,1),pants);
    const knee=group(thigh,0,-.42,0);
    piece(knee,shape([[.043,-.365],[.047,-.31],[.058,-.15],[.06,.012]],1,1.06),pants);
    piece(knee,ellipsoid(.059,.058,.126),boots,[0,-.377,.044]);
    piece(knee,new THREE.BoxGeometry(.112,.026,.235),boots,[0,-.423,.046]);
    legs.push({thigh,knee,sign});
  }
  compact(root);
  // Fallback hands have a separate curled silhouette for driving. The generic
  // open fingers remain available for the window knock and other performances.
  for(const arm of arms){
    arm.openHandMeshes=arm.hand.children.filter(child=>child.isMesh);
    const grip=new THREE.Group();grip.name='Fallback curled wheel grip';grip.visible=false;arm.hand.add(grip);arm.wheelHand=grip;
    piece(grip,ellipsoid(.035,.050,.020),skin,[0,-.035,.008]);
    for(let finger=0;finger<4;finger++){
      const x=(finger-1.5)*.016,y=[-.072,-.078,-.075,-.064][finger];
      const curve=new THREE.CatmullRomCurve3([[x,y,.011],[x,y-.010,-.008],[x,y-.006,-.033],[x,y+.014,-.040]].map(p=>new THREE.Vector3(...p)));
      piece(grip,new THREE.TubeGeometry(curve,8,.008,5,false),skin);
    }
    const thumb=new THREE.CatmullRomCurve3([[arm.sign*.035,-.024,.018],[arm.sign*.045,-.044,.011],[arm.sign*.027,-.060,-.008]].map(p=>new THREE.Vector3(...p)));
    piece(grip,new THREE.TubeGeometry(thumb,6,.010,5,false),skin);compact(grip);
  }
  const materials=[skin,shade,cloth,clothEdge,pants,boots,hair,eyeWhite,iris,mouthMat,brass,shirt];
  const colors=materials.map(m=>m.color.clone()),decay={value:0};
  for(const mat of materials){
    mat.onBeforeCompile=shader=>{
      shader.uniforms.prologueDecay=decay;
      shader.vertexShader='varying vec3 vPrologueBody;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPrologueBody=position;');
      shader.fragmentShader='uniform float prologueDecay; varying vec3 vPrologueBody;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
        vec3 cell=floor(vPrologueBody*24.);
        float grain=fract(sin(dot(cell,vec3(17.13,71.7,43.9)))*43758.5453);
        if(prologueDecay>0.&&grain<prologueDecay)discard;`);
    };
    mat.customProgramCacheKey=()=> 'prologue-body-decay-v1';
  }
  let lastPose='standing',lastCorpse=false,lastDissolve=0;
  let windowContacts=[],windowTargets=[];
  return {
    root,
    pose({time=0,phase=0,mode='standing',speaking=false,distress=0,look=0,gesture=0,recoil=0,reduced=false,corpse=false,dissolve=0,steer=0,wheelMatrix=null,bang=0,bangTargets=null,performance={},exitPose=null,crouch=0,limpWeight=mode==='limp'?1:0}={}) {
      lastPose=mode;
      lastCorpse=!!corpse;lastDissolve=Math.max(0,Math.min(1,dissolve));decay.value=lastDissolve;
      materials.forEach((mat,i)=>mat.color.copy(colors[i]));
      if(corpse){skin.color.setHex(0x849079);shade.color.setHex(0x303d35);eyeWhite.color.setHex(0xb2b8a1);iris.color.setHex(0x191e19);mouthMat.color.setHex(0x201519);}
      const motion=reduced?.35:1,walking=mode==='walk'||mode==='run',running=mode==='run';
      const cycle=Number.isFinite(phase)?phase:0,stride=walking?(running?.50:.24):0;
      hip.position.y=.91+(walking?Math.abs(Math.sin(cycle))*(running?.033:.009):Math.sin(time*(2+distress*2))*.006*(1+distress));
      body.rotation.set(-distress*.035,0,walking?Math.sin(cycle)*.022:0);
      head.rotation.set(Math.sin(time*1.1)*.013*motion-distress*.03,Math.max(-.72,Math.min(.72,look)),Math.sin(time*.71)*.014*motion);
      jaw.scale.y=speaking?1+sampleSpeech(performance.lineId,performance.lineOffset)*.9:1;
      posePrologueStride(legs,arms,cycle,stride,running,distress);
      if(mode==='drive'||mode==='seated'||mode==='exit'){
        const seated=mode==='drive'||mode==='seated'?1:1-(exitPose?.transfer??1);
        hip.position.y=.91;body.rotation.x=-.035*seated;
        for(const {thigh,knee}of legs){thigh.rotation.x=-1.34*seated;knee.rotation.x=1.48*seated;}
        for(const {shoulder,elbow,hand,sign}of arms){shoulder.rotation.set(-.88*seated,sign*.10*seated,-sign*.10*seated);elbow.rotation.x=-.55*seated;hand.rotation.x=-.40*seated;}
      }else if(gesture>0){
        const arm=arms[1];arm.shoulder.rotation.x=-.45*gesture;arm.shoulder.rotation.z=-.2*gesture;arm.elbow.rotation.x=-.9*gesture;
        arm.hand.rotation.z=-.2*gesture;
      }
      if(mode==='point'){
        arms[0].shoulder.rotation.set(-1.0,-.18,.28);arms[0].elbow.rotation.x=-.26;
      }
      if(mode==='breathe'){
        body.rotation.x=-.09-distress*.055;head.rotation.x=-.10;
        for(const arm of arms){arm.shoulder.rotation.x=-.25;arm.elbow.rotation.x=-.46;}
      }
      if(recoil>0){
        body.rotation.x-=.15*recoil;
        for(const {shoulder,elbow,hand,sign} of arms){
          shoulder.rotation.x-=.94*recoil;
          shoulder.rotation.z+=sign*.36*recoil;
          elbow.rotation.x-=.96*recoil;
          hand.rotation.x+=.21*recoil;
        }
      }
      if(crouch){hip.position.y-=.15*crouch;body.rotation.x+=.07*crouch;for(const leg of legs){leg.thigh.rotation.x-=.22*crouch;leg.knee.rotation.x+=.46*crouch;}}
      if(corpse){head.rotation.x=.20;head.rotation.z=police?.09:-.12;jaw.scale.y=3.8;body.rotation.x=.05;}
      if(mode==='limp'){
        hip.position.y=.91;body.rotation.set(.12,0,police?.06:-.05);head.rotation.set(.72,0,police?.16:-.18);jaw.scale.y=1.5;
        for(const {shoulder,elbow,hand,sign}of arms){shoulder.rotation.set(.03,0,sign*.09);elbow.rotation.set(-.04,0,0);hand.rotation.set(.50,0,sign*.15);}
        for(const {thigh,knee,sign}of legs){thigh.rotation.set(sign*.055,0,sign*.015);knee.rotation.set(.13,0,0);}
      }
      for(const arm of arms){arm.wheelHand.visible=mode==='drive';for(const mesh of arm.openHandMeshes)mesh.visible=mode!=='drive';}
      if(mode==='drive'){
        const matrix=wheelMatrix||defaultActorWheelMatrix(root,steer);root.updateWorldMatrix(true,true);
        for(const arm of arms){
          const grip=wheelGrip(arm.sign>0?'L':'R',matrix),target=root.worldToLocal(grip.wrist.clone());
          reachPrologueArm(root,arm.shoulder,arm.elbow,arm.hand,target,new THREE.Vector3(arm.sign*.36,1.10,.22));
          const rotation=grip.rotation.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI));
          arm.hand.quaternion.copy(arm.hand.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation));
        }
      }
      windowContacts=[];windowTargets=[];
      if(mode==='bang'&&bangTargets)for(const [index,arm]of arms.entries()){
        const contact=new THREE.Vector3().fromArray(bangTargets[1-index]),target=contact.clone();target.z-=.20*(1-Math.max(0,Math.min(1,bang)));
        windowTargets.push(contact.toArray());windowContacts.push(reachPrologueArm(root,arm.shoulder,arm.elbow,arm.hand,target,new THREE.Vector3(arm.sign*.40,1.1,.12)));
      }
    },
    diagnostics:()=>({name,identity,assetId:`fallback:${identity}`,kind:police?'uniformed police officer':'civilian father',pose:lastPose,corpse:lastCorpse,dissolve:lastDissolve,provenance:PROLOGUE_CAST_PROVENANCE,windowTargets,windowContacts}),
  };
}

export function createOwenActor({name='Owen Yates'}={}) {
  const root=new THREE.Group();
  root.name=name;
  root.userData.actorIdentity='owen';
  const palette=Object.fromEntries(Object.entries({
    skin:0xc09273,hair:0x4e3525,sweater:0x885245,knit:0x6d4039,
    denim:0x465a70,shoe:0x534d40,sole:0xa08e73,eye:0xd1c3ae,iris:0x45352a,lip:0x6e4741,
  }).map(([key,color])=>[key,new THREE.MeshStandardMaterial({color,roughness:.92,flatShading:true})]));
  const {skin,hair,sweater,knit,denim,shoe,sole,eye,iris,lip}=palette;
  const round=(x,y,z)=>new THREE.SphereGeometry(1,7,5).scale(x,y,z);
  const contour=(profile,depth=1)=>shape(profile,1,depth,8);
  const hip=group(root,0,.66,0);
  const body=group(hip,0,.06,0);
  piece(hip,contour([[.106,-.048],[.126,-.015],[.129,.065],[.116,.10]],.69),denim);
  piece(body,contour([[.118,-.045],[.127,-.022],[.134,.129],[.157,.275],[.136,.326],[.075,.354]],.72),sweater);
  piece(body,contour([[.118,-.049],[.125,-.030],[.127,-.012]],.72),knit);
  piece(body,contour([[.061,.328],[.069,.344],[.057,.353]],.83),knit);
  piece(body,contour([[.044,.341],[.045,.414]],.87),skin);
  const head=group(body,0,.506,0);
  head.name='Owen head';
  piece(head,contour([[.021,-.126],[.050,-.105],[.083,-.068],[.103,-.027],[.108,.031],[.101,.085],[.075,.125],[0,.152]],.97),skin);
  // Short crown and uneven fringe use the same volumes from every angle.
  const crown=contour([[.106,.035],[.111,.077],[.097,.120],[.071,.152],[.024,.174],[0,.171]],1.01);
  const positions=crown.attributes.position;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    const front=Math.max(0,z/Math.max(.001,Math.hypot(x,z)));
    const hairline=.039*front+.020*x*front/.110;
    positions.setY(i,y+hairline*Math.max(0,(.095-y)/.060));
  }
  crown.computeVertexNormals();
  piece(head,crown,hair,[0,0,-.010]);
  const lids=group(head,0,.004,0);
  piece(head,round(.058,.026,.021),hair,[-.037,.102,.080],[0,.18,-.29]);
  for(const sign of [-1,1]){
    piece(head,round(.015,.026,.017),skin,[sign*.104,-.026,-.004],[0,0,-sign*.11]);
    piece(lids,round(.023,.009,.005),eye,[sign*.037,0,.093],[0,sign*.25,0]);
    piece(lids,round(.009,.008,.004),iris,[sign*.036,0,.097]);
    piece(lids,round(.002,.002,.001),eye,[sign*.036+.002,.003,.101]);
    piece(head,round(.019,.003,.004),hair,[sign*.037,.023,.092],[0,sign*.24,-sign*.05]);
  }
  piece(head,round(.014,.021,.015),skin,[0,-.026,.100],[-.15,0,0]);
  const jaw=group(head,0,-.068,.094);
  jaw.name='Owen speech';
  piece(jaw,round(.024,.005,.004),lip);
  const arms=[],legs=[];
  for(const sign of [-1,1]){
    const shoulder=group(body,sign*.15,.278,0);
    piece(shoulder,contour([[.033,-.220],[.045,-.155],[.053,-.051],[.049,-.005],[.018,.035]],.94),sweater);
    const elbow=group(shoulder,0,-.21,0);
    piece(elbow,contour([[.030,-.202],[.037,-.170],[.040,-.044],[.034,.016]],.97),sweater);
    piece(elbow,contour([[.030,-.207],[.032,-.186]],.96),knit);
    const hand=group(elbow,0,-.20,0);
    piece(hand,round(.027,.043,.020),skin,[0,-.024,.006]);
    piece(hand,round(.012,.023,.012),skin,[sign*.019,-.018,.013],[.3,0,-sign*.32]);
    arms.push({shoulder,elbow,hand,sign});
    const thigh=group(hip,sign*.076,-.030,0);
    piece(thigh,contour([[.039,-.304],[.048,-.262],[.065,-.102],[.058,.023]],.96),denim);
    const knee=group(thigh,0,-.293,0);
    piece(knee,contour([[.035,-.270],[.039,-.210],[.044,-.044],[.039,.018]],1.04),denim);
    piece(knee,round(.048,.035,.091),shoe,[0,-.286,.032]);
    piece(knee,new THREE.BoxGeometry(.089,.016,.167),sole,[0,-.325,.031]);
    legs.push({thigh,knee,sign});
  }
  compact(root);
  applyPS2Materials(root,{profile:'character'});
  let disposed=false;
  return {
    root,
    pose({time=0,phase=0,mode='standing',gait=1,speaking=false,look=0,reduced=false,performance={}}={}){
      if(disposed)return;
      const stride=mode==='walk'?.28*Math.max(0,Math.min(1,gait)):0;
      const motion=reduced?.35:1;
      blink(lids,time,1.9);
      hip.position.y=.66+(Math.abs(Math.sin(phase))*stride*.036+Math.sin(time*2)*.002)*motion;
      body.rotation.z=Math.sin(phase)*stride*.085*motion;
      head.rotation.set(Math.sin(time*1.1)*.012*motion,Math.max(-.55,Math.min(.55,look)),Math.sin(time*.71)*.012*motion);
      jaw.scale.y=speaking?1+sampleSpeech(performance.lineId,performance.lineOffset)*1.4:1;
      posePrologueStride(legs,arms,phase,stride);
      if(!stride)for(const {knee}of legs)knee.rotation.x=0;
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      const geometries=new Set();
      root.traverse(object=>{if(object.geometry)geometries.add(object.geometry);});
      for(const geometry of geometries)geometry.dispose();
      for(const mat of Object.values(palette))mat.dispose();
      root.clear();
      root.removeFromParent();
    },
  };
}

// Distinct articulated adult geometry with optional supplied PNG surfaces.
// The existing story role, skeleton-free pose and presentation clock are kept.
export function createGlendaActor({name='Glenda Yates',surfaceLoader,faceEnabled=true,faceted=false,darlene=false}={}) {
  const identity=darlene?'darlene':'glenda';
  const root=new THREE.Group();root.name='Code-native '+name;root.userData.actorIdentity=identity;root.userData.actorProfile=identity+'-code-native';
  const skin=material(darlene?0x89563e:faceted?0xb8886e:0xbc8d70,.8),shade=material(darlene?0x64382e:0x855d4d);
  const cardigan=material(darlene?0x9d565e:faceted?0x60634a:0x616345),edge=material(darlene?0x633843:0x454a34);
  const blouse=material(darlene?0xd5ab78:0xc4b7a0),skirt=material(darlene?0x414653:0x67472f),shoe=material(0x4b3425);
  const hair=material(darlene?0x282326:faceted?0x493429:0x4c3023),eyes=material(0xc9c3b3,.5),iris=material(darlene?0x3b241d:0x514f3a),mouth=material(darlene?0x633731:0x65443e);
  const solid=(x,y,z)=>faceted?new THREE.SphereGeometry(1,5,3).scale(x,y,z):ellipsoid(x,y,z);
  for(const [key,value]of Object.entries({skin,cardigan,edge,blouse,skirt,shoe,hair}))value.name=(darlene?'Darlene':'Glenda')+' '+key;
  const fabricBindings=faceted?[]:[{material:cardigan,rect:[690,840,20,50]},{material:edge,rect:[690,840,20,50]},{material:blouse,rect:[791,842,30,47]},{material:skirt,rect:[943,838,57,55]}];
  for(const binding of fabricBindings)binding.material.userData.ps2Exclude=true;
  const hip=group(root,0,.86,0);hip.name='Glenda hips';
  const segments=faceted?6:10;
  const skirtGroup=group(hip,0,0,0);skirtGroup.name='Glenda calf skirt';piece(skirtGroup,shape([[.235,-.53],[.24,-.50],[.19,-.20],[.15,.035]],1,.72,segments),skirt);
  // Overlap the cardigan hem and close the skirt rim at the shared waist.
  const waistJoin=group(skirtGroup,0,.023,0);waistJoin.name='Glenda waist join';piece(waistJoin,faceted?solid(.168,.031,.127):solid(.154,.028,.112),skirt);
  const body=group(hip,0,.08,0);body.name='Glenda cardigan';piece(body,shape([[.15,-.07],[.13,0],[.15,.13],[.18,.30],[.19,.36],[.145,.415],[.07,.45]],1,.65,segments),cardigan);
  piece(body,new THREE.BoxGeometry(.085,.25,.014),blouse,[0,.285,.122]);for(const side of [-1,1])piece(body,new THREE.BoxGeometry(.018,.31,.014),edge,[side*.055,.24,.132],[0,0,side*.05]);
  for(let i=0;i<3;i++)piece(body,solid(.005,.005,.004),blouse,[.053,.14+i*.075,.142]);
  piece(body,shape([[.043,0],[.042,.09],[.048,.12]],1,.95,segments),skin,[0,.41,0]);
  const headProfile=darlene?[[.024,-.106],[.056,-.073],[.080,-.010],[.075,.063],[.052,.115],[0,.139]]:faceted?[[.023,-.106],[.057,-.072],[.075,-.008],[.072,.061],[.047,.120],[0,.135]]:[[.027,-.105],[.049,-.08],[.070,-.035],[.073,.027],[.068,.078],[.049,.112],[.020,.132],[0,.136]];
  const head=group(body,0,.54,0);head.name='Glenda head';piece(head,shape(headProfile,1,1.02,segments),skin,[0,0,-.006]);
  if(faceted)head.scale.setScalar(1.10);
  const hairGroup=group(head,0,0,0);hairGroup.name=darlene?'Darlene natural hair':'Glenda swept hair';
  if(darlene){
    piece(hairGroup,shape([[.083,.045],[.088,.096],[.069,.149],[0,.163]],1,1.02,7),hair,[0,0,-.011]);
    const curls=new THREE.IcosahedronGeometry(1,0).scale(.039,.037,.039);
    for(const point of [[-.062,.111,.044],[0,.130,.058],[.056,.107,.045],[-.072,.103,-.020],[-.038,.153,-.015],[.023,.154,-.026],[.064,.103,-.025],[-.033,.120,-.064],[.027,.120,-.067]])piece(hairGroup,curls,hair,point);
  }else{
    const scalp=shape([[.078,.025],[.079,.07],[.065,.112],[.030,.146],[0,.15]],1.05,1.09,segments),scalpPositions=scalp.attributes.position;
    // Lift the forward hairline so the PNG brows and forehead stay visible.
    for(let i=0;i<scalpPositions.count;i++){const x=scalpPositions.getX(i),y=scalpPositions.getY(i),z=scalpPositions.getZ(i),front=Math.max(0,z/Math.max(.001,Math.hypot(x,z)));scalpPositions.setY(i,y+.060*front*front*Math.max(0,(.15-y)/.125));}
    scalp.computeVertexNormals();piece(hairGroup,scalp,hair,[0,0,-.012]);piece(hairGroup,solid(.072,.08,.035),hair,[0,-.005,-.075]);piece(hairGroup,solid(.049,.045,.041),hair,[0,-.033,-.099]);
    piece(hairGroup,solid(.015,.055,.012),hair,[-.047,.09,.052],[0,0,-.35]);piece(hairGroup,solid(.012,.040,.011),hair,[.057,.08,.043],[0,0,.16]);
  }
  const features=group(head,0,0,0),lids=group(features,0,.025,0);features.name=darlene?'Darlene facial features':'Glenda fallback facial features';
  for(const side of [-1,1]){piece(head,solid(.012,.024,.012),skin,[side*.071,-.008,0]);piece(lids,solid(.019,.007,.005),eyes,[side*.028,0,.070]);
    piece(lids,solid(.007,.007,.004),iris,[side*.028,0,.075]);
    piece(lids,solid(.002,.002,.001),eyes,[side*.028+.002,.002,.079]);
    piece(body,new THREE.BoxGeometry(.037,.099,.018),edge,[side*.036,.39,.114],[0,0,side*-.39]);
    piece(body,new THREE.BoxGeometry(.079,.009,.016),edge,[side*.103,.134,.089],[0,side*.4,side*.15]);
    piece(features,solid(.024,.003,.004),hair,[side*.028,.042,.073],[0,0,side*.07]);}
  piece(features,darlene?solid(.016,.019,.020):faceted?solid(.012,.023,.017):solid(.009,.024,.013),skin,[0,.001,faceted?.079:.083],[-.1,0,0]);
  const jaw=group(features,0,-.053,.064);jaw.name='Glenda jaw';piece(jaw,solid(.022,.003,.004),shade);piece(jaw,solid(.018,.002,.004),mouth,[0,-.002,.003]);
  const arms=[],legs=[];
  for(const side of [-1,1]){
    const shoulder=group(body,side*.192,.345,0);shoulder.name='Glenda shoulder '+side;piece(shoulder,shape([[.033,-.265],[.043,-.22],[.055,-.045],[.044,.015]],1,.9,segments),cardigan);
    // A closed rounded shoulder overlaps both the torso and the sleeve rim.
    const shoulderJoin=group(shoulder,0,0,0);shoulderJoin.name='Glenda shoulder join '+side;piece(shoulderJoin,faceted?solid(.060,.048,.061):solid(.060,.045,.055),cardigan);
    const elbow=group(shoulder,0,-.26,0);piece(elbow,shape([[.029,-.235],[.033,-.20],[.041,-.01],[.034,.018]],1,.9,segments),cardigan);
    const hand=group(elbow,0,-.25,0);piece(hand,solid(.028,.058,.018),skin,[0,-.035,.008]);arms.push({shoulder,elbow,hand,side});
    const leg=group(root,side*.085,.35,0);leg.name='Glenda leg '+side;legs.push({leg,side});
    piece(leg,shape([[.032,.07],[.035,.30],[.043,.38]],1,1,segments),skin,[0,-.35,0]);piece(leg,solid(.047,.038,.097),shoe,[0,-.305,.038]);
  }
  compact(root);
  if(faceted)applyPS2Materials(root,{profile:'character'});
  const surfaces=installCharacterSurfaces({loader:surfaceLoader,atlas:faceted||darlene?null:'glenda-reference-r1.png',bindings:fabricBindings,face:faceEnabled&&!darlene?{file:'glenda-face-r1.png',parent:head,fallback:[features],geometry:{width:.142,height:.24,center:[0,.016,-.006],depth:1.02,profile:headProfile}}:null});
  root.userData.characterSurfaces=surfaces.stats;
  let disposed=false,lastTime=0,lastSpeaking=false;
  return {root,pose({time=0,mode='standing',phase=0,gait=1,speaking=false,reduced=false,performance={}}={}){
    if(disposed)return;lastTime=Number.isFinite(time)?time:0;lastSpeaking=!!speaking;const motion=reduced?.25:1;
    const walking=mode==='walk'?Math.max(0,Math.min(1,gait)):0,swing=Math.sin(phase)*walking*motion;
    hip.position.y=.86+Math.sin(lastTime*1.8)*.003*motion+Math.abs(Math.sin(phase))*.008*walking*motion;head.rotation.set(Math.sin(lastTime*.8)*.012*motion,Math.sin(lastTime*.45)*.018*motion,0);
    blink(lids,lastTime,darlene?2.15:.63);
    body.rotation.y=motion*.04*Math.sin(lastTime*.72);
    head.rotation.x+=speaking?.028*Math.sin(lastTime*4)*motion:0;
    skirtGroup.rotation.x=swing*.035;
    for(const {leg,side}of legs)leg.rotation.x=swing*side*.32;
    const speech=sampleSpeech(performance.lineId,Math.max(0,performance.lineOffset||0));jaw.scale.y=speaking?1+speech*.9:1;
    surfaces.setSpeech((jaw.scale.y-1)/.9);
    for(const {shoulder,elbow,side}of arms){shoulder.rotation.set(-.035+Math.sin(lastTime*.7+side)*.012*motion-swing*side*.23,0,side*.045);elbow.rotation.x=-.19+(speaking&&side===1?-.27*motion*(.6+.4*Math.sin(lastTime*2.3)):0);}
  },ready:surfaces.ready,diagnostics:()=>({name,identity,assetId:'code-native:'+identity,kind:'adult civilian mother',pose:'standing',time:lastTime,speaking:lastSpeaking,surfaces:surfaces.snapshot(),provenance:PROLOGUE_CAST_PROVENANCE}),dispose(){if(disposed)return;disposed=true;surfaces.dispose();const geometries=new Set(),materials=new Set();root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[]))materials.add(m);});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());root.clear();root.removeFromParent();}};
}
