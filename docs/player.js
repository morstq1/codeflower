(() => {
  'use strict';
  const get = id=>document.getElementById(id);
  const scene=get('scene'), stage=get('stage'), finish=get('finish'), code=get('code');
  const query=new URLSearchParams(location.search);
  const hash=new URLSearchParams(location.hash.slice(1));
  const telegram=window.Telegram?.WebApp;
  const launch=query.get('tgWebAppStartParam') || telegram?.initDataUnsafe?.start_param ||
    new URLSearchParams(hash.get('tgWebAppData') || '').get('start_param') ||
    hash.get('gift') || query.get('flower') || 'lilies';
  const match=/^(rose|stem|lilies)(?:_([\w-]{1,480}))?$/.exec(launch);
  const kind=match?.[1] || 'lilies';
  const lily=kind==='lilies', stem=kind==='stem';
  const names={rose:'Роза',stem:'Роза на стебле',lilies:'Сияющие лилии'};
  const defaultWish='Пусть сегодняшний день станет чуть теплее.';
  let wish='';
  if(match?.[2]) {
    try {
      const bytes=Uint8Array.from(atob(match[2].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      wish=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').trim();
      if(Array.from(wish).length>120) wish='';
    } catch { /* a bad or incomplete link opens the standard card */ }
  }
  document.title=names[kind]+' · CodeFlower';
  stage.setAttribute('aria-label',names[kind]+' из светящихся букв');
  get('filename').textContent=lily?'lilies_gift.js':stem?'rose_stem.js':'rose_gift.js';
  get('wish').textContent=wish || 'Пусть согревает.';
  const handle=window.codeFlowerName;
  if(/^[a-zA-Z0-9_]{5,32}$/.test(handle)){
    get('bot').textContent='@'+handle;
    get('bot').href='https://t.me/'+handle;
    get('bot').hidden=false;
  }
  function load(src){
    return new Promise(resolve=>{
      const s=document.createElement('script');
      s.src=src; s.onload=s.onerror=resolve;
      document.head.append(s);
    });
  }
  function setupTelegram(tg) {
    if(!tg) return;
    tg.ready?.(); tg.expand?.();
    if(tg.isVersionAtLeast?.('6.9')) {
      tg.setHeaderColor?.('#000000'); tg.setBackgroundColor?.('#000000');
    }
    if(tg.isVersionAtLeast?.('7.10')) tg.setBottomBarColor?.('#000000');
    get('bot').addEventListener('click',e=>{
      if(tg.openTelegramLink){e.preventDefault();tg.openTelegramLink(get('bot').href);}
    });
  }
  if(telegram) setupTelegram(telegram);
  else if(hash.has('tgWebAppVersion') || window.TelegramWebviewProxy || window.webkit?.messageHandlers?.performAction){
    load('https://telegram.org/js/telegram-web-app.js').then(()=>setupTelegram(window.Telegram?.WebApp));
  }
  // The code panel is a miniature, scrolling retelling of the animation.
  const part=lily?'bouquet':'rose';
  const src=[
    'const '+part+' = await load("'+(lily?'glowing_lilies':stem?'rose_stem':'rose')+'.bin");',
    'const wish = '+JSON.stringify(wish || defaultWish)+';',
    'const letters = [..."'+names[kind].toUpperCase()+'"];',
    'const camera = { distance: 14, pitch: '+(lily?'0.25':stem?'0.18':'1.42')+' };',
    'const petals = '+part+'.points.filter(p => p.material === 1);',
    '',
    'function openPetal(point, t) {',
    '  const { start, end, anchor, position } = point;',
    '  const bloom = smoothstep(start, end, t);',
    '  return mix(anchor, position, bloom);',
    '}',
    '',
    'function '+(lily?'drawLily':'drawRose')+'(time) {',
    '  const angle = time * '+(lily?'0.445':stem?'0.173':'0.025')+';',
    '  const growth = smoothstep(0, '+(lily?'3.5':'32')+', time);',
    '  for (const point of '+part+'.points) {',
    '    const bud = openPetal(point, growth);',
    '    const pos = rotateY(bud, angle);',
    '    const screen = project(pos, camera);',
    '    const ink = illuminate(point.normal, point.color);',
    '    const index = screen.x + 3 * screen.y;',
    '    const letter = letters[index % letters.length];',
    '    drawGlyph(letter, screen, ink);',
    '  }',
    '}',
    '',
    ...(lily?[
      'const paper = fold("pearl", "blush");',
      'await wrap(bouquet, paper);',
      'const ribbon = tieBow("satin");',
      'ribbon.tint = "#ed8296";',
      '',
      'const focus = bouquet.center;',
      'camera.lookAt(focus);',
      'await camera.orbit({ pitch: 1.42 });',
      'const pollen = light("#ffca75");',
      'for (const lily of bouquet.flowers) {',
      '  lily.illuminate(pollen);',
      '}',
      '',
      'await camera.focusOn(ribbon);',
      'await camera.orbit({ pitch: 0.18 });',
      'await camera.zoomOut();',
      ''
    ]:[
      'for (const layer of rose.layers) {',
      '  const edge = light("#ffb4c6");',
      '  layer.unfurl({ slowly: true, edge });',
      '}',
      stem?'camera.lookAt(rose.leaves);':'camera.lookAt(rose.heart);',
      ''
    ]),
    'function scatter(point, t) {',
    '  const delay = 1.6 * point.seed;',
    '  const fade = smoothstep(delay, delay + 1.58, t);',
    '  return point.position.add(point.velocity.scale(fade));',
    '}',
    '',
    'const card = { title: "'+names[kind]+'", wish };',
    'const message = "Нежность в каждом символе.";',
    'await card.show(message);',
    'await '+part+'.release();'
  ];
  // Keep the complete wish visible in the final card. Wrap long lines in the editor.
  let lineNo=0;
  for (const row of src) {
    const chars=Array.from(row);
    do {
      const line=document.createElement('div'), label=document.createElement('span');
      if([4,8,16,19,20,28,33,39,45].includes(lineNo+1))line.className='cool';
      label.textContent=String(++lineNo);
      line.append(label,chars.splice(0,62).join(''));
      code.append(line);
    } while(chars.length);
  }
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp=x=>Math.max(0,Math.min(x,1));
  let model, running=false, elapsed=0, origin=0, frameId=0, drawn=-1, poster=false;
  function paint(time) {
    const progress=clamp((time-.64)/(model.end-2.2));
    code.style.transform='translate3d(0,'+(-progress*(lineNo-6.12)/lineNo*100)+'%,0)';
    const display=lily?[[6.2,11],[29,34.8],[50.8,56.5]]:[[13.7,18.3],[27.2,32]];
    const alpha=Math.max(...display.map(([a,b])=>clamp((time-a)*1.8)*clamp((b-time)*1.8)));
    get('poem').style.opacity=alpha;
    stage.style.opacity=clamp(1.0-(time-model.end+1.1)/1.1);
    model.draw(time);
  }
  function animate(now){
    const t=Math.max(0,(now-origin)*.001);
    if(t>=model.end) {
      running=false;
      stage.hidden=true; finish.hidden=false;
      if(document.activeElement===scene)get('again').focus({preventScroll:true});
      return;
    }
    if(now-drawn>=32 || drawn===-1){
      paint(t); drawn=now;
    }
    frameId=requestAnimationFrame(animate);
  }
  function pause(user) {
    if(!running)return;
    elapsed=performance.now()-origin;
    running=false;
    cancelAnimationFrame(frameId);
    if(user) showPlay();
  }
  function showPlay() {
    scene.querySelector('.play').hidden=false;
    scene.setAttribute('aria-label','Воспроизвести анимацию');
  }
  function play(reset=false) {
    if(!model || running) return;
    if(reset || poster) { elapsed=0; poster=false; }
    scene.querySelector('.play').hidden=true;
    scene.setAttribute('aria-label','Приостановить анимацию');
    stage.hidden=false; finish.hidden=true;
    origin=performance.now()-elapsed;
    running=true; drawn=-1;
    frameId=requestAnimationFrame(animate);
  }
  scene.addEventListener('click',()=> running?pause(true):play());
  get('again').addEventListener('click',()=>play(true));
  let auto=false;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){auto=running;pause(false);}
    else if(auto){auto=false;play();}
  });
  async function begin(){
    if(lily && !window.lilyLight) await load('lilies.js');
    model=FlowerModel.create(get('flower'),kind,window.lilyLight);
    if(motion){
      poster=true;paint(lily?18:30);showPlay();
    } else if(document.hidden) auto=true;
    else play();
  }
  begin();
})();
