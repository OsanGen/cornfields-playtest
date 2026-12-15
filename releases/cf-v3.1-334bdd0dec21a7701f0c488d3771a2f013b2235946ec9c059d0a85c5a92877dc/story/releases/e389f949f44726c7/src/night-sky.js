import * as THREE from 'three';
import {createVisualResourceDisposer} from '../../../../shared/runtime/visual-resources.js';
import {runCleanups} from '../../../../shared/runtime/resource-scope.js';

// Optional background only. It never changes the scene's lights or environment.
export async function installNightSky({scene,camera,isCurrent=()=>true,disposeResource=createVisualResourceDisposer(),loader=new THREE.TextureLoader(),deadlineMs=8000,environmentAssets=null}){
  let expired=false,timeout;
  const lease=environmentAssets?.acquire('night-sky.jpg',true);
  const loading=(lease?lease.ready.then(source=>source.clone()):loader.loadAsync(new URL('../assets/field/night-sky.jpg',import.meta.url).href)).then(texture=>{
    if(expired||!isCurrent()){runCleanups([()=>disposeResource(texture),()=>lease?.release()]);throw new Error('Night sky owner or deadline expired');}
    return texture;
  });
  let texture;
  try{
    texture=await Promise.race([loading,new Promise((_,reject)=>{
      timeout=setTimeout(()=>{expired=true;reject(new Error('Night sky load timed out'));},deadlineMs);
    })]);
  }catch(error){lease?.release();throw error;}finally{clearTimeout(timeout);}
  if(!isCurrent()){runCleanups([()=>disposeResource(texture),()=>lease?.release()]);throw new Error('Night sky owner expired');}
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=THREE.RepeatWrapping;texture.wrapT=THREE.ClampToEdgeWrapping;
  texture.generateMipmaps=false;texture.minFilter=texture.magFilter=THREE.LinearFilter;
  const geometry=new THREE.SphereGeometry(70,32,16);
  const material=new THREE.MeshBasicMaterial({map:texture,side:THREE.BackSide,fog:false,depthWrite:false,depthTest:false});
  // Fade only the bottom edge into the live field mist, including during lightning.
  if(scene.fog?.color)material.onBeforeCompile=shader=>{
    shader.uniforms.mistColor={value:scene.fog.color};
    shader.vertexShader='varying float skyHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n skyHeight=position.y/70.0;');
    shader.fragmentShader='varying float skyHeight; uniform vec3 mistColor;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight=mix(mistColor,outgoingLight,smoothstep(0.,.21,skyHeight));\n #include <opaque_fragment>');
  };
  const sky=new THREE.Mesh(geometry,material);
  sky.name='Photographic night sky';sky.renderOrder=-1000;sky.frustumCulled=false;
  // Place the photographed moon in the existing moonlight's western quadrant.
  sky.rotation.y=-Math.PI/4;
  scene.add(sky);
  const normal=material.color.clone(),red=new THREE.Color(0xff3020);
  const update=(amount=0,flash=0)=>{sky.position.copy(camera.position);material.color.copy(normal).lerp(red,amount).multiplyScalar(1+flash*.65);};
  update();
  let disposed=false;
  return {update,texture,dispose(){if(disposed)return;disposed=true;runCleanups([()=>sky.removeFromParent(),...[geometry,material,texture].map(resource=>()=>disposeResource(resource)),()=>lease?.release()]);},stats:{source:'Solitude Night',width:texture.image.width,height:texture.image.height,
    drawCalls:1,triangles:geometry.index.count/3,animated:false,environmentLighting:false}};
}
