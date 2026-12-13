// Share only episode details and timing information. A future episode can be
// opened from its link without uploading media or running a public database.
(() => {
  const prefix = 'https://dts.podtrac.com/redirect.mp3/traffic.libsyn.com/secure/allinchamathjason/';
  const plain = 'https://traffic.libsyn.com/secure/allinchamathjason/';
  const validFile = /^[\w.-]+\.mp3(?:\?dest-id=\d{1,12})?$/i;
  const pack = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const unpack = s => Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
  const validID = s => typeof s==='string' && /^\d{1,15}$/.test(s);
  function filePart(url) {
    const suffix=url.startsWith(prefix)?url.slice(prefix.length):url.startsWith(plain)?url.slice(plain.length):'';
    if(!validFile.test(suffix)) throw new Error('Unsupported publisher URL');
    return suffix;
  }
  function recipe(item) {
    if(item.id==='44084652')return '';
    if(!validID(item.id))throw new Error('Unsupported feed item');
    const frames=[];
    let prev=0;
    for (const time of item.cuts.flat()) {
      const ms=Math.round(time*1000);
      let delta=ms-prev;
      prev=ms;
      if(delta<0||delta>86400000)throw new Error('Invalid edit');
      do {const val=delta & 127;delta>>>=7;frames.push(val|(delta?128:0));} while(delta);
    }
    const data=[item.id,item.episode||'',item.date.slice(0,10),item.title,filePart(item.url),
                Math.round(item.frames*1000/item.rate),pack(frames),item.chapters.map(c=>[c.time,c.title])];
    const str=pack(new TextEncoder().encode(JSON.stringify(data)));
    if(str.length>18000)throw new Error('Episode link too long');
    return '#e='+str;
  }
  function parse(hash) {
    if(!hash.startsWith('#e='))return null;
    if(hash.length>18003)throw new Error('Invalid link length');
    const [id,episode,date,title,file,ms,packed,chapters]=JSON.parse(new TextDecoder().decode(unpack(hash.slice(3))));
    if(!validID(id)||!/^\d{0,6}$/.test(episode)||typeof title!=='string'||title.length>500||
       !/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(+new Date(date))||
       !validFile.test(file)||!Number.isSafeInteger(ms)||ms<1000||ms>86400000||
       !Array.isArray(chapters)||chapters.length>150||!chapters.every(c=>Array.isArray(c)&&
            Number.isFinite(c[0])&&c[0]>=0&&c[0]<ms/1000&&typeof c[1]==='string'&&c[1].length<=512))
       throw new Error('Invalid episode');
    let t=0,delta=0,mult=1,start=null,removed=0;
    const cuts=[];
    for(const b of unpack(packed)){
      delta+=(b&127)*mult;
      if(b&128){mult*=128;if(mult>2**28)throw new Error('Invalid cut');continue;}
      t+=delta; mult=1;delta=0;
      if(t>ms||cuts.length>700)throw new Error('Invalid edit');
      if(start===null) start=t;
      else {
        if(t<=start)throw new Error('Invalid duration');
        cuts.push([start/1000,t/1000]);removed+=t-start;start=null;
      }
    }
    if(start!==null||mult!==1||removed>=ms)throw new Error('Broken timings');
    return {id,episode,date,title,frames:ms,rate:1000,remaining:ms-removed,cuts,peaks:[],
      chapters:chapters.map(([time,title])=>({time,title})),url:prefix+file,
      web:'https://directory.libsyn.com/episode/index/show/allinchamathjason/id/'+id};
  }
  window.ThreeInLinks={recipe,parse,direct:item=>plain+filePart(item.url)};
})();
