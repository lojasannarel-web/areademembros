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
  const listen = document.getElementById('vsl-listen');
  const box = document.getElementById('vsl-box');
  let started = false;
  async function startVideo() {
    if (!video.hasAttribute('src')) video.src = './oferta-media/vsl.mp4';
    if (video.ended) video.currentTime = 0;
    video.muted = false;
    video.volume = 1;
    try {
      await video.play();
      started = true;
      box.classList.add('playing');
      play.hidden = true;
      resume.hidden = true;
      listen.hidden = true;
      video.controls = true;
      video.focus({preventScroll:true});
    } catch {
      if (!started) play.hidden = false;
      else resume.hidden = false;
      video.controls = false;
    }
  }
  play.addEventListener('click', startVideo);
  resume.addEventListener('click', startVideo);
  listen.addEventListener('click', startVideo);
  video.addEventListener('playing', () => {
    started = true;
    box.classList.add('playing');
    play.hidden = true;
    resume.hidden = true;
    listen.hidden = true;
    video.controls = true;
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
