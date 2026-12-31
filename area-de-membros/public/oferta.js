(() => {
  const attribution = new URLSearchParams(location.search);
  for (const link of document.querySelectorAll('[data-offer-plan]')) {
    const checkout = new URL(link.href);
    for (const key of ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','src','sck','fbclid']) {
      const value = attribution.get(key);
      if (value) checkout.searchParams.set(key, value);
    }
    link.href = checkout.href;
  }

  if (location.hostname === 'area-de-membros-pilates-cristao.vercel.app' && location.pathname === '/oferta.html') {
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=true;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=true;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq('init','2327705491416939');
    fbq('track','PageView');
    fbq('track','ViewContent',{content_name:'Desafio Pilates Cristão',content_category:'pagina-direta-vsl-10-blocos'});
  }

  const video = document.getElementById('vsl-video');
  const play = document.getElementById('vsl-play');
  const resume = document.getElementById('vsl-resume');
  const box = document.getElementById('vsl-box');
  let started = false;
  async function startVideo() {
    if (!video.hasAttribute('src')) video.src = '/api/vsl-video?v=20261231';
    if (video.ended) { maxWatched = 0; scrolledToOffer = false; video.currentTime = 0; }
    video.muted = false;
    video.volume = 1;
    try {
      await video.play();
      started = true;
      box.classList.add('playing');
      play.hidden = true;
      resume.hidden = true;
      video.controls = false;
      video.focus({preventScroll:true});
    } catch {
      if (!started) play.hidden = false;
      else resume.hidden = false;
      video.controls = false;
    }
  }
  play.addEventListener('click', startVideo);
  resume.addEventListener('click', startVideo);
  // Player só play/pausar: sem avançar, voltar ou seek.
  video.controls = false;
  video.disablePictureInPicture = true;
  video.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback');
  let maxWatched = 0;
  let scrolledToOffer = false;
  const OFFER_AT = 618; // fala da oferta/preço na VSL atual (~10:18)
  video.addEventListener('timeupdate', () => {
    if (!video.seeking && video.currentTime > maxWatched) maxWatched = video.currentTime;
    if (!scrolledToOffer && video.currentTime >= OFFER_AT) {
      scrolledToOffer = true;
      const card = document.getElementById('oferta');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  video.addEventListener('seeking', () => {
    if (Math.abs(video.currentTime - maxWatched) > 1.5) video.currentTime = maxWatched;
  });
  video.addEventListener('click', () => {
    if (!started) return;
    if (video.paused) startVideo(); else video.pause();
  });
  video.addEventListener('keydown', e => {
    if (['ArrowLeft','ArrowRight','Home','End','j','l'].includes(e.key)) e.preventDefault();
  });
  video.addEventListener('contextmenu', e => e.preventDefault());
  video.addEventListener('playing', () => {
    started = true;
    box.classList.add('playing');
    play.hidden = true;
    resume.hidden = true;
    video.controls = false;
  });
  video.addEventListener('pause', () => {
    if (!started || video.ended || video.currentTime <= 0) return;
    resume.hidden = false;
    video.controls = false;
  });
  video.addEventListener('ended', () => {
    resume.hidden = false;
    video.controls = false;
  });

  const lesson = document.getElementById('lesson-preview');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const inView = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        lesson.pause();
        return;
      }
      if (!lesson.hasAttribute('src')) lesson.src = './oferta-media/aula-previa.mp4';
      lesson.play().catch(() => {});
    }, {threshold:0.35});
    inView.observe(lesson);
  }
})();
