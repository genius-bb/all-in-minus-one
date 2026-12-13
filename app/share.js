(() => {
  const base='https://genius-bb.github.io/all-in-minus-one/';
  const share=document.createElement('button');
  share.id='share';share.title='Share episode';
  const symbol='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/></svg>';
  share.innerHTML=symbol+'Share';
  $('right').append(share);
  const dlg=document.createElement('dialog');
  dlg.id='shareDialog';dlg.setAttribute('aria-labelledby','shareTitle');
  dlg.innerHTML='<div class="topRow"><h2 id="shareTitle">Share episode</h2><button id="closeShare" aria-label="Close">'+icon('close')+'</button></div>'+
    '<p id="shareDescription"></p><label id="timeRow"><input id="useTime" type="checkbox"><span id="timeText"></span></label>'+
    '<div id="linkBox"><input id="linkValue" aria-label="Episode link" type="text" readonly><button id="copyLink">Copy link</button></div>'+
    '<button id="systemShare" hidden>'+symbol+'Share via device</button><p id="copyFeedback" role="status"></p>';
  document.body.append(dlg);
  const field=$('linkValue');
  let now=0;
  function update(){
    const url=new URL(base);
    if(!edited)url.searchParams.set('mode','original');
    if($('useTime').checked)url.searchParams.set('t',String(now));
    url.hash=ThreeInLinks.recipe(episode);
    field.value=url.href;
    $('copyFeedback').textContent='';
    $('copyLink').textContent='Copy link';
  }
  share.onclick=()=>{
    if(!episode)return;
    now=Math.floor(position());
    $('shareTitle').textContent='Share '+(episode.episode?'episode '+episode.episode:'the episode');
    $('shareDescription').textContent=edited?'Opens with Skip Chamath on. Anyone with the link can listen in a browser.':'Opens the original episode. Anyone with the link can listen in a browser.';
    $('timeText').textContent='Start at '+clock(now);
    $('timeRow').hidden=now===0;
    $('useTime').checked=false;
    $('systemShare').hidden=!navigator.share;
    try{update();}catch{tell('This episode does not have a supported public audio link.',null,true);return;}
    dlg.showModal();
  };
  $('useTime').onchange=update;
  $('closeShare').onclick=()=>dlg.close();
  dlg.onclick=e=>{if(e.target===dlg){const b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close();}};
  field.onclick=()=>field.select();
  $('copyLink').onclick=async()=>{
    try{
      if(!navigator.clipboard)throw new Error();
      await navigator.clipboard.writeText(field.value);
    }catch{
      field.select();
      let copied=false;
      try{copied=document.execCommand('copy');}catch{}
      if(!copied){$('copyFeedback').textContent='Select the link above and copy it.';return;}
    }
    $('copyLink').textContent='Copied';
    $('copyFeedback').textContent='Link copied.';
  };
  $('systemShare').onclick=async()=>{
    try{await navigator.share({title:'All-In Minus One · dr.brunimir',url:field.value});}
    catch(e){if(e.name!=='AbortError')$('copyFeedback').textContent='Use Copy link to share.';}
  };
})();
