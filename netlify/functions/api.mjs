import webpush from 'web-push';
import {initializeApp,cert,getApps} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import * as A from 'adhan';

const UIDS={'UKjfRoQgPceInPKB4OmZYjSSvBw1':'her','reueWs6MtKX9Q30Vta8OHnbiA3v1':'him'};
const ORIGIN='https://hanin-albara.github.io';
const L=A.Coordinates?A:A.default;
const app=getApps()[0]||initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SA))});
const db=getFirestore(app);
webpush.setVapidDetails('mailto:admin@beit-albara.app',process.env.VAPID_PUBLIC,process.env.VAPID_PRIVATE);

async function send(role,p){
  const ref=db.doc('push/'+role),s=await ref.get(),subs=(s.data()||{}).subs||[],keep=[];
  for(const sub of subs){
    try{await webpush.sendNotification(sub,JSON.stringify(p),{TTL:86400,urgency:'high'});keep.push(sub)}
    catch(e){if(e.statusCode!=404&&e.statusCode!=410)keep.push(sub)}
  }
  if(keep.length!=subs.length)await ref.set({subs:keep},{merge:true});
}

export async function tick(){
  const now=Date.now(),ref=db.doc('meta/tick'),st=(await ref.get()).data()||{};
  let last=st.last||now-5*60000;if(now-last>30*60000)last=now-30*60000;
  await ref.set({last:now});
  const inWin=t=>t>last&&t<=now;
  const prof={};
  for(const r of ['her','him'])prof[r]=(await db.doc('profile/'+r).get()).data()||{};
  const jobs=[];
  const ld=new Date(now+2*3600e3);
  const pt=new L.PrayerTimes(new L.Coordinates(32.8872,13.1913),ld,L.CalculationMethod.MuslimWorldLeague());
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
      jobs.push(send(r,{title:prof[r].nick||'بيت البراء',body:v[Math.floor(Math.random()*v.length)],tag:'miss'}));
    }
  }
  const ls=await db.collection('letters').where('at','>',last).where('at','<=',now).get();
  ls.forEach(x=>{const f=x.data().from;jobs.push(send(f=='her'?'him':'her',{title:'وصلتك رسالة من المستقبل 💌',body:'افتح التطبيق وشوفها',tag:'letter'}))});
  await Promise.all(jobs);
  return {ok:true,sent:jobs.length};
}

const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Vary':'Origin'};
const json=(o,st=200)=>new Response(JSON.stringify(o),{status:st,headers:{...cors,'Content-Type':'application/json'}});

export default async (req) => {
  if(req.method=='OPTIONS')return new Response(null,{status:204,headers:cors});
  try{
    if(req.method=='POST'){
      const tok=(req.headers.get('authorization')||'').replace('Bearer ','');
      const dec=await getAuth(app).verifyIdToken(tok),me=UIDS[dec.uid];
      if(!me)return json({error:'denied'},403);
      const b=await req.json();
      await send(me=='her'?'him':'her',{title:String(b.title||'بيت البراء').slice(0,80),body:String(b.body||'').slice(0,200),tag:'msg'});
      return json({ok:true});
    }
    return json(await tick());
  }catch(e){console.error(e);return json({error:'error'},500)}
};

export const config = { path: '/api' };
