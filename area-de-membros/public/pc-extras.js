(() => {
  const prices=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const labels=['10%','20%','30%','37,4%','50%','25,1%'];
  const percents=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1});
  const positions={'destrava-30':2,'manhas-com-deus-audio':5,'escada-e-cadeira-firme':3};
  const spinMs=6100;
  const format=cents=>prices.format(cents/100);
  const discount=item=>percents.format((item.original-item.price)/item.original);
  const material=(id)=>'/api/community/material?key='+encodeURIComponent(id);
  const photo=item=>item.id==='destrava-30-fichas'?'/pc-fundamentos.jpg':'/comunidade-'+item.cover+'.jpg';
  function el(parent,tag,label,style) {
    const node=document.createElement(tag);
    if(label) node.textContent=label;
    if(style) node.className=style;
    parent.append(node);
    return node;
  }
  function button(parent,label,style,click) {
    const item=el(parent,'button',label,style);
    item.type='button';
    item.addEventListener('click',click);
    return item;
  }
  async function request(action,method='GET',id) {
    const response=await fetch('/api/community/'+action+(id?'?oferta='+encodeURIComponent(id):''),{method,cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||'Não foi possível abrir agora (erro '+response.status+'). Tente novamente.');
    return data;
  }
  function openOffer(item,state) {
    const price=item.owned?null:format(item.price);
    const available=item.checkoutReady&&!item.owned;
    const preview=item.promotional&&state.checkoutPreview?.[item.id];
    const file=item.owned&&item.id!=='manhas-com-deus-audio';
    if(item.owned&&item.guidance){
      openAudio(item,item.guidance,!!item.hasPdf);
      return;
    }
    if(item.owned&&item.id==='manhas-com-deus-audio'&&state.episodes){
      openAudio(item,state.episodes);
      return;
    }
    const detail=item.owned
      ? (file?'O material já está liberado na sua conta.':'O conteúdo em áudio ainda está em preparação.')
      : item.promotional?'Seu prêmio reduz o valor deste programa.'
      : item.comparison?`${item.comparison.name}: ${format(item.comparison.price)}.`
      :'Quando esta oferta sair na sua trilha, o preço promocional aparecerá aqui.';
    PilatesUI.offer({
      title:item.headline||item.name,description:item.description,image:photo(item),
      highlights:[...(item.includes||[]),detail],price,
      reward:item.promotional?{percent:discount(item),original:format(item.original),current:price,savings:format(item.original-item.price),expiresAt:state.spin?.expiresAt}:undefined,
      href:file?material(item.id):preview||undefined,
      notice:state.preview?'Prévia do admin: compra e material não são acionados aqui.':preview&&!state.checkoutPreviewActive?'Link real da Cakto. O pagamento desta oferta está inativo.':item.promotional&&!available&&!preview?'O pagamento desta oferta ainda está indisponível.':undefined,
      openInNewTab:!!(file||preview),
      label:file?'Abrir material':preview?'Abrir checkout na Cakto':available?'Ir para o checkout na Cakto':undefined,
      action:available?async()=>{
        const target=await request(item.promotional?'checkout':'catalog-checkout','POST',item.id);
        window.location.assign(target.url);
      }:undefined
    });
  }
  function openAudio(item,episodes,hasPdf=false) {
    const dialog=createDialog(item.name);
    if(hasPdf){
      const pdf=el(dialog.body,'a','Abrir PDF','pc-action-secondary');
      pdf.href=material(item.id);
      pdf.target='_blank';
      pdf.rel='noopener';
      el(dialog.body,'p','Áudios de orientação','pc-trail-message');
    }
    for(let day=1;day<=episodes;day++){
      const entry=el(dialog.body,'details');
      el(entry,'summary','Manhã '+day);
      entry.addEventListener('toggle',()=>{
        if(!entry.open||entry.querySelector('audio'))return;
        const player=el(entry,'audio');
        player.controls=true;
        player.preload='none';
        player.src=material(item.id)+'&episode='+day;
      });
    }
  }
  function card(container,item,state) {
    const tile=button(container,null,'pc-card-link pc-extra-tile'+(item.owned?'':' pc-locked'),()=>openOffer(item,state));
    tile.setAttribute('aria-haspopup','dialog');
    const image=el(tile,'img',null,'pc-card-photo pc-extra-image');
    image.src=photo(item);
    image.alt='';
    image.loading='lazy';
    if(!item.owned) el(tile,'span',null,'pc-lock').innerHTML=PilatesUI.lock;
    const copy=el(tile,'span',null,'pc-extra-info');
    el(copy,'small',item.owned?'Liberado':'Bloqueado');
    el(copy,'strong',item.name,'pc-extra-name');
    el(copy,'span',item.description);
    if(!item.owned){
      const costs=el(copy,'span',null,'pc-extra-cost');
      if(item.promotional) el(costs,'del',format(item.original));
      el(costs,'strong',format(item.price));
    }
    el(copy,'span',item.owned?'Abrir material ›':'Conhecer a oferta ›','pc-card-cta');
  }
  function renderExtras(state) {
    const target=document.querySelector('#pc-extras-list');
    if(!target)return;
    target.replaceChildren();
    if(state.preview) el(target,'p','Prévia do admin, só leitura. A aluna vê estes materiais na conta dela.','pc-trail-message');
    const cards=el(target,'div',null,'pc-extra-collection');
    state.catalog.forEach(item=>card(cards,item,state));
  }
  async function mountExtras() {
    const target=document.querySelector('#pc-extras-list');
    if(!target)return;
    try{renderExtras(await request('state'));}
    catch(error){if(target.isConnected) target.textContent=error.message;}
  }
  function createDialog(title) {
    const trigger=document.activeElement;
    const dialog=el(document.body,'dialog',null,'pc-dialog pc-trail-dialog');
    dialog.setAttribute('aria-labelledby','pc-trail-title');
    const panel=el(dialog,'div',null,'pc-dialog-panel');
    const close=button(panel,'×','pc-close',()=>dialog.close());
    close.setAttribute('aria-label','Fechar');
    const body=el(panel,'div',null,'pc-trail-body');
    const heading=el(body,'h2',title);
    heading.id='pc-trail-title';
    const view=el(body,'div');
    dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
    dialog.addEventListener('close',()=>{
      dialog.remove();
      if(trigger?.isConnected)trigger.focus({preventScroll:true});
    },{once:true});
    dialog.showModal();
    close.focus();
    return {dialog,body:view,title:heading};
  }
  function wheel(parent,prize) {
    const stage=el(parent,'div',null,'pc-wheel-stage');
    stage.setAttribute('aria-hidden','true');
    el(stage,'span',null,'pc-wheel-arrow');
    const disk=el(stage,'div',null,'pc-wheel-disk');
    labels.forEach((label,i)=>{
      if(i===prize.segment)label=discount(prize);
      const text=el(disk,'span',label,'pc-wheel-label');
      text.style.setProperty('--angle',i*60+'deg');
    });
    el(stage,'span','✦','pc-wheel-hub');
    return {stage,disk};
  }
  function celebrate(stage) {
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const colors=['#f7d583','#f3ae82','#4e8964','#faede1','#a6c98e','#cf784e'];
    for(let i=0;i<26;i++){
      const piece=el(stage,'span',null,'pc-particle');
      const angle=i*2*Math.PI/26;
      const distance=108+(i%5)*22;
      piece.style.setProperty('--dx',Math.cos(angle)*distance+'px');
      piece.style.setProperty('--dy',Math.sin(angle)*distance+'px');
      piece.style.setProperty('--piece',colors[i%colors.length]);
      piece.addEventListener('animationend',()=>piece.remove(),{once:true});
    }
  }
  function displayResult(view,trail,state) {
    const {offer}=state;
    const result=el(view,'div',null,'pc-spin-result');
    const win=el(result,'strong','Você ganhou '+discount(offer),'pc-prize-title');
    win.tabIndex=-1;
    el(result,'p','de desconto em '+offer.name+'.');
    el(result,'p','De '+format(offer.original)+' por '+format(offer.price)+'. Você economiza '+format(offer.original-offer.price)+'.','pc-prize-savings');
    const next=button(result,'Ver minha oferta ›','pc-action',()=>showWinner(trail,state));
    PilatesUI.countdown(result,state.spin?.expiresAt,()=>{next.disabled=true;next.textContent='Desconto encerrado';});
    win.focus({preventScroll:true});
  }
  function showWinner(trail,state) {
    trail.dialog.addEventListener('close',()=>openOffer(state.offer,state),{once:true});
    trail.dialog.close();
  }
  async function claimPrize(trail,state) {
    const view=trail.body;
    view.replaceChildren();
    const status=el(view,'p','Preparando seu prêmio…','pc-trail-message');
    status.setAttribute('role','status');
    let result;
    try{
      result=await request('spin','POST');
      if(!result.offer)throw new Error('A oferta de hoje já foi resgatada.');
    }catch(error){
      if(trail.dialog.open){
        renderTrail(trail,state);
        el(view,'p',error.message,'pc-action-feedback');
      }
      return;
    }
    if(!trail.dialog.open)return;
    trail.title.textContent='Roleta do dia '+result.day;
    const wheelUI=wheel(view,result.offer);
    const sector=result.offer.segment??positions[result.spin.offer];
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(!reduced){
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }
    if(!trail.dialog.open)return;
    wheelUI.disk.style.transform='rotate('+(1800-sector*60)+'deg)';
    if(!reduced)await new Promise(resolve=>setTimeout(resolve,spinMs));
    if(!trail.dialog.open)return;
    status.remove();
    renderExtras(result);
    displayResult(view,trail,result);
    celebrate(wheelUI.stage);
  }
  function renderTrail(trail,state) {
    const view=trail.body;
    view.replaceChildren();
    trail.title.textContent='Sua trilha de 7 dias';
    el(view,'p','Abra a etapa de hoje e resgate seu prêmio. Volte amanhã para descobrir a próxima oferta da trilha.','pc-trail-message');
    const days=el(view,'ol',null,'pc-trail-calendar');
    for(let day=1;day<=state.totalDays;day++){
      const current=day===state.day;
      const cell=el(days,'li',null,current?'is-today':'');
      if(current)cell.setAttribute('aria-current','date');
      el(cell,'strong','Dia '+day);
      el(cell,'small',day>state.scheduledDays?'Em preparo':current?'Hoje':state.day>day?'Passou':'Em breve');
    }
    if(state.preview){
      el(view,'p','Prévia do admin, só leitura. Entrar na trilha, girar a roleta e comprar são ações da aluna na conta dela.');
      return;
    }
    if(state.day===null){
      el(view,'p','Comece a trilha hoje. O primeiro prêmio fica disponível amanhã.');
      const join=button(view,'Começar minha trilha','pc-action',async()=>{
        join.disabled=true;
        try {renderTrail(trail,await request('join','POST'));}
        catch(error){el(view,'p',error.message,'pc-action-feedback');join.disabled=false;}
      });
      return;
    }
    if(!state.canSpin&&!state.offer){
      el(view,'p',state.day===0?'Volte amanhã para resgatar seu primeiro prêmio.':state.day>state.totalDays?'Você chegou ao final da trilha.':state.day>state.scheduledDays?'A oferta desta etapa está em preparação.':'Hoje não há prêmio para resgatar.');
      return;
    }
    if(state.offer){
      displayResult(view,trail,state);
      return;
    }
    button(view,'Resgatar prêmio de hoje','pc-action',()=>claimPrize(trail,state));
  }
  async function openTrail(){
    const trail=createDialog('Sua trilha de 7 dias');
    el(trail.body,'p','Carregando sua trilha…');
    try {const state=await request('state');if(trail.dialog.open)renderTrail(trail,state);}
    catch(error){trail.body.textContent=error.message;}
  }
  window.PilatesExtras={mountExtras,openTrail,openById:async id=>{
    const state=await request('state');
    const item=state.catalog.find(item=>item.id===id);
    if(item)openOffer(item,state);
  }};
})();
