// Authored adapter, cue and anchor data. Scene transitions and lease ownership
// remain in cf-v31-adapters.js; this module only describes scene staging.
import {angle,ease,mix} from './prologue-performance.js';

export const GLENDA_ENTRANCE_SECONDS=5.2;
export function sampleGlendaEntrance(seconds){
  const t=Math.max(0,seconds),first=ease(t,.65,2.2),second=ease(t,2.2,4.5);
  const x=mix(mix(13.35,12.2,first),11.3,second),z=mix(7,6.3,second);
  const walking=t>.65&&t<4.5;
  const gait=walking?Math.min(ease(t,.65,1),1-ease(t,4.15,4.5)):0;
  const yaw=angle(angle(-Math.PI/2,Math.atan2(-.9,-.7),ease(t,1.95,2.45)),Math.atan2(9.05-11.3,7-6.3),ease(t,4.5,GLENDA_ENTRANCE_SECONDS));
  const distance=1.15*first+Math.hypot(.9,.7)*second;
  return {seconds:t,phase:t>=GLENDA_ENTRANCE_SECONDS?'settled':'entering',x,z,yaw,gait,distance,
    stridePhase:distance/.42*Math.PI,doorAngle:1.3*ease(t,0,.6)*(1-ease(t,2.1,2.9))};
}
export const BINDINGS = Object.freeze({
  'CF-S01':['call',null,null],
  'CF-S02':['cruiser',null,null],
  'CF-S03':['farm','FARM_FRONT','FARM_FRONT'],
  'CF-S04':['farm','FARM_INTERIOR','INTERVIEW'],
  'CF-S05':['farm','FARM_INTERIOR','INTERVIEW'],
  'CF-S06':['farm','FARM_INTERIOR','INTERVIEW'],
  'CF-S07':['schoolMemory','CLASSROOM','CLASSROOM'],
  'CF-S08':['farm','FARM_INTERIOR','INTERVIEW'],
  'CF-S09':['childMemory','CHILDHOOD_POCKET','CHILDHOOD_FIXED_VIEWS'],
  'CF-S10':['farm','FARM_INTERIOR','INTERVIEW'],
  'CF-S11':['search','FARM_INTERIOR','INTERVIEW'],
  'CF-S12':['hand','SEARCH_TRAIL','SEARCH_BEND'],
  'CF-S13':['recovery','FARM_YARD','YARD_RECOVERY'],
  'CF-S14':['investigationCutaway','FARM_INTERIOR','FORENSICS'],
  'CF-S15':['investigationCutaway','SEARCH_TRAIL','SEARCH_BEND'],
  'CF-S16':['sky',null,null],
  'CF-S17':['projector',null,null],
  'CF-S18':['trial',null,null],
  'CF-S19':['revelation','CREATURE_REVEAL','CREATURE_REVEAL'],
  'CF-S20':['title1955',null,null],
  'CF-S21':['historical','HISTORICAL_TABLE','HISTORICAL_TABLE'],
  'CF-S22':['historical','HISTORICAL_WORK_LUNCH','HISTORICAL_DESK'],
  'CF-S23':['historical','HISTORICAL_DINNER','HISTORICAL_TABLE'],
  'CF-S24':['historical','HISTORICAL_STORE','HISTORICAL_STORE_COUNTER'],
});

// Composite staging is explicit rather than inferred from ranges or names.
export const COMPOSITE_CUES = Object.freeze({
  'CF-S14':{D02:'D02_TO_D08',D03:'D02_TO_D08',D04:'D02_TO_D08',D05:'D02_TO_D08',D06:'D02_TO_D08',D07:'D02_TO_D08',D08:'D02_TO_D08',D09:'BEFORE_D09',D16:'BEFORE_D16'},
  'CF-S15':{D02:'D02_TO_D06',D03:'D02_TO_D06',D04:'D02_TO_D06',D05:'D02_TO_D06',D06:'D02_TO_D06',D08:'BEFORE_D08'},
  'CF-S22':{D04:'D04_TO_D08',D05:'D04_TO_D08',D06:'D04_TO_D08',D07:'D04_TO_D08',D08:'D04_TO_D08'},
});

export const STAGE_ANCHORS = Object.freeze({
  'CF-S05':{D04:['FARM_FRONT','FRONT_DOOR'],D06:['FARM_INTERIOR','INTERVIEW']},
  'CF-S14':{BEFORE_D09:['FARM_INTERIOR','KITCHEN_PRIVATE'],BEFORE_D16:['FARM_YARD','PORCH_STANLEY']},
  'CF-S15':{BEFORE_D08:['FARM_YARD','PORCH_STANLEY'],AFTER_D13:['FARM_YARD','FIELD_EDGE']},
  'CF-S22':{D03:['HISTORICAL_WORK_LUNCH','HISTORICAL_TABLE']},
});

export function actorBindingsFor(sceneId,binding,activeSceneId=sceneId) {
  if(activeSceneId==='CF-S12'&&binding[1]==='FARM_YARD')return [{role:'MIKE',anchorId:'FIELD_EDGE'},{role:'STANLEY',anchorId:'STANLEY_PORCH_ACTOR'}];
  if(activeSceneId==='CF-S17'&&binding[2]==='V4_KITCHEN_PRIVATE')return [
    {role:'GLENDA',anchorId:'V4_GLENDA_KITCHEN'},
    {role:'STANLEY',anchorId:'STANLEY_KITCHEN'},
    {role:'MIKE',anchorId:'MIKE_KITCHEN_DOOR',hiddenUntilCue:'MIKE_ENTERS_KITCHEN'}
  ];
  if(activeSceneId==='CF-S20'&&binding[2]==='PORCH_STANLEY')return [{role:'STANLEY',anchorId:'STANLEY_PORCH_ACTOR'}];
  const interview=binding[1]==='FARM_INTERIOR'&&['CF-S04','CF-S05','CF-S06','CF-S08','CF-S10'].includes(sceneId);
  const actors=binding[1]==='FARM_INTERIOR'?[{role:'MIKE',anchorId:'MIKE_INTERVIEW'},interview?{role:'STANLEY',anchorId:'STANLEY_SEATED',pose:'seated'}:{role:'STANLEY',anchorId:'STANLEY_INTERVIEW'}]:[];
  if(interview)actors.push({role:'GLENDA',anchorId:'GLENDA_INTERVIEW',...(activeSceneId==='CF-S04'?{entrance:'back-door'}:{})});
  if(binding[1]==='FARM_INTERIOR'&&sceneId==='CF-S14'&&binding[2]==='KITCHEN_PRIVATE')actors.push({role:'GLENDA',anchorId:'GLENDA_KITCHEN'});
  if(binding[1]==='FARM_YARD'&&sceneId==='CF-S13')actors.push({role:'GLENDA',anchorId:'GLENDA_RECOVERY'},{role:'MIKE',anchorId:'YARD_EXIT'});
  return actors;
}
