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
function link(parent,text,href,className='button soft') {
  const a=node('a',text,parent,className);
  a.href=href;
  return a;
}
function box(title) {
  const el=node('section',null,content);
  if(title) node('h2',title,el);
  return el;
}
function button(parent,text,action) {
  const el=node('button',text,parent);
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
  const el=box(offer.headline);
  const photo=node('img',null,el,'cover');
  photo.src='/comunidade-'+offer.cover+'.jpg';
  photo.alt='';
  node('p',offer.description,el);
  node('h3','O que você recebe',el);
  const list=node('ul',null,el);
  offer.includes.forEach(item=>node('li',item,list));
  if(offer.owned){
    node('p','Liberado para você',el,'brand');
    ownedMaterial(el,offer,state.episodes);
    link(el,'Voltar aos materiais extras','/comunidade.html?modulo=extras');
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
    if(!offer.checkoutReady) node('p','O checkout desta oferta ainda está indisponível.',el);
    else {
      button(el,'Ir para o pagamento',async()=>{
        const result=await request('checkout','POST','?oferta='+encodeURIComponent(offer.id));
        pixel('CommunityCheckoutClick',fields);
        location.assign(result.url);
      });
    }
  } else if(offer.checkoutReady){
    button(el,'Comprar por '+money.format(offer.price/100),async()=>{
      const result=await request('catalog-checkout','POST','?oferta='+encodeURIComponent(offer.id));
      location.assign(result.url);
    });
  }
  link(el,'Voltar aos materiais extras','/comunidade.html?modulo=extras');
}
function render(state) {
  content.replaceChildren();
  if(params.has('oferta')) return renderOffer(state);
  if(params.get('modulo')==='extras') return renderExtras(state);
  if(state.day===null){
    const el=box('Bem-vinda, minha irmã');
    node('p','Aqui você não caminha sozinha. Entre para abrir o Kit Boas-Vindas. Amanhã cedo chega sua primeira roleta.',el);
    button(el,'Entrar na comunidade',async()=>render(await request('join','POST')));
    link(el,'Ver materiais extras','/comunidade.html?modulo=extras');
    return;
  }
  const welcome=box('Kit Boas-Vindas');
  node('p',state.day===0?'Bem-vinda à comunidade, minha irmã. Aqui você não caminha sozinha. Seu bônus de entrada já está liberado. Amanhã cedo chega sua primeira roleta. Gira e vê o desconto daquele dia.':'Faça o seu check-in e separe um momento para orar.',welcome);
  cta('checkin-21-manhas','Calendário das 21 manhãs',welcome);
  cta('checklist-da-manha','Checklist da manhã',welcome);
  if(state.welcomeAudio) cta('oracao-boas-vindas','Ouvir oração de boas-vindas',welcome);
  else node('p','Oração de boas-vindas em preparação.',welcome,'meta');
  link(welcome,'Ver materiais extras','/comunidade.html?modulo=extras');
  const calendar=box('Sua trilha de 7 dias');
  const days=node('ol',null,calendar,'calendar');
  for(let i=1;i<=state.totalDays;i++){
    const selected=i===state.day;
    const day=node('li','Dia '+i,days,selected?'today':'');
    if(selected) day.setAttribute('aria-current','date');
    const dateStatus=selected?'Hoje':i<state.day?'Passou':'Em breve';
    node('small',i>state.scheduledDays?(selected?'Hoje · Em preparação':'Em preparação'):dateStatus,day);
  }
  if(state.day>0&&state.day<=state.totalDays){
    const el=box('Roleta de hoje');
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
      link(el,'Ver oferta de '+money.format(state.offer.total/100),'/comunidade.html?oferta='+state.offer.id,'button');
    } else {
      node('p',state.day>state.scheduledDays?'A oferta deste dia está em preparação.':state.spin?'O giro de hoje já foi usado.':'Não há uma oferta para girar hoje.',el);
    }
  }
}
function renderExtras(state) {
  const heading=node('header',null,content);
  link(heading,'‹ Voltar à comunidade','/comunidade.html','back');
  node('h2','Materiais extras',heading);
  const cards=node('div',null,content,'extras');
  for(const item of state.catalog){
    const card=node('article',null,cards,'extra');
    const photo=node('img',null,card,'cover');
    photo.src='/comunidade-'+item.cover+'.jpg';
    photo.alt='';
    const status=node('div',null,card,'extra-status'+(item.owned?' is-owned':''));
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    const shape=document.createElementNS('http://www.w3.org/2000/svg','path');
    shape.setAttribute('d',item.owned?'M5 12l4 4L19 6':'M7 11V8a5 5 0 0110 0v3M5 11h14v10H5z');
    icon.append(shape);
    status.append(icon,document.createTextNode(item.owned?'Liberado':'Bloqueado'));
    node('h3',item.name,card);
    node('p',item.description,card,'meta');
    if(!item.owned){
      if(item.promotional){
        const price=node('p',null,card,'extra-price');
        node('del',money.format(item.original/100),price);
        node('strong',money.format(item.price/100),price);
        node('p','Seu desconto de hoje',card,'meta');
      } else {
        node('strong',money.format(item.price/100),card,'extra-price');
        if(item.comparison) node('p',item.comparison.name+' · '+money.format(item.comparison.price/100),card,'meta');
      }
    }
    link(card,item.owned?'Abrir material':'Ver detalhes','/comunidade.html?oferta='+encodeURIComponent(item.id),item.owned?'button':'button soft');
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
  try{
    if(params.has('admin')) await renderAdmin();
    else await request('state').then(render);
  } catch(error) {
    statusLine.textContent=error.message;
  } finally {
    content.removeAttribute('aria-busy');
  }
})();
