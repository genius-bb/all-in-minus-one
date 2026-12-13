'use strict';
const $ = id => document.getElementById(id);
const audio = $('audio'), canvas = $('wave'), ctx = canvas.getContext('2d');
const icon = name => '<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const write = (k,v) => {try{localStorage.setItem('threeIn.'+k,String(v));}catch{}};
const read = k => {try{return localStorage.getItem('threeIn.'+k);}catch{return null;}};
const clamp=(v,max)=>Math.min(max,Math.max(0,v));
function clock(t,decimal=false) {
  t=Math.max(0,t||0);
  const n=decimal ? Math.floor(t*10)/10 : Math.floor(t), h=Math.floor(n/3600);
  const m=String(Math.floor(n/60)%60), s=(n%60).toFixed(decimal?1:0).padStart(decimal?4:2,'0');
  return (h?h+':'+m.padStart(2,'0'):m)+':'+s;
}
function spoken(t) {
  const n=Math.round(t);
  return (n>=60?Math.floor(n/60)+'m ':'')+(n%60)+'s';
}
let episode, edited=true, total=0, sourceLength=0, serial=0, startAt=null;
let speed=Number(read('rate'))||1, nextSave=0, bars=[], timer, frame, lastChapter=-1, activeRow=null;
const options=new URLSearchParams(location.search);
let linkProblem=false, item=window.episodes[0];
try {item=ThreeInLinks.parse(location.hash)||item;}catch{linkProblem=true;}
let alarm, fallback=false, requested=false, waitingForPlay=false;
function editedTime(t) {
  let removed=0;
  for(const [a,b] of episode.cuts) {
    if(t<a)break;
    removed+=Math.min(t,b)-a;
  }
  return t-removed;
}
function sourceTime(t) {
  for(const [a,b] of episode.cuts) {
    if(t<a-.00001)break;
    t+=b-a;
  }
  return t;
}
const fromSource=t=>edited?editedTime(t):t;
const toSource=t=>edited?sourceTime(t):t;
const position=()=>startAt??fromSource(audio.currentTime);
function remember() {
  if(episode&&audio.readyState&&!audio.error) write('pos.'+episode.id,audio.ended?0:toSource(position()));
}
function tell(message,percent=null,error=false,hideAfter=0) {
  clearTimeout(timer);
  $('notice').hidden=false;
  $('notice').classList.toggle('error',error);
  $('statusText').textContent=message;
  $('progress').hidden=percent==null;
  $('progress').value=percent||0;
  if(hideAfter) timer=setTimeout(()=>$('notice').hidden=true,hideAfter);
}
$('dismiss').onclick=()=>$('notice').hidden=true;
function draw() {
  const w=canvas.clientWidth, h=canvas.clientHeight;
  if(!w||!h)return;
  if(!episode.peaks.length){ctx.fillStyle='#ccc';ctx.fillRect(0,h/2-2,w,4);ctx.fillStyle='#f04b24';ctx.fillRect(0,h/2-2,w*position()/total,4);return;}
  ctx.clearRect(0,0,w,h);
  const t=position(), px=w*clamp(t,total)/total;
  const bw=2.6;
  for(let i=0;i<bars.length;i++){
    const x=(i+.5)*w/bars.length, height=bars[i]*h;
    ctx.fillStyle=x<px?'#ef4d26':'#bbbcb5';
    ctx.beginPath();
    ctx.roundRect(x-bw/2,(h-height)/2,bw,height,1.3);
    ctx.fill();
  }
  ctx.fillStyle='#f04b24';
  ctx.fillRect(clamp(px,w-2),0,2,h);
}
function makeWave() {
  if(!episode)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,d=window.devicePixelRatio||1;
  canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
  ctx.setTransform(d,0,0,d,0,0);
  const count=Math.max(1,Math.floor(w/4.7)), peaks=episode.peaks;
  const levels=peaks.slice().sort((a,b)=>a-b);
  const low=levels[Math.floor(levels.length*.015)], high=levels[Math.floor(levels.length*.992)];
  bars=Array.from({length:count},(_,i)=>{
    const t=toSource((i+.5)/count*total), k=Math.floor(t/sourceLength*peaks.length);
    const v=peaks[k]||0;
    return .095+.87*clamp((v-low)/Math.max(1,high-low),1)**1.3;
  });
  draw();
}
function paint() {
  if(!episode)return;
  const t=clamp(position(),total), s=toSource(t);
  $('elapsed').textContent=clock(t);
  $('seek').value=t;
  $('seek').setAttribute('aria-valuetext',clock(t)+' of '+clock(total));
  let index=-1;
  for(let i=0;i<episode.chapters.length;i++)if(episode.chapters[i].time<=s+.001)index=i;
  if(index!==lastChapter){
    $('chapters').querySelector('.current')?.classList.remove('current');
    $('chapters').children[index]?.classList.add('current');
    lastChapter=index;
  }
  if(!$('cuts').hidden){
    const row=episode.cuts.findIndex(([a,b])=>edited?Math.abs(editedTime(a)-t)<1:(a<=s&&s<b));
    const newRow=$('cut'+row);
    if(activeRow!==newRow){activeRow?.classList.remove('playing');newRow?.classList.add('playing');activeRow=newRow;}
  }
  draw();
}
function syncButton(){
  const paused=audio.paused||audio.ended;
  $('play').innerHTML=icon(paused?'play':'pause');
  $('play').setAttribute('aria-label',paused?'Play':'Pause');
  $('play').title=(paused?'Play':'Pause')+' (Space)';
  cancelAnimationFrame(frame);
  if(!paused){
    const run=()=>{skipIfNeeded();draw();if(!audio.paused)frame=requestAnimationFrame(run);};
    frame=requestAnimationFrame(run);
  }
}
// The publisher supplies a single recording. The media clock stays in
// original seconds while the visible slider and chapter times follow the edit.
function skipIfNeeded(){
  if(!edited||startAt!==null||audio.seeking||!audio.readyState||audio.ended)return;
  const t=audio.currentTime;
  for(const [a,b] of episode.cuts){
    if(t<a)return;
    if(t<b-.001){audio.currentTime=b;return;}
  }
}
function schedule(){
  clearTimeout(alarm);
  if(!edited||audio.paused||audio.ended||audio.seeking||startAt!==null||!audio.readyState)return;
  skipIfNeeded();
  if(audio.seeking)return;
  const t=audio.currentTime,next=episode.cuts.find(([a])=>a>t);
  if(next)alarm=setTimeout(schedule,Math.max(5,Math.min(30000,(next[0]-t)*1000/audio.playbackRate)));
}
function stream(url){
  audio.src=url;
  audio.defaultPlaybackRate=speed;
  audio.playbackRate=speed;
  audio.preload='auto';
  audio.load();
}
async function play(){
  waitingForPlay=true;
  if(!requested || audio.error){
    if(audio.error)fallback=false;
    requested=true;
    stream(episode.url);
  }
  const n=++serial;
  try{skipIfNeeded();await audio.play();}
  catch(err){
    if(n===serial&&err.name!=='AbortError'&&!audio.error){
      waitingForPlay=false;
      $('play').classList.remove('pending');
      tell('Tap Play to start the episode.',null,true);
    }
  }
}
function seek(t,go=false){
  const target=clamp(t,total);
  if(audio.readyState&&!audio.error){
    startAt=null;
    audio.currentTime=toSource(target);
  }else startAt=target;
  paint();
  if(go&&audio.paused)play();
  schedule();
}
function load(useCut,target=0,go=false){
  edited=useCut;
  total=(edited?episode.remaining:episode.frames)/episode.rate;
  $('cut').setAttribute('aria-pressed',edited);
  $('original').setAttribute('aria-pressed',!edited);
  const delta=sourceLength-episode.remaining/episode.rate;
  $('saving').textContent=delta>0?spoken(delta)+(edited?' shorter':' longer'):'No solo turns detected';
  $('runtime').textContent=clock(total);
  $('seek').max=total;
  for(const [i,c] of episode.chapters.entries())$('ch'+i).textContent=clock(fromSource(c.time));
  seek(target,go);makeWave();
}
function switchTo(mode){
  if(mode===edited)return;
  const s=toSource(position());
  load(mode,mode?editedTime(s):s,!audio.paused);
}
function showTab(skipped){
  $('chapters').hidden=skipped;
  $('cuts').hidden=!skipped;
  $('chaptersTab').setAttribute('aria-pressed',!skipped);
  $('cutsTab').setAttribute('aria-pressed',skipped);
  paint();
}
function show(item) {
  remember(); audio.pause();
  episode=item;
  $('player').hidden=false;
  sourceLength=item.frames/item.rate;
  $('number').textContent=item.episode?'Episode '+item.episode:'All-In Podcast';
  $('date').textContent=new Date(item.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  $('title').textContent=item.title;
  $('artNo').textContent=item.episode?'Nº '+item.episode:'';
  $('publisher').href=/^https:\/\//.test(item.web)?item.web:'https://allin.com';
  document.title='All-In Minus One · '+$('number').textContent;
  $('chapters').replaceChildren();
  lastChapter=-1;
  item.chapters.forEach((c,i)=>{
    const row=document.createElement('button');
    row.className='chapter';
    row.innerHTML='<span class="num"><span>'+String(i+1).padStart(2,'0')+'</span>'+icon('play')+'</span><span class="label"></span><time id="ch'+i+'"></time>';
    row.querySelector('.label').textContent=c.title;
    row.onclick=()=>seek(fromSource(c.time),true);
    $('chapters').append(row);
  });
  $('count').textContent=item.cuts.length;
  $('cuts').innerHTML='<p>Times refer to the original episode. Hear a join from three seconds before the cut, or play the passage that was skipped.</p>';
  if(!item.cuts.length)$('cuts').innerHTML='<p>No confident solo turns were found. Both versions play the original audio.</p>';
  item.cuts.forEach(([a,b],i)=>{
    const row=document.createElement('div');
    row.className='cutRow';row.id='cut'+i;
    row.innerHTML='<span class="id">'+String(i+1).padStart(2,'0')+'</span><time>'+clock(a,true)+' – '+clock(b,true)+'</time><strong>'+((b-a)<10?(b-a).toFixed(1)+'s':spoken(b-a))+'</strong><div class="actions"><button>'+icon('skip')+'Hear join</button><button>'+icon('play')+'Play original</button></div>';
    const [join,original]=row.querySelectorAll('button');
    join.onclick=()=>{const t=Math.max(0,editedTime(a)-3);edited?seek(t,true):load(true,t,true);};
    original.onclick=()=>edited?load(false,a,true):seek(a,true);
    $('cuts').append(row);
  });
  const pos=clamp(Number(read('pos.'+item.id))||0,sourceLength);
  const usingEdit=options.get('mode')!=='original';
  const initial=sourceLength-pos<2?0:(usingEdit?editedTime(pos):pos);
  const linked=Number(options.get('t'));
  load(usingEdit,options.has('t')&&Number.isFinite(linked)?linked:initial);
  showTab(false);
  if('mediaSession' in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata=new MediaMetadata({title:item.title,artist:'All-In Podcast',album:'All-In Minus One'});
  }
}
$('play').onclick=()=>audio.paused?play():audio.pause();
$('cut').onclick=()=>switchTo(true);
$('original').onclick=()=>switchTo(false);
$('chaptersTab').onclick=()=>showTab(false);
$('cutsTab').onclick=()=>showTab(true);
$('rewind').onclick=()=>seek(position()-15);
$('forward').onclick=()=>seek(position()+15);
$('seek').oninput=e=>seek(Number(e.target.value));
$('seek').onpointermove=e=>{
  if(e.pointerType==='touch')return;
  const r=canvas.getBoundingClientRect(), x=clamp(e.clientX-r.left,r.width);
  $('preview').textContent=clock(total*x/r.width);
  $('preview').style.left=Math.max(29,Math.min(x,r.width-29))+'px';
  $('preview').hidden=false;
};
$('seek').onpointerleave=()=>$('preview').hidden=true;
const rates=[.75,1,1.15,1.25,1.5,1.75,2];
function rateMenu(open){$('rates').hidden=!open;$('rateBtn').setAttribute('aria-expanded',open);}
function setRate(value){
  speed=rates.includes(value)?value:1;
  $('rateBtn').textContent=speed+'×';
  [...$('rates').children].forEach((b,i)=>b.setAttribute('aria-pressed',rates[i]===speed));
  rateMenu(false);
  audio.defaultPlaybackRate=audio.playbackRate=speed;
  write('rate',speed);
}
for(const r of rates){
  const button=document.createElement('button');
  button.textContent=r+'×';button.onclick=()=>setRate(r);
  $('rates').append(button);
}
$('rateBtn').onclick=()=>rateMenu($('rates').hidden);
document.addEventListener('click',e=>{if(!e.target.closest('.rateWrap'))rateMenu(false);});
document.addEventListener('keydown',e=>{
  if($('shareDialog')?.open||!episode||e.metaKey||e.altKey||e.ctrlKey||e.target.matches('select'))return;
  if(e.key==='Escape')rateMenu(false);
  if(e.code==='Space'&&!e.target.matches('button,a,input')){e.preventDefault();$('play').click();}
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();seek(position()+(e.key==='ArrowRight'?15:-15));}
});
audio.onloadedmetadata=()=>{
  if(Math.abs(audio.duration-sourceLength)>1.5 && Number.isFinite(audio.duration)){
    tell('The publisher changed the recording length. The original is playing because skip times may have shifted.',null,true);
    const t=startAt!==null?toSource(startAt):audio.currentTime;
    load(false,t);
    $('cut').disabled=true;
  }
  if(startAt!==null){
    const original=toSource(startAt);
    startAt=null;
    if(original>0)audio.currentTime=original;
  }
  audio.playbackRate=speed;paint();schedule();
};
audio.ontimeupdate=()=>{skipIfNeeded();paint();if(Date.now()>nextSave){nextSave=Date.now()+3000;remember();}};
audio.onplay=()=>{syncButton();schedule();};
audio.onpause=()=>{clearTimeout(alarm);syncButton();if(startAt===null)remember();};
audio.onended=()=>{waitingForPlay=false;remember();syncButton();};
audio.onplaying=()=>{waitingForPlay=false;$('play').classList.remove('pending');schedule();};
audio.onwaiting=()=>$('play').classList.add('pending');
audio.onseeked=()=>{skipIfNeeded();paint();schedule();};
audio.onratechange=schedule;
audio.onerror=()=>{
  if(!requested)return;
  if(!fallback){
    fallback=true;
    const resume=waitingForPlay||!audio.paused;
    startAt=position();
    stream(ThreeInLinks.direct(episode));
    if(resume)play();
    return;
  }
  $('play').classList.remove('pending');
  tell('The All-In stream could not load. Check your connection and press Play to retry.',null,true);
  syncButton();
};
$('volume').onclick=()=>{
  audio.muted=!audio.muted;
  $('volume').innerHTML=icon(audio.muted?'muted':'volume');
  $('volume').title=audio.muted?'Unmute':'Mute';
  $('volume').setAttribute('aria-label',$('volume').title);
};
window.addEventListener('pagehide',remember);
document.addEventListener('visibilitychange',()=>{if(document.hidden)remember();schedule();});
new ResizeObserver(makeWave).observe(canvas);
setRate(speed);
show(item);
if(linkProblem)tell('This episode link is incomplete. Showing episode 300 instead.',null,true);
if('mediaSession' in navigator){
  for(const [action,handler] of Object.entries({
    play, pause:()=>audio.pause(),
    seekbackward:()=>seek(position()-15),seekforward:()=>seek(position()+15)
  })){
    try{navigator.mediaSession.setActionHandler(action,handler);}catch{}
  }
}
