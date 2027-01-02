(() => {
  'use strict';
  const get=id=>document.getElementById(id);
  const gallery=get('gallery'), draft=get('draft'), choose=get('choose');
  const options=Array.from(document.querySelectorAll('.option'));
  const player=window.FlowerPlayer;
  const query=new URLSearchParams(location.search);
  const hash=new URLSearchParams(location.hash.slice(1));
  const init=new URLSearchParams(hash.get('tgWebAppData') || '');
  const fromInline=query.get('from')==='inline';
  const native=window.Telegram?.WebApp;
  const start=query.get('tgWebAppStartParam') || native?.initDataUnsafe?.start_param ||
    init.get('start_param') || hash.get('gift') || query.get('flower') || '';
  const delivery=/^(rose|stem|lilies)(?:_([\w-]{1,480}))?$/.exec(start);
  const handle=window.codeFlowerName;
  let telegram=null, active=null, note='', pushed=false, previousTop=0;
  let backButton=null, mainButton=null, asGift=false;

  function decode(encoded) {
    if(!encoded || !/^[\w-]{1,480}$/.test(encoded))return '';
    try {
      const bytes=Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      const text=normalize(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      return Array.from(text).length<=120?text:'';
    } catch {return '';}
  }
  function normalize(value) {
    return value.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').trim().normalize('NFC');
  }
  function updateDraft(){
    let length=0, bytes=0, valid='';
    const encoder=new TextEncoder();
    const segments=typeof Intl.Segmenter==='function'
      ? new Intl.Segmenter('ru',{granularity:'grapheme'}).segment(draft.value)
      : Array.from(draft.value,c=>({segment:c}));
    for(const {segment} of segments){
      const size=Array.from(segment).length, cost=encoder.encode(segment).length;
      if(length+size>120 || bytes+cost>360)break;
      valid+=segment; length+=size; bytes+=cost;
    }
    if(draft.value!==valid)draft.value=valid;
    get('counter').textContent=length+' / 120';
  }
  function label(button){return button.querySelector('strong').textContent;}
  function chooseChat() {
    if(!active || asGift || !window.codeFlowerCanSend || !telegram?.switchInlineQuery)return;
    const selection='['+label(active)+']'+(note?' '+note:'');
    try {
      // Prepare a query. Only tapping the result in Telegram sends the card.
      if(fromInline)telegram.switchInlineQuery(selection);
      else telegram.switchInlineQuery(selection,['users','groups']);
    } catch {
      const warning=get('share-error');
      warning.textContent='В чате наберите @'+handle+' и пробел, затем выберите цветок.';
      warning.hidden=false;
    }
  }
  function syncControls() {
    const canShare=active && !asGift && window.codeFlowerCanSend && telegram?.isVersionAtLeast?.('6.7') &&
      typeof telegram.switchInlineQuery==='function';
    const text=fromInline?'Вернуться в чат':'Выбрать чат';
    if(mainButton) {
      try {
        if(canShare)mainButton.setParams({
          text,color:'#ff99bb',text_color:'#260b16',is_active:true,is_visible:true
        });
        else mainButton.hide();
      } catch { mainButton=null; }
    }
    choose.hidden=!canShare || Boolean(mainButton);
    choose.querySelector('span').textContent=text;
    if(backButton) {
      try {
        if(active)backButton.show();
        else backButton.hide();
      } catch { backButton=null; }
    }
    get('back').hidden=Boolean(backButton);
    get('as-gift').hidden=!backButton;
    get('navigation').classList.toggle('native-back',Boolean(backButton));
  }
  function showCollection() {
    const last=active;
    asGift=false;
    active=null;
    player.close();
    document.title='CodeFlower · Выберите цветок';
    gallery.hidden=false;
    gallery.scrollTop=previousTop;
    syncControls();
    last?.focus({preventScroll:true});
  }
  function preview(button,record=true){
    if(active || !button)return;
    note=normalize(draft.value);
    draft.blur();
    previousTop=gallery.scrollTop;
    active=button;
    get('selected').textContent=label(button);
    get('share-error').hidden=true;
    gallery.hidden=true;
    if(record) {
      try {
        history.pushState({flowerPreview:button.dataset.kind},'');
        pushed=true;
      } catch {pushed=false;}
    }
    syncControls();
    player.open(button.dataset.kind,note,true);
    if(!backButton)get('back').focus({preventScroll:true});
  }
  function back(){
    if(!active)return;
    if(asGift){
      asGift=false;
      player.setPreview(true);
      syncControls();
    }
    else if(pushed && history.state?.flowerPreview)history.back();
    else showCollection();
  }
  function setupTelegram(tg){
    if(!tg) return;
    telegram=tg;
    tg.ready?.(); tg.expand?.();
    if(tg.isVersionAtLeast?.('6.9')){
      tg.setHeaderColor?.('#000000'); tg.setBackgroundColor?.('#000000');
    }
    if(tg.isVersionAtLeast?.('7.10'))tg.setBottomBarColor?.('#000000');
    if(tg.isVersionAtLeast?.('8.0')){
      tg.onEvent?.('deactivated',()=>player.setActive(false));
      tg.onEvent?.('activated',()=>player.setActive(true));
      if(tg.isActive===false)player.setActive(false);
    }
    if(!delivery) {
      if(tg.isVersionAtLeast?.('6.1') && tg.BackButton?.onClick) {
        tg.BackButton.onClick(back);
        backButton=tg.BackButton;
      }
      if(tg.isVersionAtLeast?.('6.7') && tg.MainButton?.onClick) {
        tg.MainButton.onClick(chooseChat);
        mainButton=tg.MainButton;
      }
      if(handle && !window.codeFlowerCanSend)
        get('hint').textContent='Отправка появится после настройки бота.';
      syncControls();
    }
  }
  if(/^[a-zA-Z0-9_]{5,32}$/.test(handle)){
    const bot=get('bot');
    bot.textContent='@'+handle;
    bot.href='https://t.me/'+handle;
    bot.hidden=false;
    bot.addEventListener('click',e=>{
      if(telegram?.openTelegramLink){e.preventDefault(); telegram.openTelegramLink(bot.href);}
    });
  }
  // Start links for recipients always bypass the gallery and all sender controls.
  if(delivery){
    player.open(delivery[1],decode(delivery[2]),false);
  }else{
    draft.value=decode(query.get('note'));
    updateDraft();
    draft.addEventListener('input',e=>{if(!e.isComposing)updateDraft();});
    draft.addEventListener('compositionend',updateDraft);
    for(const button of options) {
      const picture=button.querySelector('img');
      picture.src=picture.dataset.art;
      button.addEventListener('click',()=>{
        preview(button);
        if(telegram?.isVersionAtLeast?.('6.1'))telegram.HapticFeedback?.selectionChanged?.();
      });
    }
    get('back').addEventListener('click',back);
    get('as-gift').addEventListener('click',()=>{
      if(!active || !backButton || asGift)return;
      // Reuse the exact delivery layout. Telegram's BackButton restores the controls.
      asGift=true;
      syncControls();
      player.open(active.dataset.kind,note,false);
    });
    window.addEventListener('popstate',event=>{
      const selected=options.find(b=>b.dataset.kind===event.state?.flowerPreview);
      pushed=Boolean(selected);
      if(selected)preview(selected,false);
      else showCollection();
    });
    choose.addEventListener('click',chooseChat);
    showCollection();
    const pick=options.find(b=>b.dataset.kind===query.get('pick'));
    if(pick)preview(pick);
  }
  if(native)setupTelegram(native);
  else if(hash.has('tgWebAppVersion') || window.TelegramWebviewProxy || window.webkit?.messageHandlers?.performAction){
    const sdk=document.createElement('script');
    sdk.src='https://telegram.org/js/telegram-web-app.js';
    sdk.onload=()=>setupTelegram(window.Telegram?.WebApp);
    document.head.append(sdk);
  }
})();
