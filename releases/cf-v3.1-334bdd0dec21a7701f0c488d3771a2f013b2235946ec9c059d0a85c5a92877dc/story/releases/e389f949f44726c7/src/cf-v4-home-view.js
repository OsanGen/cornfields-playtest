import * as THREE from 'three';
import {createGlendaActor} from './prologue-actors.js';
import {createBicycle} from './cf-v4-woodland-view.js';
import {createV4CrawlingHand} from './cf-v4-horror-view.js';
import {DARLENE_HOME,sampleDarleneArrival} from './cf-v4-woodland.js';
import {paintedFinish} from './ps2-style.js';
import {applyEnvironmentSurface} from './environment-materials.js';

const {floor,table,motherAtTable,bounds}=DARLENE_HOME;
const lerp=THREE.MathUtils.lerp;
function ease(t){
 const n=THREE.MathUtils.clamp(t,0,1);
 return n*n*(3-2*n);
}

export function createDarleneHome(){
 const group=new THREE.Scene();
 group.name='Darlene’s house and residential street';
 group.background=new THREE.Color(0x56566a);
 group.fog=new THREE.FogExp2(0x56566a,.034);
 const materials=[],textures=[],lights=[],colliders=[];
 const unitBox=new THREE.BoxGeometry(1,1,1);
 const gable=new THREE.BufferGeometry();
 gable.setAttribute('position',new THREE.Float32BufferAttribute([
  -.5,0,.5,.5,0,.5,0,1,.5,-.5,0,-.5,.5,0,-.5,0,1,-.5
 ],3));
 gable.setIndex([0,1,2,3,5,4,0,2,5,0,5,3,2,1,4,2,4,5,0,3,4,0,4,1]);
 gable.computeVertexNormals();
 function material(color,surface){
  const result=new THREE.MeshStandardMaterial({color,roughness:.94,flatShading:true});
  if(surface)applyEnvironmentSurface(result,{kind:surface,wet:false});
  materials.push(result);return result;
 }
 function mesh(parent,name,geometry,mat,width,height,depth,x,y,z){
  const object=new THREE.Mesh(geometry,mat);object.name=name;
  object.scale.set(width,height,depth);object.position.set(x,y,z);parent.add(object);
  return object;
 }
 function box(parent,name,mat,w,h,d,x,y,z){return mesh(parent,name,unitBox,mat,w,h,d,x,y,z);}
 function light(color,intensity,distance,x,y,z){
  const lamp=new THREE.PointLight(color,intensity,distance,1.6);
  group.add(lamp);lamp.position.set(x,y,z);lights.push(lamp);return lamp;
 }
 const lawn=material(0x565f45),clay=material(0x8e6249,'earth'),pavement=material(0x43454a),patch=material(0x5b5553);
 const siding=material(0xc4aa68,'wood'),pink=material(0xa77b73,'wood'),sage=material(0x859483,'wood');
 const trim=material(0xd7c7a3),concrete=material(0x90877c),shingles=material(0x4f454e),timber=material(0x785d49,'wood');
 const glass=material(0xd4aa73),glassLit=material(0xe8b46c);
 glassLit.emissive.setHex(0xb46f35);glassLit.emissiveIntensity=.45;
 box(group,'Red clay under the block',clay,65,.21,39,0,-.14,7.2);
 box(group,'Residential asphalt',pavement,64,.045,4.65,0,-.008,7.81);
 for(const [x,z,w,d] of [[-14,8.94,1.9,.72],[-7,7.11,2.2,.85],[-.7,8.45,2.8,.82],[7,6.56,1.3,.65],[13,9.05,1.6,.73]]){
  box(group,'Old asphalt repair',patch,w,.005,d,x,.019,z);
 }
 for(const z of [2.47,12.5])box(group,'Narrow front lots',lawn,57,.035,3.9,0,-.007,z);
 box(group,'Worn path from street to Darlene’s steps',concrete,.91,.02,3.51,.03,.012,3.37);

 function windowFrame(parent,x,y,z,pane){
  box(parent,'Painted window casing',trim,1.17,.88,.09,x,y,z);
  box(parent,'Window pane',pane,1.01,.71,.025,x,y,z+.055);
  box(parent,'Window crossbar',trim,1.06,.056,.05,x,y,z+.077);
  box(parent,'Window sash',trim,.055,.78,.05,x,y,z+.077);
  box(parent,'Window sill',trim,1.29,.065,.17,x,y-.45,z+.063);
 }
 function house(name,x,z,rotation,paint,main=false){
  const shell=new THREE.Group();shell.name=name;shell.position.set(x,0,z);shell.rotation.y=rotation;group.add(shell);
  const y=floor+1.10;
  box(shell,'Raised foundation',concrete,5.95,floor,5.35,0,floor/2,-2.67);
  for(const side of [-1,1])box(shell,'End wall',paint,.13,2.2,5.41,side*2.90,y,-2.66);
  box(shell,'Back wall',paint,5.92,2.2,.15,0,y,-5.34);
  // The front walls share the porch kit and leave a real opening for the hinge.
  for(const side of [-1,1]){
   box(shell,'Weatherboard facade',paint,2.34,2.2,.18,side*1.74,y,-.04);
   for(let row=0;row<7;row++)box(shell,'Lap siding',paint,2.34,.043,.04,side*1.74,floor+.15+row*.30,.06);
  }
  box(shell,'Header',paint,1.15,.27,.18,0,floor+2.065,-.04);
  mesh(shell,'Low shingle roof',gable,shingles,6.40,.94,5.83,0,floor+2.21,-2.64);
  mesh(shell,'Porch awning',gable,shingles,3.87,.46,1.87,0,floor+1.97,.91);
  box(shell,'Shallow porch floor',timber,3.66,floor,1.83,0,floor/2,.89);
  for(const side of [-1,1])box(shell,'Faded square porch post',trim,.13,1.75,.13,side*1.54,floor+.88,1.57);
  box(shell,'Concrete lower step',concrete,1.28,.12,.36,.04,.06,2.02);
  box(shell,'Concrete upper step',concrete,1.28,.23,.32,.04,.115,1.82);
  windowFrame(shell,-1.86,floor+1.25,.096,main?glass:glassLit);
  if(!main){
   windowFrame(shell,1.85,floor+1.25,.096,glass);
   box(shell,'Closed neighbor door',timber,1.17,1.96,.10,0,floor+.98,.016);
  }
  return shell;
 }
 house('Darlene’s weatherboard house',0,0,0,siding,true);
 house('Rose house on the next lot',-8.3,.10,.018,pink);
 house('Green house next door',8.20,-.27,-.03,sage);
 house('House at the bend',16.9,.45,.04,siding);
 house('House across the street',1.6,13.65,Math.PI,sage);
 for(const [x,z] of [[-11.7,4.47],[-2.1,4.62],[7.9,4.29],[16.7,4.61]]){
  box(group,'Roadside mailbox post',timber,.09,1.00,.09,x,.5,z);
  box(group,'Tin roadside mailbox',shingles,.30,.24,.46,x,1.05,z);
 }
 for(const x of [-16,10,24]){
  box(group,'Utility pole',timber,.14,6.10,.14,x,3.05,4.83);
  box(group,'Utility crossarm',timber,.87,.12,.11,x,5.83,4.83);
 }
 const wireGeometry=new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(-16,5.98,4.85),new THREE.Vector3(-3,5.30,4.85),
  new THREE.Vector3(10,5.98,4.85),new THREE.Vector3(17,5.60,4.85),new THREE.Vector3(24,5.98,4.85)
 ]);
 const wireMaterial=new THREE.LineBasicMaterial({color:0x36323d});materials.push(wireMaterial);
 const wire=new THREE.Line(wireGeometry,wireMaterial);wire.name='Utility wire';group.add(wire);
 const leaves=new THREE.IcosahedronGeometry(1,0),foliage=material(0x424e3d);
 for(const [x,z,w] of [[-15.2,2.17,2.05],[-6.57,2.42,1.88],[5.27,1.43,2.11],[13.7,1.47,2.15],[-6.45,12.27,1.92]]){
  box(group,'Shade tree trunk',timber,.23,3.1,.26,x,1.55,z).rotation.z=.06;
  mesh(group,'Faceted shade tree crown',leaves,foliage,w,1.38,w*.8,x,3.17,z);
 }

 const teal=material(0x639998,'paint'),cream=material(0xd4c694),vinyl=material(0x807b63),counter=material(0x745c4e);
 const inside=new THREE.Group();inside.name='Darlene’s kitchen';group.add(inside);
 box(inside,'Kitchen ceiling',cream,5.77,.06,5.21,0,floor+2.15,-2.64);
 box(inside,'Worn vinyl kitchen floor',vinyl,5.78,.023,5.33,0,floor+.011,-2.68);
 for(const side of [-1,1]){
  box(inside,'Blue-green kitchen wall',teal,.055,2.17,5.12,side*2.81,floor+1.09,-2.66);
  box(inside,'Kitchen baseboard',cream,.063,.14,5.1,side*2.77,floor+.07,-2.66);
  box(inside,'Blue-green entry wall',teal,2.17,2.17,.05,side*1.71,floor+1.09,-.15);
  box(inside,'Cream front-door casing',cream,.12,2.08,.15,side*.60,floor+1.04,-.12);
 }
 box(inside,'Blue-green wall behind Darlene',teal,5.70,2.17,.06,0,floor+1.09,-5.19);
 box(inside,'Back baseboard',cream,5.63,.14,.06,0,floor+.07,-5.14);
 box(inside,'Cream lintel',cream,1.32,.13,.16,0,floor+1.99,-.12);
 windowFrame(inside,-1.65,floor+1.31,-5.09,glass);
 const hinge=new THREE.Group();hinge.name='Darlene’s working front-door hinge';hinge.position.set(-.547,floor,-.085);group.add(hinge);
 box(hinge,'Painted front-door leaf',timber,1.09,1.97,.095,.545,.985,0);
 for(const y of [.55,1.37])box(hinge,'Inset door panel',counter,.77,.49,.014,.54,y,.052);
 const brass=material(0xc5a37a);
 for(const z of [-.080,.081])box(hinge,'Door knob',brass,.073,.074,.066,.97,.98,z);
 box(inside,'Kitchen counter',counter,.56,.85,3.43,-2.48,floor+.43,-3.22);
 box(inside,'Kitchen worktop',cream,.62,.075,3.49,-2.48,floor+.87,-3.22);
 for(const z of [-1.86,-2.47,-3.08,-3.69,-4.30])box(inside,'Counter cabinet pull',brass,.072,.038,.14,-2.165,floor+.72,z);
 box(inside,'Sink basin',pavement,.36,.039,.56,-2.48,floor+.91,-3.71);
 box(inside,'Kitchen shelf',counter,1.49,.077,.25,1.46,floor+1.35,-4.95);
 const enamel=material(0xa96e59);
 for(const [m,finish] of [[counter,'wood'],[cream,'metal'],[timber,'wood'],[vinyl,'tile']]){
   m.map=paintedFinish(finish);textures.push(m.map);
 }
 const linen=material(0xc78464);
 for(const side of [-1,1])for(let i=0;i<4;i++){
  const x=-1.65+side*(.39+i*.062);
  box(inside,'Pleated curtain',i%2?linen:pink,.067,1.11,.068,x,floor+1.31,-4.952+i%2*.029);
 }
 const fenceMat=material(0x685b52),rails=new THREE.InstancedMesh(unitBox,fenceMat,72);
 const rail=new THREE.Object3D();let count=0;
 for(const side of [-1,1]){
  const x=side*3.21;
  for(let n=0;n<4;n++)box(group,'Weathered fence post',fenceMat,.06,1.04,.06,x,.52,n*1.5);
  box(group,'Galvanized top rail',fenceMat,.045,.052,4.5,x,1,2.25);
  for(let n=0;n<18;n++)for(const slope of [-1,1]){
   rail.position.set(x,.5,.13+n*.25);rail.scale.set(.012,1.036,.012);rail.rotation.x=slope*.24;
   rail.updateMatrix();rails.setMatrixAt(count++,rail.matrix);
  }
 }
 group.add(rails);
 for(const [x,z,h] of [[1.03,-4.93,.19],[1.39,-4.94,.30],[1.86,-4.93,.23]])box(inside,'Stored kitchen tin',enamel,.16,h,.13,x,floor+1.40+h/2,z);
 box(inside,'Kitchen icebox',cream,.85,1.45,.59,2.28,floor+.73,-4.03);
 box(inside,'Icebox handle',timber,.054,.32,.12,1.875,floor+1.13,-3.69);
 const topY=floor+.759,tableX=.18,tableZ=-3.02;
 box(inside,'Darlene’s kitchen table',counter,1.70,.085,1.19,tableX,topY-.033,tableZ);
 for(const x of [-.54,.90])for(const z of [-3.47,-2.57])box(inside,'Table leg',timber,.10,.71,.10,x,floor+.355,z);
 box(inside,'Chair back across the kitchen table',timber,.49,.48,.089,.34,floor+.69,-4.08);
 const dim=new THREE.HemisphereLight(0xa09acb,0x815748,1.19);group.add(dim);lights.push(dim);
 light(0xeebd8a,4.5,6.4,.30,2.31,1.14);
 light(0xffd1a2,4.4,7.1,-.22,floor+2.01,-3.06);
 light(0xa9d2e8,1.8,5.4,1.37,floor+1.32,-2.15);
 const practical=material(0xf5d6a5);practical.emissive.setHex(0xd49d59);practical.emissiveIntensity=.7;
 box(inside,'Dish cloth',linen,.23,.25,.023,-.21,topY-.12,tableZ+.599);
 box(inside,'Folded cloth',linen,.23,.009,.205,-.21,topY+.016,tableZ+.497);
 box(inside,'Kitchen ceiling bulb',practical,.25,.094,.25,-.22,floor+2.065,-3.06);

 function sheet(name,words,w,d){
  const base=material(0xf4e7c9);
  if(typeof document!=='undefined'){
   const canvas=document.createElement('canvas');canvas.width=256;canvas.height=192;
   const c=canvas.getContext('2d');
   if(c){
    c.fillStyle='#efe4cb';c.fillRect(0,0,256,192);c.fillStyle='#3b4346';c.textAlign='center';
    words.forEach((word,i)=>{c.font=i?'bold 17px monospace':'bold 28px monospace';c.fillText(word,128,47+i*35,235);});
    const image=new THREE.CanvasTexture(canvas);image.colorSpace=THREE.SRGBColorSpace;textures.push(image);base.map=image;
   }
  }
  const paper=new THREE.Mesh(unitBox,base);paper.name=name;paper.scale.set(w,d,.004);paper.rotation.x=-Math.PI/2;group.add(paper);
  return paper;
 }
 const report=sheet('Clarence academic results',['4.0','CLARENCE LEMONS','ADVANCED PHYSICS'],.43,.33);
 const brochure=sheet('MIT brochure',['MIT','YOUR FUTURE'],.31,.38);
 const mother=createGlendaActor({name:'Darlene Lemons',faceted:true,faceEnabled:false,darlene:true});group.add(mother.root);
 const otherHand=createV4CrawlingHand({color:0x98684c}),bicycle=createBicycle(THREE);
 otherHand.root.name='Clarence’s hand at the table';group.add(otherHand.root,bicycle.group);
 const grips=new THREE.Group();grips.name='Clarence holding the handlebars';bicycle.group.add(grips);
 const skin=material(0x98684c),sleeve=material(0x565548),fist=new THREE.IcosahedronGeometry(1,0);
 for(const side of [-1,1]){
  mesh(grips,'Hand on grip',fist,skin,.084,.067,.073,.358,1.143,side*.236);
  mesh(grips,'Thumb curled around grip',fist,skin,.057,.035,.037,.346,1.118,side*.182);
  box(grips,'Part of Clarence’s sleeve',sleeve,.21,.060,.070,.238,1.112,side*.247).rotation.z=.16;
 }
 const porchPose=sampleDarleneArrival(0);
 const tableLook={...motherAtTable,y:floor+1.07};
 const anchors=[
  {id:'DARLENE_HOME',position:{x:porchPose.player.x,y:0,z:porchPose.player.z},
   lookTarget:{x:porchPose.player.x-Math.sin(porchPose.player.yaw),y:porchPose.eyeHeight-.12,z:porchPose.player.z-Math.cos(porchPose.player.yaw)},eyeHeight:porchPose.eyeHeight},
  {id:'DARLENE_TABLE',position:{...table,y:floor},lookTarget:tableLook,eyeHeight:1.40}
 ];
 for(const side of [-1,1]){
  const minX=side<0?-2.95:.57,maxX=side<0?-.57:2.95;
  colliders.push({id:'entry wall '+side,minX,maxX,minZ:-.194,maxZ:.07});
 }
 colliders.push({id:'kitchen table',minX:tableX-.85,maxX:tableX+.85,minZ:tableZ-.595,maxZ:tableZ+.595});

 function update({time=0,token,speechLine,reduced=false,dramatization,encounter}={}){
  const later=token?.sceneId==='CF-S07';
  const arrival=encounter?.homecoming??porchPose;
  const motherPose=later?{...motherAtTable,yaw:0,moving:false}:arrival.mother;
  mother.root.position.set(motherPose.x,floor,motherPose.z);mother.root.rotation.y=motherPose.yaw;
  const speaking=speechLine?.speaker==='DARLENE_MEMORY'&&speechLine.playing===true,offset=speechLine?.offsetSeconds||0;
  mother.pose({time,mode:motherPose.moving?'walk':'standing',phase:time*5.5,speaking,reduced,performance:{lineId:speechLine?.id,lineOffset:offset}});
  hinge.rotation.y=1.43*(later?0:arrival.door);
  bicycle.group.visible=!later;bicycle.group.position.set(arrival.bike.x,0,arrival.bike.z);
  bicycle.group.rotation.set(-arrival.bike.lean,arrival.bike.yaw+Math.PI/2,0,'YXZ');
  for(const wheel of bicycle.wheels)wheel.rotation.z=-arrival.bike.distance/.34;
  grips.visible=!later&&arrival.bike.lean<.095;
  const papersIn=ease((time-.24)/1.04),gesture=Math.sin(Math.PI*papersIn);
  report.visible=brochure.visible=later;
  report.position.set(lerp(.07,-.21,papersIn),topY+.022,lerp(-3.52,-3.00,papersIn));report.rotation.z=-.15;
  const showingBrochure=speechLine?.id==='CF-S10-D04',raise=showingBrochure?Math.sin(Math.PI*ease(offset/1.35)):0;
  brochure.position.set(.34,topY+.025+.15*raise,lerp(-3.41,-3.03,papersIn));brochure.rotation.x=-Math.PI/2+.59*raise;brochure.rotation.z=.10;
  const reach=mother.root.getObjectByName(later?'Glenda shoulder -1':'Glenda shoulder 1');
  if(reach)reach.rotation.x-=later?.89*gesture+.91*raise:1.13*Math.sin(Math.PI*ease(arrival.door/.57));
  const held=dramatization?.beats?.find(beat=>beat.id==='withheld-confession');
  const handIn=later?ease((time-.6)/.50):ease((arrival.walk-.77)/.23);
  otherHand.root.visible=handIn>0;
  otherHand.root.scale.setScalar(later?1.02:.76);
  otherHand.update({position:{x:.49,y:topY-.09+.065*handIn,z:lerp(-2.21,-2.48,handIn)+(held?.progress||0)*.23},yaw:.07,activeSeconds:time,reducedEffects:reduced});
 }
 return {group,anchor:anchors[0],anchors,bounds,colliders,update,dispose(){
  rails.dispose();mother.dispose();otherHand.dispose();grips.removeFromParent();bicycle.dispose();
  for(const geometry of [unitBox,gable,wireGeometry,leaves,fist])geometry.dispose();
  for(const value of [...materials,...textures,...lights])value.dispose();
  group.clear();
 }};
}
