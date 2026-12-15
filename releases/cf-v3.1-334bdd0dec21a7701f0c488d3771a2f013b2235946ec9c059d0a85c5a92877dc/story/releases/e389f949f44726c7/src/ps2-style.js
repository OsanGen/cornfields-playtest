import * as THREE from 'three';

/** CF-V1.1 material wrapper. No mesh, rig, collision, camera or game-state edits.
 * Compose inherited shader hooks. Opaque painted surfaces only: practical lights,
 * glass, liquid, foliage cutouts and screen/UI materials keep their own treatment.
 */
export const PS2_STYLE=Object.freeze({version:'cf-ps2-v1',environmentGrid:128,characterGrid:256,colorSteps:31});
export function applyPS2Materials(target,{profile='environment'}={}){
  let changed=0;
  function material(m){
    if(!m||!(m.isMeshStandardMaterial||m.isMeshPhongMaterial||m.isMeshLambertMaterial)||m.transparent||m.alphaTest>0||m.userData?.ps2Exclude)return;
    if(m.emissive&&m.emissive.getHex()!==0&&Number(m.emissiveIntensity??1)>0)return;
    if(profile==='character'&&'flatShading' in m&&!m.flatShading){m.flatShading=true;m.needsUpdate=true;}
    const prior=m.userData.cfPS2;
    if(prior){
      if(profile==='character'&&prior.profile!=='character'){prior.profile='character';m.needsUpdate=true;}
      if('roughness'in m)m.roughness=Math.max(.88,Number(m.roughness)||0);
      if('metalness'in m)m.metalness=Math.min(.1,Number(m.metalness)||0);
      if('envMapIntensity'in m)m.envMapIntensity=Math.min(.15,Number(m.envMapIntensity)||0);
      return;
    }
    const state=m.userData.cfPS2={version:PS2_STYLE.version,profile};
    if('roughness'in m)m.roughness=Math.max(.88,Number(m.roughness)||0);
    if('metalness'in m)m.metalness=Math.min(.1,Number(m.metalness)||0);
    if('envMapIntensity'in m)m.envMapIntensity=Math.min(.15,Number(m.envMapIntensity)||0);
    if('shininess'in m)m.shininess=Math.min(8,Number(m.shininess)||0);
    const before=m.onBeforeCompile,key=m.customProgramCacheKey;
    const inheritedKey=key?key.call(m):'';
    m.onBeforeCompile=function(shader,renderer){
      before?.call(m,shader,renderer);
      const grid=state.profile==='character'?PS2_STYLE.characterGrid:PS2_STYLE.environmentGrid;
      const uniform=shader.uniforms.cfPS2TexelGrid;
      if(uniform)uniform.value.set(grid,grid);
      else shader.uniforms.cfPS2TexelGrid={value:new THREE.Vector2(grid,grid)};
      // Inherited hooks may already have applied PS2 to this shader. Keep the
      // live profile uniform, but inject the declaration and grading only once.
      if(/\buniform\s+vec2\s+cfPS2TexelGrid\s*;/.test(shader.fragmentShader))return;
      shader.fragmentShader='uniform vec2 cfPS2TexelGrid;\n'+shader.fragmentShader;
      const chunk=THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )','texture2D( map, (floor(vMapUv * cfPS2TexelGrid) + 0.5) / cfPS2TexelGrid )');
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',chunk);
      if(m.isMeshStandardMaterial)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>','roughnessFactor = max(roughnessFactor, 0.88); metalnessFactor = min(metalnessFactor, 0.1);\n#include <lights_physical_fragment>');
      // Fixed colour precision rather than a full-screen blur/pixel filter.
      const levels=state.profile==='character'?'63.0':'31.0';
      const grade='outgoingLight = floor(max(outgoingLight, vec3(0.0)) * '+levels+' + 0.5) / '+levels+';\n';
      if(shader.fragmentShader.includes('#include <opaque_fragment>'))shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',grade+'#include <opaque_fragment>');
      else shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',grade+'#include <output_fragment>');
    };
    m.customProgramCacheKey=function(){return inheritedKey+'|'+PS2_STYLE.version+'|'+state.profile;};
    m.needsUpdate=true;changed++;
  }
  if(target?.isMaterial)material(target);
  else target?.traverse?.(o=>{if(o.isMesh)for(const m of [].concat(o.material||[]))material(m);});
  return changed;
}

// Small local-space painted surfaces. One shared luminance map per finish per
// set. The owning set retires the maps. No network dependency or frame clock.
export function paintedFinish(kind){
  const n=128,data=new Uint8Array(n*n*4);
  const grain=(x,y)=>{const f=Math.sin(73.73*x+117.31*y)*9138.71;return f-Math.floor(f);};
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const a=grain(x,y),b=grain(x>>2,y>>2),brush=grain(x>>4,y>>1);
    const edge=Math.min(x,y,n-x-1,n-y-1);
    let value=.82+.08*b+.09*a;
    if(kind==='metal'){
      value=.78+.09*brush+.04*a+.06*Math.sin(.16*y+.7*Math.sin(x/60));
      if(edge===0)value=y<63?1:.34;
      if(edge>0&&edge<4)value*=.65+.28*a;
      if(grain(x,2)>.93&&y<grain(x,5)*80)value*=.85;
      if(a>.993)value=.3;
    }else if(kind==='plaster'){
      value=(.78+.12*b+.08*a+.03*Math.sin(.55*x))*(.56+.44*Math.min(1,y/29,(127-y)/15));
      if(x%16===0)value*=.78;
    }else if(kind==='tile'){
      const seam=Math.min(x%16,y%16);
      value=(seam===0?.42:.77+.12*grain(x>>4,y>>4)+.08*b+.04*a)+(seam===1?.10:0);
    }else if(kind==='wood'){
      value=.62+.16*a+.11*brush+.1*Math.sin(y*2+.7*Math.sin(x/11));
      if(y%16===0)value*=.48;
    }
    const i=4*(x+y*n);
    data[i]=data[i+1]=data[i+2]=Math.min(255,255*value);data[i+3]=255;
  }
  const map=new THREE.DataTexture(data,n,n);
  map.name='Painted '+kind;map.magFilter=THREE.NearestFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.needsUpdate=true;
  return map;
}

// Floor contact, light pools and haze use the same soft, faceted radial falloff.
export function softPatch(parent,name,color,opacity,w,h,x,y,z,additive=false){
  const geo=new THREE.PlaneGeometry(w,h);
  const m=new THREE.MeshBasicMaterial({transparent:true,opacity,color,depthWrite:false,blending:additive?THREE.AdditiveBlending:THREE.NormalBlending});
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 patchUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npatchUV=uv;');
    shader.fragmentShader='varying vec2 patchUV;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
      'vec2 pUV=patchUV*2.-1.; float radial=max(0.,1.-dot(pUV,pUV)); diffuseColor.a*=radial*radial;\n#include <opaque_fragment>');
  };
  const mesh=new THREE.Mesh(geo,m);mesh.name=name;mesh.position.set(x,y,z);mesh.rotation.x=-Math.PI/2;
  parent.add(mesh);
  mesh.userData.ps2Exclude=true;
  return mesh;
}
