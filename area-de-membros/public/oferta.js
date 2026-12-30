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
  play.addEventListener('click', async () => {
    if (!video.hasAttribute('src')) video.src = './oferta-media/vsl.mp4';
    video.controls = true;
    play.hidden = true;
    try {
      await video.play();
      video.focus({preventScroll:true});
    } catch {
      play.hidden = false;
      video.controls = false;
    }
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
