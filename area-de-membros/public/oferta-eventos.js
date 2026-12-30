(() => {
  const storageKey = 'pc-oferta-events-v1';
  let session;
  try { session = JSON.parse(sessionStorage.getItem(storageKey)); } catch {}
  if (!session?.id || !Array.isArray(session.sent)) {
    session = { id: crypto.randomUUID(), sent: [] };
  }
  const sent = new Set(session.sent);

  function report(name, fields = {}, once = name, standard = false) {
    if (sent.has(once)) return;
    sent.add(once);
    try { sessionStorage.setItem(storageKey, JSON.stringify({ id: session.id, sent: [...sent] })); } catch {}
    const eventID = `${session.id}.${once}`;
    const payload = JSON.stringify({ name, eventID, plan: fields.plan });
    try {
      if (!navigator.sendBeacon?.('/api/oferta-events', payload)) {
        fetch('/api/oferta-events', { method: 'POST', body: payload, keepalive: true }).catch(() => {});
      }
    } catch {}
    if (typeof window.fbq === 'function') {
      window.fbq(standard ? 'track' : 'trackCustom', name, fields, { eventID });
    }
  }

  document.querySelectorAll('[data-offer-plan]').forEach(link => {
    const plan = link.dataset.offerPlan;
    const details = plan === 'basic' ? { value: 14.9, content_name: 'Oferta Básica' } : { value: 24.9, content_name: 'Oferta Completa' };
    const fields = { ...details, plan, currency: 'BRL', content_ids: [plan] };
    function onClick(event) {
      if (event.type === 'auxclick' && event.button !== 1) return;
      report('DirectCheckoutClick', fields, `DirectCheckoutClick.${plan}`);
      report('InitiateCheckout', fields, 'InitiateCheckout', true);
    }
    link.addEventListener('click', onClick);
    link.addEventListener('auxclick', onClick);
  });

  const offer = document.getElementById('oferta');
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    report('OfferView');
    observer.disconnect();
  }, { threshold: 0.5 });
  observer.observe(offer);

  const video = document.getElementById('vsl-video');
  video.addEventListener('playing', () => report('VSLPlay'));
  function reportProgress() {
    if (!sent.has('VSLPlay') || !Number.isFinite(video.duration) || video.duration <= 0) return;
    let watched = 0;
    for (let i = 0; i < video.played.length; i++) watched += video.played.end(i) - video.played.start(i);
    for (const percent of [25, 50, 75]) {
      if (watched >= video.duration * percent / 100) report(`VSLProgress${percent}`, { percent });
    }
  }
  video.addEventListener('timeupdate', reportProgress);
  video.addEventListener('ended', reportProgress);
})();
