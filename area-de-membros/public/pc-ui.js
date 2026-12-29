(() => {
  const lock = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11V8a5 5 0 0 1 10 0v3m-11 0h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z"/><path d="M12 15v2"/></svg>';
  function append(parent, tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    parent.append(el);
    return el;
  }
  function countdown(parent, expiresAt, onExpire) {
    if(!Number.isFinite(Date.parse(expiresAt)))return;
    const box=append(parent,'div',null,'pc-countdown');
    append(box,'span','Tempo para usar seu desconto');
    const clock=append(box,'time');
    clock.setAttribute('aria-live','off');
    let ticker;
    function update(){
      if(!box.isConnected){clearInterval(ticker);return;}
      const seconds=Math.max(0,Math.ceil((Date.parse(expiresAt)-Date.now())/1000));
      clock.textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(value=>String(value).padStart(2,'0')).join(':');
      if(seconds===0){clearInterval(ticker);onExpire?.();}
    }
    ticker=setInterval(update,1000);
    box.closest('dialog')?.addEventListener('close',()=>clearInterval(ticker),{once:true});
    update();
  }
  function offer({title, description, image, documentCover, highlights = [], price, href, label, openInNewTab, action, reward, notice, disabledLabel}) {
    const trigger = document.activeElement;
    const dialog = append(document.body, 'dialog', null, 'pc-dialog');
    dialog.setAttribute('aria-labelledby', 'pc-dialog-title');
    const panel = append(dialog, 'div', null, 'pc-dialog-panel');
    const close = append(panel, 'button', '×', 'pc-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Fechar oferta');
    close.addEventListener('click', () => dialog.close());
    if (image) {
      const photo = append(panel, 'img', null, 'pc-dialog-photo'+(documentCover?' pc-dialog-document':''));
      photo.src = image;
      photo.alt = '';
    }
    const copy = append(panel, 'div', null, 'pc-dialog-copy');
    if(reward)append(copy,'p',reward.percent+' de desconto para você','pc-reward-badge');
    append(copy, 'h2', title).id = 'pc-dialog-title';
    if (description) append(copy, 'p', description);
    if (highlights.length) {
      const list = append(copy, 'ul');
      for (const item of highlights) append(list, 'li', item);
    }
    if(reward){
      const breakdown=append(copy,'div',null,'pc-reward-price');
      append(breakdown,'del',reward.original);
      append(breakdown,'strong',reward.current);
      append(copy,'p','Você economiza '+reward.savings+'.','pc-offer-savings');
    } else if (price) append(copy, 'p', price, 'pc-dialog-price');
    if(notice)append(copy,'p',notice,'pc-offer-notice');
    let purchase;
    if (href) {
      const link = append(copy, 'a', label || 'Conhecer a oferta', 'pc-action');
      purchase=link;
      link.href = href;
      if (openInNewTab) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
    }
    if (action) {
      const submit=append(copy,'button',label,'pc-action');
      purchase=submit;
      submit.type='button';
      const feedback=append(copy,'p',null,'pc-action-feedback');
      feedback.setAttribute('role','status');
      submit.addEventListener('click',async()=>{
        submit.disabled=true;
        feedback.textContent='';
        try {await action();}
        catch(error){feedback.textContent=error.message;}
        finally{submit.disabled=false;}
      });
    }
    if(disabledLabel && !href && !action){
      const disabled=append(copy,'button',disabledLabel,'pc-action');
      disabled.type='button'; disabled.disabled=true; disabled.setAttribute('aria-disabled','true');
    }
    const closeBottom=append(copy,'button','Fechar','pc-action-secondary');
    closeBottom.type='button'; closeBottom.addEventListener('click',()=>dialog.close());
    if(reward)countdown(copy,reward.expiresAt,()=>{
      if(purchase?.tagName==='A')purchase.removeAttribute('href');
      else if(purchase)purchase.disabled=true;
      if(purchase){purchase.setAttribute('aria-disabled','true');purchase.textContent='Desconto encerrado';}
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      trigger?.focus({preventScroll:true});
    }, {once:true});
    dialog.showModal();
    close.focus();
  }
  window.PilatesUI = {lock, offer, countdown};
})();
