/* Atlas 3D: visualizador de anatomia dental (three.js r128, carregado sob demanda) */
(function(){
  const LIBS=['https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js',
    'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/objects/MarchingCubes.js'];
  let ready=null;
  function load(){
    if(ready) return ready;
    ready=LIBS.reduce((p,src)=>p.then(()=>new Promise((ok,err)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>err(new Error(src));document.head.appendChild(s)})),Promise.resolve()).then(init);
    return ready;
  }
  let MODELS, field, toW, RES, ISO, SUB, cache={};
  function init(){
  /* ---------- geração por metaballs ---------- */
  RES=84, ISO=40, SUB=40;
  field=function(balls){
    const mc=new THREE.MarchingCubes(RES,new THREE.MeshBasicMaterial(),false,false);
    mc.isolation=ISO; mc.reset();
    balls.forEach(b=>mc.addBall(b[0],b[1],b[2],b[3]*b[3]*(ISO+SUB),SUB));
    const g=mc.generateBufferGeometry(); g.computeBoundingSphere(); return g;
  }
  // corrente de esferas ao longo de pontos de controle, raio interpolado
  function chain(pts,r0,r1,step){
    const out=[]; let total=0; const seg=[];
    for(let i=0;i<pts.length-1;i++){const d=Math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1],pts[i+1][2]-pts[i][2]);seg.push(d);total+=d}
    const n=Math.max(2,Math.ceil(total/(step||0.012)));
    for(let k=0;k<=n;k++){
      let t=k/n*total,i=0; while(i<seg.length-1&&t>seg[i]){t-=seg[i];i++}
      const u=seg[i]?Math.min(1,t/seg[i]):0, a=pts[i], b=pts[i+1];
      out.push([a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u,r0+(r1-r0)*(k/n)]);
    }
    return out;
  }
  toW=p=>new THREE.Vector3((p[0]-.5)*2,(p[1]-.5)*2,(p[2]-.5)*2);

  // coroa em lâmina (incisivo): fileiras de esferas, larga na incisal, estreita na cervical
  function blade(k){
    const out=[];
    for(let y=.60;y<=.845;y+=.02){
      const t=(y-.60)/.245;                       // 0 cervical → 1 incisal
      const half=(.05+.032*t)*(k<1?.9:1);       // meia largura M-D
      const r=(.036-.016*t)*k;                    // espessura V-L
      const zc=.505+.012*(1-t);                   // palatina mais volumosa na cervical
      for(let x=-half;x<=half+1e-6;x+=.016) out.push([.5+x,y,zc,r]);
    }
    if(k===1) out.push([.5,.625,.55,.036]);       // cíngulo
    return out;
  }
  /* ---------- modelos (coordenadas no cubo 0–1; z < 0,5 = vestibular) ---------- */
  MODELS={
    molar:{
      enamel:[].concat(
        [[.40,.68,.43,.075],[.49,.68,.42,.075],[.58,.68,.43,.075],[.40,.68,.57,.075],[.49,.68,.58,.075],[.58,.68,.57,.075]],
        [[.39,.75,.41,.05],[.50,.755,.40,.05],[.61,.74,.43,.048],[.40,.76,.59,.05],[.57,.76,.59,.05]],
        [[.42,.62,.5,.065],[.5,.62,.5,.065],[.58,.62,.5,.065]]
      ),
      dentin:[].concat(
        [[.41,.67,.45,.062],[.49,.67,.44,.062],[.57,.67,.45,.062],[.41,.67,.55,.062],[.49,.67,.56,.062],[.57,.67,.55,.062]],
        [[.40,.72,.43,.035],[.50,.725,.42,.035],[.60,.715,.45,.033],[.41,.73,.57,.035],[.56,.73,.57,.035]],
        [[.43,.60,.5,.06],[.5,.585,.5,.065],[.57,.60,.5,.06]],
        chain([[.42,.60,.475],[.40,.40,.475],[.425,.19,.48]],.042,.018),
        chain([[.42,.60,.525],[.40,.40,.525],[.425,.19,.52]],.042,.018),
        chain([[.58,.60,.48],[.595,.40,.48],[.605,.20,.485]],.04,.018),
        chain([[.58,.60,.52],[.595,.40,.52],[.605,.20,.515]],.04,.018)
      ),
      pulp:[].concat(
        chain([[.43,.645,.5],[.57,.645,.5]],.034,.034,.01),
        [[.41,.69,.455,.02],[.50,.695,.45,.02],[.41,.69,.545,.02],[.56,.69,.545,.02]],
        chain([[.42,.63,.47],[.403,.40,.468],[.425,.21,.475]],.021,.011,.008),
        chain([[.42,.63,.53],[.403,.40,.532],[.425,.21,.525]],.021,.011,.008),
        chain([[.58,.63,.5],[.595,.40,.5],[.605,.22,.5]],.024,.012,.008)
      ),
      bone:{y0:.10,y1:.555,x:[.24,.76],z:[.33,.67]},
      gum:{y0:.535,y1:.60,x:[.23,.77],z:[.31,.69]},
      labels:[
        {t:'Esmalte',p:[.39,.77,.41],l:'enamel'},
        {t:'Dentina',p:[.36,.56,.46],l:'dentin'},
        {t:'Raiz mesial',p:[.39,.33,.47],l:'dentin'},
        {t:'Raiz distal',p:[.62,.33,.47],l:'dentin'},
        {t:'Câmara pulpar',p:[.5,.645,.5],l:'pulp',cut:true},
        {t:'Canal mesiolingual',p:[.41,.42,.532],l:'pulp',cut:true},
        {t:'Canal distal',p:[.596,.42,.5],l:'pulp',cut:true},
        {t:'Furca',p:[.5,.535,.47],l:'dentin'},
        {t:'Osso alveolar',p:[.72,.30,.33],l:'bone'},
        {t:'Gengiva',p:[.74,.59,.31],l:'gum'}
      ],
      facts:['Geralmente 3 canais: mesiovestibular (MV), mesiolingual (ML) e distal (D). Pode haver um 4º (distolingual).','Raiz mesial curva para distal; a distal é mais reta.','Abertura coronária trapezoidal, com base maior para mesial.','O corte mostra a câmara pulpar ampla e os cornos pulpares sob as cúspides.']
    },
    incisivo:{
      enamel:blade(1),
      dentin:[].concat(blade(.78),[[.5,.62,.51,.045]],chain([[.5,.60,.51],[.5,.40,.505],[.505,.17,.5]],.05,.02)),
      pulp:[].concat(
        chain([[.475,.745,.507],[.525,.745,.507]],.011,.011,.005),
        chain([[.5,.745,.507],[.5,.62,.512]],.014,.022,.006),
        chain([[.5,.62,.51],[.5,.40,.505],[.505,.19,.5]],.024,.01,.008)
      ),
      bone:{y0:.10,y1:.555,x:[.36,.64],z:[.40,.62]},
      gum:{y0:.535,y1:.61,x:[.35,.65],z:[.385,.635]},
      labels:[
        {t:'Esmalte',p:[.42,.86,.5],l:'enamel'},
        {t:'Borda incisal',p:[.58,.87,.5],l:'enamel'},
        {t:'Cíngulo',p:[.5,.62,.585],l:'enamel'},
        {t:'Dentina',p:[.445,.70,.47],l:'dentin'},
        {t:'Raiz',p:[.47,.35,.5],l:'dentin'},
        {t:'Câmara pulpar',p:[.5,.68,.51],l:'pulp',cut:true},
        {t:'Canal radicular',p:[.5,.36,.505],l:'pulp',cut:true},
        {t:'Ápice',p:[.505,.155,.5],l:'dentin'},
        {t:'Osso alveolar',p:[.63,.30,.40],l:'bone'},
        {t:'Gengiva',p:[.64,.60,.385],l:'gum'}
      ],
      facts:['Canal único, amplo, geralmente reto.','Coroa achatada no sentido vestíbulo-lingual, com cíngulo na face palatina.','Abertura coronária triangular, com base voltada para a incisal.','Corno pulpar vai em direção à borda incisal: cuidado no preparo.']
    }
  };
  }
  const NOMES={molar:'1º molar inferior',incisivo:'Incisivo central superior'};
  const CORES={enamel:'#F4F1E8',dentin:'#E9CF96',pulp:'#D9535E',bone:'#CDBB95',gum:'#EE9AA8'};
  const ROTULO={enamel:'Esmalte',dentin:'Dentina',pulp:'Polpa e canais',bone:'Osso',gum:'Gengiva'};

  function mount(box, modelos){
    modelos=(modelos&&modelos.length)?modelos:['molar'];
    box.classList.add('v3d');
    box.innerHTML='<div class="v3d-stage"><div class="v3d-load">Carregando modelo 3D…</div>'
      +'<div class="v3d-views"><button type="button" data-v="vest">Vestibular</button><button type="button" data-v="prox">Proximal</button><button type="button" data-v="ocl">Oclusal</button><button type="button" data-spin aria-pressed="false">Girar</button></div>'
      +'<span class="v3d-hint">Arraste para girar · role ou pince para zoom</span></div>'
      +'<div class="v3d-ctrl">'
      +(modelos.length>1?'<div class="v3d-models">'+modelos.map((m,i)=>'<button type="button" data-m="'+m+'" aria-pressed="'+(i===0)+'">'+NOMES[m]+'</button>').join('')+'</div>':'')
      +'<div class="v3d-layers">'+Object.keys(ROTULO).map(k=>'<label><input type="checkbox" data-l="'+k+'"'+(k==='bone'||k==='gum'?'':' checked')+'><i style="background:'+CORES[k]+'"></i>'+ROTULO[k]+'</label>').join('')
      +'<label><input type="checkbox" data-l="labels" checked><i class="lb"></i>Rótulos</label></div>'
      +'<label class="v3d-cut">Corte <input type="range" min="0" max="100" value="0" aria-label="Profundidade do corte"><b>0%</b></label></div>';
    const stage=box.querySelector('.v3d-stage');
    load().then(()=>start(box,stage,modelos)).catch(()=>{box.querySelector('.v3d-load').textContent='Não foi possível carregar o 3D neste navegador.'});
  }

  function start(box,stage,modelos){
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.localClippingEnabled=true; renderer.outputEncoding=THREE.sRGBEncoding;
    stage.prepend(renderer.domElement);
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(35,1,0.05,50);
    camera.position.set(0.35,0.3,-3.4);
    const controls=new THREE.OrbitControls(camera,renderer.domElement);
    controls.enableDamping=true; controls.dampingFactor=.08; controls.minDistance=1.2; controls.maxDistance=7; controls.autoRotateSpeed=1.6;
    scene.add(new THREE.HemisphereLight(0xffffff,0x8a7a66,.75));
    const key=new THREE.DirectionalLight(0xffffff,.75); key.position.set(-2,3,-3); scene.add(key);
    const rim=new THREE.DirectionalLight(0xffffff,.35); rim.position.set(3,1,3); scene.add(rim);
    camera.add(new THREE.PointLight(0xffffff,.25)); scene.add(camera);
    const clip=new THREE.Plane(new THREE.Vector3(0,0,1),10);
    const mat=(c,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.55,metalness:0,side:THREE.DoubleSide,clippingPlanes:[clip]},o||{}));
    const MATS={enamel:mat(0xF4F1E8,{roughness:.28}),dentin:mat(0xE9CF96,{roughness:.6}),pulp:mat(0xD9535E,{roughness:.5}),
      bone:mat(0xCDBB95,{transparent:true,opacity:.42,depthWrite:false,roughness:.9}),gum:mat(0xEE9AA8,{transparent:true,opacity:.5,depthWrite:false,roughness:.7})};
    const group=new THREE.Group(); scene.add(group);
    const meshes={}; let labels=[];
    const Lc=k=>box.querySelector('[data-l="'+k+'"]');
    const cut=box.querySelector('.v3d-cut input'), cutV=box.querySelector('.v3d-cut b');
    function boxMesh(b,m){const lo=toW([b.x[0],b.y0,b.z[0]]),hi=toW([b.x[1],b.y1,b.z[1]]);const g=new THREE.BoxGeometry(hi.x-lo.x,hi.y-lo.y,hi.z-lo.z);const me=new THREE.Mesh(g,m);me.position.set((hi.x+lo.x)/2,(hi.y+lo.y)/2,(hi.z+lo.z)/2);me.renderOrder=2;return me}
    function build(name){
      while(group.children.length) group.remove(group.children[0]);
      const M=MODELS[name];
      if(!cache[name]) cache[name]={enamel:field(M.enamel),dentin:field(M.dentin),pulp:field(M.pulp)};
      ['pulp','dentin','enamel'].forEach(k=>{meshes[k]=new THREE.Mesh(cache[name][k],MATS[k]);group.add(meshes[k])});
      meshes.bone=boxMesh(M.bone,MATS.bone); meshes.gum=boxMesh(M.gum,MATS.gum); group.add(meshes.bone,meshes.gum);
      group.position.y=-.05;
      labels.forEach(o=>o.el.remove());
      labels=M.labels.map(L=>{const el=document.createElement('div');el.className='v3d-lbl';el.textContent=L.t;stage.appendChild(el);return{el,L,v:toW(L.p)}});
      layers();
    }
    function layers(){['enamel','dentin','pulp','bone','gum'].forEach(k=>{if(meshes[k])meshes[k].visible=Lc(k).checked})}
    box.querySelectorAll('[data-l]').forEach(i=>i.addEventListener('change',layers));
    cut.addEventListener('input',()=>{const v=+cut.value;cutV.textContent=v+'%';clip.constant=v===0?10:1-v/100});
    box.querySelectorAll('[data-m]').forEach(b=>b.addEventListener('click',()=>{box.querySelectorAll('[data-m]').forEach(x=>x.setAttribute('aria-pressed',x===b));build(b.dataset.m)}));
    let tween=null;
    box.querySelectorAll('[data-v]').forEach(b=>b.addEventListener('click',()=>{const P={vest:[.35,.3,-3.4],prox:[-3.4,.3,.05],ocl:[.01,3.4,-.35]}[b.dataset.v];tween={from:camera.position.clone(),to:new THREE.Vector3(...P),t:0};controls.target.set(0,0,0)}));
    const spin=box.querySelector('[data-spin]');
    spin.addEventListener('click',()=>{controls.autoRotate=!controls.autoRotate;spin.setAttribute('aria-pressed',controls.autoRotate)});
    function resize(){const r=stage.getBoundingClientRect();renderer.setSize(r.width,r.height,false);camera.aspect=r.width/Math.max(1,r.height);camera.updateProjectionMatrix()}
    const ro=new ResizeObserver(resize); ro.observe(stage);
    const tmp=new THREE.Vector3(); let alive=true;
    function loop(){
      if(!document.body.contains(box)){alive=false;ro.disconnect();renderer.dispose();return}
      if(tween){tween.t=Math.min(1,tween.t+.06);const e=1-Math.pow(1-tween.t,3);camera.position.lerpVectors(tween.from,tween.to,e);if(tween.t>=1)tween=null}
      controls.update(); renderer.render(scene,camera);
      const show=Lc('labels').checked, r=stage.getBoundingClientRect();
      labels.forEach(o=>{const on=Lc(o.L.l).checked, need=o.L.cut&&+cut.value<40&&Lc('enamel').checked;
        tmp.copy(o.v).add(group.position).project(camera);
        const vis=show&&on&&!need&&tmp.z<1; o.el.hidden=!vis; if(!vis)return;
        o.el.style.left=((tmp.x+1)/2*r.width)+'px'; o.el.style.top=((1-tmp.y)/2*r.height)+'px'});
      requestAnimationFrame(loop);
    }
    setTimeout(()=>{build(modelos[0]);resize();const l=box.querySelector('.v3d-load');if(l)l.remove();loop()},20);
  }
  window.Atlas3D={mount};
})();
