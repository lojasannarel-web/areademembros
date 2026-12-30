const crypto = require('crypto');
const {OFFERS: COMMUNITY_OFFERS} = require('./community');
const TEST_PRODUCT_ID = 'f66304cf-ed1d-46a1-9a1a-8dac1403d020';
const PRODUCTS = new Map([
  [TEST_PRODUCT_ID,1],
  ['e26d6a91-7fe8-4eb8-9008-5a3fd4a1245b',4], // checkout 9mkb4h3: oferta única R$19,90 com acesso completo
  ['1c398125-9e41-4d0a-96d9-11068a8ced7e',4],
  ['7af686e8-ceec-4d97-b894-5e15c46542d0',5],
  ['4ecc5877-5fac-4da0-8981-3765159c7b04',1],
  ['59da3182-fde3-4769-9349-35eb5a4b36e7',2],
  ['47ae2243-eb84-4039-be2f-d92eb9c6e3a6',3]
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Produtos novos (Básica escrita R$14,90 e Upgrade R$10): o UUID do produto
// na Cakto (campo product.id do webhook) ainda não está no repo nem em env.
// Ele NÃO é o código curto do checkout (38kxx3j/h4wp733) nem o UUID da
// imagem do produto na página do checkout. Quando o GPT/Anaue passar os
// UUIDs, basta definir na Vercel (Production) e redeployar:
//   CAKTO_PRODUCT_BASIC_WRITTEN=<uuid>  -> nível 6 (comunidade + escritos, sem vídeos)
//   CAKTO_PRODUCT_UPGRADE_10=<uuid>     -> nível 7 (sobe Básica antiga ou escrita p/ Completa)
// Sem essas envs, compra desses produtos é ignorada pelo webhook (sem
// provisionamento automático) e precisa de liberação manual.
function productLevel(productId){
  if(PRODUCTS.has(productId))return PRODUCTS.get(productId);
  const id=String(productId||'').trim().toLowerCase();
  if(!UUID.test(id))return undefined;
  const basicWritten=(process.env.CAKTO_PRODUCT_BASIC_WRITTEN||'').trim().toLowerCase();
  if(id===basicWritten)return 6;
  const upgrade10=(process.env.CAKTO_PRODUCT_UPGRADE_10||'').trim().toLowerCase();
  if(id===upgrade10)return 7;
  return undefined;
}
const EVENTS = new Set(['opening','quiz_start','question_shown','answer','result','commitment_1','vsl_shown','vsl_play','pitch','commitment_2','offer_shown','checkout','exit']);
const QUIZ_OPTIONS = { 1: [3,4,3,3,3,3,4,3], 2: [4,5,3,3,4,4,4,4,4,4,5], 3: [4,5,3,3,4,4,4,4,4,4,5] };
const NUMERIC_QUESTIONS = { 12: { min: 50, max: 260, integer: true }, 13: { min: 20, max: 500 }, 14: { min: 20, max: 500 } };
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
  const scriptUrl=process.env.PILATES_MAIL_SCRIPT_URL;
  const secret=process.env.PILATES_MAIL_SECRET;
  if(!scriptUrl || !secret || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(scriptUrl))throw new Error('Envio de e-mail não configurado.');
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
  const response=await fetch(scriptUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret,email:user.email,url:url.href}),signal:AbortSignal.timeout(18000)});
  const result=await response.json();
  if(!response.ok || result.ok!==true)throw new Error('Apps Script recusou o envio.');
  await store.rest('PATCH','/rest/v1/app_users?id=eq.'+encodeURIComponent(user.id),{cakto_login_sent:true,cakto_login_claimed_at:null});
  } catch(err){
    await store.rest('PATCH','/rest/v1/app_users?id=eq.'+encodeURIComponent(user.id)+'&cakto_login_claimed_at=eq.'+encodeURIComponent(claimedAt),{cakto_login_claimed_at:null});
    throw new Error('Falha ao entregar o acesso por e-mail.');
  }
}
async function handleEvent(store,req,raw,hashPassword){
  if(store.mode!=='supabase')return {status:503,body:{error:'banco indisponível'}};
  const productionSignature=verify(raw,req.headers,process.env.CAKTO_WEBHOOK_SECRET);
  const testSignature=verify(raw,req.headers,process.env.CAKTO_TEST_WEBHOOK_SECRET);
  if(!productionSignature && !testSignature)return {status:401,body:{error:'assinatura inválida'}};
  let event;try{event=JSON.parse(raw.toString('utf8'))}catch{return {status:400,body:{error:'JSON inválido'}}}
  const status={purchase_approved:'paid',refund:'refunded',chargeback:'chargedback'}[event.event];
  if(!status)return {status:200,body:{ok:true,ignored:true}};
  const data=Array.isArray(event.data)?event.data:[event.data];let processed=0;
  for(const d of data){
    const productId=d?.product?.id;
    if(productId===TEST_PRODUCT_ID ? !testSignature : !productionSignature)continue;
    const level=productLevel(productId);
    const communityOffer=COMMUNITY_OFFERS.find(offer => productId && productId===(process.env['COMMUNITY_PRODUCT_'+offer.env]||offer.productId));
    const miniProduct=productId && productId===process.env.COMMUNITY_PRODUCT_DESTRAVA_FICHAS;
    if(!level&&!communityOffer&&!miniProduct)continue;
    const email=String(d.customer?.email||'').trim().toLowerCase();
    if(!UUID.test(d.id||'')||!/^\S+@\S+\.\S+$/.test(email)||!d.refId || !d.status || (status==='paid' && d.status!=='paid')) return {status:400,body:{error:'pedido inválido'}};
    const timestamp=status==='paid'?d.paidAt:status==='refunded'?d.refundedAt:d.chargedbackAt;
    if(!timestamp || !Number.isFinite(Date.parse(timestamp)))return {status:400,body:{error:'data do evento inválida'}};
    if(!level){
      const orderAt=Number.isFinite(Date.parse(d.createdAt))?d.createdAt:null;
      const linked=await store.rest('POST','/rest/v1/rpc/community_apply_order',{
        p_id:d.id,p_email:email,p_offer:communityOffer?.id||'destrava-30-fichas',
        p_origin:d.parent_order||miniProduct?'upsell':'community',
        p_status:status,p_event_at:timestamp,p_order_at:orderAt,
        p_amount:Number.isFinite(d.amount)?d.amount:null
      });
      if(!linked)return {status:409,body:{error:'conta de aluna ainda não localizada'}};
      processed++;
      continue;
    }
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
  const {session,sequence,event,question,answer,stage,offer,version=1}=payload;
  if(![1,2,3].includes(version)||!UUID.test(session||'')||!Number.isInteger(sequence)||sequence<1||sequence>999||!EVENTS.has(event))return false;
  const maxQuestion=version>=2?14:8;
  const isQuestion=event==='question_shown'||event==='answer';
  if(isQuestion&&(!Number.isInteger(question)||question<1||question>maxQuestion))return false;
  if(event==='answer'){
    if(version>=2&&question>=12){
      const rule=NUMERIC_QUESTIONS[question];
      if(!Number.isFinite(answer)||answer<rule.min||answer>rule.max||(rule.integer&&!Number.isInteger(answer)))return false;
    }else if(!Number.isInteger(answer)||answer<0||answer>=QUIZ_OPTIONS[version][question-1])return false;
  }
  if(offer!=null&&(event!=='checkout'||!['basic','complete'].includes(offer)))return false;
  if(event==='exit'&&(!EVENTS.has(stage)||(question!=null&&(!Number.isInteger(question)||question<1||question>maxQuestion))))return false;
  await store.rest('POST','/rest/v1/quiz_events',{
    session,sequence,event,quiz_version:version,
    question:isQuestion||event==='exit'?(question??null):null,
    answer:event==='answer'?answer:null,stage:event==='exit'?stage:null,offer:event==='checkout'?(offer??null):null
  },{Prefer:'resolution=ignore-duplicates'});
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
module.exports={handleEvent,recordQuiz,redeemLogin,productLevel};
