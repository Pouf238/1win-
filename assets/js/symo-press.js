/* SYMO PRINT – « L'atelier en direct ». Fichier : /assets/js/symo-press.js
   Chaque photo produit est séparée en trois couleurs d'impression (jaune, magenta, cyan) qui
   arrivent décalées sur une feuille, se calent, puis le noir donne la photo finale. La feuille
   est validée (BAT), sort de la presse et la commande suivante démarre.
   Pour changer les produits, modifiez la liste JOBS (photos dans /assets/img/symo/). */
(function(){
  var DIR=window.SYMO_IMG_DIR||'/assets/img/symo/';
  var JOBS=[
    ['cartes-de-visite','Cartes de visite','350 g couché mat'],
    ['tentes-pliantes','Tente pliante 3 × 3 m','Polyester 300D'],
    ['tshirts-personnalises','T-shirts personnalisés','Sérigraphie 2 couleurs'],
    ['banderoles','Bâche publicitaire','PVC 510 g, œillets'],
    ['flyers','Flyers A5','135 g couché brillant'],
    ['casquettes','Casquettes brodées','Broderie 3D'],
    ['micro-perfore','Vitrophanie','Micro-perforé'],
    ['mugs-ceramique','Mugs personnalisés','Sublimation']
  ];
  var root=document.getElementById('symo-press');if(!root)return;
  var stage=root.querySelector('.sp-stage');
  var elNo=root.querySelector('.sp-no'),elName=root.querySelector('.sp-name'),elStep=root.querySelector('.sp-step');
  var plates={};[].forEach.call(root.querySelectorAll('.sp-plate'),function(p){plates[p.getAttribute('data-p')]=p});
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var visible=true,num=142+Math.floor(Math.random()*40),idx=0,cache={};
  requestAnimationFrame(function(){requestAnimationFrame(function(){root.classList.add('is-in')})});

  function sleep(ms){return new Promise(function(r){setTimeout(r,ms)})}
  async function whileHidden(){while(!visible||document.hidden)await sleep(400)}
  function step(t,ok){elStep.textContent=t;elStep.classList.toggle('ok',!!ok)}

  // Sépare une photo en trois plaques (Y, M, C). Superposées en « multiply », elles redonnent la photo.
  function load(slug){
    if(cache[slug])return cache[slug];
    cache[slug]=new Promise(function(res,rej){
      var im=new Image();im.decoding='async';
      im.onload=function(){
        var max=900,s=Math.min(1,max/im.naturalWidth),w=Math.round(im.naturalWidth*s),h=Math.round(im.naturalHeight*s);
        var base=document.createElement('canvas');base.width=w;base.height=h;var bx=base.getContext('2d');bx.drawImage(im,0,0,w,h);
        var src;try{src=bx.getImageData(0,0,w,h)}catch(e){return res({img:im,plates:null})}
        function plate(keep){var c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d'),d=x.createImageData(w,h),a=d.data,b=src.data;
          for(var i=0;i<a.length;i+=4){a[i]=keep===0?b[i]:255;a[i+1]=keep===1?b[i+1]:255;a[i+2]=keep===2?b[i+2]:255;a[i+3]=255}
          x.putImageData(d,0,0);return c}
        res({img:im,plates:{y:plate(2),m:plate(1),c:plate(0)}});
      };
      im.onerror=rej;im.src=DIR+slug+'.webp';
    });
    return cache[slug];
  }

  function sheet(){
    var s=document.createElement('div');s.className='sp-sheet enter';
    s.innerHTML='<div class="sp-print"><div class="sp-dots"></div></div>'+
      '<span class="sp-crop tl"></span><span class="sp-crop tr"></span><span class="sp-crop bl"></span><span class="sp-crop br"></span>'+
      '<span class="sp-reg l"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 1v22M1 12h22"/></svg></span>'+
      '<span class="sp-reg r"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 1v22M1 12h22"/></svg></span>'+
      '<span class="sp-label"></span><span class="sp-bar"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><span class="sp-slug"></span><span class="sp-stamp">BAT validé</span>';
    var cols=['#00a3e0','#e6007e','#ffd200','#1d1d1b','#00a3e0cc','#e6007ecc','#ffd200cc'];
    [].forEach.call(s.querySelectorAll('.sp-bar i'),function(i,k){i.style.background=cols[k]});
    return s;
  }
  function roller(on){var r=root.querySelector('.sp-roller');if(!r){r=document.createElement('div');r.className='sp-roller';stage.parentNode.appendChild(r)}r.style.top=on?'calc(100% - 4px)':'-10px'}

  async function run(){
    while(true){
      var job=JOBS[idx%JOBS.length];idx++;
      var data;try{data=await load(job[0])}catch(e){continue}
      load(JOBS[idx%JOBS.length][0]); // précharge la suivante
      await whileHidden();
      num++;elNo.textContent='N° 2026-0'+num;elName.textContent=job[1];
      Object.keys(plates).forEach(function(k){plates[k].classList.remove('on')});
      step('Préparation du fichier…');
      var s=sheet();s.querySelector('.sp-label').textContent='SYMO PRINT — '+job[1];
      s.querySelector('.sp-slug').textContent='JOB 0'+num+' · '+job[2]+' · 4/0';
      var pr=s.querySelector('.sp-print'),dots=s.querySelector('.sp-dots');
      var final=data.img.cloneNode();final.alt='';pr.appendChild(final);
      stage.appendChild(s);void s.offsetWidth;s.classList.remove('enter');
      var old=stage.querySelectorAll('.sp-sheet');if(old.length>1){var o=old[0];o.classList.add('leave');setTimeout(function(){o.remove()},1200)}
      if(reduce||!data.plates){final.style.opacity=1;s.classList.add('flat');s.querySelector('.sp-stamp').classList.add('on');step('BAT validé ✓',true);await sleep(6000);continue}
      await sleep(1100);
      // Passages couleur, volontairement décalés
      var order=[['y','Passage 1/4 — Jaune',[7,-4]],['m','Passage 2/4 — Magenta',[-5,6]],['c','Passage 3/4 — Cyan',[6,5]]];
      dots.style.opacity=.85;
      for(var i=0;i<order.length;i++){
        var p=order[i],c=data.plates[p[0]];
        c.style.transform='translate('+p[2][0]+'%,'+p[2][1]+'%) scale(1.04)';c.style.opacity=0;pr.insertBefore(c,dots);
        step(p[1]);plates[p[0]].classList.add('on');roller(i%2===0);
        void c.offsetWidth;c.style.opacity=1;
        await sleep(950);
      }
      // Calage : les trois couleurs se superposent exactement
      step('Calage des couleurs…');s.classList.add('flat');
      ['y','m','c'].forEach(function(k){data.plates[k].style.transform='none'});
      dots.style.opacity=0;
      await sleep(1250);
      step('Passage 4/4 — Noir');plates.k.classList.add('on');roller(false);
      final.style.opacity=1;
      await sleep(1000);
      s.querySelector('.sp-stamp').classList.add('on');step('BAT validé ✓ — en production',true);
      await sleep(2600);
      // Remet les plaques à zéro pour une prochaine utilisation
      ['y','m','c'].forEach(function(k){var c=data.plates[k];setTimeout(function(){if(c.parentNode)c.remove();c.style.opacity=0;c.style.transform=''},1300)});
    }
  }
  if(window.IntersectionObserver)new IntersectionObserver(function(e){visible=e[0].isIntersecting}).observe(root);
  run();
})();
