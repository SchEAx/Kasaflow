/* Garage İstanbul – USB/Bluetooth HID keyboard reader. No pairing, no network traffic here. */
(() => {
  'use strict';
  const storageKey='garage.hid.profiles.v1';
  const seed={id:'syble',name:'Syble / ATEK AK-T300BT',link:'USB',end:'auto',min:4,gap:55};
  const links=['USB','2.4 GHz','Bluetooth'];
  const ends={auto:'Enter veya Tab',Enter:'Enter',Tab:'Tab',idle:'Son tuş yok',F9:'F9 ile başla, Enter veya Tab ile bitir'};
  const valid=p=>p && typeof p.id==='string' && typeof p.name==='string' && p.name.length<=64 &&
    Object.hasOwn(ends,p.end) && links.includes(p.link) && [35,55,90,135].includes(p.gap) &&
    Number.isInteger(p.min) && p.min>=2 && p.min<=64;
  function read(){
    try{
      const x=JSON.parse(localStorage.getItem(storageKey));
      if(x && Array.isArray(x.list) && x.list.length && x.list.every(valid) && x.list.some(p=>p.id===x.id))return x;
    }catch{}
    return {list:[{...seed}],id:seed.id,on:true};
  }
  const glyph='<svg aria-hidden="true" width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 7V4h4m10 0h4v3M3 17v3h4m10 0h4v-3M6 9v6m3-6v6m3-6v6m4-6v6m2-6v6"/></svg>';
  // A native in-page dialog works inside Hub's cross-origin app frames, too.
  function ask(title,message,action) {
    if(document.querySelector('dialog.gr-ask[open]'))return Promise.resolve(false);
    const box=document.createElement('dialog');
    if(!box.showModal)return Promise.resolve(window.confirm(message));
    box.className='gr-ask';box.setAttribute('aria-labelledby','gr-ask-title');
    box.innerHTML='<h2 id="gr-ask-title"></h2><p></p><div><button type="button" autofocus>Vazgeç</button><button type="button" class="gr-accept"></button></div>';
    box.querySelector('h2').textContent=title;
    box.querySelector('p').textContent=message;
    const buttons=box.querySelectorAll('button');
    buttons[0].onclick=()=>box.close('no');
    buttons[1].textContent=action;
    buttons[1].onclick=()=>box.close('yes');
    return new Promise(resolve=>{
      box.addEventListener('close',()=>{
        const yes=box.returnValue==='yes';box.remove();resolve(yes);
      },{once:true});
      document.body.append(box);
      box.showModal();buttons[0].focus({preventScroll:true});
    });
  }
  window.GarageReader={ask,mount({host,allowed,onRead,notice,inputs=[],frame,block}) {
    const root=document.getElementById(host);
    if(!root) return;
    let config=read(),editing='',timer=0,lastTerm=-Infinity;
    const active=()=>config.list.find(p=>p.id===config.id);
    root.classList.add('gr-reader');
    root.setAttribute('data-tr-uppercase','off');
    root.innerHTML=`<details><summary>${glyph}<span><strong>Barkod okuyucu</strong><small data-reader="status"></small></span><span class="gr-open">⌄</span></summary>
      <div class="gr-body">
      <div class="gr-row"><label class="gr-enable"><input type="checkbox" data-reader="on"> Otomatik okuma</label>
      <button type="button" data-reader="add">＋ Cihaz ekle</button></div>
      <label>Etkin cihaz<select data-reader="pick"></select></label>
      <div class="gr-grid">
        <label>Cihaz adı<input maxlength="64" data-reader="name" autocomplete="off" placeholder="Örn. Kasa 2"></label>
        <label>Bağlantı (klavye modu)<select data-reader="link"></select></label>
        <label>Okuma biçimi<select data-reader="end"></select></label>
        <label>Ortalama tuş aralığı<select data-reader="gap"><option value="35">35 ms · Hızlı</option><option value="55">55 ms · Normal</option><option value="90">90 ms · Yavaş</option><option value="135">135 ms · Çok yavaş</option></select></label>
        <label>En az karakter<input type="number" min="2" max="64" data-reader="min"></label>
      </div>
      <div class="gr-actions"><button type="button" data-reader="save">Kaydet ve kullan</button><button type="button" data-reader="cancel">Vazgeç</button><button type="button" data-reader="remove">Cihazı sil</button></div>
      <div class="gr-test"><b>Okuma testi</b><p>En az karakter, kısa kodları eler. Uzun kodlar kesilmez. Önce ayarları kaydet. Bu bölümü açık tutup barkodu okut. Test sırasında ürün eklenmez ve stok değişmez.</p>
        <output data-reader="result" aria-live="polite">Okutma bekleniyor…</output></div>
      <p>Cihazı bilgisayara veya telefona klavye (HID) olarak bağla. Profil bu uygulamada ve tarayıcıda saklanır. Aynı anda bir profil kullanılır. Normal tarama için yazı alanından çık.</p>
      </div></details>`;
    const get=k=>root.querySelector('[data-reader="'+k+'"]');
    const details=root.querySelector('details');
    const result=s=>{get('result').textContent=s;};
    const option=(k,name,value)=>get(k).add(new Option(name,value));
    links.forEach(s=>option('link',s,s));
    Object.entries(ends).forEach(([k,v])=>option('end',v,k));
    const openTest=()=>details.open && root.getClientRects().length>0;
    function edit(p){
      editing=p.id;
      ['name','end','link','min','gap'].forEach(k=>get(k).value=p[k]);
      get('remove').hidden=!editing||config.list.length===1;
      get('save').textContent=editing?'Kaydet ve kullan':'Cihazı kaydet ve kullan';
    }
    function paint(){
      get('pick').replaceChildren();
      config.list.forEach(p=>option('pick',p.name,p.id));
      get('pick').value=config.id;get('on').checked=!!config.on;
      get('status').textContent=(config.on?'Açık':'Kapalı')+' · '+active().name+' · '+active().link;
      edit(active());
    }
    function save(next){
      reset();
      try{localStorage.setItem(storageKey,JSON.stringify(next));config=next;paint();result('Profil kaydedildi. Test için barkod okutabilirsin.');get('add').focus({preventScroll:true});}
      catch{paint();result('Tarayıcı ayarları saklayamadı. Depolama iznini kontrol et.');}
    }
    get('on').onchange=()=>save({...config,on:get('on').checked});
    get('pick').onchange=()=>save({...config,id:get('pick').value});
    get('add').onclick=()=>{edit({...seed,id:'',name:''});get('name').focus();result('Yeni cihaz için bir ad gir ve kaydet.');};
    get('cancel').onclick=()=>{paint();result('Değişiklikler iptal edildi.');};
    get('save').onclick=()=>{
      const p={id:editing||crypto.randomUUID(),name:get('name').value.trim(),end:get('end').value,
        link:get('link').value,min:Number(get('min').value),gap:Number(get('gap').value)};
      if(!p.name || !valid(p))return result('Bir ad ve 2–64 arasında tam sayı gir.');
      if(config.list.some(x=>x.id!==p.id && x.name===p.name))return result('Bu ad kullanılıyor. Başka bir ad gir.');
      save({list:editing?config.list.map(x=>x.id===editing?p:x):[...config.list,p],id:p.id,on:true});
    };
    get('remove').onclick=async()=>{
      const id=editing;
      if(config.list.length<2||!editing||!await ask('Cihazı sil',active().name+' bu tarayıcıdan kaldırılsın mı?','Sil')||id!==editing)return;
      const list=config.list.filter(p=>p.id!==editing);save({...config,list,id:list[0].id});
    };
    let paused=false,lastKey='',snapshot='',manual=false,buffer='',begin=0,prev=0,armed=false,target=null,maxGap=0,overflow=false;
    function reset(){clearTimeout(timer);paused=false;lastKey='';snapshot='';buffer='';begin=prev=maxGap=0;armed=overflow=manual=false;target=null;}
    function stop(e){e.preventDefault();e.stopImmediatePropagation();}
    function quarantine(e,msg){
      if(e)stop(e);
      if(!paused){
        if(target?.matches?.('input,textarea')&&target.ownerDocument===document){
          target.value=snapshot;target.dispatchEvent(new Event('input',{bubbles:true}));
        }
        if(openTest())result(msg+' · Okuma reddedildi.');else notice(msg+' Okuma iptal edildi. Yeniden okut.');
      }
      reset();paused=true;timer=setTimeout(reset,1600);
    }
    function finalize(end,e){
      if(end==='idle' && lastKey && !manual)return quarantine(null,'Son tuş bırakılmadı.');
      if(!testingGuard())return reset();
      function testingGuard(){return !document.hidden && allowed();}
      const p=active(),code=buffer,startTarget=target;
      const mean=(prev-begin)/Math.max(1,code.length-1);
      // Allow one delayed key during rendering. Never discard the prefix just
      // because a single key was slow, as the tail could be a different SKU.
      const fast=armed || (maxGap<=1400 && (mean<=p.gap || (code.length>=4 && maxGap>=p.gap*2 && (prev-begin-maxGap)/(code.length-2)<=p.gap)));
      const matches=(p.end==='auto'||p.end==='F9')?['Enter','Tab'].includes(end):p.end===end;
      const validBurst=!overflow && code.length>=p.min && fast;
      const testing=openTest();
      const typed=startTarget?.matches?.('input,textarea');
      if(typed&&overflow&&!testing){if(e)stop(e);quarantine(null,'Barkod çok uzun.');return;}
      if(typed && !armed && !testing && (!validBurst || manual)) {reset();return;}
      const consume=!!code && (fast || overflow || code.length>=p.min || armed || testing);
      if(e && consume){stop(e);lastTerm=e.timeStamp;}
      reset();
      if(!code || !allowed() || document.querySelector('dialog.gr-ask[open]'))return;
      if(testing){
        const problem=overflow?'Kod çok uzun':!fast?'Okuyucu hızını düşür':code.length<p.min?'Kod çok kısa':!matches?'Okuma biçimini değiştir':'Okuma başarılı';
        result(`${problem} · ${code} · ${code.length} karakter · ${end==='idle'?'Son tuş yok':end} · ${Math.round(mean)} ms/tuş`);
        return;
      }
      if(!validBurst || !matches) {
        if(consume)notice(overflow?'Barkod en fazla 128 karakter olabilir.':!fast?'Okuma yavaş veya kesintili. Tekrar okut.':code.length<p.min?'Barkod çok kısa.':'Okuyucunun son tuş ayarını kontrol et.');
        return;
      }
      if(block?.(startTarget)){notice('Önce açık işlemi bitir veya kapat.');return;}
      try{Promise.resolve(onRead(code,startTarget)).catch(()=>notice('Barkod işlenemedi. Tekrar okut.'));}
      catch{notice('Barkod işlenemedi. Tekrar okut.');}
    }
    function handle(e){
      if(!e.isTrusted || e.defaultPrevented || !allowed() || document.hidden){reset();return;}
      const p=active(),t=e.target,k=e.key,now=e.timeStamp,testing=openTest();
      if(document.querySelector('dialog.gr-ask[open]') && (k==='Enter' || k==='Tab') && buffer) {
        stop(e);reset();lastTerm=now;return;
      }
      if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing){reset();return;}
      if(k==='Shift'||k==='CapsLock')return;
      if(t?.matches?.('input[type=password], [autocomplete="one-time-code"], [data-sensitive]')){reset();return;}
      if(!config.on&&!testing){reset();return;}
      if((k==='Enter'||k==='Tab')&&!buffer&&now-lastTerm<110){stop(e);return;}
      if(p.end==='F9' && k==='F9'){
        reset();stop(e);armed=true;timer=setTimeout(reset,1800);return;
      }

      const writing=t?.matches?.('input:not([type=button]):not([type=checkbox]):not([type=radio]), textarea, select')||t?.isContentEditable;
      if(!armed && writing && (t.ownerDocument!==document || !inputs.includes(t.id))){reset();return;}
      if(paused){
        if(['Escape','Enter','Tab'].includes(k)){stop(e);lastTerm=now;reset();return;}
        if(k.length===1){quarantine(e,'');return;}
        reset();return;
      }
      if(e.repeat && (k==='Enter'||k==='Tab')){stop(e);reset();return;}
      if(e.repeat&&k.length===1&&(!writing||inputs.includes(t.id)))return quarantine(e,'Tuş tekrarı algılandı.');
      if(!armed && p.end==='F9' && !testing)return;
      if(k==='Enter'||k==='Tab'){
        if(buffer && now-prev<2200)finalize(k,e);
        else reset();
        return;
      }
      if(k.length!==1 || /[\u0000-\u001f\u007f]/.test(k)){reset();return;}
      // Closing a dialog often moves focus from its close button to the page
      // between digits. A focus change within one document must not cut the code.
      if(buffer && (t?.ownerDocument!==target?.ownerDocument || now-prev>2200)){reset();if(p.end==='F9'&&!testing)return;}
      if(armed || testing || (!writing && k===' ' && buffer))stop(e);
      if(!buffer){
        target=t;begin=now;snapshot=writing?t.value||'':'';
        manual=!!(writing && t.value && !armed && t.id==='kcCode' && t.selectionEnd-t.selectionStart!==t.value.length);
      } else maxGap=Math.max(maxGap,now-prev);
      if(buffer.length<128)buffer+=k;else overflow=true;
      if(/(.)\1{19}$/u.test(buffer))return quarantine(e,'Olağandışı karakter tekrarı.');
      lastKey=e.code||k;
      prev=now;clearTimeout(timer);
      if(p.end==='idle')timer=setTimeout(()=>finalize('idle'),1100);
      else if(testing)timer=setTimeout(()=>finalize('idle'),2100);
      else timer=setTimeout(reset,2200);
    }
    const bound=new WeakSet();
    function attach(win){
      try{
        if(!win || bound.has(win.document))return;
        bound.add(win.document);
        win.addEventListener('keydown',handle,true);
        win.addEventListener('keyup',e=>{if(e.isTrusted&&(e.code||e.key)===lastKey)lastKey='';},true);
        win.addEventListener('pointerdown',reset,true);
        win.addEventListener('blur',reset);
        win.document.addEventListener('visibilitychange',reset);
      }catch{/* Embedded modules outside our own origin never receive a listener. */}
    }
    attach(window);
    if(frame){frame.addEventListener('load',()=>attach(frame.contentWindow));attach(frame.contentWindow);}
    root.addEventListener('click',e=>{if(e.target.closest('summary'))reset();});
    window.addEventListener('storage',e=>{if(e.key===storageKey){reset();config=read();paint();}});
    details.addEventListener('toggle',()=>{if(!details.open)result('Okutma bekleniyor…');});
    paint();
    return {active:()=>config.on?active().name:'',reset,open(){details.open=true;root.scrollIntoView({block:'start'});}};
  }};
})();
