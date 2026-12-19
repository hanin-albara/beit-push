import webpush from 'web-push';
import {getStore} from '@netlify/blobs';
import * as A from 'adhan';

const PROJECT='beit-albara';
const UIDS={'UKjfRoQgPceInPKB4OmZYjSSvBw1':'her','reueWs6MtKX9Q30Vta8OHnbiA3v1':'him'};
const ORIGIN='https://hanin-albara.github.io';
const L=A.Coordinates?A:A.default;
webpush.setVapidDetails('mailto:admin@beit-albara.app',process.env.VAPID_PUBLIC,process.env.VAPID_PRIVATE);

const rd=async(k,d)=>{try{const v=await getStore('beit').get(k,{type:'json'});return v??d}catch(e){return d}};
const wr=(k,v)=>getStore('beit').setJSON(k,v);
const b64u=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};

async function who(tok){
  const [h,p,sg]=tok.split('.');
  const hd=JSON.parse(new TextDecoder().decode(b64u(h))),pl=JSON.parse(new TextDecoder().decode(b64u(p)));
  if(hd.alg!='RS256'||pl.aud!=PROJECT||pl.iss!='https://securetoken.google.com/'+PROJECT||pl.exp*1000<Date.now())throw 'bad';
  const role=UIDS[pl.sub];if(!role)throw 'uid';
  const jw=await (await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json();
  const k=jw.keys.find(x=>x.kid==hd.kid);if(!k)throw 'nokey';
  const key=await crypto.subtle.importKey('jwk',k,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64u(sg),new TextEncoder().encode(h+'.'+p)))throw 'sig';
  return role;
}

async function send(role,p){
  const all=await rd('subs',{her:[],him:[]}),subs=all[role]||[],keep=[];
  for(const sub of subs){
    try{await webpush.sendNotification(sub,JSON.stringify(p),{TTL:86400,urgency:'high'});keep.push(sub)}
    catch(e){if(e.statusCode!=404&&e.statusCode!=410)keep.push(sub)}
  }
  if(keep.length!=subs.length){const a=await rd('subs',{her:[],him:[]});a[role]=keep;await wr('subs',a)}
}

export async function tick(){
  const now=Date.now(),st=await rd('tick',{});
  let last=st.last||now-5*60000;if(now-last>30*60000)last=now-30*60000;
  await wr('tick',{last:now});
  const inWin=t=>t>last&&t<=now;
  const nicks=await rd('nicks',{});
  const jobs=[];
  const ld=new Date(now+2*3600e3);
  const prm=L.CalculationMethod.Other();
  prm.fajrAngle=18.5;prm.ishaAngle=18;
  prm.adjustments.dhuhr=3;prm.adjustments.maghrib=4;prm.adjustments.isha=1;
  const pt=new L.PrayerTimes(new L.Coordinates(32.8872,13.1913),ld,prm);
  [['الفجر',pt.fajr],['الظهر',pt.dhuhr],['العصر',pt.asr],['المغرب',pt.maghrib],['العشاء',pt.isha]].forEach(([n,t])=>{
    if(inWin(t.getTime()))for(const r of ['her','him'])jobs.push(send(r,{title:'حان وقت صلاة '+n,body:'🕌 الله يتقبل',tag:'pray'}));
  });
  const y=ld.getUTCFullYear(),m=ld.getUTCMonth(),d=ld.getUTCDate();
  const at=(h,mi)=>Date.UTC(y,m,d,h-2,mi);
  if(inWin(at(7,30)))for(const r of ['her','him'])jobs.push(send(r,{title:'أذكار الصباح',body:'🌅 لا تنسى أذكار الصباح',tag:'azkar'}));
  if(inWin(at(17,0)))for(const r of ['her','him'])jobs.push(send(r,{title:'أذكار المساء',body:'🌇 لا تنسى أذكار المساء',tag:'azkar'}));
  if(inWin(at(11,30))||inWin(at(21,0))){
    for(const r of ['her','him']){
      const v=['اشتقتلك 💛','وحشتني 🥺','فكرت فيك الحين 🌹',(r=='her'?'البسي':'البس')+' ثقيل، الجو بارد 🧥','الله يحفظك 🤲'];
      jobs.push(send(r,{title:nicks[r]||'بيت البراء',body:v[Math.floor(Math.random()*v.length)],tag:'miss'}));
    }
  }
  const ls=await rd('letters',[]);
  ls.filter(x=>inWin(x.at)).forEach(x=>jobs.push(send(x.to,{title:'وصلتك رسالة من المستقبل 💌',body:'افتح التطبيق وشوفها',tag:'letter'})));
  if(ls.some(x=>x.at<=now))await wr('letters',ls.filter(x=>x.at>now));
  await Promise.all(jobs);
  return {ok:true,sent:jobs.length};
}

const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Vary':'Origin'};
const json=(o,st=200)=>new Response(JSON.stringify(o),{status:st,headers:{...cors,'Content-Type':'application/json'}});

export default async (req) => {
  if(req.method=='OPTIONS')return new Response(null,{status:204,headers:cors});
  try{
    if(req.method=='POST'){
      const role=await who((req.headers.get('authorization')||'').replace('Bearer ',''));
      const other=role=='her'?'him':'her';
      const b=await req.json();
      if(b.action=='register'){
        const a=await rd('subs',{her:[],him:[]});a[role]=[b.sub];await wr('subs',a);
        const n=await rd('nicks',{});n[role]=String(b.nick||'').slice(0,30);await wr('nicks',n);
        return json({ok:true});
      }
      if(b.action=='test'){
        const a=await rd('subs',{her:[],him:[]});
        await send(role,{title:'تجربة 🔔',body:'الإشعارات شغالة عندك',tag:'test'});
        return json({ok:true,devices:(a[role]||[]).length});
      }
      if(b.action=='letter'){
        const ls=await rd('letters',[]);ls.push({to:other,at:Number(b.at)});await wr('letters',ls.slice(-50));
        return json({ok:true});
      }
      await send(other,{title:String(b.title||'بيت البراء').slice(0,80),body:String(b.body||'').slice(0,200),tag:'msg'});
      return json({ok:true});
    }
    if(new URL(req.url).searchParams.get('debug')){
      const a=await rd('subs',{her:[],him:[]}),t=await rd('tick',{});
      return json({devices:{her:(a.her||[]).length,him:(a.him||[]).length},lastTick:t.last?new Date(t.last).toISOString():null,minutesAgo:t.last?Math.round((Date.now()-t.last)/60000):null});
    }
    return json(await tick());
  }catch(e){console.error(e);return json({error:'error'},500)}
};

export const config = { path: '/api' };
