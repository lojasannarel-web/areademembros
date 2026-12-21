const crypto = require('crypto');
const nodemailer = require('nodemailer');
const PRODUCTS = new Map([
  ['4ecc5877-5fac-4da0-8981-3765159c7b04',1],
  ['59da3182-fde3-4769-9349-35eb5a4b36e7',2],
  ['47ae2243-eb84-4039-be2f-d92eb9c6e3a6',3]
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENTS = new Set(['opening','quiz_start','question_shown','answer','result','commitment_1','vsl_shown','vsl_play','pitch','commitment_2','offer_shown','checkout','exit']);
const OPTIONS = [3,4,3,3,3,3,4,3];
function verify(raw, headers, secret){
  const ts = headers['x-cakto-timestamp'];
  const sig = headers['x-cakto-signature'];
  if(!secret || !/^\d+$/.test(ts||'') || Math.abs(Date.now()/1000-Number(ts))>300 || typeof sig!=='string')return false;
  const expected = 'v1='+crypto.createHmac('sha256',secret).update(ts+'.').update(raw).digest('hex');
  return sig.split(',').map(s=>s.trim()).some(s=>s.length===expected.length && crypto.timingSafeEqual(Buffer.from(s),Buffer.from(expected)));
}
function hash(token){return crypto.createHash('sha256').update(token).digest('hex')}
async function sendLogin(store,user){
  if(user.login_sent || !user.active)return;
  const from=process.env.PILATES_EMAIL_FROM || 'syber736@gmail.com';
  const password=(process.env.PILATES_GMAIL_APP_PASSWORD || '').replace(/\s+/g,'');
  if(!password)throw new Error('E-mail transacional não configurado.');
  const claimedAt=new Date().toISOString();
  const cutoff=new Date(Date.now()-5*60*1000).toISOString();
  const claimPath='/rest/v1/app_users?id=eq.'+encodeURIComponent(user.id)+'&cakto_login_sent=eq.false&or=(cakto_login_claimed_at.is.null,cakto_login_claimed_at.lt.'+encodeURIComponent(cutoff)+')';
  const claimed=await store.rest('PATCH',claimPath,{cakto_login_claimed_at:claimedAt},{Prefer:'return=representation'});
  if(!claimed.length)return;
  try {
  const token=crypto.randomBytes(32).toString('hex');
  const expires=new Date(Date.now()+7*86400000).toISOString();
  await store.rest('POST','/rest/v1/cakto_login_tokens',{token_hash:hash(token),user_id:user.id,expires_at:expires});
  const url=new URL('/api/cakto-login',process.env.PUBLIC_URL || 'https://area-de-membros-pilates-cristao.vercel.app');
  url.searchParams.set('token',token);
  const transport=nodemailer.createTransport({service:'gmail',auth:{user:from,pass:password},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:12000});
  await transport.sendMail({from:'Desafio Pilates Cristão <'+from+'>',to:user.email,subject:'Seu acesso ao Desafio Pilates Cristão',text:'Seu acesso está liberado. Para entrar nas suas aulas, abra este link: '+url.href});
  await store.rest('PATCH','/rest/v1/app_users?id=eq.'+encodeURIComponent(user.id),{cakto_login_sent:true,cakto_login_claimed_at:null});
  } catch(err){
    await store.rest('PATCH','/rest/v1/app_users?id=eq.'+encodeURIComponent(user.id)+'&cakto_login_claimed_at=eq.'+encodeURIComponent(claimedAt),{cakto_login_claimed_at:null});
    throw new Error('Falha ao entregar o acesso por e-mail.');
  }
}
async function handleEvent(store,req,raw,hashPassword){
  if(store.mode!=='supabase')return {status:503,body:{error:'banco indisponível'}};
  if(!verify(raw,req.headers,process.env.CAKTO_WEBHOOK_SECRET))return {status:401,body:{error:'assinatura inválida'}};
  let event;try{event=JSON.parse(raw.toString('utf8'))}catch{return {status:400,body:{error:'JSON inválido'}}}
  const status={purchase_approved:'paid',refund:'refunded',chargeback:'chargedback'}[event.event];
  if(!status)return {status:200,body:{ok:true,ignored:true}};
  const data=Array.isArray(event.data)?event.data:[event.data];let processed=0;
  for(const d of data){
    const level=PRODUCTS.get(d?.product?.id);
    if(!level)continue;
    const email=String(d.customer?.email||'').trim().toLowerCase();
    if(!UUID.test(d.id||'')||!/^\S+@\S+\.\S+$/.test(email)||!d.refId || !d.status || (status==='paid' && d.status!=='paid')) return {status:400,body:{error:'pedido inválido'}};
    const timestamp=status==='paid'?d.paidAt:status==='refunded'?d.refundedAt:d.chargedbackAt;
    if(!timestamp || !Number.isFinite(Date.parse(timestamp)))return {status:400,body:{error:'data do evento inválida'}};
    const result=await store.rest('POST','/rest/v1/rpc/apply_cakto_order',{
      p_id:d.id,p_email:email,p_name:String(d.customer?.name||'Aluna').slice(0,255),
      p_password_hash:hashPassword(crypto.randomBytes(32).toString('hex')),p_level:level,p_status:status,
      p_parent_ref:d.parent_order||'',p_ref_id:d.refId,p_callback:UUID.test(d.callback||'')?d.callback:null,
      p_amount:Number.isFinite(d.amount)?d.amount:null,p_fees:Number.isFinite(d.fees)?d.fees:null,
      p_net:Array.isArray(d.commissions)?d.commissions.filter(c=>c.type==='producer').reduce((sum,c)=>sum+Number(c.totalAmount||0),0):null,
      p_occurred_at:timestamp
    });
    if(!result.ignored && status==='paid')await sendLogin(store,result);
    processed++;
  }
  return {status:200,body:{ok:true,processed}};
}
async function recordQuiz(store,payload){
  if(store.mode!=='supabase')return false;
  const {session,sequence,event,question,answer,stage}=payload;
  if(!UUID.test(session||'')||!Number.isInteger(sequence)||sequence<1||sequence>999||!EVENTS.has(event))return false;
  if(['question_shown','answer'].includes(event)&&(!Number.isInteger(question)||question<1||question>8))return false;
  if(event==='answer'&&(!Number.isInteger(answer)||answer<0||answer>=OPTIONS[question-1]))return false;
  if(event==='exit'&&!EVENTS.has(stage))return false;
  await store.rest('POST','/rest/v1/quiz_events',{session,sequence,event,question:['question_shown','answer'].includes(event)?question:null,answer:event==='answer'?answer:null,stage:event==='exit'?stage:null},{Prefer:'resolution=ignore-duplicates'});
  return true;
}
async function redeemLogin(store,token){
  if(store.mode!=='supabase'||!/^[a-f0-9]{64}$/.test(token||''))return null;
  const now=new Date().toISOString();
  const rows=await store.rest('PATCH','/rest/v1/cakto_login_tokens?token_hash=eq.'+hash(token)+'&used_at=is.null&expires_at=gt.'+encodeURIComponent(now),{used_at:now},{Prefer:'return=representation'});
  if(!rows.length)return null;
  const user=await store.getUserById(rows[0].user_id);
  if(!user||user.blocked)return null;
  return user;
}
module.exports={handleEvent,recordQuiz,redeemLogin};
