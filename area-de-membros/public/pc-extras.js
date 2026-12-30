(() => {
  const prices=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const labels=['10%','20%','90,4%','88,5%','50%','84,6%'];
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
    const available=!state.preview&&item.checkoutReady&&!item.owned;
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
      notice:state.preview?'Prévia do admin: o botão aparece como a aluna vê, mas a compra não é acionada aqui.':preview&&!state.checkoutPreviewActive?'Link real da Cakto. O pagamento desta oferta está inativo.':!item.owned&&!available?(item.id==='manhas-com-deus-audio'?'Este material ainda está em preparação e a compra abre quando os áudios estiverem prontos.':item.mode==='upsell'?'O checkout desta edição ainda não foi ligado. Assim que ele estiver pronto, este botão abre o pagamento.':'O preço com desconto abre quando esta oferta sair na sua trilha.'):undefined,
      openInNewTab:!!(file||preview),
      label:file?'Abrir material':preview?'Abrir checkout na Cakto':available?'Comprar por '+price:undefined,
      disabledLabel:!item.owned&&!available&&!preview?'Comprar por '+price:undefined,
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
    try{
      renderExtras(await request('state'));
      const now=new Date();
      const today=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
      const entry = new URLSearchParams(location.search);
      if (entry.get('trilha') !== '1' && !entry.has('oferta') && localStorage.getItem('pc-trail-popup-date') !== today) {
        localStorage.setItem('pc-trail-popup-date',today);
        openTrail();
      }
    }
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
    const detail=el(view,'div',null,'pc-trail-detail');
    detail.setAttribute('aria-live','polite');
    const trailOffers=state.catalog.filter(item=>item.mode==='trail');
    const dayButtons=[];
    function selectDay(day){
      dayButtons.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i+1===day)));
      detail.replaceChildren();
      const item=trailOffers[day-1];
      if(state.preview){
        el(detail,'strong','Dia '+day+' · prévia do admin');
        el(detail,'p',item?item.name+'. Na conta da aluna, este dia abre a roleta e, depois do giro, o prêmio fica aqui até expirar.':'Este dia ainda está em preparação.');
        if(item) button(detail,'Ver oferta do dia '+day,'pc-action-secondary',()=>{trail.dialog.addEventListener('close',()=>openOffer(item,state),{once:true});trail.dialog.close();});
        return;
      }
      if(day===state.day&&state.offer){
        el(detail,'strong','Seu prêmio de hoje: '+discount(state.offer)+' de desconto');
        el(detail,'p',state.offer.name+' de '+format(state.offer.original)+' por '+format(state.offer.price)+'. Fica guardado aqui até expirar.');
        button(detail,'Ver prêmio e comprar por '+format(state.offer.price),'pc-action',()=>showWinner(trail,state));
        return;
      }
      if(day===state.day&&state.canSpin){
        el(detail,'strong','Hoje é o dia '+day);
        el(detail,'p','Gire a roleta para revelar o desconto de hoje. Depois do giro, o prêmio fica visível aqui.');
        button(detail,'Girar a roleta de hoje','pc-action',()=>claimPrize(trail,state));
        return;
      }
      if(state.day===0&&day===1){
        el(detail,'strong','Dia 1 abre amanhã');
        el(detail,'p','Seu kit de boas-vindas já está liberado. Amanhã você gira a primeira roleta aqui.');
        if(item) button(detail,'Conhecer a oferta do dia 1','pc-action-secondary',()=>{trail.dialog.addEventListener('close',()=>openOffer(item,state),{once:true});trail.dialog.close();});
        return;
      }
      if(day<state.day){
        el(detail,'strong','Dia '+day+' já passou');
        el(detail,'p',item?'O desconto daquele dia expirou. Você ainda pode conhecer '+item.name+'.':'Este dia já passou.');
      }else if(day>state.day){
        el(detail,'strong','Dia '+day+' ainda vai abrir');
        el(detail,'p',item?'Quando chegar, você gira a roleta de '+item.name+' e o prêmio fica guardado neste dia até expirar.':'Este dia ainda está em preparação.');
      }else{
        el(detail,'strong','Dia '+day);
        el(detail,'p',state.day>state.scheduledDays?'A oferta deste dia está em preparação.':state.spin?'O giro de hoje já foi usado.':'Hoje não há prêmio para resgatar.');
      }
      if(item&&!item.owned) button(detail,'Conhecer a oferta do dia '+day,'pc-action-secondary',()=>{trail.dialog.addEventListener('close',()=>openOffer(item,state),{once:true});trail.dialog.close();});
    }
    for(let day=1;day<=state.totalDays;day++){
      const current=day===state.day;
      const cell=el(days,'li',null,current?'is-today':'');
      const btn=button(cell,null,'pc-trail-day',()=>selectDay(day));
      btn.setAttribute('aria-pressed','false');
      if(current)btn.setAttribute('aria-current','date');
      el(btn,'strong','Dia '+day);
      el(btn,'small',day>state.scheduledDays?'Em preparo':current?(state.offer?'Prêmio liberado':'Hoje'):state.preview?'Ver prévia':state.day>day?'Passou':'Em breve');
      dayButtons.push(btn);
    }
    selectDay(state.preview?1:state.day===0?1:Math.min(Math.max(state.day||1,1),state.totalDays));
    if(state.preview){
      el(view,'p','Prévia do admin, só leitura. Toque nos dias para navegar. Girar a roleta e comprar são ações da aluna na conta dela.');
      button(view,'Fechar','pc-action-secondary',()=>trail.dialog.close());
      return;
    }
    if(state.day===null){
      el(view,'p','Comece a trilha hoje. O primeiro prêmio fica disponível amanhã.');
      button(view,'Fechar','pc-action-secondary',()=>trail.dialog.close());
      const join=button(view,'Começar minha trilha','pc-action',async()=>{
        join.disabled=true;
        try {renderTrail(trail,await request('join','POST'));}
        catch(error){el(view,'p',error.message,'pc-action-feedback');join.disabled=false;}
      });
      return;
    }
    if(!state.canSpin&&!state.offer){
      el(view,'p',state.day===0?'Volte amanhã para resgatar seu primeiro prêmio.':state.day>state.totalDays?'Você chegou ao final da trilha.':state.day>state.scheduledDays?'A oferta desta etapa está em preparação.':'Hoje não há prêmio para resgatar.');
      button(view,'Fechar','pc-action-secondary',()=>trail.dialog.close());
      return;
    }
    if(state.offer||state.canSpin){
      const close=button(view,'Fechar','pc-action-secondary',()=>trail.dialog.close());
      return;
    }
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
