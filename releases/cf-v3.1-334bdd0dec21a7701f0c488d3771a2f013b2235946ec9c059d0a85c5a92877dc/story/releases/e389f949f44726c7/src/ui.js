import {samplePrologueWake} from './prologue-performance.js';
import {sampleHallucination} from './prologue-hallucination.js';
import {interactionPrompt} from './game.js';
import {GAME_CONFIG} from './game-config.js';
import {interactionLocked} from './grapple.js';
import {corruptionFrame} from './horror-presentation.js';
import {INTRO} from './intro.js';
import {survivalTime} from './survival-ending.js';
import {checkpointVisionState} from './checkpoint-vision.js';

/** Presentation only: it never advances gameplay, captures the mouse or plays audio. */
export function createUI(document, {debug = false, reducedMotion = false, touch = false, horror = true} = {}) {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, document.getElementById(id));
    return nodes.get(id);
  };
  const text = (id, value) => {
    const next = String(value);
    if (node(id).textContent !== next) node(id).textContent = next;
  };
  let readableThreat = '';
  let readableUntil = 0;
  let previousMessageAt = null;
  let previousResult = null;
  let previousSeconds=null,glitchUntil=0;
  let alias='STRANGER';
  let introFontsReady=false;
  const fontDeadline=Date.now()+2000;
  if(document.fonts?.load)Promise.all([document.fonts.load('600 16px "Barlow Condensed"'),document.fonts.load('16px "Rubik Glitch"')]).then(fonts=>{
    introFontsReady=Date.now()<=fontDeadline&&fonts.every(faces=>faces.length>0);
  }).catch(()=>{});
  node('debug').hidden = !debug;
  node('motion').checked = reducedMotion;
  node('intro-motion').checked = reducedMotion;
  document.body.classList.toggle('reduced-motion', reducedMotion);
  if (touch) {
    text('control-summary', 'LEFT THUMB MOVE · RIGHT SIDE LOOK');
    text('device-label', 'PHONE / LANDSCAPE');
    text('controls-help', 'Left stick: move · Drag right side: look · Buttons: fire, light, interact. Walk through a glowing HIDE HERE entrance for cover. Stay still, including your aim. Going deep attracts more creatures. Find Sadie Yates in the corridors. Grabbed? Tap STAB repeatedly.');
    text('light-label', 'LIGHT');
  }

  return {
    node,
    chooseIntroFont(){
      // Fix the font for this run. A late font load must not reflow a credit.
      document.body.classList.toggle('intro-fonts',introFontsReady);
    },
    renderIntro(intro,{enabled,portrait,coreReady,coreError,entering,pointerError,creditsOpen,muted,volume}){
      const phase=intro.phase, active=intro.active, preflight=phase==='preflight', ready=phase==='ready', paused=phase==='paused';
      const frame=intro.frame(reducedMotion);
      document.body.classList.toggle('intro-active',active);
      document.body.classList.toggle('intro-preflight',preflight);
      node('intro-screen').hidden=!active||preflight;
      node('intro-settings').hidden=!active;
      node('preflight-skip').hidden=!preflight;
      node('intro-content-note').hidden=!preflight;
      node('credits').hidden=!creditsOpen;
      node('credits-replay').hidden=active||!enabled;
      node('replay-intro').hidden=!enabled;
      node('intro-continue').hidden=!paused;
      node('intro-enter').hidden=!ready;
      node('intro-enter').disabled=!coreReady||!!coreError||entering||portrait;
      node('intro-skip').hidden=ready;
      node('intro-status').hidden=!paused&&!ready;
      text('intro-status',paused?'INTRO PAUSED':coreError?'The field could not load. Reload to retry.':pointerError||(!coreReady?'PREPARING THE FIELD...':portrait?'TURN YOUR PHONE TO ENTER THE FIELD':entering?'ENTERING THE FIELD...':''));
      text('intro-label',paused?'A MOMENT BETWEEN THE ROWS':frame.label);
      text('intro-name',paused?'Hold your breath.':frame.name);
      text('intro-ghost',paused?'':frame.name);
      node('intro-card').style.opacity=String(paused?1:frame.opacity);
      node('intro-card').className=`intro-card ${frame.shot==='title'&&!paused?'title-card':''}`;
      node('intro-ghost').style.opacity=String(frame.accent*.18);
      node('intro-ghost').style.transform=`translateX(${frame.accent*5}px)`;
      text('intro-mute',muted?'SOUND OFF':'SOUND ON');
      node('intro-mute').setAttribute?.('aria-pressed',String(muted));
      node('intro-volume').value=String(Math.round((volume??.55)*100));
      node('start-btn').disabled=!active&&!coreReady;
      text('start-btn',preflight?'BEGIN':'ENTER THE FIELD ↗');
      if(active){
        node('menu').hidden=!preflight;
        for(const id of ['hud','pause','result','touch-controls','rotate'])node(id).hidden=true;
        document.body.classList.toggle('playing',false);
      }
      text('credits-roles',INTRO.roles);
    },
    renderHandoff(amount=0){const veil=node('opening-reveal');if(!veil)return;veil.hidden=amount<=0;veil.style.opacity=String(Math.max(0,Math.min(1,amount)));},
    renderOpening(intro,{touch:openingTouch=touch,portrait=false,coreReady=false,coreError=null,entering=false,pointerError=''}={}){
      const frame=intro.frame(reducedMotion);
      // The original title-only flow remains owned by renderIntro.
      if(!frame.stage)return;
      const active=intro.active,phase=intro.phase,preflight=phase==='preflight',paused=phase==='paused',ready=phase==='ready';
      const playing=active&&phase==='playing',story=frame.stage==='prologue';
      const lids=node('story-eyelids'),blink=Math.max(samplePrologueWake(frame).blink,sampleHallucination(frame).blink);
      if(lids){lids.hidden=!playing||!story||blink<=0;lids.style.setProperty('--lid',String(blink));}
      document.body.classList.toggle('story-player',true);
      document.body.classList.toggle('opening-active',active);
      document.body.classList.toggle('opening-story',playing&&story);
      document.body.classList.toggle('opening-paused',active&&(paused||ready));
      node('intro-screen').style.zIndex=active&&(paused||ready)?'8':'5';
      node('intro-card').hidden=!active||preflight||ready||(!paused&&frame.stage!=='credits');
      node('intro-enter').hidden=true;
      node('intro-continue').hidden=!active||(!paused&&!ready);
      node('intro-continue').disabled=!coreReady||!!coreError||entering||portrait;
      text('intro-continue','CONTINUE');
      node('intro-settings').hidden=!active||(!preflight&&!paused&&!ready);
      node('preflight-skip').hidden=true;
      node('intro-content-note').hidden=true;
      node('opening-note').hidden=!active||!preflight;
      node('start-btn').disabled=!coreReady||!!coreError||entering||portrait;
      if(preflight)text('start-btn','BEGIN STORY');
      const status=coreError?'The field could not load. Reload to retry.':
        portrait?'TURN YOUR PHONE TO LANDSCAPE TO CONTINUE':
        entering?'PREPARING TO CONTINUE...':!coreReady?'PREPARING THE FIELD...':
        pointerError||(paused?'OPENING PAUSED':'');
      node('opening-status').hidden=!active||!preflight||!status;text('opening-status',status);
      node('intro-status').hidden=!active||(!paused&&!ready)||!status;text('intro-status',status);
      node('intro-skip').hidden=!active||preflight||ready;
      node('intro-skip').setAttribute?.('aria-keyshortcuts','K');
      text('intro-skip',openingTouch?'SKIP OPENING':'SKIP OPENING / K');
      node('story-skip').hidden=!active||!story||preflight||ready;
      text('story-skip',openingTouch?'SKIP STORY':'SKIP STORY / J');
      node('opening-pause').hidden=!playing;
      text('opening-pause',openingTouch?'PAUSE':'PAUSE / ESC');
      const liquidPhrase=playing&&story&&frame.chapter==='liquid'&&frame.chapterTime>=1&&frame.chapterTime<4;
      node('liquid-phrase').hidden=!liquidPhrase;
      const showCaption=playing&&story&&frame.chapter!=='liquid'&&!!frame.spoken;
      node('story-caption').hidden=!showCaption;
      text('story-speaker',showCaption?frame.speaker:'');text('story-subtitle',showCaption?frame.spoken:'');
      let tutorial='';
      if(playing&&story){
        if(frame.waitingForExit)tutorial=openingTouch?'TAP EXIT TO LEAVE THE CRUISER':'PRESS E TO EXIT';
        else if(frame.chapter==='car'&&!frame.player.looked)tutorial=openingTouch?'DRAG THE RIGHT SIDE TO LOOK AROUND':'MOVE MOUSE TO LOOK AROUND';
        else if(frame.chapter==='exit')tutorial=openingTouch?'INTERACT: USE / OPEN DOORS':'E: INTERACT / OPEN DOORS';
        else if(frame.chapter==='flashlight'&&!frame.player.flashlightOn)tutorial=openingTouch?'TAP LIGHT TO TURN ON YOUR FLASHLIGHT':'TURN ON YOUR FLASHLIGHT / F';
        else if(frame.followHeld||frame.chapter==='walk'&&frame.chapterTime<5)tutorial='FOLLOW STANLEY AND MIKE';
      }
      text('story-tutorial',tutorial);node('story-tutorial').hidden=!tutorial;
      node('touch-controls').hidden=active?!(playing&&story&&openingTouch):node('touch-controls').hidden;
      if(active){
        node('look-zone').hidden=false;
        node('move-stick').hidden=!frame.canMove;node('touch-fire').hidden=true;node('touch-stab').hidden=true;node('touch-pause').hidden=true;
        node('touch-interact').hidden=!frame.waitingForExit;node('touch-light').hidden=!frame.player?.flashlightOn&&!frame.canMove;
        node('touch-light').setAttribute?.('aria-pressed',String(!!frame.player?.flashlightOn));
        text('touch-interact','EXIT');
      }else{node('move-stick').hidden=document.body.classList.contains('cf-child-memory');node('touch-pause').hidden=false;}
      const chapterFringe={car:.03,dispatch:.04,emergence:.16,walk:.22,history:.35,disappearance:.45,arrival:.5,rupture:.7};
      const distortion=Number.isFinite(frame.distortion)?frame.distortion:chapterFringe[frame.chapter]||0;
      node('story-caption').style.setProperty('--story-fringe',`${reducedMotion?0:Math.max(0,Math.min(1,distortion))*.8}px`);
      text('credits-replay','REPLAY OPENING');text('replay-intro','REPLAY OPENING');text('title-btn','TITLE');
    },
    renderEnding(line){node('ending-caption').hidden=!line;text('ending-caption',line);},
    setAlias(value){alias=value;},
    setReducedMotion(value) {
      reducedMotion = value;
      document.body.classList.toggle('reduced-motion', value);
    },
    reset() {
      readableThreat = '';
      readableUntil = 0;
      previousMessageAt = null;
      previousResult = null;
      previousSeconds=null;glitchUntil=0;
    },
    focusMode(mode) {
      if (mode === 'paused') node('resume-btn').focus();
      if (mode === 'dead' || mode === 'won' || mode === 'playtest-ended') node('retry-btn').focus();
    },
    showError(message) {
      node('start-btn').disabled = true;
      node('menu').inert = true;
      node('rotate').hidden = true;
      node('loading').hidden = true;
      text('error-copy', message);
      const errorPanel=node('error');
      if (!errorPanel.hidden) return;
      errorPanel.hidden = false;
      node('reload-field')?.focus();
    },
    render(game) {
      const {mode, player} = game;
      const playing = mode === 'playing';
      const ended = mode === 'dead' || mode === 'won' || mode === 'playtest-ended';
      const locked=interactionLocked(game),qte=game.interaction?.phase==='qte';
      const recovering=game.interaction?.phase==='recovery';
      document.body.classList.toggle('grappling',locked);
      node('qte-prompt').hidden=!playing||!qte;
      text('qte-copy',touch?'TAP STAB - BREAK FREE':'SPAM SPACE - STAB');
      node('recovery-timer').hidden=!playing||!recovering;
      const seconds=recovering?Math.max(1,Math.ceil(game.interaction.recoveryDeadline-game.elapsed-1e-9)):0;
      text('recovery-number',seconds);
      if(seconds!==previousSeconds){previousSeconds=seconds;if([7,4,2].includes(seconds))glitchUntil=game.elapsed+.10;}
      node('recovery-timer').classList?.toggle('glitch',recovering&&!reducedMotion&&game.elapsed<glitchUntil);
      node('recovery-timer').classList?.toggle('urgent',seconds<=3);
      node('menu').hidden = mode !== 'menu';
      const childView=['classroom','classroom-card','hospital-card','handoff'].includes(game.survivalEnding?.phase);
      document.body.classList.toggle('cf-child-memory',childView);
      node('hud').hidden = !playing||childView;
      node('touch-controls').hidden = !touch || !playing;
      node('pause').hidden = mode !== 'paused';node('pause').style.zIndex='8';
      node('result').hidden = !ended;
      document.body.classList.toggle('playing', playing);
      document.body.classList.toggle('dead', mode === 'dead');
      document.body.classList.toggle('hiding', player.hidden && playing);
      for (const id of ['chapter', 'objective', 'caption', 'landmark']) text(id, game[id]);
      text('health', Math.ceil(player.health));
      text('ammo', player.ammo);
      text('flashlight-state', player.flashlightOn ? 'ON' : 'OFF');
      node('health-meter').style.setProperty('--health', player.health + '%');
      const ending=game.survivalEnding,active=ending?.phase==='active';
      node('trial-timer').hidden=!playing||!ending||['arrival','entry','room','exit','sadie','collapse','classroom-card','classroom','hospital-card','handoff'].includes(ending.phase);
      text('trial-timer',ending?`${active?'SURVIVE':'COMPLETE'} ${survivalTime(ending)}`:'');

      const prompt = interactionPrompt(game);
      node('prompt').hidden = !prompt || !playing;
      text('prompt-copy', prompt.replace(/^E - /, ''));
      if (touch) {
        node('touch-stab').hidden=!playing||!qte;
        for(const id of ['touch-fire','touch-light','look-zone'])node(id).hidden=locked;
        node('touch-interact').hidden = !prompt || !playing;
        text('touch-interact', prompt.replace(/^E - /, ''));
        node('touch-light').setAttribute?.('aria-pressed', String(player.flashlightOn));
        node('touch-fire').disabled = player.ammo <= 0;
        if(ending&&!['arrival','active'].includes(ending.phase))node('touch-fire').hidden=true;
        node('move-stick').hidden=childView;
        if(childView){node('touch-light').hidden=true;node('touch-interact').hidden=ending?.phase!=='classroom';text('touch-interact','SKIP MEMORY');node('touch-stab').hidden=true;node('look-zone').hidden=false;}
      }
      text('hide-status', 'DO NOT MOVE. IT CAN HEAR YOU.');
      const corruption=horror?corruptionFrame(game,{reduced:reducedMotion,touch}):{fragments:[],taunt:null};
      for(let i=0;i<4;i++){
        const fragment=corruption.fragments[i],element=node(`die-${i}`);
        element.hidden=!fragment;
        if(fragment){text(`die-${i}`,fragment.text);element.className=`die-fragment slot-${fragment.slot}`;}
      }
      const message = game.threat.activeMessage;
      if (message && game.threat.lastMessageAt !== previousMessageAt) {
        readableThreat = typeof message === 'string' ? message : message.text;
        readableUntil = game.elapsed + GAME_CONFIG.feedback.reducedMotionFadeSeconds;
        previousMessageAt = game.threat.lastMessageAt;
      }
      const visibleMessage = reducedMotion
        ? (game.elapsed < readableUntil ? readableThreat : '')
        : (typeof message === 'string' ? message : message?.text || '');
      text('threat-card', visibleMessage);
      node('threat-card').hidden = !playing || !visibleMessage||locked||recovering;
      const vision=checkpointVisionState(game,reducedMotion);
      if(vision.active)node('threat-card').hidden=true;
      text('caption',vision.active?vision.caption:game.caption);
      node('caption').className=vision.active?'checkpoint-vision':'';
      node('caption').style.setProperty('--checkpoint-red',String(vision.red));
      // One warning owner: the protected checkpoint vision, danger, then caption.
      const quiet=!playing||locked||recovering,threat=!node('threat-card').hidden,caption=vision.active||!!game.caption;
      node('caption').hidden=quiet||threat||!caption;
      node('hide-status').hidden=quiet||threat||caption||!player.hidden;
      const taunt=!quiet&&!threat&&!caption&&!player.hidden&&!prompt&&corruption.taunt;
      node('corn-taunt').hidden=!taunt;
      if(taunt)text('corn-taunt',`${alias}, ${taunt}`);
      node('danger').style.opacity = playing
        ? String(Math.min(0.7, (100 - player.health) / 170 + game.threat.intensity * 0.13))
        : '0';
      if(ending&&ending.phase!=='active'){
        for(const id of ['threat-card','hide-status','corn-taunt','caption',...Array.from({length:4},(_,i)=>`die-${i}`)])node(id).hidden=true;
        node('danger').style.opacity='0';
        if(['entry','room','exit'].includes(ending.phase)){text('chapter','THE PROJECTOR');text('objective','TRIAL ACCESS');text('landmark','');}
      }

      if (ended && previousResult !== mode) {
        const won = mode === 'won';
        text('result-label', won ? 'CORNFIELD / SADIE YATES FOUND' : 'THE FIELD REMEMBERS');
        text('result-title', won ? 'You found Sadie.' : 'You were found.');
        text('result-copy', won
          ? 'Sadie Yates is safe. The search is over.'
          : 'Shots buy time. Hide unseen. Remain completely still.');
        node('retry-btn').innerHTML = won
          ? 'ENTER AGAIN <span>↗</span>' : 'TRY AGAIN <span>↗</span>';
        text('result-time', Math.floor(game.elapsed / 60) + ':' +
          String(Math.floor(game.elapsed % 60)).padStart(2, '0') +
          ' IN THE FIELD · ' + game.metrics.shotsFired + ' SHOTS');
        if(mode==='playtest-ended'){
          text('result-label','CORNFIELD / DEEPER ACCESS');text('result-title','END OF CURRENT PLAYTEST');
          text('result-copy','The passage continues below.');node('retry-btn').innerHTML='PLAY AGAIN <span>↗</span>';
        }
        previousResult = mode;
      }
      if (debug) {
        text('debug', JSON.stringify({
          state: game.enemy.state,
          target: game.enemy.target,
          reason: game.enemy.reason,
          memory: game.enemy.memory,
          tier: game.progress.escalationTier,
          hidden: player.hidden,
          metrics: game.metrics,
          perception:game.enemy.perception,
          pacing:game.threat.pacing,
          zone:player.zone,
          fieldDepth:player.zone==='field'?Math.hypot(player.x,player.z):0,
          worldRevision:game.maze.cornWorld?.revision,
        }, null, 2));
      }
    },
  };
}

const TITLE_ICON_PATHS={
  radio:'M9 10V3h2v7m-3 0h15v19H8zM11 13h9v5h-9zm0 8h9m-9 3h9m-9 3h1m14-18 3-2m-3 6h4',
  bicycle:'M8 28a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm16 0a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM8 22l6-11 5 11H8l13-10 3 10m-5-14h4l-2 4m-9-1h5',
  jacket:'M12 5 5 8 2 21l5 2 2-8v13h14V15l2 8 5-2-3-13-7-3-4 5-4-5Zm4 5v18m-5-10h3m4 0h3',
  bell:'M13 7a3 3 0 0 1 6 0m-3 0c-5 0-8 4-8 9v4l-3 3h22l-3-3v-4c0-5-3-9-8-9Zm-4 19a4 4 0 0 0 8 0M3 13l2-4m24 4-2-4',
  corn:'M16 29V6m0 13C10 19 5 14 4 10c7 0 11 5 12 9Zm0 4c6-5 11-5 13-5-3 7-8 8-13 8m1-11c5 0 8-3 8-7 0-3-2-4-3-4-3 0-5 3-5 6',
  flashlight:'m5 20 8-8 4 1 4-4 5 5-4 4 1 4-8 8Zm16-11 3-3 5 5-3 3m-1-11 2-2m2 4 2-2',
  cooler:'M3 12h26v16H3zM2 8h28v4H2zm9 0V4h10v4m-5 9v7m-3-4h6',
  paw:'M8 22c0-3 3-4 5-7 2-3 4-3 6 0 2 3 5 4 5 7 0 4-4 5-8 3-4 2-8 1-8-3Zm-1-7c-5 2-7-6-3-7 4-1 6 6 3 7Zm6-4c-4 1-6-8-2-8 4-1 5 7 2 8Zm6 0c-3-1-2-9 2-8 4 0 2 9-2 8Zm6 4c-3-1-1-8 3-7 4 1 2 9-3 7Z',
  door:'M5 28h22M8 28V4h16v24m-11 0V8h8v20m-3-10h1',
  safe:'M4 6h24v21H4zM7 9h18v15H7zm13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-4-2v4m-2-2h4M4 27v2m24-2v2',
  calendar:'M4 7h24v22H4zm0 7h24M10 4v6m12-6v6M8 19h3m4 0h3m4 0h3M8 24h3m4 0h3',
  cup:'M5 13h18v6c0 4-3 7-7 7h-4c-4 0-7-3-7-7Zm18 1h4a3 3 0 0 1 0 6h-4M3 29h23M10 9c-2-2 2-3 0-5m6 5c-2-2 2-3 0-5',
  envelope:'M3 7h26v18H3Zm0 1 13 10L29 8M3 25l9-10m17 10-9-10',
  papers:'M9 8V3h12l6 6v15h-5M5 9h17v20H5Zm4 6h9m-9 5h9m-9 5h5',
  plate:'M27 17a11 11 0 1 1-22 0 11 11 0 0 1 22 0Zm-5 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM2 6v10m28-9v20',
  storm:'M4 17a4 4 0 0 1 4-4 7 7 0 0 1 13-3 5 5 0 1 1 3 10h-7m-7 0H8a4 4 0 0 1-4-3Zm10 2-4 6h4l-2 5 7-8h-4l2-3',
  moon:'M26 22A12 12 0 0 1 11 5a12 12 0 1 0 15 17ZM22 5v8m-4-4h8',
  lamp:'M10 5h12l5 14H5Zm6 14v9m-6 1h12m1-10v5'
};

// Route-owned data only; this bridge never advances a scene itself.
const spokenName=speaker=>({DARLENE_MEMORY:'DARLENE',CLARENCE_MEMORY:'CLARENCE',PAM_MEMORY:'PAM',YOUNG_CLARENCE:'YOUNG CLARENCE',TROY_PHONE:'TROY · PHONE',BRAD_IRIS:'BRAD',CREATURE_LEADER:'LEADER',CREATURE_PACK:'CREATURE',LEASHED_CREATURE:'LEASHED CREATURE',PETE_GATEMAN:'PETE',RADIO_OFFICER:'RADIO',WEATHER_VOICE:'WEATHER RADIO',STANLEY_QUOTING_SADIE:'STANLEY'}[speaker]||String(speaker||'').replaceAll('_',' '));
export function createV31UI(document,{onContinue,onInteract,onSkip,onPlaytestSkip,onPlaytestPrevious,onPause,onResume,onRetry,onRestart,onCaptionMode,onReplayOpening,onCapture,onMute,onPushMode,onMono,onQuietWalk,onVigilPreference,readJournal}={}){
  const assign=(node,key,value)=>{if(node&&node[key]!==value)node[key]=value;};
  const styles=(node,values)=>{for(const [key,value] of Object.entries(values))assign(node.style,key,value);};
  const attributes=new WeakMap();
  const attribute=(node,key,value)=>{if(!node)return;let cache=attributes.get(node);if(!cache)attributes.set(node,cache=new Map());if(cache.get(key)!==value){node.setAttribute(key,value);cache.set(key,value);}};
  const panel=document.createElement('section');panel.id='v31-narrative';
  panel.setAttribute('aria-label','Story dialogue');
  styles(panel,{position:'absolute',zIndex:'20',boxSizing:'border-box',color:'var(--cf-ink)',padding:'.65rem .85rem',overflow:'auto',lineHeight:'1.4'});
  const identity=document.createElement('h2'),caption=document.createElement('p'),status=document.createElement('p'),soundCaption=document.createElement('p');
  identity.id='v31-identity';caption.id='v31-caption';
  // Keep the complete canonical cue and the existing native focus order.
  const titleMain=document.createElement('span'),titleSub=document.createElement('span');
  const titleSymbols=document.createElement('span');
  titleSymbols.className='v31-title-symbols';titleSymbols.hidden=true;titleSymbols.setAttribute('aria-hidden','true');
  titleMain.className='v31-title-main';titleSub.className='v31-title-sub';identity.append(titleMain,titleSub,titleSymbols);
  let symbolKey=null;
  function renderTitleSymbols(title){
    const key=title?.key||null;
    if(symbolKey===key)return;
    symbolKey=key;
    titleSymbols.textContent='';
    titleSymbols.hidden=true;
    if(!title?.icons||!document.createElementNS)return;
    const ns='http://www.w3.org/2000/svg';
    for(const name of title.icons){
      if(!Object.hasOwn(TITLE_ICON_PATHS,name))continue;
      const icon=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
      icon.setAttribute('viewBox','0 0 32 32');
      icon.setAttribute('focusable','false');
      icon.setAttribute('data-icon',name);
      path.setAttribute('d',TITLE_ICON_PATHS[name]);
      icon.append(path);titleSymbols.append(icon);titleSymbols.hidden=false;
    }
  }
  const speaker=document.createElement('span'),body=document.createElement('span');
  const survival=document.createElement('p');survival.id='v31-survival-status';survival.hidden=true;
  speaker.className='v31-caption-speaker';body.className='v31-caption-body';caption.append(speaker,body);
  caption.setAttribute('aria-live','polite');caption.setAttribute('aria-atomic','true');
  status.id='v31-control-status';status.setAttribute('aria-live','polite');
  soundCaption.id='v31-sound-caption';soundCaption.setAttribute('aria-live','polite');soundCaption.hidden=true;
  Object.assign(identity.style,{fontSize:'.8rem',fontWeight:'600',margin:'0 0 .25rem',letterSpacing:'.04em'});
  Object.assign(caption.style,{fontSize:'clamp(1rem, 2vw, 1.2rem)',margin:'.25rem 0 .5rem'});
  Object.assign(status.style,{fontSize:'.9rem',margin:'.25rem 0'});
  panel.append(identity,caption,status,survival,soundCaption);
  let paused=false,skipReady=false,previousReady=false,lastMode=null,captionMode='manual',lastWakeBlink=null,lastBlocked=false,pushPrompt=null;
  let artworkKey=null,artworkMode='native',fontKey=null,titleFont='',returnFocus=null,portraitBlocked=false;
  const announcedIdentities=new Set();let identityAnnouncementKey=null;
  const eligibleFocus=node=>{
    if(!node||node.isConnected===false||node.disabled)return false;
    for(let ancestor=node;ancestor;ancestor=ancestor.parentElement||ancestor.parentNode){
      if(ancestor.hidden||ancestor.inert||ancestor.style?.display==='none'||ancestor.style?.visibility==='hidden')return false;
    }
    return true;
  };
  const focusFirst=(...nodes)=>{const target=nodes.find(eligibleFocus);target?.focus?.({preventScroll:true});};
  const skipScene=()=>{
    if(!skipReady)return;
    if(onPlaytestSkip)onPlaytestSkip();
    else{onResume?.();onSkip?.();}
  };
  const sceneActions=onPlaytestSkip?document.createElement('div'):null;
  if(sceneActions){
    sceneActions.className='v31-scene-actions';sceneActions.hidden=true;panel.append(sceneActions);
  }
  const buttons={};
  for(const [key,label,action] of [
    ['continue','Continue',onContinue],['interact','Inspect',onInteract],['pause','Pause',onPause],
    ['resume','Resume',onResume],['previous','Previous scene',()=>{if(previousReady)onPlaytestPrevious?.();}],['skip','Skip scene',skipScene],['retry','Retry',onRetry],
    ['capture','Retry mouse capture',onCapture],['restart','Restart story',onRestart],['mute','Sound on',onMute],
    ['captionMode','Automatic captions',()=>onCaptionMode?.(captionMode==='auto'?'manual':'auto')],
    ['replayOpening','Replay opening',onReplayOpening],
    ['quiet','Quiet walk',onQuietWalk],['vigil','Stay after the lullaby',onVigilPreference],
    ['journal','Story so far',openJournal],['reload','Reload game',()=>document.defaultView?.location.reload()],
  ]){
    const button=document.createElement('button');
    assign(button,'textContent',label);
    button.onclick=()=>{
      if(portraitBlocked&&['continue','interact','previous','skip','resume','retry','restart','replayOpening'].includes(key))return;
      action?.();
    };
    button.type='button';
    Object.assign(button.style,{minHeight:'44px',padding:'.4rem .7rem',margin:'.15rem .3rem .15rem 0',fontSize:'.9rem'});
    const parent=sceneActions&&['pause','resume','previous','skip','quiet','vigil'].includes(key)?sceneActions:panel;
    parent.append(button);buttons[key]=button;
  }
  buttons.skip.setAttribute('aria-describedby',status.id);
  buttons.reload.setAttribute('aria-describedby',status.id);
  if(onPlaytestSkip)buttons.skip.setAttribute('aria-keyshortcuts','J');
  if(onPlaytestPrevious)buttons.previous.setAttribute('aria-keyshortcuts','H');
  for(const key of Object.keys(buttons))attribute(buttons[key],'data-v31-action',key);
  const journal=document.createElement('dialog'),journalContents=document.createElement('div'),journalTitle=document.createElement('h2');
  journal.className='v31-journal';journalTitle.id='v31-journal-title';journalTitle.textContent='Story so far';
  journal.setAttribute('aria-labelledby',journalTitle.id);
  const closeJournal=document.createElement('button');closeJournal.type='button';closeJournal.textContent='Back to Pause';
  closeJournal.onclick=()=>journal.close();
  journal.onclose=()=>focusFirst(buttons.journal,buttons.resume);
  journal.append(journalTitle,closeJournal,journalContents);panel.append(journal);
  function openJournal(){
    if(!paused||!readJournal||journal.open)return;
    journalContents.replaceChildren();
    let currentScene=null;
    for(const {scene,speaker,pages} of readJournal()){
      if(scene!==currentScene){
        const heading=document.createElement('h3');heading.textContent=`Scene ${Number(scene.slice(-2))}`;
        journalContents.append(heading);currentScene=scene;
      }
      const paragraph=document.createElement('p');
      paragraph.textContent=(speaker?spokenName(speaker)+': ':'')+pages.filter(Boolean).join(' ');
      journalContents.append(paragraph);
    }
    if(!currentScene){
      const empty=document.createElement('p');empty.textContent='Story details will appear here as you go.';journalContents.append(empty);
    }
    journal.showModal();
    closeJournal.focus();
  }
  // Keep the original controls, listeners and settings owners. Only their DOM
  // location changes while the narrative owns the pause surface.
  const settings=document.createElement('fieldset'),legend=document.createElement('legend'),restorations=[];
  legend.textContent='Comfort and display';settings.append(legend);settings.hidden=true;
    styles(settings,{margin:'1.5rem 0 0',padding:'1rem',maxWidth:'36rem',minWidth:'0',width:'100%',boxSizing:'border-box'});
  function restyle(node,values){const original={};for(const key of Object.keys(values))original[key]=node.style[key];styles(node,values);return()=>styles(node,original);}
  for(const id of ['volume','graphics-quality','motion','fullscreen-btn']){
    const control=document.getElementById(id);if(!control)continue;
    const host=id==='fullscreen-btn'?control:control.closest?.('label')||control;
    const parent=host.parentNode,next=host.nextSibling;
    const restoreHost=restyle(host,{display:'flex',flexWrap:id==='motion'?'nowrap':'wrap',alignItems:'center',gap:'.65rem',minHeight:'44px',fontSize:'.95rem',margin:'.55rem 0',textAlign:'left'});
    const restoreControl=control===host?()=>{}:restyle(control,id==='motion'?{width:'20px',height:'20px',flexShrink:'0'}:{minHeight:'44px',fontSize:'1rem',maxWidth:'100%'});
    settings.append(host);
    restorations.push(()=>{restoreControl();restoreHost();if(parent){if(next?.parentNode===parent)parent.insertBefore(host,next);else parent.append(host);}});
  }
  const monoControl=onMono?document.createElement('input'):null;
  if(monoControl){
    const label=document.createElement('label'),name=document.createElement('span');
    monoControl.type='checkbox';monoControl.onchange=()=>onMono(monoControl.checked);name.textContent='Mono audio';
    styles(label,{display:'flex',alignItems:'center',gap:'.65rem',minHeight:'44px'});
    label.append(monoControl,name);settings.append(label);
  }
  const soundCues=document.createElement('input');
  soundCues.type='checkbox';
  const cuePreference='cornfields.soundCaptions';
  try{soundCues.checked=document.defaultView?.localStorage?.getItem(cuePreference)==='on';}catch{/* Storage can be unavailable in private browsing. */}
  soundCues.onchange=()=>{
    try{document.defaultView?.localStorage?.setItem(cuePreference,soundCues.checked?'on':'off');}catch{/* The checkbox still works for this session. */}
  };
  const cueLabel=document.createElement('label'),cueName=document.createElement('span');
  styles(cueLabel,{display:'flex',alignItems:'center',gap:'.65rem',minHeight:'44px'});
  cueName.textContent='Sound effect captions';cueLabel.append(soundCues,cueName);settings.append(cueLabel);
  if(onPushMode){
    const label=document.createElement('label'),name=document.createElement('span'),select=document.createElement('select');
    name.textContent='Push control';
    for(const [value,text] of [['repeat','Repeated press'],['hold','Hold'],['single','Single press']]){
      const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);
    }
    select.onchange=()=>onPushMode(select.value);
    styles(label,{display:'flex',alignItems:'center',gap:'.65rem',minHeight:'44px'});
    styles(select,{minHeight:'44px',fontSize:'1rem'});
    label.append(name,select);settings.append(label);
  }
  panel.append(settings);
  const identityAnnouncement=document.createElement('span');identityAnnouncement.id='v31-identity-announcement';identityAnnouncement.className='v31-visually-hidden';
  identityAnnouncement.setAttribute('aria-live','polite');identityAnnouncement.setAttribute('aria-atomic','true');panel.append(identityAnnouncement);
  const audioAnnouncement=document.createElement('span');audioAnnouncement.className='v31-visually-hidden';
  audioAnnouncement.id='v31-audio-status';audioAnnouncement.setAttribute('role','status');panel.append(audioAnnouncement);
  const loading=document.createElement('div'),corn=document.createElement('div'),fog=document.createElement('div');
  loading.className='v31-loading';loading.setAttribute('aria-hidden','true');
  corn.className='v31-loading-corn';fog.className='v31-loading-fog';
  for(let i=0;i<12;i++){const stalk=document.createElement('i');stalk.style.setProperty('--stalk',String(i));corn.append(stalk);}
  loading.append(corn,fog);panel.append(loading);assign(loading,'hidden',true);
  let lastCaption=null,loadingMoving=false;
  const refreshLoadingMotion=()=>attribute(loading,'data-moving',String(loadingMoving&&!document.hidden));
  document.addEventListener?.('visibilitychange',refreshLoadingMotion);

  document.getElementById('game').append(panel);assign(panel,'hidden',true);
  return {isReady:()=>panel.isConnected&&!!caption&&!!identity,journalOpen:()=>!!journal.open,
    pushPromptReady:()=>eligibleFocus(pushPrompt),
    characterTitleTextSize(){const size=parseFloat(document.defaultView?.getComputedStyle?.(titleMain)?.fontSize);return Number.isFinite(size)&&size>0?size:undefined;},
    setCharacterTitlePresentation({mode,key}){artworkKey=key;artworkMode=mode;attribute(panel,'data-title-artwork',String(mode==='artwork'));},
    showIdentity(){
      // Adapters announce entry here. Only the frame that owns a card paints its title.
      if(!identity.hidden)return;
      assign(titleMain,'textContent','');
      assign(titleSub,'textContent','');
    },
    render(frame,game){
      const priorFocus=document.activeElement;
      if(!paused&&frame.state?.status==='paused')returnFocus=eligibleFocus(priorFocus)&&(Object.values(buttons).includes(priorFocus)||settings.contains?.(priorFocus))?priorFocus:null;
      assign(panel,'hidden',false);captionMode=frame.dialogueMode||frame.dialogue?.mode||'manual';const state=frame.state,blocked=!!frame.blockingError,trial=frame.presentation?.adapterKey==='trial',staging=frame.presentation?.ready===false, titlePending=!!(frame.title&&!frame.title.acknowledged);
      const touch=document.body.classList.contains('touch');
      const runCard=document.getElementById('school-run-card');
      if(runCard)assign(runCard,'hidden',state?.status!=='active'||staging||titlePending||blocked||!!frame.error||frame.presentation?.runCard!==true);
      const push=!trial&&state?.status==='active'&&!staging&&!titlePending&&frame.presentation?.pushRequired===true;
      const survivalState=!staging&&!titlePending&&['active','paused'].includes(state?.status)?frame.presentation?.survivalStatus:null;
      const fieldQte=!!frame.presentation?.fieldQte;
      const captured=frame.presentation?.encounterStatus==='captured';
      const interactionAvailable=state?.status==='active'&&!staging&&!titlePending&&frame.presentation?.canInteract===true;
      pushPrompt=push?(touch?document.getElementById('touch-stab'):buttons.interact):null;
      attribute(panel,'data-push-prompt',String(push));
      for(const id of ['menu','pause','result','intro-settings'])assign(document.getElementById(id),'hidden',true);
      // R4 reuses the existing waking eyelids over the live passenger view.
      const wake=frame.presentation?.legacyFrame,lids=document.getElementById('story-eyelids');
      const blink=state?.active_scene_id==='CF-S01'&&state?.status==='active'&&!staging&&Number.isFinite(wake?.v31WakeSeconds)?samplePrologueWake(wake).blink:0;
      assign(lids,'hidden',blink<=0);
      if(lids&&lastWakeBlink!==blink){lids.style.setProperty('--lid',String(blink));lastWakeBlink=blink;}
      const callTitle=state?.active_scene_id==='CF-S01'&&state?.status==='active'&&!staging?frame.callTitle:null;
      const titleScreen=document.getElementById('intro-screen');
      const manual=captionMode==='manual',actionAlternative=!!frame.presentation?.continueLabel&&frame.presentation.continueLabel!=='Continue';
      const showContinue=manual||actionAlternative||!!frame.presentation?.explicitContinue;
      assign(titleScreen,'hidden',!callTitle);
      attribute(titleScreen,'data-v31-call',String(!!callTitle));
      if(callTitle){
        // Reuse the actual approved title DOM/font treatment over the rendered
        // corn/eyes shot; this layer owns no captions or progression controls.
        assign(titleScreen,'hidden',false);
        const card=document.getElementById('intro-card');assign(card,'hidden',false);assign(card,'className',`intro-card ${callTitle.shot||'title'}-card`);assign(card.style,'opacity',String(callTitle.opacity??1));
        assign(document.getElementById('intro-label'),'textContent',callTitle.label||'');
        assign(document.getElementById('intro-name'),'textContent',callTitle.name??'');
        const ghost=document.getElementById('intro-ghost');assign(ghost,'textContent',callTitle.name??'');assign(ghost.style,'opacity',String((callTitle.reduced?0:callTitle.accent||0)*.18));assign(ghost.style,'transform',`translateX(${(callTitle.reduced?0:callTitle.accent||0)*5}px)`);
        for(const id of ['intro-skip','opening-pause','story-skip','story-caption','story-tutorial','liquid-phrase','intro-status','intro-continue','intro-enter'])assign(document.getElementById(id),'hidden',true);
      }

      assign(document.getElementById('hud'),'hidden',!trial||state?.status!=='active');
      const touchSurface=touch&&state?.status==='active'&&frame.presentation?.renderer!=='overlay'&&!staging&&!titlePending&&!frame.error;
      assign(document.getElementById('touch-controls'),'hidden',!touchSurface);
      if(!trial){
        // Narrative presentation owns the visible state even when the retained
        // trial simulation is dead. Keep simulation state unchanged for retry.
        document.body.classList.toggle('dead',false);
        const pressure=frame.horror!==false&&state?.status==='active'&&!staging&&!titlePending?frame.presentation?.handIntensity||0:0;
        const danger=document.getElementById('danger').style;
        assign(danger,'boxShadow',pressure?'inset 0 0 20vmin 4vmin #231323':'');
        assign(danger,'opacity',String(pressure*(frame.reducedMotion?.28:.65)));
        const fire=document.getElementById('touch-fire');
        assign(fire,'hidden',!frame.presentation?.weaponVisible);
        assign(fire,'disabled',!!survivalState&&survivalState.ammo===0);
        assign(document.getElementById('touch-light'),'hidden',!frame.presentation?.flashlightAllowed);
        attribute(document.getElementById('touch-light'),'aria-pressed',String(frame.presentation?.flashlight===true));
        const struggle=document.getElementById('touch-stab');
        assign(struggle,'hidden',!push&&!fieldQte);
        const pushMode=frame.presentation?.pushMode||'repeat';
        assign(struggle,'textContent',push?pushMode==='hold'?'HOLD PUSH':'PUSH':'STAB');
        attribute(struggle,'aria-label',push?pushMode==='hold'?'Hold to push it off':pushMode==='single'?'Tap once to push it off':'Tap repeatedly to push it off':'Tap repeatedly to stab and escape');
        assign(document.getElementById('move-stick'),'hidden',!frame.presentation?.movementEnabled);
        assign(document.getElementById('look-zone'),'hidden',staging||titlePending||frame.presentation?.renderer==='overlay'||frame.presentation?.lookEnabled===false);
        assign(document.getElementById('touch-interact'),'hidden',!interactionAvailable||push||captured);
        assign(document.getElementById('touch-interact'),'textContent',frame.presentation?.interactionPrompt||'INTERACT');
        assign(document.getElementById('touch-pause'),'hidden',true); // The visible native Pause button owns this menu.
      }

      const wasPaused=paused;paused=state?.status==='paused';
      const active=state?.status==='active';
      const preparing=staging||['loading','transitioning'].includes(state?.status)||paused&&frame.token===null;
      const seamless=!!frame.heldOpening&&!frame.error&&state?.status!=='failed';
      portraitBlocked=document.body.classList.contains('touch')&&frame.inputReady===false;
      const skipVisible=!trial&&(paused||!!sceneActions&&active);
      skipReady=skipVisible&&!preparing&&!portraitBlocked&&frame.token!==null&&(!onPlaytestSkip||frame.playtestSkipReady===true);
      previousReady=skipVisible&&!preparing&&!portraitBlocked&&!!onPlaytestPrevious&&frame.playtestPreviousReady===true;
      assign(buttons.previous,'hidden',!skipVisible||!onPlaytestPrevious);assign(buttons.previous,'disabled',!previousReady);
      if(sceneActions)assign(sceneActions,'hidden',blocked||!paused&&!active);
      assign(settings,'hidden',!paused);
      const card=preparing&&!seamless||paused||state?.status==='failed'||state?.status==='ended'||!!frame.error;
      const identityCard=titlePending&&!card,mode=card?'menu':identityCard?'identity':'subtitle';
      attribute(panel,'data-failure',String(!!frame.error||captured));
      attribute(panel,'data-survival',String(!!survivalState&&!card));
      const loadingVisible=preparing&&!seamless&&!frame.error&&state?.status!=='failed';
      assign(loading,'hidden',!loadingVisible);
      attribute(panel,'data-loading',String(loadingVisible));
      loadingMoving=loadingVisible&&!paused&&!frame.hidden&&!frame.reducedMotion&&frame.horror!==false;refreshLoadingMotion();
      attribute(panel,'data-title-kind',identityCard?(frame.title.kind||'character'):'none');
      const characterCard=identityCard&&(frame.title.kind||'character')==='character';
      const announceIdentity=characterCard&&state?.status==='active'&&!frame.hidden&&!document.hidden&&!frame.error&&!blocked&&!!frame.title.key;
      if(announceIdentity&&!announcedIdentities.has(frame.title.key)){
        announcedIdentities.add(frame.title.key);assign(identityAnnouncement,'textContent',(frame.title.main||'')+(frame.title.sub?' · '+frame.title.sub:''));
      }else if(!announceIdentity||frame.title.key!==identityAnnouncementKey)assign(identityAnnouncement,'textContent','');
      identityAnnouncementKey=announceIdentity?frame.title.key:null;
      attribute(panel,'data-title-artwork',String(characterCard&&artworkKey===frame.title.key&&artworkMode==='artwork'));
      if(characterCard&&fontKey!==frame.title.key){
        fontKey=frame.title.key;
        // Fix a loaded face for this occurrence; a late font never swaps it.
        titleFont=document.fonts?.check?.('600 48px "Barlow Condensed"')?'"Barlow Condensed", "Arial Narrow", Arial, sans-serif':'"Arial Narrow", Arial, sans-serif';
      }else if(!titlePending)fontKey=null;
      assign(titleMain.style,'fontFamily',characterCard?titleFont:'');
      attribute(panel,'data-presentation',mode);attribute(panel,'data-period',state?.active_scene_id==='CF-S20'?'time-jump':'identity');
      attribute(panel,'data-story-state',state?.status||'idle');
      attribute(panel,'data-paused',String(paused));
      attribute(panel,'data-look-only',String(frame.presentation?.controls==='LOOK_ONLY'));
      attribute(panel,'data-walk-controls',String(touchSurface&&frame.presentation?.movementEnabled===true));
      assign(identity,'hidden',!identityCard&&!loadingVisible&&state?.status!=='ended');
      const ended=state?.status==='ended';
      attribute(panel,'data-safe-cut',String(!!frame.presentation?.reveal?.black&&active&&!blocked));
      renderTitleSymbols(ended?{key:'safe-ending',icons:['safe']}:identityCard?frame.title:null);
      styles(panel,{touchAction:card?'pan-y':'auto',overscrollBehavior:'contain'});
      // Keep the world visible during play; full cards are reserved for explicit
      // transitions, errors and pause states rather than ordinary subtitles.
      styles(panel,identityCard?{inset:'0',width:'auto',maxWidth:'none',maxHeight:'100%',transform:'none',background:'#09090c',padding:'max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left))'}:card?{inset:'0',width:'auto',maxWidth:'none',maxHeight:'100%',transform:'none',background:'rgba(0,0,0,.9)',padding:'clamp(1rem, 5vw, 3rem)'}:{inset:touch?'1rem 1rem 6.5rem':'1rem',width:'auto',maxWidth:'none',maxHeight:touch?'calc(100% - 7.5rem)':'calc(100% - 2rem)',transform:'none',background:'transparent',padding:'0'});
      assign(titleMain,'textContent',loadingVisible&&!paused?'CORNFIELDS':state?.status==='ended'?'TO BE CONTINUED':identityCard?frame.title.main||'':'');
      assign(titleSub,'textContent',identityCard&&frame.title.sub?' · '+frame.title.sub:'');
      const showCaption=!preparing&&!titlePending&&!frame.error&&frame.dialogue?.speaker!=='TITLE_CARD'&&['active','paused'].includes(state?.status);
      const nextText=showCaption?frame.dialogue?.text||'':'';
      assign(speaker,'textContent',nextText&&frame.dialogue?.speaker?spokenName(frame.dialogue.speaker)+': ':'');
      assign(body,'textContent',nextText);
      const captionKey=JSON.stringify([frame.token?.runId,frame.token?.entryId,frame.dialogue?.lineId,frame.dialogue?.pageIndex,frame.dialogue?.speaker,nextText]);
      if(mode==='subtitle'&&(lastMode!=='subtitle'||lastCaption!==captionKey))panel.scrollTop=0;
      if(showCaption&&lastCaption!==captionKey){caption.scrollTop=0;lastCaption=captionKey;}
      // Story objectives and staging directions are internal. Only actual controls
      // and system feedback belong here, including when re-entering a scene.
      let statusText=frame.error||(portraitBlocked?'Turn your phone to landscape to continue.':frame.notice||frame.captureError)||(!state?'Ready to begin':paused?(preparing?'Paused · Preparing scene…':'Paused'):preparing&&!seamless?'Preparing scene…':game.mode==='dead'&&trial?'Trial failed. Retry the trial.':trial&&state.trial_snapshot?.entry_line_delivered&&!frame.inputReady?'Click the scene to capture the mouse and begin the trial.':frame.presentation?.recoveryNote||'');
      if(push&&!statusText){
        const {presses,targetPresses,morgue,repelledAge}=frame.presentation.encounter;
        const control=touch?'PUSH':'Space';
        const mode=frame.presentation.pushMode;
        const action=morgue?'push it back':'push it off';
        statusText=morgue&&repelledAge!=null?'Keep it away.':mode==='hold'?`Hold ${control} to ${action}.`:mode==='single'?`Press ${control} once to ${action}.`:`${morgue?'Push it back.':'Push it off.'} ${touch?'Tap':'Press'} ${control} repeatedly. ${presses} / ${targetPresses}`;
      }
      if(fieldQte&&active&&!statusText)statusText=touch?'Tap STAB repeatedly.':'Tap Space repeatedly.';
      if(!touch&&!trial&&mode==='subtitle'&&!captured&&state?.status==='active'&&!frame.inputReady&&frame.presentation?.renderer!=='overlay'&&frame.presentation?.lookEnabled!==false)statusText=[statusText,frame.presentation?.movementEnabled?'Click the scene to look around. WASD to move; E to interact.':showContinue?'Click the scene to look around. E to continue.':'Click the scene to look around.'].filter(Boolean).join(' ');
      if(!trial&&(mode==='subtitle'||identityCard)&&state?.status==='active'&&frame.inputReady&&!touch){
        const interaction=interactionAvailable&&!push&&!captured;
        const titleReady=titlePending&&frame.title.elapsed>=frame.title.minimumSeconds;
        const canContinue=showContinue&&(titleReady||(!titlePending&&(frame.presentation?.explicitContinue||(!!nextText&&frame.presentation?.canContinue!==false))));
        const hint=interaction?`E — ${frame.presentation.interactionPrompt||'Inspect'}`:canContinue?'E — continue':'';
        statusText=[statusText,hint].filter(Boolean).join(' ');
      }
      assign(status,'textContent',statusText);
      const seconds=survivalState&&Number.isFinite(survivalState.remaining)?Math.ceil(survivalState.remaining):null;
      const countdown=!seconds?'':
        `SURVIVE ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
      const ammunition=survivalState?.ammo!=null?`${survivalState.ammo} ${survivalState.ammo===1?'ROUND':'ROUNDS'} · ${Math.ceil(survivalState.health)} HEALTH`:'';
      const struggleCount=survivalState?.struggle;
      assign(survival,'textContent',[countdown,ammunition,struggleCount?`${struggleCount.count} / ${struggleCount.target}`:''].filter(Boolean).join('   /   '));
      assign(survival,'hidden',!survival.textContent||card);
      assign(status,'hidden',!status.textContent);assign(caption,'hidden',!caption.textContent);
      assign(soundCaption,'textContent',soundCues.checked&&mode==='subtitle'&&active&&!blocked?frame.presentation?.soundCaption||'':'');
      assign(soundCaption,'hidden',!soundCaption.textContent);
      assign(buttons.continue,'textContent',frame.presentation?.continueLabel||'Continue');
      assign(buttons.continue,'disabled',portraitBlocked||(titlePending?frame.title.elapsed<frame.title.minimumSeconds:!!state&&frame.presentation?.canContinue===false&&!frame.presentation?.explicitContinue));
      assign(buttons.interact,'hidden',!interactionAvailable||captured||touchSurface&&!trial);assign(buttons.interact,'textContent',frame.presentation?.interactionPrompt||'Inspect');
      assign(buttons.continue,'hidden',!showContinue||!active||(trial&&game.mode==='dead')||staging||(!titlePending&&!nextText&&!frame.presentation?.explicitContinue));assign(buttons.skip,'hidden',!skipVisible);assign(buttons.pause,'hidden',!active);assign(buttons.resume,'hidden',!paused);assign(buttons.retry,'hidden',state?.status!=='failed'&&!captured&&!(trial&&game.mode==='dead'));assign(buttons.restart,'hidden',!paused&&!['ended','failed'].includes(state?.status));
      assign(buttons.capture,'hidden',!frame.captureError||blocked);
      assign(buttons.skip,'disabled',!skipReady);
      for(const key of ['interact','resume','retry','restart','replayOpening'])assign(buttons[key],'disabled',portraitBlocked);
      attribute(status,'role',blocked?'alert':'status');
      assign(buttons.mute,'hidden',!paused);assign(buttons.mute,'textContent',frame.muted?'Sound off':'Sound on');attribute(buttons.mute,'aria-pressed',String(!!frame.muted));
      assign(buttons.quiet,'hidden',!onQuietWalk||!active||staging||titlePending||!frame.presentation?.quietWalkAvailable);
      attribute(buttons.quiet,'aria-pressed',String(!!frame.quietWalk));
      attribute(buttons.quiet,'aria-keyshortcuts','Q');
      assign(buttons.vigil,'hidden',!onVigilPreference||preparing||!['CF-S31','CF-S32'].includes(state?.active_scene_id)||!(active||paused)||frame.presentation?.vigilStarted===true);
      attribute(buttons.vigil,'aria-pressed',String(!!frame.stayAfterLullaby));
      assign(buttons.journal,'hidden',!paused||!readJournal||blocked);
      if(journal.open&&(!paused||blocked))journal.close();
      assign(audioAnnouncement,'textContent',frame.soundFeedback||'');
      attribute(audioAnnouncement,'data-show',String(!!frame.soundFeedback&&!blocked&&mode==='subtitle'));
      if(monoControl)assign(monoControl,'checked',!!frame.mono);
      assign(buttons.captionMode,'hidden',!paused);assign(buttons.captionMode,'textContent',manual?'Automatic captions':'Manual captions');
      assign(buttons.replayOpening,'hidden',!paused||state?.active_scene_id!=='CF-S01');
      assign(buttons.reload,'hidden',!blocked);
      if(blocked)for(const [key,button] of Object.entries(buttons))if(key!=='reload')assign(button,'hidden',true);
      if(blocked)assign(settings,'hidden',true);
      const modeChanged=mode!==lastMode,pauseChanged=paused!==wasPaused,blockChanged=blocked!==lastBlocked;
      lastMode=mode;lastBlocked=blocked;
      if(blocked&&(modeChanged||blockChanged))focusFirst(buttons.reload);
      else if(ended&&(modeChanged||pauseChanged))focusFirst(buttons.restart);
      else if(paused&&pauseChanged)focusFirst(buttons.resume,buttons.mute,buttons.captionMode);
      else if(!paused&&wasPaused){focusFirst(returnFocus,buttons.continue,buttons.interact,buttons.retry,buttons.restart,buttons.pause);returnFocus=null;}
      else if(identityCard&&modeChanged&&showContinue)focusFirst(buttons.continue,buttons.pause);
      else if(priorFocus&&(Object.values(buttons).includes(priorFocus)||settings.contains?.(priorFocus))&&!eligibleFocus(priorFocus))focusFirst(paused?buttons.resume:null,buttons.continue,buttons.interact,buttons.retry,buttons.restart,buttons.pause,buttons.mute);

    },dispose(){document.removeEventListener?.('visibilitychange',refreshLoadingMotion);for(const restore of restorations.splice(0).reverse())restore();panel.remove();}};
}
