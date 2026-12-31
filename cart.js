/* Garage Istanbul – no sale, payment, customer, or vehicle writes. */
(() => {
  'use strict';
  const key='barkod-sepeti';
  const $=name=>document.getElementById('kc'+name);
  const view=document.getElementById('cartView');
  const tl=new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'});
  const money=n=>tl.format(n/100);
  const price=p=>p.cents?money(p.cents):'Fiyat yok';
  const logged=()=>!!currentProfile && !!migrationToken() && document.getElementById('globalLoginOverlay').classList.contains('hidden');
  const permitted=()=>logged() && canOpenView(key);
  const uid=()=>String(currentProfile?.id||'');
  const storage=id=>'kf.pending.cart.v1.'+id;
  const wake=()=>{if(activeView!==key)openView(key);};
  const defaultHint='Sonraki ürünü doğrudan okut. Aynı barkod adedi artırır.';
  const status=(s,level='')=>{$('Msg').textContent=s;$('Msg').dataset.level=level;};
  const elements=(tag,cls,text)=>{
    const node=document.createElement(tag);node.className=cls;if(text!==undefined)node.textContent=text;return node;
  };
  function button(text,action,cls='',disabled=false,label){
    const el=elements('button',cls,text);el.type='button';el.disabled=disabled;el.onclick=action;
    if(label)el.setAttribute('aria-label',label);
    return el;
  }
  let s;
  function reset(){
    document.querySelector('dialog.gr-ask[open]')?.close('no');
    s={uid:uid(),rows:[],queue:[],working:false,pick:null,pending:null,confirming:false,issues:[],blocked:false};
    $('Code').value='';status(defaultHint);draw();
  }
  const idFor=()=>storage(s.uid);
  const canWrite=()=>permitted() && uid()===s.uid && !s.blocked && !s.pending && !s.confirming;
  const locked=()=>!canWrite() || !!s.pick || !!s.queue.length || s.working;
  const bad=p=>p.missing || !Number.isSafeInteger(p.quantity) || p.quantity<1 || p.quantity>p.available;
  const shelf=p=>p.location || 'Konumsuz';
  const api='/api/kasaflow/barcode-cart/';
  async function request(op,body) {
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),20000);
    try{
      const response=await apiFetch(api+op,{method:'POST',body,signal:controller.signal});
      if(response?.status!=='ok')throw Error('Beklenmeyen yanıt.');
      return response;
    } finally {clearTimeout(timer);}
  }
  function explain(err){
    if(err.status===404)return 'Barkod sepeti API’si bulunamadı. VDS yamasını kontrol edin.';
    if([400,403,409].includes(err.status))return err.message;
    return 'Sunucuya ulaşılamadı. İnterneti ve VDS yamasını kontrol edin.';
  }
  const pendingText=()=>`KF-${s.pending.request_id.slice(0,8).toUpperCase()} onayının sonucu bekleniyor. Durumu kontrol et. Gerekirse aynı kodla tekrar dene.`;
  function draw(){
    const rows=s.rows;
    const busy=locked();
    const units=rows.reduce((n,p)=>n+p.quantity,0);
    const value=rows.reduce((n,p)=>n+p.quantity*p.cents,0);
    const noPrice=rows.some(p=>!p.cents);
    const invalid=rows.some(bad)||!Number.isSafeInteger(value);
    $('Rows').replaceChildren();
    $('Badge').textContent=String(units);$('Badge').hidden=!units;
    $('Count').textContent=rows.length?'· '+rows.length+' satır':'';
    $('Units').textContent=String(units);$('LineCount').textContent=String(rows.length);
    $('Total').textContent=Number.isSafeInteger(value)?money(value):'—';
    $('TotalLabel').textContent=noPrice?'Fiyatı olanların toplamı':'Toplam';
    const warnings=[];
    if(invalid)warnings.push('İşaretli satırları düzelt veya kaldır.');
    if(noPrice)warnings.push('Fiyatı eksik ürünler rezerve edilir. Toplama yalnızca fiyatı olanlar dahildir.');
    if(s.pending)warnings.push(pendingText());
    if(s.blocked)warnings.push('Bekleyen işlem kontrol edilemedi. Yöneticiyle görüşün.');
    $('Warn').textContent=warnings.join(' ');$('Warn').hidden=!warnings.length;
    $('Clear').disabled=busy || !rows.length;
    $('Reserve').disabled=s.pending?s.confirming||!permitted()||s.blocked:busy||invalid||!rows.length;
    $('Reserve').textContent=s.confirming?'Kontrol ediliyor…':s.pending?'Aynı onayı tekrar dene':'Onayla ve rezerve et';
    $('Refresh').disabled=s.pending?s.confirming:busy||!rows.length;
    $('Refresh').textContent=s.pending?'Onay durumunu kontrol et':'Fiyat ve stok yenile';
    $('Code').disabled=!canWrite();
    $('Form').querySelector('button').disabled=!canWrite();
    if(!rows.length){
      const blank=elements('div','kc-empty');
      blank.append(elements('b','','Sepet boş'),elements('span','','Barkod okuttuğunda ürün ve satış fiyatı burada görünür.'));
      $('Rows').append(blank);
    }
    for(const p of rows){
      const line=elements('article','kc-row');
      const info=elements('div','kc-product'),details=elements('div','');
      details.append(elements('div','kc-title',p.name||p.barcode));
      const detail=[p.brand,p.vehicle].filter(Boolean).join(' · ');
      if(detail)details.append(elements('div','kc-meta',detail));
      const meta=elements('div','kc-meta',`${p.barcode} · Raf ${shelf(p)}`+(s.pending?'':` · Kullanılabilir ${p.available}`));
      if(p.multiple&&!s.pending)meta.append(button('Başka raftan ekle',()=>enqueue(p.barcode,true),'kc-other',busy));
      details.append(meta);
      info.append(details,elements('strong','kc-sum',p.cents?money(p.quantity*p.cents):'—'));
      const controls=elements('div','kc-controls'),step=elements('div','kc-step');
      const qty=elements('input','');
      qty.type='number';qty.inputMode='numeric';qty.min='1';qty.max=String(p.available);qty.step='1';qty.value=p.quantity;
      qty.setAttribute('aria-label',p.barcode+' adedi');qty.disabled=busy||p.missing;
      const update=n=>{
        if(locked())return;
        if(!Number.isSafeInteger(n)||n<1||n>p.available){qty.value=p.quantity;status(`Geçerli adet 1–${p.available}. Satırı kaldırmak için Sil’i kullan.`,'error');return;}
        p.quantity=n;status(defaultHint);draw();
      };
      qty.onchange=()=>update(Number(qty.value));
      qty.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();qty.blur();}};
      step.append(button('−',()=>update(p.quantity-1),'',busy||p.quantity<=1||p.missing,p.barcode+' bir azalt'),qty,
        button('+',()=>update(p.quantity+1),'',busy||p.quantity>=p.available||p.missing,p.barcode+' bir artır'));
      controls.append(step,elements('div','kc-qtyprice',price(p)+' / adet'),
        button('Sil',()=>{if(!locked()){s.rows=s.rows.filter(x=>x!==p);status('Satır kaldırıldı.');draw();}},'kc-delete',busy,p.barcode+' satırını sil'));
      line.append(info,controls);
      if(!s.pending&&bad(p))line.append(elements('div','kc-bad',p.missing?'Ürün artık bu barkodla erişilebilir değil.':'Bu rafta yeterli stok yok.'));
      $('Rows').append(line);
    }
    const pick=$('Picker');pick.replaceChildren();pick.hidden=!s.pick;
    if(s.pick) {
      pick.append(elements('strong','',s.pick[0].barcode+' · Ürün ve raf seç'));
      for(const p of s.pick){
        const left=p.available-count(p);
        const row=button('',()=>{if(!canWrite())return;s.pick=null;add(p,true);drain();},'kc-choice',left<1);
        const text=elements('span','',p.name+' · '+shelf(p));
        text.append(elements('small','',[p.brand,p.vehicle,'Eklenebilir '+Math.max(left,0)].filter(Boolean).join(' · ')));
        row.append(text,elements('b','',price(p)));pick.append(row);
      }
      pick.append(button('Bu okumayı atla',()=>{s.pick=null;status('Okuma atlandı.');draw();drain();},'kc-quiet'));
    }
  }
  const count=p=>s.rows.find(r=>r.id===p.id)?.quantity||0;
  function issue(message){
    s.issues.push(message);
    status(message,'error');
  }
  function add(p,multiple){
    const old=s.rows.find(r=>r.id===p.id);
    if(old && (old.barcode!==p.barcode || old.location!==p.location || old.cents!==p.cents)){
      old.missing=true;issue('Barkod, raf veya fiyat değişti. Önce sepeti yenile.');draw();return;
    }
    if(count(p)>=p.available){
      if(old)old.available=p.available;
      issue(`${p.barcode} · Bu rafta başka kullanılabilir ürün yok.`);draw();return;
    }
    if(!old&&s.rows.length>=100){issue('Bir sepet en fazla 100 satır olabilir.');return;}
    const line={...p,quantity:count(p)+1,multiple};
    if(old)s.rows.splice(s.rows.indexOf(old),1);
    s.rows.unshift(line);
    status(`${p.name} · ${shelf(p)} · ${line.quantity} adet`,'ok');draw();
  }
  async function drain(){
    if(s.working||s.pick||!canWrite())return;
    const state=s;
    state.working=true;draw();
    try{
      while(s===state && s.queue.length && canWrite() && !s.pick){
        const {code,force}=s.queue.shift();
        status(`${code} aranıyor…`);
        try{
          const result=await request('lookup',{user_id:state.uid,codes:[code]});
          if(s!==state||!canWrite())return;
          const found=result.products.filter(p=>p.barcode===code);
          if(!found.length){issue(code+' bulunamadı veya kategori iznin yok.');continue;}
          const existing=found.filter(p=>count(p)>0);
          if(found.length===1)add(found[0],false);
          else if(!force && existing.length===1 && count(existing[0])<existing[0].available)add(existing[0],true);
          else {
            s.pick=found;status('Birden fazla eşleşme var. Raf seçilene kadar yeni okutmalar sırada bekler.');
            view.scrollTop=0;
          }
        }catch(err){if(s!==state)return;issue(code+' · '+explain(err));}
      }
    }finally{
      if(s===state){
        s.working=false;
        if(!s.pick && s.issues.length){status(s.issues.slice(-4).join('  •  '),'error');s.issues=[];}
        draw();
      }
    }
  }
  function enqueue(raw,force=false){
    if(!permitted()){showToast('Barkod Sepeti sekme iznin yok.');return;}
    wake();
    if(!canWrite()){status(s.pending?pendingText():'Onay devam ediyor.','error');return;}
    const code=String(raw).trim().replace(/\s+/g,'');
    if(!code || code.length>128 || /(.)\1{19}/u.test(code)){status('Barkodu kontrol et.','error');return;}
    if(s.queue.length>=100){status('Okuma sırası doldu. Bekleyip tekrar okut.','error');return;}
    $('Code').value='';$('Code').blur();view.scrollTop=0;
    s.queue.push({code,force});
    if(s.pick)status('Raf seçimini bekleyen okuma sayısı '+s.queue.length);
    drain();
  }
  async function refresh(){
    if(s.pending)return send(true);
    if(locked()||!s.rows.length)return;
    const state=s;s.working=true;draw();status('Fiyat ve stoklar kontrol ediliyor…');
    try{
      const {products}=await request('lookup',{user_id:s.uid,codes:[...new Set(s.rows.map(p=>p.barcode))]});
      if(state!==s||!canWrite())return;
      s.rows=s.rows.map(row=>{
        const p=products.find(p=>p.id===row.id && p.barcode===row.barcode);
        return p?{...p,quantity:row.quantity,multiple:products.filter(x=>x.barcode===row.barcode).length>1}:{...row,missing:true};
      });
      status('Güncel raf, fiyat ve adetleri onaylamadan önce kontrol et.','ok');
    }catch(err){if(state===s)status(explain(err),'error');}
    finally{if(state===s){s.working=false;draw();drain();}}
  }
  function restore(pending){
    s.pending=pending;
    s.rows=pending.items.map(p=>({...p,available:p.quantity,name:'Bekleyen işlem'}));
    status(pendingText(),'error');draw();
  }
  function recover(){
    try{
      const pending=JSON.parse(localStorage.getItem(idFor()));
      if(!pending)return false;
      if(pending.user_id!==s.uid || !Array.isArray(pending.items) || !pending.items.length || typeof pending.request_id!=='string')throw Error();
      restore(pending);return true;
    }catch{s.blocked=true;draw();return false;}
  }
  function release(id){
    if(JSON.parse(localStorage.getItem(idFor()))?.request_id===id)localStorage.removeItem(idFor());
    s.pending=null;
  }
  async function send(statusOnly){
    if(!permitted()||s.confirming||s.blocked||!s.pending)return;
    const state=s,body=s.pending;
    s.confirming=true;draw();status(statusOnly?'Onay durumu sorgulanıyor…':'Ürünler ayrılıyor…');
    try{
      const receipt=await request(statusOnly?'status':'reserve',body);
      if(state!==s)return;
      if(!receipt.found || receipt.request_id!==body.request_id){
        status('Kayıt henüz doğrulanamadı. Aynı onayı tekrar deneyebilirsin.','error');return;
      }
      release(body.request_id);s.rows=[];view.scrollTop=0;
      const msg=`${receipt.reference} · ${receipt.units} adet rezerve edildi. Fiziksel stok değişmedi.`;
      status(msg,'ok');showToast(msg);
    }catch(err){
      if(s!==state)return;
      if(!statusOnly && [400,403,409].includes(err.status)){
        release(body.request_id);
        status(explain(err),'error');
      }else status('Onay sonucu alınamadı. '+explain(err),'error');
    }finally{if(state===s){s.confirming=false;draw();}}
  }
  async function reserve(){
    if(s.pending)return send(false);
    if(locked()||!s.rows.length||s.rows.some(bad))return;
    const items=s.rows.map(({id,barcode,quantity,cents,location})=>({id,barcode,quantity,cents,location}));
    const total=items.reduce((n,x)=>n+x.quantity*x.cents,0);
    if(!Number.isSafeInteger(total))return;
    const question=`${items.reduce((n,p)=>n+p.quantity,0)} adet ürün GarageFlow’da rezerve edilsin mi?\n${items.some(x=>!x.cents)?'Fiyatı eksik satırlar da ayrılacak. Bilinen toplam':'Toplam'} ${money(total)}\nStok çıkışı yapılmaz.`;
    const current=s;
    if(!await GarageReader.ask('Rezervasyon onayı',question,'Rezerve et'))return;
    if(s!==current || locked() || s.uid!==uid())return;
    if(recover()){send(true);return;}
    if(s.blocked)return;
    const body={user_id:s.uid,request_id:crypto.randomUUID(),items};
    try{localStorage.setItem(idFor(),JSON.stringify(body));}
    catch{return status('İşlem kodu saklanamadığı için onay gönderilmedi.','error');}
    s.pending=body;send(false);
  }
  $('Form').onsubmit=e=>{e.preventDefault();enqueue($('Code').value);};
  $('Clear').onclick=async()=>{
    const current=s;
    if(!locked() && await GarageReader.ask('Sepeti boşalt','Tüm ürünler bu sepetten kaldırılsın mı?','Sepeti boşalt') && s===current && !locked()){
      s.rows=[];status(defaultHint);draw();
    }
  };
  $('Reserve').onclick=reserve;
  $('Refresh').onclick=refresh;
  const reader=GarageReader.mount({
    host:'kasaReader',frame,allowed:logged,inputs:['kcCode'],notice:msg=>activeView===key?status(msg,'error'):showToast(msg),
    onRead:code=>enqueue(code)
  });
  $('Device').onclick=()=>{if(canOpenView('ayarlar')){openView('ayarlar');reader.open();}};
  function visible(){
    $('DeviceName').textContent=reader.active()||'Okuyucu kapalı';
    $('Device').classList.toggle('off',!reader.active());$('Device').disabled=!canOpenView('ayarlar');
    draw();
  }
  window.KasaCart={visible,refresh,reset,
    enter(){reset();if(permitted() && recover()){wake();send(true);}}
  };
  window.addEventListener('storage',event=>{
    if(event.key===MIGRATION_TOKEN_KEY && logged()){
      reset();showLogin('Oturum başka bir sekmede değişti. Yeniden giriş yap.');
    }else if(event.key===MIGRATION_TOKEN_KEY && !migrationToken() && currentProfile)showLogin('Oturum kapatıldı.');
  });
  reset();
})();
