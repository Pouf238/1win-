/* SYMO PRINT – Showreel photo cinématique. Fichier : /assets/js/symo-showreel.js
   Photos réalistes en plein écran : zoom lent, transition en rideau, parallaxe à la souris,
   pile 3D des photos suivantes, barre de progression cliquable. Pour changer les photos,
   modifiez la liste SLIDES ci-dessous (fichiers dans /assets/img/symo/). */
(function(){
  var DIR=window.SYMO_IMG_DIR||'/assets/img/symo/';
  var SLIDES=[
    ['tentes-pliantes','Tentes pliantes','à votre marque','/p/tentes-pliantes'],
    ['banderoles','Bâches publicitaires','pour vos devantures','/p/banderoles'],
    ['tshirts-personnalises','T-shirts personnalisés','en sérigraphie','/p/tshirts-personnalises'],
    ['micro-perfore','Vitrophanie','pour vos vitrines','/p/micro-perfore'],
    ['cartes-de-visite','Cartes de visite','qui marquent les esprits','/p/cartes-de-visite'],
    ['drapeaux-plume','Drapeaux plume','visibles de loin','/p/drapeaux-plume'],
    ['casquettes','Casquettes brodées','à votre logo','/p/casquettes'],
    ['backdrop-mur-image','Murs d’image','pour vos événements','/p/backdrop-mur-image']
  ];
  var DUR=6000;
  var root=document.getElementById('symo-showreel');if(!root)return;
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.style.setProperty('--dur',(DUR/1000)+'s');

  // Diapositives
  var slides=SLIDES.map(function(s,i){
    var d=document.createElement('div');d.className='sr-slide';d.setAttribute('aria-hidden','true');
    var im=document.createElement('img');im.alt='';im.decoding='async';im.loading=i<2?'eager':'lazy';if(i===0)im.fetchPriority='high';
    im.src=DIR+s[0]+'.webp';d.appendChild(im);root.insertBefore(d,root.firstChild);return d});
  // Pile 3D (photos suivantes)
  var stack=document.createElement('div');stack.className='sr-stack';stack.setAttribute('aria-hidden','true');
  var lab=document.createElement('div');lab.className='sr-stack-label';lab.textContent='À suivre';
  root.appendChild(stack);
  // Barre de progression
  var nav=document.createElement('div');nav.className='sr-nav';
  var dots=SLIDES.map(function(s,i){var b=document.createElement('button');b.type='button';b.className='sr-dot';b.textContent=s[1];
    b.setAttribute('aria-label','Voir : '+s[1]);b.appendChild(document.createElement('i'));b.addEventListener('click',function(){go(i,true)});nav.appendChild(b);return b});
  root.appendChild(nav);

  var prod=root.querySelector('.sr-prod'),cur=-1,timer=0;
  function card(i){var c=document.createElement('div');c.className='sr-card';var im=document.createElement('img');im.alt='';im.loading='lazy';im.src=DIR+SLIDES[i][0]+'.webp';c.appendChild(im);return c}
  function renderStack(i){
    var old=stack.querySelector('.sr-card');if(old){old.classList.add('leave');setTimeout(function(){old.remove()},800)}
    var have=stack.querySelectorAll('.sr-card:not(.leave)').length;
    while(have<3){var k=(i+1+have)%SLIDES.length;stack.appendChild(card(k));have++}
    if(!stack.contains(lab))stack.appendChild(lab);
  }
  function setText(i){
    var s=SLIDES[i],old=prod.querySelector('span'),n=document.createElement('span');
    n.innerHTML='';var b=document.createElement('b');b.textContent=s[1];n.appendChild(b);n.appendChild(document.createTextNode(' '+s[2]));
    n.className='pre';prod.appendChild(n);
    if(old){old.classList.add('out');setTimeout(function(){old.remove()},700)}
    requestAnimationFrame(function(){requestAnimationFrame(function(){n.className=''})});
  }
  function go(i,user){
    if(i===cur)return;clearTimeout(timer);
    slides.forEach(function(s){s.classList.remove('is-prev')});
    if(cur>=0){slides[cur].classList.remove('is-on');slides[cur].classList.add('is-prev')}
    var s=slides[i];s.classList.remove('is-on');void s.offsetWidth;s.classList.add('is-on');
    dots.forEach(function(d,k){d.classList.toggle('is-on',k===i);d.classList.toggle('done',k<i);var bar=d.querySelector('i');bar.style.animation='none';void bar.offsetWidth;bar.style.animation=''});
    if(cur>=0||user)setText(i);
    if(user){stack.innerHTML='';}
    renderStack(i);
    cur=i;
    if(!reduce&&!paused)timer=setTimeout(function(){go((cur+1)%SLIDES.length)},DUR);
  }
  // Pause quand la section n'est pas visible ou l'onglet caché
  var paused=false;
  function pause(p){paused=p;clearTimeout(timer);if(!p&&!reduce)timer=setTimeout(function(){go((cur+1)%SLIDES.length)},DUR)}
  if(window.IntersectionObserver)new IntersectionObserver(function(e){pause(!e[0].isIntersecting)}).observe(root);
  document.addEventListener('visibilitychange',function(){pause(document.hidden)});
  // Parallaxe douce à la souris
  if(!reduce)root.addEventListener('pointermove',function(e){var r=root.getBoundingClientRect();
    var x=((e.clientX-r.left)/r.width-.5)*-18,y=((e.clientY-r.top)/r.height-.5)*-12;
    root.style.setProperty('--px',x.toFixed(1)+'px');root.style.setProperty('--py',y.toFixed(1)+'px')},{passive:true});
  // Glisser sur mobile
  var sx=null;root.addEventListener('touchstart',function(e){sx=e.touches[0].clientX},{passive:true});
  root.addEventListener('touchend',function(e){if(sx==null)return;var dx=e.changedTouches[0].clientX-sx;sx=null;if(Math.abs(dx)>50)go((cur+(dx<0?1:SLIDES.length-1))%SLIDES.length,true)},{passive:true});

  go(0);
  requestAnimationFrame(function(){requestAnimationFrame(function(){root.classList.add('is-in')})});
})();
