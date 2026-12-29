const content = document.querySelector('#content');
const statusLine = document.querySelector('#status');
const params = new URLSearchParams(location.search);
const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const labels = ['10% OFF','20% OFF','30% OFF','40% OFF','50% OFF','BÔNUS SURPRESA'];
const segments = {'destrava-30':2,'manhas-com-deus-audio':5,'escada-e-cadeira-firme':3};

function node(tag,text,parent,className) {
  const el=document.createElement(tag);
  if(text) el.textContent=text;
  if(className) el.className=className;
  parent?.append(el);
  return el;
}
function link(parent,text,href,className='pc-action-secondary') {
  const a=node('a',text,parent,className);
  a.href=href;
  return a;
}
function box(title,parent=content,className='') {
  const el=node('section',null,parent,className);
  if(title) node('h2',title,el);
  return el;
}
function button(parent,text,action) {
  const el=node('button',text,parent,'pc-action');
  el.type='button';
  el.onclick=async()=>{
    el.disabled=true;
    statusLine.textContent='';
    try{await action();}
    catch(error){statusLine.textContent=error.message;}
    finally{el.disabled=false;}
  };
  return el;
}
async function request(action,method='GET',query='') {
  const response=await fetch('/api/community/'+action+query,{method,cache:'no-store'});
  if(response.status===401) throw new Error('Entre na área de membros para abrir a comunidade.');
  const data=await response.json();
  if(!response.ok) throw new Error(data.error||'Tente novamente em instantes.');
  return data;
}
function cta(path,text,parent) {link(parent,text,'/api/community/material?key='+encodeURIComponent(path));}
function offerPhoto(item) {
  return item.id==='destrava-30-fichas'?'/pc-destrava-30-fichas.jpg':'/comunidade-'+item.cover+'.jpg';
}
function hero() {
  const band=box(null,content,'pc-hero');
  const photo=node('img',null,band,'pc-hero-photo');
  photo.src='/pc-hero.jpg';
  photo.alt='';
  photo.fetchPriority='high';
  const copy=node('div',null,band,'pc-hero-copy');
  node('h1','Uma manhã de cada vez',copy);
  node('p','Seu kit de boas-vindas, a trilha de 7 dias e materiais para continuar praticando em casa.',copy);
  return node('div',null,copy,'pc-hero-actions');
}
function kitCard(grid,key,title,cover,available=true) {
  const card=node(available?'a':'article',null,grid,'pc-kit-card pc-card-link');
  if(available) card.href='/api/community/material?key='+encodeURIComponent(key);
  const audio=key==='oracao-boas-vindas';
  const frame=node('div',null,card,'pc-kit-cover'+(audio?' pc-audio':''));
  const image=node('img',null,frame,audio?'pc-audio-cover':'');
  image.src=cover;
  image.alt='';
  const copy=node('div',null,card,'pc-kit-copy');
  node('strong',title,copy);
  node('small',available?(audio?'Ouvir áudio':'Abrir PDF'):'Áudio em preparação',copy);
}
function startPixel() {
  if(window.fbq) return;
  const fbq=window.fbq=function() {
    if(fbq.callMethod) fbq.callMethod.apply(fbq,arguments);
    else fbq.queue.push(arguments);
  };
  window._fbq=fbq;
  fbq.push=fbq;
  fbq.loaded=true;
  fbq.version='2.0';
  fbq.queue=[];
  const script=document.createElement('script');
  script.async=true;
  script.src='https://connect.facebook.net/en_US/fbevents.js';
  document.head.append(script);
  fbq('init','2327705491416939');
}
function pixel(event,fields) {
  const tracking=window.fbq;
  if(typeof tracking==='function') tracking('trackSingleCustom','2327705491416939',event,fields);
}
function wheel(parent,current) {
  const wrap=node('div',null,parent,'wheel-wrap');
  wrap.setAttribute('aria-hidden','true');
  node('div',null,wrap,'arrow');
  const disk=node('div',null,wrap,'wheel');
  labels.forEach((label,i)=>{
    const part=node('span',label,disk);
    const angle=Math.PI*i/3;
    part.style.transform='translate(calc(-50% + '+(Math.sin(angle)*88)+'px),calc(-50% - '+(Math.cos(angle)*88)+'px))';
  });
  if(current!=null) disk.style.transform='rotate('+(360-current*60)+'deg)';
  return disk;
}
function renderOffer(state) {
  const offer=state.catalog.find(item=>item.id===params.get('oferta'));
  if(!offer){
    const el=box('Oferta indisponível');
    node('p','Veja na comunidade se a roleta de hoje está liberada.',el);
    link(el,'Abrir comunidade','/comunidade.html');
    return;
  }
  document.title=offer.name+' · Pilates Cristão';
  link(content,'‹ Voltar aos materiais extras','/comunidade.html?modulo=extras','pc-back');
  const card=box(null,content,'pc-offer');
  const photo=node('img',null,card,'cover');
  photo.src=offerPhoto(offer);
  if(offer.id==='destrava-30-fichas') photo.classList.add('pc-extra-document');
  photo.alt='';
  const el=node('div',null,card,'pc-offer-copy');
  node('h1',offer.headline,el);
  node('p',offer.description,el);
  node('h3','O que você recebe',el);
  const list=node('ul',null,el);
  offer.includes.forEach(item=>node('li',item,list));
  if(offer.owned){
    node('p','Liberado para você',el,'brand');
    ownedMaterial(el,offer,state.episodes);
    return;
  }
  if(offer.promotional){
    node('p',offer.result,el,'brand');
    node('del',money.format(offer.original/100),el);
  }
  if(offer.comparison){
    node('p','Valor da edição enxuta',el,'brand');
    node('p','O '+offer.comparison.name+' custa '+money.format(offer.comparison.price/100)+'.',el,'meta');
  }
  node('strong',money.format(offer.price/100),el,'total');
  if(offer.savings) node('p',offer.savings,el,'meta');
  if(offer.promotional) node('p','Seu desconto termina à meia-noite, no horário de Brasília.',el,'meta');
  else if(offer.mode==='trail') node('p','O desconto aparece aqui quando esta oferta é liberada na sua trilha.',el,'meta');
  else node('p','Disponível no pós-compra da oferta Completa.',el,'meta');
  node('p','Prazo de 7 dias para solicitar reembolso após a compra.',el,'meta');
  if(offer.promotional){
    const fields={offer:offer.id,day:state.day,value:offer.price/100,currency:'BRL',utm_source:'comunidade',utm_content:'dia_'+state.day+'_'+offer.id};
    startPixel();
    pixel('CommunityOfferView',fields);
    if(state.preview||!offer.checkoutReady){
      const disabled=button(el,'Comprar por '+money.format(offer.price/100),async()=>{});
      disabled.disabled=true; disabled.setAttribute('aria-disabled','true');
      node('p',state.preview?'Prévia do admin: a compra não é acionada aqui.':'O checkout desta oferta ainda está indisponível.',el,'meta');
    } else {
      button(el,'Comprar por '+money.format(offer.price/100),async()=>{
        const result=await request('checkout','POST','?oferta='+encodeURIComponent(offer.id));
        pixel('CommunityCheckoutClick',fields);
        location.assign(result.url);
      });
    }
  } else if(!state.preview&&offer.checkoutReady){
    button(el,'Comprar por '+money.format(offer.price/100),async()=>{
      const result=await request('catalog-checkout','POST','?oferta='+encodeURIComponent(offer.id));
      location.assign(result.url);
    });
  } else {
    const disabled=button(el,'Comprar por '+money.format(offer.price/100),async()=>{});
    disabled.disabled=true; disabled.setAttribute('aria-disabled','true');
    node('p',state.preview?'Prévia do admin: o botão aparece como a aluna vê, mas a compra não é acionada aqui.':offer.id==='manhas-com-deus-audio'?'Este material ainda está em preparação e a compra abre quando os áudios estiverem prontos.':offer.mode==='upsell'?'O checkout desta edição ainda não foi ligado. Assim que ele estiver pronto, este botão abre o pagamento.':'O preço com desconto abre quando esta oferta sair na sua trilha.',el,'meta');
  }
}
function render(state) {
  content.replaceChildren();
  if(params.has('oferta')) return renderOffer(state);
  if(params.get('modulo')==='extras') return renderExtras(state);
  const actions=hero();
  if(state.preview) link(actions,'Ver minha trilha','#minha-trilha','pc-action');
  else if(state.day===null) button(actions,'Entrar na comunidade',async()=>render(await request('join','POST')));
  else link(actions,'Ver minha trilha','#minha-trilha','pc-action');
  link(actions,'Ver materiais extras','/comunidade.html?modulo=extras');
  if(state.day===null&&!state.preview) return;
  const welcome=box('Kit Boas-Vindas');
  if(state.day===0) node('p','Seu kit já está liberado. A primeira roleta abre amanhã.',welcome,'meta');
  const kit=node('div',null,welcome,'pc-library');
  kitCard(kit,'checkin-21-manhas','Calendário das 21 manhãs','/pc-checkin-21-manhas.jpg');
  kitCard(kit,'checklist-da-manha','Checklist da manhã','/pc-checklist-da-manha.jpg');
  kitCard(kit,'oracao-boas-vindas','Oração de boas-vindas','/comunidade-manhas-com-deus-audio.jpg',state.welcomeAudio);
  const path=node('div',null,content,'pc-trail');
  path.id='minha-trilha';
  const calendar=box('Sua trilha de 7 dias',path);
  const days=node('ol',null,calendar,'calendar');
  const detail=node('div',null,calendar,'pc-trail-detail');
  detail.setAttribute('aria-live','polite');
  const trailOffers=state.catalog.filter(item=>item.mode==='trail');
  const dayButtons=[];
  function selectDay(i){
    dayButtons.forEach((btn,index)=>btn.setAttribute('aria-pressed',String(index+1===i)));
    detail.replaceChildren();
    const item=trailOffers[i-1];
    if(state.preview){
      node('strong','Dia '+i+' · prévia do admin',detail);
      node('p',item?item.name+'. Na conta da aluna, este dia abre a roleta e o prêmio fica visível aqui até expirar.':'Este dia ainda está em preparação.',detail);
      if(item) link(detail,'Ver oferta do dia '+i,'/comunidade.html?oferta='+encodeURIComponent(item.id),'pc-action-secondary');
      return;
    }
    if(i===state.day&&state.offer){
      node('strong','Seu prêmio de hoje: '+state.offer.result,detail);
      node('p',state.offer.name+' por '+money.format(state.offer.total/100)+'. Fica guardado aqui até expirar.',detail);
      link(detail,'Ver prêmio e comprar por '+money.format(state.offer.total/100),'/comunidade.html?oferta='+encodeURIComponent(state.offer.id),'pc-action');
      return;
    }
    if(i===state.day&&state.canSpin){
      node('strong','Hoje é o dia '+i,detail);
      node('p','Gire a roleta ao lado para revelar o desconto. Depois do giro, o prêmio fica visível aqui.',detail);
      return;
    }
    if(state.day===0&&i===1){
      node('strong','Dia 1 abre amanhã',detail);
      node('p','Seu kit já está liberado. Amanhã você gira a primeira roleta aqui.',detail);
    }else if(i<state.day){
      node('strong','Dia '+i+' já passou',detail);
      node('p',item?'O desconto daquele dia expirou. Você ainda pode conhecer '+item.name+'.':'Este dia já passou.',detail);
    }else if(i>state.day){
      node('strong','Dia '+i+' ainda vai abrir',detail);
      node('p',item?'Quando chegar, você gira a roleta de '+item.name+' e o prêmio fica guardado neste dia até expirar.':'Este dia ainda está em preparação.',detail);
    }else{
      node('strong','Dia '+i,detail);
      node('p',state.day>state.scheduledDays?'A oferta deste dia está em preparação.':'Hoje não há prêmio para resgatar.',detail);
    }
    if(item&&!item.owned) link(detail,'Conhecer a oferta do dia '+i,'/comunidade.html?oferta='+encodeURIComponent(item.id),'pc-action-secondary');
  }
  for(let i=1;i<=state.totalDays;i++){
    const selected=i===state.day;
    const day=node('li',null,days,selected?'today':'');
    const btn=node('button','Dia '+i,day,'pc-trail-day');
    btn.type='button'; btn.setAttribute('aria-pressed','false');
    if(selected) btn.setAttribute('aria-current','date');
    const dateStatus=selected?(state.offer?'Prêmio liberado':'Hoje'):state.preview?'Ver prévia':i<state.day?'Passou':'Em breve';
    node('small',i>state.scheduledDays?(selected?'Hoje · Em preparação':'Em preparação'):dateStatus,btn);
    btn.addEventListener('click',()=>selectDay(i));
    dayButtons.push(btn);
  }
  selectDay(state.preview?1:state.day===0?1:Math.min(Math.max(state.day||1,1),state.totalDays));
  if(state.day>0&&state.day<=state.totalDays){
    const el=box('Roleta de hoje',path,'pc-wheel');
    if(state.canSpin) {
      const disk=wheel(el);
      node('p',state.evening?'A roleta ainda está aberta. Gire antes da meia-noite.':'Um giro por dia. Gire para ver o seu desconto.',el);
      button(el,'Girar a roleta',async()=>{
        const spun=await request('spin','POST');
        disk.style.transform='rotate('+(1800-segments[spun.spin.offer]*60)+'deg)';
        const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
        await new Promise(resolve=>setTimeout(resolve,reduced?0:2000));
        render(spun);
        const result=document.querySelector('#wheel-result');
        if(result) result.focus();
      });
    } else if(state.offer) {
      wheel(el,state.offer.segment);
      const result=node('h3',state.offer.result,el,'brand');
      result.id='wheel-result';
      result.tabIndex=-1;
      node('p',state.evening?'O desconto de hoje termina à meia-noite.':'Seu desconto de hoje está liberado.',el);
      link(el,'Ver oferta de '+money.format(state.offer.total/100),'/comunidade.html?oferta='+state.offer.id,'pc-action');
    } else {
      node('p',state.day>state.scheduledDays?'A oferta deste dia está em preparação.':state.spin?'O giro de hoje já foi usado.':'Não há uma oferta para girar hoje.',el);
    }
  }
}
function renderExtras(state) {
  const heading=node('header',null,content);
  node('h1','Materiais extras',heading,'pc-heading');
  node('p','Abra o que você já comprou ou conheça os programas que pode adicionar à sua rotina.',heading,'pc-intro');
  const cards=node('div',null,content,'pc-extra-grid');
  for(const item of state.catalog){
    const href='/comunidade.html?oferta='+encodeURIComponent(item.id);
    const coverUrl=offerPhoto(item);
    const card=node(item.owned?'a':'button',null,cards,'pc-extra pc-card-link'+(item.owned?'':' pc-locked'));
    if(item.owned) card.href=href;
    else {
      card.type='button';
      card.setAttribute('aria-haspopup','dialog');
      card.addEventListener('click',()=>{
        const price=item.promotional?`De ${money.format(item.original/100)} por ${money.format(item.price/100)} hoje`:money.format(item.price/100);
        PilatesUI.offer({title:item.headline,description:item.description,image:coverUrl,documentCover:item.id==='destrava-30-fichas',highlights:item.includes,price,href,label:item.promotional?'Ver prêmio e comprar':'Ver oferta e comprar'});
      });
    }
    const photo=node('img',null,card,'pc-card-photo pc-extra-photo'+(item.id==='destrava-30-fichas'?' pc-extra-document':''));
    photo.src=coverUrl;
    photo.alt='';
    photo.loading='lazy';
    if(!item.owned){
      const badge=node('span',null,card,'pc-lock');
      badge.innerHTML=PilatesUI.lock;
    }
    const copy=node('span',null,card,'pc-extra-copy');
    node('span',item.owned?'Liberado':'Bloqueado',copy,'pc-extra-state');
    node('strong',item.name,copy,'pc-extra-title');
    node('span',item.description,copy,'pc-extra-description');
    if(!item.owned){
      const price=node('span',null,copy,'pc-extra-prices');
      if(item.promotional){
        node('del',money.format(item.original/100),price);
      }
      node('strong',money.format(item.price/100),price);
      if(item.promotional) node('span','Seu desconto de hoje',copy,'pc-extra-description');
      if(item.comparison) node('span',item.comparison.name+' · '+money.format(item.comparison.price/100),copy,'pc-extra-description');
    }
    node('span',item.owned?'Abrir material ›':item.promotional?'Ver oferta de hoje ›':'Conhecer a oferta ›',copy,item.owned?'pc-action pc-card-cta':'pc-action-secondary pc-card-cta');
  }
}
function ownedMaterial(parent,item,episodes) {
  if(item.id!=='manhas-com-deus-audio') return cta(item.id,'Abrir material',parent);
  if(!episodes) return node('p','Os áudios estão em preparação.',parent);
  for(let i=1;i<=episodes;i++){
    const part=node('details',null,parent);
    node('summary','Manhã '+i,part);
    part.addEventListener('toggle',()=>{
      if(!part.open||part.querySelector('audio')) return;
      const audio=node('audio',null,part);
      audio.controls=true;
      audio.preload='none';
      audio.src='/api/community/material?key=manhas-com-deus-audio&episode='+i;
    });
  }
}
function table(parent,headers,rows) {
  const el=node('table',null,node('div',null,parent,'table-wrap'));
  const head=node('tr',null,node('thead',null,el));
  headers.forEach(h=>node('th',h,head));
  const body=node('tbody',null,el);
  rows.forEach(values=>{
    const row=node('tr',null,body);
    values.forEach(value=>node('td',String(value),row));
  });
}
async function renderAdmin(offset=0) {
  const data=await request('admin','GET','?offset='+offset);
  content.replaceChildren();
  const report=box('Resultados da comunidade');
  node('p',data.total+' alunas entraram.',report);
  table(report,['Dia','Giros','Cliques','Compras','Receita'],data.days.map(d=>[d.day,d.spins,d.clicks,d.purchases,money.format(d.revenue)]));
  if(data.unattributed) node('p',data.unattributed+' compras sem giro vinculado.',report);
  const students=box('Entradas');
  table(students,['Aluna','Entrada','Dia'],data.students.map(row=>[row.name,new Date(row.entered_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),row.day]));
  if(offset) button(students,'Página anterior',()=>renderAdmin(Math.max(offset-50,0)));
  if(data.total>offset+50) button(students,'Próxima página',()=>renderAdmin(offset+50));
}

(async()=>{
  const tab=params.has('oferta')||params.get('modulo')==='extras'?'extras':'community';
  document.querySelector('[data-tab="'+tab+'"]').setAttribute('aria-current','page');
  try{
    if(params.has('admin')) await renderAdmin();
    else await request('state').then(render);
  } catch(error) {
    if(!params.has('admin')) {
      const actions=hero();
      link(actions,'Entrar na área de membros','/','pc-action');
    }
    statusLine.textContent=error.message;
  } finally {
    content.removeAttribute('aria-busy');
  }
})();
