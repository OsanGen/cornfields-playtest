import {createIdentityCard,STORY_IDENTITIES} from './cf-story-memory.js';
import {classroomBeat} from './sadie-classroom.js';
import {pathTo} from './maze.js';
import {
  createGame, startGame, pauseGame, resumeGame,
  updateGame, gameSnapshot, blocksFor,
} from './game.js';
import {createStepper} from './runtime-loop.js';
import {createInput} from './input.js';
import {createTouchInput} from './touch-input.js';
import {normalizeAlias} from './horror-presentation.js';
import {attachSurvivalEnding,survivalLine} from './survival-ending.js';
import {SURVIVAL_LINES} from './survival-script.js';
import {createUI,createV31UI} from './ui.js';
import {createStorySession} from './story-session.js';
import {createTransitionMetrics} from './transition-metrics.js';
import {createCharacterTitleClock} from './character-title-clock.js';
import {createStoryPresentation} from './story-presentation.js';
import {createTrialSessionBridge} from './trial-session.js';
import {createBrowserSession} from './browser-session.js';
import {developmentFixture} from './development.js';
import {createIntro, INTRO_ENABLED} from './intro.js';
import {setReturnOpen} from './corn-layout.js';
import {enterOpenField} from './corridor-run.js';
import {createOpening} from './opening.js';
import {PROLOGUE_END_LINE} from './prologue-script.js';
import {checkpointVisionState} from './checkpoint-vision.js';
import {sessionActivity} from './session-activity.js';
import {createFrameRecorder} from './frame-recorder.js';
import {createStartupTransaction} from '../../../../shared/runtime/startup-transaction.js';
import {runCleanups} from '../../../../shared/runtime/resource-scope.js';
import {createPointerCapture} from '../../../../shared/runtime/pointer-capture.js';
import {storyInputReadiness} from './cf-v4-input-readiness.js';

const SCENE_LOADER_MS=420;

/**
 * Owns one game session and its browser lifecycle.
 * Scene/audio are supplied by the entrypoint; tests use small adapters.
 * Importing this module has no browser or WebGL side effects.
 */
export function createGameApp({
  maze, view, audio, weather = null, document, window,
  debug = false,
  reducedMotion = false,
  touch = false,
  horror = true,
  introEnabled = INTRO_ENABLED,
  introView = null,
  prologueEnabled = false,
  prologueView = null,
  prologueAudio = null,
  survivalEndingEnabled = false,
  survivalView = null,
  survivalAudio = null,
  ready = null,
  onLevelComplete = null,
  onLevelSelect = null,
  crashOriginal = false,
  v31View = null, candidateManifestId = null,
  characterTitlePresentation = null,
  development = null,
  now = () => performance.now(),
  requestFrame = callback => window.requestAnimationFrame(callback),
  cancelFrame = id => window.cancelAnimationFrame(id),
}) {
  const acquisition=createStartupTransaction();
  try{
  if(characterTitlePresentation)acquisition.own(characterTitlePresentation);
  const v31Enabled=!!v31View;
  const storyActivationAllowed=()=>!touch||window.innerWidth>=window.innerHeight;
  if(v31Enabled){introEnabled=false;prologueEnabled=false;survivalEndingEnabled=false;}
  let storyRoute=null,storyUI=null,storyDialogue=null,storyVoice=null,storyInteract=null,storySession=null,storyPresentation=null;
  // Internal presentation reads borrow state for this synchronous call only.
  const readStory=()=>storyRoute?.readFrame?.()||storyRoute?.frame();
  const readStoryStatus=()=>storyRoute?.readStatus?.()||readStory();
  const canvas = document.getElementById('scene');
  const ui = createUI(document, {debug, reducedMotion, touch, horror});
  const identityCard=acquisition.own(createIdentityCard({document}));
  const listeners = [];
  acquisition.defer(()=>{for(const remove of listeners.splice(0).reverse())remove();});
  let game = createGame(maze);
  if(survivalEndingEnabled)attachSurvivalEnding(game);
  let previousMode = game.mode;
  let last = now();
  let frameId = null;
  let cancelSceneReveal = null;
  let disposed = false;
  let loopStarted=false,dirty=true,ticking=false,storyRenderError=null,storyCapture=null,captureError=null,graphicsError=null;
  let cleanupErrors=[];
  const recording=!!development||debug,frameRecorder=createFrameRecorder();
  const disposalListeners=new Set();
  let levelCompleteSent = false;
  let manual = false;
  let visualCheckSuspended = false;
  let pointerError = null;
  let audioTicks = 0;
  let entryAttempt = 0;
  const characterTitleClock=createCharacterTitleClock();
  let presentedTitleKey=null;
  let presentedPush=null,pushMode='repeat',presentedCallRadio=null,presentedDashboardOff=null;
  let quietWalk=false,stayAfterLullaby=false,storyJournalRun=null,soundFeedback=null,soundFeedbackTimer=null;
  const storyJournal=new Map();
  function queueStoryInteraction(frame){
    if(frame?.state?.status!=='active'||!frame.token||!frame.presentation?.canInteract)return;
    storyInteract={token:frame.token,target:frame.presentation.interactionTarget};
  }
  function observeStoryJournal(frame){
    if(storyJournalRun!==frame.state.run_id){storyJournalRun=frame.state.run_id;storyJournal.clear();quietWalk=false;stayAfterLullaby=false;}
    const {token,dialogue,presentation}=frame;
    if(!token||frame.state.status!=='active'||document.hidden||frame.error||frame.recapping||presentation?.ready===false)return;
    if(dialogue?.text&&dialogue?.lineId&&dialogue.speaker!=='TITLE_CARD'){
      const key=`${token.sceneId}:${dialogue.lineId}`;
      let item=storyJournal.get(key);
      if(!item){item={scene:token.sceneId,speaker:dialogue.speaker,pages:[]};storyJournal.set(key,item);}
      item.pages[dialogue.pageIndex]=dialogue.text;
    }
    if(presentation?.observation){
      const {id,text}=presentation.observation;
      const key=`${token.sceneId}:${id}`;
      if(!storyJournal.has(key))storyJournal.set(key,{scene:token.sceneId,speaker:null,pages:[text]});
    }
  }
  const transitionMetrics=createTransitionMetrics({now,enabled:recording});
  acquisition.defer(()=>transitionMetrics.cancel());
  acquisition.defer(()=>clearTimeout(soundFeedbackTimer));
  let alias='STRANGER';
  let coreReady = !ready, coreError = null, introAudioAttempt = 0, introEntering = false, pendingCapture = null;
  let creditsOpen = false;
  let storyIntroSeen=false;
  prologueEnabled=prologueEnabled&&introEnabled;
  let openingStage=null,endingAt=null,handoffAt=null;
  const intro = acquisition.own(prologueEnabled?createOpening({onTransition:()=>{input.clear();input.quarantine?.();prologueAudio?.pause();},crashOriginal,crashReady:()=>prologueView?.crashReady?.()??true,onCue:id=>prologueAudio?.cue(id),onIntroCue:id=>audio.introCue?.(id)}):createIntro({enabled:introEnabled, onCue:id=>audio.introCue?.(id)}));
  acquisition.defer(()=>{disposed=true;if(frameId!==null)cancelFrame(frameId);cancelSceneReveal?.();});
  if(prologueEnabled){ui.node('player-alias').value='CLARENCE';document.body.classList.toggle('story-player',true);}
  const fieldGuide=ui.node('field-guide'),storyGuide=ui.node('story-guide');
  if(fieldGuide)fieldGuide.hidden=v31Enabled;
  if(storyGuide)storyGuide.hidden=!v31Enabled;
  if(v31Enabled)document.body.classList.toggle('story-player',true);
  else {
    ui.node('loading').textContent='FIND SADIE YATES · 2 ROUNDS · NO SAVES';
    if(!touch)ui.node('control-summary').textContent='WASD MOVE · CLICK FIRE · E INTERACT';
  }
  if (ready) Promise.resolve(ready).then(()=>{if(!disposed){coreReady=true;present();}},error=>{
    if(!disposed){coreError=error.message;ui.showError('The scene files could not load. Reload to try again.');present();}
  });

  const pendingStoryPush=f=>f?.state?.status==='active'&&f.presentation?.pushRequired===true&&!!f.token;
  const storyPush=(f=readStoryStatus())=>pendingStoryPush(f)&&['runId','sceneId','entryId'].every(key=>presentedPush?.[key]===f.token[key]);
  const inputReadiness=story=>storyInputReadiness({story,touch,width:window.innerWidth,height:window.innerHeight,pointerLocked:document.pointerLockElement===canvas,focused:document.hasFocus?.()!==false,hidden:!!document.hidden,coreReady:coreReady&&!coreError,graphicsError:!!graphicsError});
  const input = acquisition.own((touch ? createTouchInput : createInput)({
    document,
    canvas,
    isPlaying: () => storyRoute?readStoryStatus()?.state?.status==='active':intro.active?prologueEnabled&&intro.stage==='prologue'&&intro.phase==='playing':game.mode === 'playing',
    isQte:()=>game.interaction?.phase==='qte'||readStoryStatus()?.presentation?.fieldQte===true,
    isStoryPush:storyPush,
    interactionTarget:()=>readStory()?.presentation?.interactionTarget,
    gameplayOwnsSpace:()=>document.pointerLockElement===canvas&&(storyPush()||readStoryStatus()?.presentation?.fieldQte===true),
    inputTime:stamp=>manual?inputElapsed():inputElapsed()+clock.pendingSeconds+Math.max(0,Math.min(.25,((Number.isFinite(stamp)&&stamp<1e12?stamp:now())-last)/1000)),
    onPause: pause,
    onEscape() { if(storyRoute){if(intro.active)skipIntro();else if(!storyUI?.journalOpen())pause();return;} if(prologueEnabled&&intro.active)pause();else if (['playing','paused'].includes(intro.phase)) skipIntro(); else pause(); },
    isPresentation: () => {if(storyRoute){const f=readStoryStatus();return intro.active||!f?.state||f.presentation?.renderer==='overlay'||!!(f.title&&!f.title.acknowledged);}return intro.active&&!(prologueEnabled&&intro.stage==='prologue'&&intro.phase==='playing');},
    onMute:toggleSound,
  }));
  function toggleSound(){
    const muted=audio.toggleMute();
    game.caption=muted?'Sound muted.':'Sound on.';game.captionTime=2;
    storyDialogue?.syncMute();
    if(muted)prologueAudio?.pause();
    if(storyRoute){
      soundFeedback=muted?'Sound muted.':'Sound on.';
      clearTimeout(soundFeedbackTimer);
      soundFeedbackTimer=setTimeout(()=>{soundFeedback=null;if(!disposed)invalidate();},1700);
    }
    present();
  }
  const clock = createStepper((dt, controls) => {
    const currentStory=readStoryStatus();
    if(storyRoute&&currentStory?.state?.status!=='active')return;
    const previousPhase=game.interaction?.phase;
    const previousEnding=game.survivalEnding?.phase;
    const beforeSteps=game.steps;
    let beforeStoryPush=false;
    if(storyRoute){
      const f=currentStory;
      beforeStoryPush=pendingStoryPush(f);
      if(storyInteract){
        const {token,target}=storyInteract;
        const same=['runId','sceneId','entryId'].every(k=>token[k]===f.token?.[k]);
        const available=same&&readStory()?.presentation;
        controls={...controls,interact:available?.canInteract===true&&target===available.interactionTarget,interactionTarget:target};
        storyInteract=null;
      }
      if(f.state?.status==='active'&&f.presentation?.adapterKey==='trial'&&f.state.trial_snapshot?.entry_line_delivered&&(!f.title||f.title.acknowledged)&&(touch?window.innerWidth>=window.innerHeight:document.pointerLockElement===canvas))updateGame(game,dt,controls);
      const readiness=inputReadiness(f);
      storyRoute.tick(dt,{...controls,...readiness,pushMode,pushReady:storyPush(f),callRadioPresented:!!f.token&&presentedCallRadio===f.token,
        dashboardOffPresented:!!f.token&&presentedDashboardOff===f.token,quiet:controls.quiet||quietWalk,stayAfterLullaby}); // Host input readiness owns encounter active time.
    }else updateGame(game, dt, controls);
    if(previousEnding!==game.survivalEnding?.phase){
      input.quarantine?.();input.clear();game.pendingStabs.length=0;
      if(game.survivalEnding?.phase==='transform'){audio.stopCues?.();survivalAudio?.cue('crash');}
    }
    if(previousPhase!==game.interaction?.phase){input.clearEdges();game.pendingStabs.length=0;}
    const events = game.events.splice(0);
    const presentation=game.survivalEnding&&!['active','arrival'].includes(game.survivalEnding.phase);
    const nextStory=readStoryStatus();
    const narrative=storyRoute&&nextStory?.presentation?.adapterKey!=='trial';
    const weatherEvents = !presentation&&!narrative?weather?.update(game, dt, {events, reduced: reducedMotion, muted: audio.muted}) || []:[];
    for (const event of events) {
      audio.event(event, game);
      view.event?.(event);
    }
    if(!presentation&&!narrative)audio.weatherState?.(game, weather?.state);
    for (const event of weatherEvents) audio.weatherEvent?.(event, game);
    if(!presentation&&!narrative)audio.update(game, dt, {footsteps: !weather});
    else if(!narrative&&game.survivalEnding&&game.player.moving&&Math.floor(game.steps/1.55)>Math.floor(beforeSteps/1.55))audio.footstep?.({surface:game.survivalEnding.phase==='room'?'hard':'soft',gain:.25,bus:audio.master});
    if(!narrative)audio.updatePlayerBreathing?.(game,dt,{distance:game.steps-beforeSteps,visible:!intro.active&&!document.hidden&&document.hasFocus()});
    if(narrative&&!nextStory?.presentation?.fieldActive)audio.stopPlayerBreathing?.({fade:.025});
    audioTicks++;
    // Present the newly enabled action before consuming any more catch-up time.
    return !!(nextStory?.title&&!nextStory.title.acknowledged&&nextStory.title.kind==='character') ||
      !beforeStoryPush&&pendingStoryPush(nextStory) || previousPhase!=='qte'&&game.interaction?.phase==='qte' ||
      !currentStory?.presentation?.fieldQte&&nextStory?.presentation?.fieldQte===true;
  });

  if(v31Enabled){
    storyUI=acquisition.own(createV31UI(document,{
      onContinue:()=>{if(storyActivationAllowed())storyRoute.continueLine();},
      onInteract:()=>{if(storyActivationAllowed())queueStoryInteraction(readStory());},
      onPlaytestSkip:skipStoryScene,onPlaytestPrevious:previousStoryScene,onPause:pause,onResume:()=>void enter(),onRetry:retryStory,
      onRestart:()=>void enter(true),onCapture:()=>storyCapture?.request(),onMute:toggleSound,
      onMono:enabled=>{audio.setMono(enabled);present();},
      onCaptionMode:mode=>{storyDialogue.setMode(mode);present();},onPushMode:mode=>{pushMode=mode;},
      onQuietWalk:toggleQuietWalk,
      onVigilPreference:()=>{stayAfterLullaby=!stayAfterLullaby;present();},
      readJournal:()=>[...storyJournal.values()],
      onReplayOpening:()=>{if(readStory()?.state?.active_scene_id==='CF-S01'&&!playStoryIntro())void enter(true);},
    }));
    const replaceTrialGame=createTrialSessionBridge({maze,getGame:()=>game,setGame:value=>{game=value;},view,weather,audio,input,ui:storyUI,isDisposed:()=>disposed,getReducedMotion:()=>reducedMotion});
    storySession=acquisition.own(createStorySession({candidateManifestId,transitionMetrics,waitForSceneReveal,view:v31View,hordeDensity:touch?'standard':'maximum',prologueView,prologueAudio,survivalView,audio,weather,input,reducedMotion,getReducedMotion:()=>reducedMotion,getGame:()=>game,ui:storyUI,onState:invalidate,onError:({message})=>{pointerError=message;audio.pause();invalidate();},replaceTrialGame}));
    storyRoute=storySession.route;storyDialogue=storySession.dialogue;storyVoice=storySession.voice;
    storyPresentation=createStoryPresentation({view,v31View,prologueView,survivalView,prologueAudio,audio,ui,storyUI,voice:storyVoice,characterTitlePresentation});
    storyCapture=acquisition.own(createPointerCapture({document,canvas,
      isAllowed:()=>!disposed&&!storyRenderError&&!graphicsError&&!document.hidden&&document.hasFocus?.()!==false&&readStoryStatus()?.state?.status==='active',
      onError:error=>{captureError=pointerError=error?.message||'Mouse capture denied';input.clear();invalidate();},
      onGrant:()=>{if(pointerError===captureError)pointerError=null;captureError=null;invalidate();},
    }));
  }

  // The input adapter consumes absolute look angles. Memory/passenger look must
  // use its own read-only presentation pose, never the saved adult body.
  function storyInputPlayer(){
    if(!storyRoute)return game.player;
    const status=readStoryStatus()?.presentation;
    if(status?.adapterKey==='trial')return game.player;
    return status?.player||readStory()?.presentation?.player||game.player;
  }
  function inputElapsed(){return readStoryStatus()?.presentation?.fieldElapsed??game.elapsed;}
  function toggleQuietWalk(){
    if(!storyActivationAllowed()||!readStory()?.presentation?.quietWalkAvailable)return;
    quietWalk=!quietWalk;present();
  }

  function listen(target, type, handler) {
    target.addEventListener(type, handler);
    listeners.push(() => target.removeEventListener(type, handler));
  }

  function syncMode() {
    if (previousMode === game.mode) return;
    // Releasing capture can synchronously dispatch another lifecycle event.
    previousMode = game.mode;
    input.clear();
    clock.reset();
    if (game.mode !== 'playing' && document.pointerLockElement === canvas) {
      document.exitPointerLock();
    }
    if(game.mode!=='playing')audio.stopPlayerBreathing?.({fade:.025});
    if (game.mode === 'paused') audio.pause();
    ui.focusMode(game.mode);
  }

  function present(time = game.elapsed) {
    if(disposed)return;
    dirty=false;
    try{
    const story=readStory();
    transitionMetrics.observe(story,{hidden:document.hidden,manual});
    if(story?.state&&!intro.active){
      if(story.state.status==='ended'&&document.pointerLockElement===canvas)storyCapture?.cancel();
      if(graphicsError||storyRenderError){presentedPush=presentedCallRadio=presentedDashboardOff=null;characterTitlePresentation?.hide();characterTitleClock.clear();audio.score?.stop();audio.stopCharacterTitle?.();storyUI.render({...story,muted:!!audio.muted,error:graphicsError||storyRenderError,blockingError:graphicsError,inputReady:storyActivationAllowed()},game);return;}
      try{
        const nextTitleKey=story.title?.kind==='character'&&!story.title.acknowledged&&story.state.status==='active'&&story.presentation?.ready!==false&&!document.hidden&&!story.error?story.title.key:null;
        if(nextTitleKey!==presentedTitleKey){input.quarantine?.();input.clear();storyInteract=null;clock.reset();presentedTitleKey=nextTitleKey;}
        storyPresentation.render({...story,quietWalk,stayAfterLullaby,soundFeedback},{game,time,reducedMotion,error:['active','paused'].includes(story.state.status)?null:pointerError,notice:['active','paused'].includes(story.state.status)?pointerError:null,captureError,blockingError:graphicsError,horror,inputReady:touch?window.innerWidth>=window.innerHeight:document.pointerLockElement===canvas,hidden:document.hidden});
        presentedCallRadio=story.state.status==='active'&&!document.hidden&&story.presentation?.legacyFrame?.callRadio?.phase==='raised'?story.token:null;
        presentedDashboardOff=story.state.status==='active'&&!document.hidden&&story.presentation?.ride?.dashboardRadio?.on===false?story.token:null;
        observeStoryJournal(story);
        presentedPush=pendingStoryPush(story)&&inputReadiness(story).pointerReady&&storyUI.pushPromptReady()?story.token:null;
        transitionMetrics.submitted(story);
        characterTitleClock.presented(story.title,story.state.status==='active'&&story.presentation?.ready!==false&&!document.hidden&&!story.error,now());
      }catch(error){
        presentedPush=presentedCallRadio=presentedDashboardOff=null;
        characterTitleClock.clear();audio.stopCharacterTitle?.();
        storyRenderError=pointerError='Story presentation failed: '+error.message;
        if(frameId!==null){cancelFrame(frameId);frameId=null;}
        storyCapture?.cancel();storyRoute.pause();audio.pause();input.clear();
        characterTitlePresentation?.hide();
        storyUI.render({...readStory(),muted:!!audio.muted,error:storyRenderError,inputReady:storyActivationAllowed()},game);
      }
      return;
    }
    if(!levelCompleteSent && typeof onLevelComplete==='function' && game.mode==='playtest-ended' && game.survivalEnding?.phase==='handoff' && game.survivalEnding.classroomSeen){
      levelCompleteSent=true;
      onLevelComplete({completed:true,comfort:{reducedMotion,master:Math.max(0,Math.min(1,Number(audio.volume)||0)),voice:1,effects:.7}});
      if(disposed)return;
    }
    if (graphicsError||coreError) return;
    syncMode();
    ui.render(game);
    const endingPhase=game.survivalEnding?.phase;
    identityCard.render(intro.active?intro.frame(reducedMotion).identityCard:endingPhase==='classroom-card'?STORY_IDENTITIES.kindergarten:endingPhase==='hospital-card'||endingPhase==='handoff'?STORY_IDENTITIES.present:null);
    const reveal=handoffAt===null||intro.active||game.mode!=='playing'?0:Math.max(0,1-(game.elapsed-handoffAt)/.28);ui.renderHandoff?.(reveal);if(reveal<=0&&!intro.active)handoffAt=null;
    ui.renderIntro(intro, {enabled:introEnabled, portrait:touch&&window.innerHeight>window.innerWidth, coreReady, coreError, entering:introEntering, pointerError, creditsOpen, muted:audio.muted, volume:audio.volume});
    if(prologueEnabled)ui.renderOpening(intro,{touch,portrait:touch&&window.innerHeight>window.innerWidth,coreReady,coreError,entering:introEntering,pointerError});
    if(v31Enabled){
      ui.node('start-btn').disabled=!coreReady||!!coreError||!storyActivationAllowed();
      ui.node('loading').hidden=coreReady||!!coreError;
    }
    const endingTime=endingAt===null?Infinity:game.elapsed-endingAt;
    const ending=endingTime<PROLOGUE_END_LINE.end&&game.mode==='playing'&&!intro.active&&(!game.survivalEnding||game.survivalEnding.phase==='arrival');
    const trialLine=survivalLine(game.survivalEnding);
    ui.renderEnding?.(ending?PROLOGUE_END_LINE.text:game.mode==='playing'?(endingPhase==='classroom'?classroomBeat(game.survivalEnding.time).caption||(touch?'Look around. The memory will continue.':'LOOK AROUND · K TO SKIP MEMORY'):trialLine?.text||''):'');
    if(ending)prologueAudio?.sync({gameplay:true,time:endingTime,line:PROLOGUE_END_LINE,chapter:'gameplay'});
    else if(endingAt!==null&&(endingTime>=PROLOGUE_END_LINE.end||game.survivalEnding?.phase!=='arrival'&&game.survivalEnding)){endingAt=null;prologueAudio?.release();}
    if (intro.active) {
      try {
        if(prologueEnabled&&intro.phase!=='preflight'){
          if(openingStage!==intro.stage){
            openingStage=intro.stage;
            if(openingStage==='credits'){if(canvas.style)canvas.style.opacity='1';prologueAudio?.pause();prologueAudio?.prepareLine(PROLOGUE_END_LINE);introView?.start();if(intro.phase==='playing')audio.startIntro?.();}
            else{audio.stopIntro?.();introView?.release();if(openingStage==='prologue'&&!prologueView?.diagnostics?.().live)prologueView?.start();}
          }
          const shot=intro.frame(reducedMotion);
          if(intro.stage==='credits')introView?.render(shot);
          else prologueView?.render(shot);
          if(intro.stage==='prologue'&&intro.phase==='playing'&&!shot.identityCard&&!shot.childMemory)prologueAudio?.sync(shot);else if(shot.identityCard||shot.childMemory)prologueAudio?.pause();
        }else if(prologueEnabled)view.render(game,0,reducedMotion);
        else introView?.render(intro.frame(reducedMotion));
      }
      catch(error) { if(crashOriginal){intro.pause();prologueAudio?.pause();audio.pause();pointerError='Opening could not render: '+error.message;ui.node('error').hidden=false;ui.node('error-copy').textContent=pointerError;}else{introView?.release();introView=null;} }
    } else {
      const phase=game.survivalEnding?.phase;
      if(['entry','room','exit','sadie','collapse','classroom-card','classroom','hospital-card','handoff'].includes(phase)&&survivalView)survivalView.render(game,reducedMotion);
      else {survivalView?.release();view.render(game,time,reducedMotion);}
      if(game.mode==='playing'&&['entry','room','exit'].includes(phase)){
        const state=game.survivalEnding;
        survivalAudio?.sync({gameplay:true,chapter:phase,time:state.time,line:trialLine,nextLine:['entry','room'].includes(phase)?SURVIVAL_LINES[0]:phase==='transform'?SURVIVAL_LINES.find(line=>line.chapter==='pit'):null});
      }else survivalAudio?.pause();
    }
    audio.syncIntro?.(intro.active&&intro.phase==='playing'&&!document.hidden&&(!prologueEnabled||intro.stage==='credits')?intro.frame(reducedMotion):null);
    }finally{schedule();}
  }

  function activity(){return sessionActivity({storyEnabled:!!storyRoute&&!intro.active,story:readStoryStatus(),intro,gameMode:game.mode,hidden:document.hidden,ready:coreReady&&!coreError&&!graphicsError,interaction:!!game.interaction});}
  function clearStoryFailure(){storyRenderError=null;pointerError=null;captureError=null;storyCapture?.cancel();}
  function retryStory(){
    if(graphicsError||!storyActivationAllowed())return;
    const status=readStoryStatus()?.state?.status;
    const renderFailure=!!storyRenderError;
    if(status!=='failed'&&!renderFailure&&!storyRoute.retryTrial().accepted)return;
    clearStoryFailure();storyInteract=null;input.quarantine?.();input.clear();
    if(status==='failed'&&!storyRoute.start().accepted)return;
    audio.retryFailedSamples?.();
    void enter();
  }
  function schedule(){if(loopStarted&&!disposed&&!storyRenderError&&frameId===null&&!visualCheckSuspended&&(!manual&&activity().animate||dirty&&!document.hidden)){if(!ticking){last=now();clock.reset();}frameId=requestFrame(frame);}}
  function invalidate(){if(disposed)return;dirty=true;schedule();}

  function waitForSceneReveal(){
    cancelSceneReveal?.();
    return new Promise(resolve=>{
      let timer=null;
      // Give the loading card a frame before starting its short hold.
      let paint=requestFrame(()=>{
        paint=null;
        timer=setTimeout(finish,SCENE_LOADER_MS);
      });
      function finish(){
        if(paint!==null)cancelFrame(paint);
        if(timer!==null)clearTimeout(timer);
        cancelSceneReveal=null;
        resolve();
      }
      cancelSceneReveal=finish;
    });
  }
  function skipStoryScene(){
    if(disposed||graphicsError||document.hidden||!storyActivationAllowed())return false;
    if(storyRoute&&intro.active){skipIntro();return true;}
    if(!storyRoute?.requestPlaytestSkip().accepted)return false;
    if(['active','loading'].includes(readStoryStatus()?.state?.status))void enter();
    return true;
  }
  function previousStoryScene(){
    if(disposed||graphicsError||document.hidden||!storyActivationAllowed()||intro.active)return false;
    if(!storyRoute?.requestPlaytestPrevious?.().accepted)return false;
    storyInteract=null;input.quarantine?.();input.clear();
    if(['active','loading'].includes(readStoryStatus()?.state?.status))void enter();
    return true;
  }

  function cancelIntroEntry() {
    if (!introEntering) return;
    entryAttempt++; introEntering=false;
    pendingCapture?.reject(new Error('Entry interrupted. Click Enter the Field to retry.'));
    pendingCapture=null;
  }

  function introAudio(quiet=false) {
    const attempt=++introAudioAttempt;
    Promise.resolve(audio.prepare?.()).then(()=>{
      if(disposed||document.hidden||intro.phase==='paused'){audio.pause();return;}
      if(attempt!==introAudioAttempt) return;
      if((intro.phase==='playing'||intro.phase==='ready')&&!document.hidden){
        if(storyRoute)prologueAudio?.prepareDashboardRadio?.();
        audio.startIntro?.({quiet});
      }
      else audio.pause();
    }).catch(()=>{/* Silent intro is a valid fallback. */});
  }

  function beginIntro(replay=false) {
    if(prologueEnabled){void beginOpening({replay});return;}
    if(!introEnabled)return;
    if(disposed||(!replay&&intro.phase!=='preflight')||(replay&&game.mode==='playing'))return;
    if(!intro.begin({replay}))return;
    audio.stopPlayerBreathing?.();
    creditsOpen=false;input.clear();clock.reset();last=now();manual=false;
    ui.chooseIntroFont();
    try{introView?.start();}catch{introView?.release();introView=null;}
    introAudio();present();ui.node('intro-skip').focus();
  }

  function playStoryIntro(){
    if(!introView||disposed||!storyActivationAllowed()||intro.active||!intro.begin({replay:true}))return false;
    storyCapture?.cancel();storyRoute.pause();characterTitleClock.clear();characterTitlePresentation?.hide();
    ui.node('v31-narrative').hidden=true;
    ui.chooseIntroFont();input.clear();clock.reset();last=now();manual=false;
    try{introView.start();}catch{introView.release();readyIntro();return true;}
    introAudio();present();ui.node('intro-skip').focus();return true;
  }

  function finishReplay() {
    introAudioAttempt++;audio.stopIntro?.();audio.pause();intro.finish();introView?.release();input.clear();clock.reset();last=now();
    if(prologueEnabled){prologueAudio?.release();prologueView?.release();openingStage=null;if(document.pointerLockElement===canvas)document.exitPointerLock();}
    present();ui.focusMode(game.mode);
    if(game.mode==='menu')ui.node('start-btn').focus();
  }

  function readyIntro() {
    introAudioAttempt++;audio.stopIntro?.();input.clearEdges();clock.reset();
    if(storyRoute){
      storyIntroSeen=true;intro.finish();introView?.release();input.quarantine?.();input.clear();last=now();
      ui.node('intro-screen').hidden=true;ui.node('intro-settings').hidden=true;
      document.body.classList.remove('intro-active');
      void enter(!!readStory()?.state);return;
    }
    if(intro.replaying){finishReplay();return;}
    if(prologueEnabled){finishOpening();return;}
    if(!document.hidden)audio.startIntro?.({quiet:true});
    present();ui.node('intro-enter').focus();
  }

  function skipIntro() {
    if(storyRoute&&(!storyActivationAllowed()||document.hidden))return;
    if(prologueEnabled){
      if(intro.phase==='preflight'){void beginOpening({skip:true});return;}
      if(!intro.active||disposed)return;
      if(intro.phase==='paused'&&!touch){void beginOpening({skip:true});return;}
      prologueAudio?.pause();audio.stopIntro?.();intro.skip();input.clear();if(intro.phase==='ready')readyIntro();else present();return;
    }
    if(!intro.active||intro.phase==='ready'||disposed)return;
    intro.skip();if(intro.phase==='ready')readyIntro();else present();
  }

  function tickIntro(dt,controls) {
    const phase=intro.phase;
    if(prologueEnabled){
      let remaining=dt,first=true;
      while(remaining>1e-8&&intro.phase==='playing'){
        const step=Math.min(.05,remaining),value=controls?{...controls}:input.read(intro.player);
        if(!first&&controls)Object.assign(value,{interact:false,flashlight:false,fire:false});
        intro.tick(step,value);remaining-=step;first=false;
      }
    }else intro.tick(dt);
    if(phase==='playing'&&intro.phase==='ready')readyIntro();
  }

  function finishOpening(){
    if(disposed||!coreReady||coreError||document.hidden||(touch&&window.innerHeight>window.innerWidth)||(!touch&&document.pointerLockElement!==canvas)){
      pointerError='Opening paused. Continue when you are ready.';prologueAudio?.pause();audio.pause();present();return;
    }
    const skipped=intro.snapshot().skipped,light=intro.player.flashlightOn;
    prologueAudio?.release();
    prologueView?.release();introView?.release();audio.stopIntro?.();intro.finish();openingStage=null;
    if(skipped){input.quarantine?.();input.clear();}else{input.quarantineActions?.();input.clearEdges();}
    clock.reset();last=now();
    alias='CLARENCE';ui.setAlias(alias);startGame(game);previousMode=game.mode;game.player.flashlightOn=light;
    handoffAt=skipped?null:game.elapsed;endingAt=null;audio.startGameplay?.();present();
  }

  async function beginOpening({replay=false,skip=false}={}){
    if(disposed||introEntering||!coreReady||coreError||(touch&&window.innerHeight>window.innerWidth))return;
    if(replay&&game.mode==='playing')return;
    if(replay&&intro.phase==='playing')return;
    if(!replay&&!['preflight','paused','ready'].includes(intro.phase))return;
    audio.stopPlayerBreathing?.();
    const attempt=++entryAttempt;introEntering=true;pointerError=null;let timer,accepted=false;
    try{
      const capture=touch?Promise.resolve():new Promise((resolve,reject)=>{
        pendingCapture={resolve,reject};
        if(document.pointerLockElement===canvas){resolve();return;}
        const result=canvas.requestPointerLock();
        if(result?.then)result.then(resolve,reject);else if(document.pointerLockElement===canvas)resolve();
        timer=setTimeout(()=>reject(new Error('Mouse capture unavailable. Press Continue to retry.')),4000);
      });
      const sound=Promise.resolve(audio.prepare?.()).catch(()=>false);
      sound.then(()=>{
        if(disposed||document.hidden||intro.phase==='paused'||(!intro.active&&game.mode!=='playing'))audio.pause();
        else if(attempt!==entryAttempt)return;
        else if(!accepted&&!introEntering)audio.pause();
        else if(accepted&&!intro.active&&game.mode==='playing')audio.startGameplay?.();
        else if(accepted&&intro.stage==='credits')audio.startIntro?.();
        if(!disposed&&accepted)present();
      });
      await capture;
      if(disposed||attempt!==entryAttempt)return;
      if(document.hidden||(!touch&&document.pointerLockElement!==canvas))throw new Error('Opening interrupted. Press Continue to retry.');
      accepted=true;
      if(!replay&&intro.phase==='ready'){finishOpening();return;}
      if(replay){
        if(!intro.begin({replay:true}))return;
        prologueAudio?.release();openingStage=null;
      }else if(intro.phase==='paused')intro.resume();else{intro.begin();openingStage=null;}
      if(skip)intro.skip();
      ui.chooseIntroFont();input.clear();clock.reset();last=now();manual=false;
      if(intro.phase==='ready')readyIntro();
    }catch(error){if(!disposed&&attempt===entryAttempt){pointerError=error.message;prologueAudio?.pause();audio.pause();}}
    finally{clearTimeout(timer);if(attempt===entryAttempt){pendingCapture=null;introEntering=false;}if(!disposed)present();}
  }

  async function enterIntro() {
    if(prologueEnabled){await beginOpening();return;}
    if(disposed||intro.phase!=='ready'||!coreReady||coreError||introEntering)return;
    if(touch&&window.innerHeight>window.innerWidth)return;
    const attempt=++entryAttempt;introEntering=true;pointerError=null;
    input.clear();clock.reset();
    let timer;
    try {
      // Capture is requested synchronously in the button event, before any await.
      const capture=touch?Promise.resolve():new Promise((resolve,reject)=>{
        pendingCapture={resolve,reject};
        const result=canvas.requestPointerLock();
        if(result?.then)result.then(resolve,reject);
        else if(document.pointerLockElement===canvas)resolve();
        timer=setTimeout(()=>reject(new Error('Mouse capture timed out. Click Enter the Field to retry.')),4000);
      });
      introAudioAttempt++;audio.stopIntro?.();
      const sound=Promise.resolve(audio.prepare?.()).catch(()=>{});
      sound.then(()=>{if(disposed||document.hidden||intro.phase==='paused'||(!intro.active&&game.mode!=='playing'))audio.pause();});
      await capture;
      if(disposed||attempt!==entryAttempt)return;
      if(!touch&&document.pointerLockElement!==canvas)throw new Error('Mouse capture denied. Click Enter the Field to retry.');
      if(document.hidden)throw new Error('Return to the field and try again.');
      alias=normalizeAlias(ui.node('player-alias').value);ui.node('player-alias').value=alias;ui.setAlias(alias);
      intro.finish();introView?.release();input.quarantine?.();input.clear();clock.reset();last=now();manual=false;
      startGame(game);
      document.body.classList.toggle('intro-handoff',true);
      sound.then(()=>{if(!disposed&&attempt===entryAttempt&&!intro.active&&game.mode==='playing')audio.startGameplay?.();});
    } catch(error) {
      if(!disposed&&attempt===entryAttempt){pointerError=error.message;audio.pause();}
    } finally {
      clearTimeout(timer);
      if(attempt===entryAttempt){pendingCapture=null;introEntering=false;}
      if(!disposed)present();
    }
  }

  function pause() {
    if(disposed)return;
    storyCapture?.cancel();
    view.quality?.reset();
    if(storyRoute&&readStory()?.state&&!intro.active){characterTitleClock.clear();entryAttempt++;storyInteract=null;storyRoute.pause();prologueAudio?.pause();audio.pause();input.quarantine?.();input.clear();clock.reset();if(document.pointerLockElement===canvas)document.exitPointerLock();present();return;}
    view.quality?.reset();
    if(intro.active){
      cancelIntroEntry();introAudioAttempt++;intro.pause();prologueAudio?.pause();audio.pause();input.clear();clock.reset();
      if(prologueEnabled&&document.pointerLockElement===canvas)document.exitPointerLock();present();return;
    }
    input.clear();
    prologueAudio?.pause();
    survivalAudio?.pause();
    pauseGame(game);
    clock.reset();
    present();
  }

  async function enter(reset = false) {
    if (disposed||graphicsError||storyRoute&&!storyActivationAllowed()) return;
    storyInteract=null;
    if(storyRoute){
      if(!coreReady||coreError)return;
      if(intro.phase==='paused'){intro.resume();last=now();introAudio();present();return;}
      if(intro.active||!reset&&!readStory()?.state&&!development&&!storyIntroSeen&&playStoryIntro())return;
      clearStoryFailure();
      input.quarantine?.();
      if(reset){transitionMetrics.cancel();characterTitleClock.clear();audio.reset();audio.retryFailedSamples?.();storyRoute.reset();}else if(!readStory()?.state)storyRoute.start(development?.routeEntry||(development?developmentFixture(development.sceneId,development.label):{}));else storyRoute.resume();
      const attempt=++entryAttempt;pointerError=null;input.clear();clock.reset();last=now();
      audio.setStoryPhase?.(readStory()?.presentation?.adapterKey==='trial'&&readStory()?.presentation?.ready!==false?'trial':'narrative');
      try{await audio.unlock();}catch(error){if(attempt===entryAttempt)pointerError=error.message;}
      if(disposed||attempt!==entryAttempt)return;
      if(!['active','loading'].includes(readStory()?.state?.status)){audio.pause();return;}
      storyRoute.resumeAudio();
      present();return;
    }
    if(prologueEnabled&&intro.active){
      if(!reset){await beginOpening();return;}
      intro.finish();prologueAudio?.pause();prologueView?.release();introView?.release();openingStage=null;
    }
    if(intro.active){if(intro.phase==='preflight')beginIntro();else if(intro.phase==='ready')await enterIntro();return;}
    if(!coreReady||coreError)return;
    if (touch && window.innerHeight > window.innerWidth) return;
    const attempt = ++entryAttempt;
    if(game.mode==='menu'){
      alias=normalizeAlias(ui.node('player-alias').value);
      ui.node('player-alias').value=alias;ui.setAlias(alias);
    }
    if (reset) {
      endingAt=null;prologueAudio?.release();
      game = createGame(maze);
      if(survivalEndingEnabled)attachSurvivalEnding(game,{briefing:false});
      survivalAudio?.release();survivalView?.release();
      audio.reset();
      weather?.reset();
      view.reset?.();
      ui.reset();
      manual = false;
    }
    if (game.mode === 'menu') {startGame(game);if(survivalEndingEnabled&&game.survivalEnding?.phase==='arrival')endingAt=game.elapsed;}
    else resumeGame(game);
    input.clear();
    clock.reset();
    last = now();
    pointerError = null;
    const failed = error => {
      if (disposed || attempt !== entryAttempt) return;
      pointerError = error?.message || 'Mouse capture was denied. Click Continue to retry.';
      pause();
    };
    // Request capture inside the click, before awaiting audio unlock.
    try {
      if (!touch) {
        const lock = canvas.requestPointerLock();
        if (lock?.catch) lock.catch(failed);
      }
    } catch (error) {
      failed(error);
    }
    try {
      await audio.unlock();
    } catch {
      if (!disposed && attempt === entryAttempt) {
        game.caption = 'Sound could not start. You can continue muted.';
        game.captionTime = 4;
      }
    }
    if (disposed || game.mode !== 'playing') audio.pause();
    if (!disposed && attempt === entryAttempt) present();
  }

  function frame(time) {
    frameId=null;
    if (disposed) return;
    ticking=true;
    try{
    if(visualCheckSuspended){last=time;return;}
    const dt = (time - last) / 1000;
    last = time;
    const state=activity();
    const started=recording?now():0;
    if(!manual&&state.animate)view.quality?.sample(dt,state.quality);
    if (!manual&&state.simulate) {
      if(intro.active)tickIntro(prologueEnabled?Math.max(0,Math.min(.1,dt)):dt);
      else {
        const story=readStoryStatus(),title=story?.title;
        if(story?.presentation?.ready===false){characterTitleClock.clear();clock.reset();}
        else if(title?.kind==='character'&&!title.acknowledged){
          const seconds=characterTitleClock.advance(title,story.state.status==='active'&&story.presentation?.ready!==false&&!document.hidden&&!story.error,time);
          storyRoute.tickTitle(seconds);clock.reset();
        } else {characterTitleClock.clear();clock.frame(dt, step => input.read(storyInputPlayer(),inputElapsed()+step));}
      }
    }
    // Explicit test stepping renders once per step. Repainting identical manual
    // frames can starve software-rendered browser captures without advancing play.
    const updated=recording?now():0;
    if(!document.hidden&&(dirty||!manual&&state.animate))present(game.elapsed + (game.mode === 'menu' ? time / 1000 : 0));
    if(recording&&!manual&&state.animate&&!document.hidden)frameRecorder.record(dt*1000,updated-started,now()-updated,{ready:readStoryStatus()?.presentation?.ready!==false});
    schedule();
    }finally{ticking=false;}
  }

  const levelButton=document.getElementById('start-level-two');
  let levelSelected=false;
  if(levelButton&&v31Enabled){levelButton.hidden=true;levelButton.disabled=true;}
  if(!v31Enabled&&levelButton&&typeof onLevelSelect==='function'){
    levelButton.hidden=false;
    levelButton.disabled=false;
    listen(levelButton,'click',()=>{
      if(disposed||levelSelected||game.mode!=='menu'||(intro.active&&intro.phase!=='preflight'))return;
      levelSelected=true;levelButton.disabled=true;
      onLevelSelect({selectedLevel:2,comfort:{reducedMotion,master:Math.max(0,Math.min(1,Number(audio.volume)||0)),voice:1,effects:.7}});
    });
  }
  listen(document,'keydown',event=>{
    if(storyRoute&&readStory()?.state&&!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName)&&event.code==='KeyE'){
      const f=readStory();
      // createInput already queued this key. Keep its real gameplay interaction
      // only during the prepared trial; narrative E still owns cards/captions.
      if(f.state?.status==='active'&&f.presentation?.adapterKey==='trial'&&f.presentation?.ready===true&&f.state.trial_snapshot?.entry_line_delivered===true&&(!f.title||f.title.acknowledged)&&game.mode==='playing'&&game.survivalEnding?.phase==='active')return;
      event.preventDefault();
      if(f.state?.status==='active'&&f.presentation?.ready!==false&&f.presentation?.canInteract){queueStoryInteraction(f);}
      else storyRoute.continueLine();
      input.clearInteraction();return;
    }
    if(event.repeat||['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName))return;
    if(event.code==='KeyH'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!storyUI?.journalOpen()&&previousStoryScene()){
      event.preventDefault();return;
    }
    if(event.code==='KeyJ'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!storyUI?.journalOpen()&&skipStoryScene()){
      event.preventDefault();return;
    }
    if(event.code==='KeyQ'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&readStoryStatus()?.token?.sceneId==='CF-S11'){
      if(readStoryStatus().state.status==='active'){event.preventDefault();toggleQuietWalk();}
      return;
    }
    if(!intro.active&&game.mode==='playing'&&game.survivalEnding?.phase==='classroom'&&event.code==='KeyK'){
      event.preventDefault();game.survivalEnding.time=26;input.clear();
    }
  });
  listen(ui.node('start-btn'), 'click', () => void enter());
  ui.node('graphics-quality').value=view.quality?.snapshot().mode||'auto';
  listen(ui.node('graphics-quality'),'change',event=>{view.quality?.set(event.target.value);present();});
  listen(ui.node('preflight-skip'),'click',skipIntro);
  listen(ui.node('intro-skip'),'click',skipIntro);
  listen(ui.node('intro-enter'),'click',()=>void enterIntro());
  listen(ui.node('intro-continue'),'click',()=>{
    if(prologueEnabled){void beginOpening();return;}
    if(intro.phase!=='paused')return;
    intro.resume();last=now();manual=false;introAudio();present();ui.node('intro-skip').focus();
  });
  for(const id of ['replay-intro','credits-replay'])listen(ui.node(id),'click',()=>beginIntro(true));
  if(prologueEnabled){
    listen(ui.node('story-skip'),'click',()=>{intro.skipStory();prologueAudio?.pause();if(intro.phase==='ready')readyIntro();else present();});
    listen(ui.node('opening-pause'),'click',pause);
    listen(document,'keydown',event=>{
      if(!intro.active||event.repeat||['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName))return;
      if(event.code==='KeyK'){event.preventDefault();skipIntro();}
      if(event.code==='KeyJ'){event.preventDefault();intro.skipStory();prologueAudio?.pause();if(intro.phase==='ready')readyIntro();else present();}
    });
  }
  for(const id of ['credits-btn','pause-credits'])listen(ui.node(id),'click',()=>{creditsOpen=true;present();ui.node('credits-close').focus();});
  listen(ui.node('credits-close'),'click',()=>{creditsOpen=false;present();ui.focusMode(game.mode);if(game.mode==='menu')ui.node('credits-btn').focus();});
  listen(ui.node('intro-mute'),'click',()=>{
    if(prologueEnabled){audio.toggleMute();if(audio.muted)prologueAudio?.pause();else if(intro.phase==='playing')void Promise.resolve(audio.prepare?.()).then(()=>{if(disposed||document.hidden||intro.phase!=='playing')audio.pause();else if(intro.stage==='credits')audio.startIntro?.();});present();return;}
    audio.toggleMute();if(!audio.muted&&['playing','ready'].includes(intro.phase))introAudio(intro.phase==='ready');present();
  });
  listen(ui.node('intro-volume'),'input',event=>{audio.setVolume(Number(event.target.value)/100);ui.node('volume').value=event.target.value;});
  listen(ui.node('intro-motion'),'change',event=>{
    reducedMotion=event.target.checked;ui.node('motion').checked=reducedMotion;ui.setReducedMotion(reducedMotion);present();
  });
  listen(ui.node('resume-btn'), 'click', () => void enter());
  listen(ui.node('retry-btn'), 'click', () => void enter(true));
  listen(ui.node('restart-btn'), 'click', () => void enter(true));
  listen(ui.node('player-alias'),'keydown',event=>{if(event.key==='Enter'){event.preventDefault();void enter();}});
  listen(ui.node('title-btn'),'click',()=>{
    endingAt=null;prologueAudio?.release();
    pause();intro.resetToTitle?.();openingStage=null;levelCompleteSent=false;game=createGame(maze);if(survivalEndingEnabled)attachSurvivalEnding(game);survivalAudio?.release();survivalView?.release();weather?.reset();audio.reset();view.reset?.();ui.reset();input.clear();clock.reset();
    ui.node('player-alias').value=alias;present();ui.node('player-alias').focus();
  });
  listen(ui.node('volume'), 'input', event => {
    audio.setVolume(Number(event.target.value) / 100);
    storyDialogue?.syncMute();
    invalidate();
  });
  listen(ui.node('motion'), 'change', event => {
    reducedMotion = event.target.checked;
    ui.node('intro-motion').checked=reducedMotion;
    ui.setReducedMotion(reducedMotion);
  });
  ui.node('fullscreen-btn').hidden = typeof ui.node('game').requestFullscreen !== 'function';
  listen(ui.node('fullscreen-btn'), 'click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen?.();
      else await ui.node('game').requestFullscreen?.();
    } catch { /* Fullscreen is optional, including on mobile browsers. */ }
  });
  listen(canvas,'click',()=>{
    if(!storyRoute||touch||document.pointerLockElement===canvas||readStory()?.state?.status!=='active')return;
    const f=readStory();if(f.presentation?.renderer==='overlay'||f.title&&!f.title.acknowledged)return;
    storyCapture.request();
  });
  listen(document, 'pointerlockchange', () => {
    if (touch) return;
    if(intro.active){
      if(prologueEnabled){
        if(document.pointerLockElement===canvas)pendingCapture?.resolve();
        else if(introEntering)pendingCapture?.reject(new Error('Mouse capture was lost. Press Continue to retry.'));
        else if(intro.phase==='playing')pause();
        return;
      }
      if(document.pointerLockElement===canvas){if(introEntering)pendingCapture?.resolve();else document.exitPointerLock();}
      else if(introEntering)pendingCapture?.reject(new Error('Mouse capture was lost. Click Enter the Field to retry.'));
      return;
    }
    if(storyRoute){
      const narrativeCapture=document.pointerLockElement===canvas&&readStory()?.presentation?.adapterKey!=='trial';
      if(narrativeCapture)input.quarantineActions?.();else input.clear();
      if(document.pointerLockElement!==canvas&&['trial','v4Encounter'].includes(readStory()?.presentation?.adapterKey)&&readStory()?.state?.status==='active')pause();
      return;
    } // Narrative captions never require mouse capture.
    if (document.pointerLockElement !== canvas && game.mode === 'playing') pause();
  });
  listen(document, 'pointerlockerror', () => {
    if (touch) return;
    // A delayed error from an older request must not cancel a newer capture.
    if (document.pointerLockElement === canvas) return;
    if(intro.active){pendingCapture?.reject(new Error('Mouse capture denied. Click Enter the Field to retry.'));return;}
    if(storyRoute)return; // The scoped capture request owns its own error.
    pointerError ||= 'Mouse capture denied';
    pause();
  });
  const browserSession=acquisition.own(createBrowserSession({document,window,canvas,audio,pause,
    resetClock(){input.clear();clock.reset();last=now();},
    showGraphicsError(){
      const message='Graphics were interrupted. Reload to restart the field.';
      if(storyRoute){graphicsError=message;storyCapture?.cancel();if(readStoryStatus()?.state)present();else ui.showError(message);}
      else ui.showError(message);
    },
  }));
  listen(window,'resize',invalidate);
  function clearStoryInput(){
    if(!storyRoute)return;
    presentedPush=presentedCallRadio=presentedDashboardOff=null;storyInteract=null;input.quarantine?.();input.clear();clock.reset();
  }
  listen(window,'blur',clearStoryInput);
  listen(window,'focus',invalidate);
  listen(document,'visibilitychange',()=>{if(document.hidden)clearStoryInput();else invalidate();});
  if (touch) {
    const viewportChanged = () => {
      const wasMoving=input.hasActivePointers?.();
      input.clear();
      const portrait = window.innerHeight > window.innerWidth;
      ui.node('rotate').hidden = !portrait||intro.active;
      if (portrait||wasMoving&&readStoryStatus()?.state?.status==='active') pause();
      else present();
    };
    listen(window, 'resize', viewportChanged);
    listen(window, 'orientationchange', pause);
    viewportChanged();
  }

  ui.node('start-btn').disabled = !intro.active&&!coreReady;
  present();

  const app={
    enter,
    pause,
    suspendVisualCheck(){
      if(game.mode!=='menu'||intro.phase!=='preflight'||visualCheckSuspended)throw new Error('Visual checks are available from the start menu.');
      visualCheckSuspended=true;input.clear();const prior=JSON.stringify(gameSnapshot(game,{diagnostic:true}));
      return ()=>{visualCheckSuspended=false;input.clear();clock.reset();last=now();present();if(prior!==JSON.stringify(gameSnapshot(game,{diagnostic:true})))throw new Error('Game state changed during the visual check.');};
    },
    storySnapshot:()=>storyRoute?.snapshot(),
    introSnapshot:()=>({...intro.snapshot(),coreReady,entering:introEntering,visuals:introView?.diagnostics?.(),prologueVisuals:prologueView?.diagnostics?.(),prologueAudio:prologueAudio?.diagnostics?.()}),
    restart: () => enter(true),
    startLoop() {
      loopStarted=true;invalidate();
    },
    onDispose(callback){if(disposed){callback();return ()=>{};}disposalListeners.add(callback);return ()=>disposalListeners.delete(callback);},
    clockMode:()=>manual?'manual':'live',
    setClockMode(mode){if(!['live','manual'].includes(mode))throw new Error('Unknown clock mode');if(disposed)return;manual=mode==='manual';input.clear();clock.reset();last=now();view.quality?.reset();invalidate();},
    resetPerformance(){frameRecorder.reset();transitionMetrics.reset();},
    performanceReport(){const story=readStory();return {enabled:recording,clockMode:manual?'manual':'live',frames:frameRecorder.report(),transitions:transitionMetrics.report(),scene:{sceneId:story?.state?.active_scene_id||null,status:story?.state?.status||game.mode},renderer:{drawCalls:view.renderer.info.render.calls,triangles:view.renderer.info.render.triangles,width:view.renderer.domElement?.width??null,height:view.renderer.domElement?.height??null},quality:view.quality?.snapshot(),assetCache:v31View?.assetCacheDiagnostics?.()||null};},
    snapshot: (diagnostic=false) => {
      const story=storyRoute?.frame(),p=story?.presentation;
      const camera=p?.renderer==='prologue'?prologueView?.diagnostics?.()?.camera:p?.renderer==='v31-view'&&view.camera?{x:view.camera.position.x,y:view.camera.position.y,z:view.camera.position.z,yaw:view.camera.rotation.y,pitch:view.camera.rotation.x,fov:view.camera.fov}:null;
      return {...gameSnapshot(game,{diagnostic}),checkpointVision:checkpointVisionState(game,reducedMotion),...(weather?{weather:weather.snapshot()}:{}),
        ...(story?.state?{storyPresentation:{sceneId:story.state.active_scene_id,status:story.state.status,ready:p?.ready===true,player:p?.player||{x:game.player.x,z:game.player.z,yaw:game.player.yaw,pitch:game.player.pitch},camera,setId:p?.set?.setId||p?.adapterKey,composition:p?.set?.composition||null,ride:p?.ride||null,farmDog:p?.farmDog||null,actionPending:!!p?.actionPending,actionPrompt:p?.actionPrompt||null,canInteract:!!p?.canInteract,interactionPrompt:p?.interactionPrompt||null,actionResults:p?.actionResults||null,
          encounterStatus:p?.encounterStatus||null,encounter:p?.encounter||null,interview:p?.interview||null,movementEnabled:!!p?.movementEnabled,phase:p?.phase||null,soundCaption:p?.soundCaption||null,
          pushRequired:!!p?.pushRequired,pushReady:storyPush(story),pushMode:p?.pushMode||null,lookEnabled:p?.lookEnabled!==false,score:audio.score?.diagnostics()??null}}:{}),
        ...((prologueEnabled||v31Enabled)&&intro.active?{opening:{...intro.snapshot(),subtitle:intro.frame(reducedMotion).spoken||'',speaker:intro.frame(reducedMotion).speaker||''}}:{})};
    },
    weatherSurfaces: () => weather ? weather.state.puddles.map(p => ({...p})) : [],
    preview(time){manual=true;view.render(game,time,reducedMotion);},
    animationTrial(name){view.animationTrial?.(name);},
    fixture(name){
      if(/^checkpoint-[12]$/.test(name)||/^beam-(chase|rage|stagger)$/.test(name)){
        const index=name==='checkpoint-2'?1:0,checkpoint=maze.checkpoints[index];
        game=createGame(maze);game.mode='playing';game.entered=true;game.corridorRun.started=true;game.grace=100;game.elapsed=10;
        attachSurvivalEnding(game,{briefing:false});
        Object.assign(game.player,{x:checkpoint.x,z:checkpoint.z+4,yaw:0,pitch:0,flashlightOn:true,health:40,ammo:2});
        game.enemies.forEach(enemy=>{enemy.active=false;enemy.visible=false;});
        if(index){game.progress.activatedCheckpoints=[maze.checkpoints[0].id];game.progress.checkpointIndex=1;game.progress.escalationTier=1;game.metrics.checkpointTimes=[1];}
        if(name.startsWith('beam-')){
          const at=maze.corridorLayout.sections[1].anchor;Object.assign(game.player,at,{z:at.z+2,flashlightOn:false});
          Object.assign(game.enemy,{x:at.x,z:at.z-2,state:name==='beam-rage'?'rage_chase':name==='beam-stagger'?'staggered':'chase',stateStartedAt:8,timer:100,visible:true,active:true,zone:'corridor',yaw:Math.PI,target:{...game.player}});
        }
        input.clear();clock.reset();manual=true;present();return;
      }
      if(name.startsWith('survival-')){
        endingAt=null;game=createGame(maze);game.mode='playing';game.entered=true;game.corridorRun.started=true;game.grace=400;
        attachSurvivalEnding(game,{briefing:false});Object.assign(game.player,game.maze.corridorLayout.sections[4].anchor);
        if(name==='survival-expire')game.survivalEnding.remaining=.01;
        else if(name==='survival-death'){
          game.grace=0;game.player.health=.1;Object.assign(game.enemy,{x:game.player.x,z:game.player.z-.7,state:'chase',visible:true});
        }
        else if(name!=='survival-active')throw new Error('Unknown survival fixture');
        input.clear();clock.reset();manual=true;present();return;
      }
      const viewmodel=name==='viewmodel';if(viewmodel)name='corridor';
      if(['field','animation'].includes(name)&&maze.corridorLayout){
        game=createGame(maze);game.mode='playing';game.entered=true;game.corridorRun.started=true;game.grace=100;
        const door=maze.cornDoors.find(d=>d.fieldEntrance),at=maze.corridorLayout.sections[1].anchor;
        Object.assign(game.player,at,{yaw:0,flashlightOn:true});
        Object.assign(game.enemy,{x:at.x,z:at.z-3,state:'observe',stateStartedAt:0,timer:100,visible:true,yaw:Math.PI});
        if(name==='field'){game.cornDoors[door.index].amount=1;Object.assign(game.player,{x:door.x,z:door.z+1});enterOpenField(game,door);Object.assign(game.player,{x:8,z:8});}
        input.clear();clock.reset();manual=true;present();return;
      }
      if(game.corridorRun){
        if(name==='eligible'){Object.assign(game.corridorRun,{elapsed:180,distance:120});return;}
        if(['gate','encounter','corridor'].includes(name)){
          if(game.fieldTrip.active){game=createGame(maze);view.animationTrial?.(null);}
          const d=game.maze.cornDoors.find(d=>d.fieldEntrance);
          game.mode='playing';game.entered=true;game.corridorRun.started=true;
          const at=name==='gate'?{x:d.x,z:d.z+1.3}:game.maze.corridorLayout.sections[1].anchor;
          Object.assign(game.player,at,{yaw:0,pitch:0,flashlightOn:false,zone:'corridor'});
          game.chapter='THE WOODEN ROWS';game.objective='FIND SADIE YATES';
          Object.assign(game.enemy,{x:at.x,z:at.z-(name==='encounter'?.7:10),state:name==='encounter'?'chase':'observe',timer:100,visible:true,active:true,zone:'corridor',target:{...at},yaw:Math.PI});
          if(viewmodel){for(const enemy of game.enemies){enemy.active=false;enemy.visible=false;}game.threat.activeMessage=null;game.threat.activeMessageTime=0;game.caption='';}
          game.grace=name==='encounter'?0:100;input.clear();clock.reset();manual=true;present();return;
        }
      }
      if(name==='eligible'&&game.cornSurvival?.state==='active_survival'){
        Object.assign(game.cornSurvival,{elapsed:180,distance:120,movementQualified:true});return;
      }
      if(!['gate','encounter'].includes(name))throw new Error('Unknown local fixture');
      if(name==='encounter'&&game.cornSurvival){
        const layout=game.maze.survivalLayout;
        Object.assign(game.cornSurvival,{state:'active_survival',startedAt:game.elapsed,previous:{...layout.sections[4].anchor}});
        setReturnOpen(game.maze,false);
        for(const index of [layout.outer,layout.inner])Object.assign(game.cornDoors[index],{amount:0,target:0,locked:true});
        game.mode='playing';game.entered=true;game.grace=0;
        Object.assign(game.player,layout.sections[4].anchor,{yaw:0,pitch:0,flashlightOn:false});
        Object.assign(game.enemy,{x:game.player.x,z:game.player.z-.7,state:'chase',target:{x:game.player.x,z:game.player.z},visible:true,yaw:Math.PI});
        input.clear();clock.reset();manual=true;present();return;
      }
      const d=maze.hideAnchors[0];game.doorOpen=true;game.doorAmount=1;game.entered=true;game.mode='playing';
      Object.assign(game.player,{x:d.x-d.normal.x*.7,z:d.z-d.normal.z*.7,yaw:d.entryYaw,pitch:0,flashlightOn:false});
      Object.assign(game.enemy,{x:game.player.x-d.normal.x*(name==='encounter'?.7:10),z:game.player.z-d.normal.z*(name==='encounter'?.7:10),state:'chase',target:{x:game.player.x,z:game.player.z},visible:true,yaw:d.entryYaw+Math.PI});
      if(name==='gate')Object.assign(game.enemy,{state:'disengage',target:null,timer:100});
      game.grace=name==='gate'?100:0;input.clear();clock.reset();manual=true;present();
    },
    route: (target=game.maze.center) => pathTo(game.maze, game.player, target, blocksFor(game)),
    survivalLayout:()=>structuredClone(game.maze.survivalLayout),
    corridorLayout:()=>structuredClone(game.maze.corridorLayout),
    diagnostics: () => ({
      ...gameSnapshot(game,{diagnostic:true}),
      audioState: audio.ctx?.state || 'uninitialized',
      audioSamples:Object.keys(audio.samples||{}),
      weaponAudio:{...audio.weaponStats,voices:audio.weaponVoices?.size||0},
      footstepAudio:audio.footsteps?.diagnostics(),
      playerBreathing:audio.playerBreathing?.diagnostics(),
      weatherAudioSamples:Object.keys(audio.weatherSamples||{}),
      weather:weather?.snapshot(),
      audioSources:audio.transients?.size||0,
      creature:view.creatureDiagnostics?.(),
      audioTicks,
      muted: audio.muted,
      reducedMotion,
      intro:{...intro.snapshot(),coreReady,visuals:introView?.diagnostics?.()},
      survivalPresentation:survivalView?.diagnostics?.(),survivalAudio:survivalAudio?.diagnostics?.(),
      controlMode: touch ? 'touch' : 'mouse',
      pointerLocked: document.pointerLockElement === canvas,
      pointerError,
      documentFocused: document.hasFocus(),
      visibility: document.visibilityState,
      droppedSeconds: clock.droppedSeconds,
      cleanupErrors:[...cleanupErrors],
      drawCalls: view.renderer.info.render.calls,
      triangles: view.renderer.info.render.triangles,
      visuals: view.visuals,
      quality:view.quality?.snapshot(),
      assetCache:v31View?.assetCacheDiagnostics?.()||null,
    }),
    advance(milliseconds) {
      manual = true;
      if(intro.active)tickIntro(milliseconds/1000);
      else clock.advance(milliseconds / 1000, step => input.read(storyInputPlayer(),inputElapsed()+step));
      present();
    },
    step(seconds, controls = {}, renderFrame = true) {
      manual = true;
      if(intro.active){tickIntro(seconds,controls);if(renderFrame)present();return gameSnapshot(game);}
      let first = true;
      clock.advance(seconds, () => {
        const value = {...controls};
        if (!first) Object.assign(value, {
          fire: false, flashlight: false, flashlightPresses:0, interact: false, lookDelta: 0,stab:false,stabTimes:[],pushPresses:0,
        });
        first = false;
        return value;
      });
      if(renderFrame)present();
      return gameSnapshot(game);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const callbacks=[...disposalListeners];disposalListeners.clear();storyInteract=null;introAudioAttempt++;entryAttempt++;
      cleanupErrors=runCleanups([
        ...callbacks,()=>{clearTimeout(soundFeedbackTimer);characterTitleClock.clear();transitionMetrics.cancel();audio.stopCharacterTitle?.();},()=>storyCapture?.dispose(),()=>{if(frameId!==null)cancelFrame(frameId);frameId=null;},
        ()=>storySession?.dispose(),()=>characterTitlePresentation?.dispose(),()=>storyUI?.dispose(),()=>v31View?.dispose(),()=>browserSession.dispose(),
        ()=>identityCard.dispose(),cancelIntroEntry,()=>intro.dispose(),()=>introView?.dispose(),()=>audio.stopIntro?.(),
        ()=>prologueView?.dispose(),()=>prologueAudio?.dispose(),()=>survivalView?.dispose(),()=>survivalAudio?.dispose(),
        ()=>input.dispose(),()=>view.dispose?.(),...listeners.splice(0),
        ()=>{if(document.pointerLockElement===canvas)document.exitPointerLock();},()=>audio.pause(),
        ()=>audio.footsteps?.dispose(),()=>audio.playerBreathing?.dispose(),()=>audio.dispose?.(),
      ]);
    },
  };
  acquisition.commit();return app;
  }catch(error){acquisition.rollback();throw error;}
}
