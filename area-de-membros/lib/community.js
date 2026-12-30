const ZONE = 'America/Sao_Paulo';
const dateLabel = new Intl.DateTimeFormat('sv-SE', {timeZone: ZONE});
const hourLabel = new Intl.DateTimeFormat('pt-BR', {timeZone: ZONE, hour: 'numeric', hourCycle: 'h23'});
const TRAIL_DAYS = 7;

const OFFERS = [
  {
    id: 'destrava-30', name: 'Destrava 30, Nível 2 na Parede',
    headline: 'Mais 30 manhãs para seguir em movimento',
    description: 'Treine pernas, abdômen e postura em pé, com a parede de casa como apoio.',
    includes: ['Calendário de 30 manhãs', 'Fichas de movimentos na parede', 'Progressão semanal e um versículo por manhã'],
    catalog: 2700, anchor: 19700, total: 1890, result: '90,4% OFF', savings: 'Economia de R$ 178,10 (90,4%).', segment: 2,
    env: 'DESTRAVA_30', pdf: 'destrava-30.pdf', guidance:{prefix:'destrava-30-audio',count:30},
    productId: 'fb9bc2c1-e71e-4312-b3f3-7fb6f1f6346d', checkout: 'https://pay.cakto.com.br/gscyfqk'
  },
  {
    id: 'manhas-com-deus-audio', name: 'Manhãs com Deus em Áudio',
    headline: 'Comece a manhã ouvindo uma palavra de fé',
    description: 'Ouça um versículo, uma oração curta e uma frase enquanto se arruma.',
    includes: ['90 manhãs de áudio', 'Uma faixa curta por dia', 'Dias organizados por tema'],
    catalog: 1990, anchor: 9700, total: 1490, result: '84,6% OFF', savings: 'Economia de R$ 82,10 (84,6%).', segment: 5,
    env: 'MANHAS_AUDIO',
    productId: '2e4dbd9c-df56-4983-a89c-0129ee90ae3e', checkout: 'https://pay.cakto.com.br/qx4uetb'
  },
  {
    id: 'escada-e-cadeira-firme', name: 'Escada e Cadeira Firme',
    headline: 'Treine os movimentos que você usa todo dia',
    description: 'Pratique levantar da cadeira, usar o degrau e carregar compras com apoio.',
    includes: ['Calendário de 14 dias', 'Fichas de movimentos em pé', 'Progressão com cuidados para joelho e coluna'],
    catalog: 2700, anchor: 14700, total: 1690, result: 'A roleta parou no setor 88,5%', savings: 'Economia de R$ 130,10 (88,5%).', segment: 3,
    env: 'ESCADA_CADEIRA', pdf: 'escada-e-cadeira-firme.pdf', guidance:{prefix:'escada-cadeira-audio',count:14},
    productId: '5775593b-d182-4921-a341-970552034b78', checkout: 'https://pay.cakto.com.br/zpr7w8e'
  }
];
const SIMPLE_WALL = {
  id:'destrava-30-fichas', name:'Destrava 30, Calendário e Fichas',
  headline:'Leve o calendário e as fichas do Destrava 30',
  description:'Uma edição enxuta para acompanhar a sequência de exercícios na parede.',
  includes:['Calendário de 30 manhãs', 'Fichas de movimentos em pé'],
  total:1490, pdf:'destrava-30-fichas.pdf', env:'DESTRAVA_FICHAS', cover:'destrava-30'
};
const CATALOG = [...OFFERS, SIMPLE_WALL];

function daySince(enteredOn, now) {
  return Math.round((Date.parse(dateLabel.format(now)) - Date.parse(enteredOn)) / 86400000);
}

function checkoutFor(offer, day, email, fullPrice = false) {
  if (process.env.COMMUNITY_CHECKOUT_ENABLED !== 'true') return null;
  if (offer.id === 'manhas-com-deus-audio' && Number(process.env.COMMUNITY_AUDIO_EPISODES || 0)<90) return null;
  const promotion = process.env['COMMUNITY_CHECKOUT_' + offer.env] || offer.checkout;
  const configured = fullPrice ? process.env['COMMUNITY_LIST_CHECKOUT_' + offer.env] : promotion;
  if (!configured || !URL.canParse(configured)) return null;
  const url = new URL(configured);
  if (url.origin !== 'https://pay.cakto.com.br' || !/^\/[a-z0-9-]+\/?$/i.test(url.pathname)) return null;
  if (fullPrice && promotion && URL.canParse(promotion) &&
      url.pathname.replace(/\/$/,'') === new URL(promotion).pathname.replace(/\/$/,'')) return null;
  url.searchParams.set('email', email);
  url.searchParams.set('utm_source', 'comunidade');
  url.searchParams.set('utm_medium', 'area_de_membros');
  url.searchParams.set('utm_campaign', fullPrice?'materiais_extras':'trilha_7_dias');
  url.searchParams.set('utm_content', fullPrice?offer.id:'dia_' + day + '_' + offer.id);
  return url.href;
}

function catalogEntry(offer, promotionalOffer, owned, email) {
  const {id,name,description,headline,includes,cover,catalog,anchor,total,result,savings} = offer;
  const mode = offer === SIMPLE_WALL ? 'upsell' : 'trail';
  const promotional = promotionalOffer?.id === id;
  const item = {id,name,description,headline,includes,cover:cover||id,mode,owned};
  if (owned) return {...item,hasPdf:!!offer.pdf,guidance:process.env.COMMUNITY_GUIDANCE_AUDIO_ENABLED==='true'?offer.guidance?.count||0:0};
  if (mode === 'upsell') return {...item,price:total,checkoutReady:!!checkoutFor(offer,null,email),comparison:{name:'Programa completo Destrava 30',price:OFFERS[0].catalog}};
  if (!promotional) return {...item,price:catalog,checkoutReady:!!checkoutFor(offer,null,email,true)};
  return {...item,price:total,original:anchor,result,savings,promotional:true,checkoutReady:promotionalOffer.checkoutReady};
}

async function handle({store, user, path, req, url, send, res, signR2Download, sameOrigin}) {
  if (store.mode !== 'supabase') return send(res, 503, {error:'Comunidade indisponível agora.'});
  const action = path.slice('/api/community/'.length);
  if (action === 'admin') {
    if (user.role !== 'admin') return send(res, 403, {error:'Acesso reservado.'});
    if (req.method !== 'GET') return send(res, 405, {error:'Método não permitido.'});
    const offset = Number(url.searchParams.get('offset') || 0);
    if (!Number.isSafeInteger(offset) || offset < 0) return send(res, 400, {error:'Página inválida.'});
    const report = await store.rest('POST', '/rest/v1/rpc/community_report', {p_offset:offset});
    return send(res, 200, report);
  }
  if (user.role === 'admin') {
    // Prévia de leitura do admin ("Ver como aluna"): abre os Materiais extras
    // sem entrar na trilha e sem acionar join, spin, checkout ou material.
    // Não chama o RPC da trilha, então nada é gravado na conta do admin.
    if (action !== 'state') return send(res, 403, {error:'Prévia do admin: esta ação é só para alunas.'});
    if (req.method !== 'GET') return send(res, 405, {error:'Método não permitido.'});
    const catalog = CATALOG.map(item => catalogEntry(item, null, false, user.email));
    return send(res, 200, {
      preview:true, readOnly:true,
      day:null, totalDays:TRAIL_DAYS, scheduledDays:OFFERS.length,
      welcomeAudio:process.env.COMMUNITY_WELCOME_AUDIO === 'true',
      evening:Number(hourLabel.format(new Date())) >= 18,
      spin:null, canSpin:false, offer:null, catalog, owned:[], episodes:0
    });
  }
  if (user.role !== 'aluna' || (user.level < 1 && !(user.caktoAccessMask & 8))) return send(res, 403, {error:'A comunidade é para alunas do Pilates Cristão.'});
  const method = {state:'GET', join:'POST', spin:'POST', checkout:'POST', 'catalog-checkout':'POST', material:'GET'}[action];
  if (!method) return send(res, 404, {error:'Página não encontrada.'});
  if (req.method !== method) return send(res, 405, {error:'Método não permitido.'});
  if (method === 'POST' && !sameOrigin) return send(res, 403, {error:'Abra a própria área para tentar novamente.'});
  const requested = url.searchParams.get('oferta');
  const state = await store.rest('POST', '/rest/v1/rpc/community_step', {
    p_user:user.id, p_action:['material','catalog-checkout'].includes(action) ? 'state' : action, p_offer:requested,
    p_checkout_enabled:OFFERS.some(offer => offer.id === requested && !!checkoutFor(offer, 1, user.email))
  });
  if (!state || typeof state !== 'object') return send(res, 502, {error:'Não foi possível abrir agora. Tente novamente.'});
  if (state.error) return send(res, 409, {error:state.error});
  if (!state.now || (action !== 'checkout' && !Array.isArray(state.owned))) {
    return send(res, 502, {error:'Não foi possível abrir agora. Tente novamente.'});
  }
  const now = new Date(state.now);
  const day = state.enteredOn ? daySince(state.enteredOn, now) : null;
  if (action === 'material') {
    const key = url.searchParams.get('key');
    let file;
    if (state.enteredOn && ['checkin-21-manhas','checklist-da-manha'].includes(key)) file = key + '.pdf';
    const owned = CATALOG.find(offer => offer.id === key && state.owned.includes(offer.id));
    if (owned?.pdf) file = owned.pdf;
    if (state.enteredOn && key === 'oracao-boas-vindas' && process.env.COMMUNITY_WELCOME_AUDIO === 'true') file = key + '.mp3';
    const episode = Number(url.searchParams.get('episode'));
    const available = Number(process.env.COMMUNITY_AUDIO_EPISODES || 0);
    if(owned?.guidance&&url.searchParams.has('episode')){
      file=process.env.COMMUNITY_GUIDANCE_AUDIO_ENABLED==='true'&&Number.isInteger(episode)&&episode>=1&&episode<=owned.guidance.count
        ? owned.guidance.prefix+'/'+String(episode).padStart(2,'0')+'.mp3' : null;
    }
    if (owned?.id === 'manhas-com-deus-audio' && Number.isInteger(episode) && episode >= 1 && episode <= Math.min(available, 90)) {
      const paidAt = new Date(state.audioPaidAt);
      if (daySince(dateLabel.format(paidAt), now) >= episode - 1) file = 'manhas-audio/' + String(episode).padStart(2,'0') + '.mp3';
    }
    if (!file) return send(res, 404, {error:'Material indisponível.'});
    const signed = signR2Download('comunidade/' + file, 'GET');
    if (!signed) return send(res, 503, {error:'Material indisponível agora.'});
    res.writeHead(307, {Location:signed, 'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer'});
    return res.end();
  }
  if (action === 'checkout') {
    const offer = OFFERS.find(x => x.id === state.checkout);
    const target = offer && checkoutFor(offer, state.checkoutDay||day, user.email);
    if (!target) return send(res, 409, {error:'Este checkout ainda não está disponível.'});
    return send(res, 200, {url:target});
  }
  const offer = OFFERS.find(x => x.id === state.spin?.offer && !state.owned.includes(x.id) && Date.parse(state.spin.expiresAt)>now.getTime());
  const promotion = offer ? {id:offer.id,checkoutReady:!!checkoutFor(offer,state.spin.day||day,user.email)} : null;
  const catalog = CATALOG.map(item=>catalogEntry(item,promotion,state.owned.includes(item.id),user.email));
  if (action === 'catalog-checkout') {
    const selected = CATALOG.find(item=>item.id===requested);
    const target = selected && !state.owned.includes(selected.id) && promotion?.id!==selected.id &&
      checkoutFor(selected,null,user.email,selected!==SIMPLE_WALL);
    if (!target) return send(res,409,{error:'Atualize a página para ver o preço disponível para você.'});
    return send(res,200,{url:target});
  }
  const audioDays = state.audioPaidAt ? daySince(dateLabel.format(new Date(state.audioPaidAt)), now) + 1 : 0;
  return send(res, 200, {
    day, totalDays:TRAIL_DAYS, scheduledDays:OFFERS.length, welcomeAudio:process.env.COMMUNITY_WELCOME_AUDIO === 'true',
    evening:Number(hourLabel.format(now)) >= 18, spin:state.spin, canSpin:state.canSpin,
    offer:offer ? {...catalog.find(item=>item.id===offer.id),total:offer.total,segment:offer.segment} : null,
    catalog,
    owned:catalog.filter(item=>item.owned),
    episodes:Math.max(0, Math.min(audioDays, Number(process.env.COMMUNITY_AUDIO_EPISODES) || 0, 90))
  });
}

module.exports = {handle, OFFERS, daySince};
