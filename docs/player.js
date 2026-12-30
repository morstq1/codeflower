(() => {
  'use strict';
  const get = id=>document.getElementById(id);
  const scene=get('scene'), stage=get('stage'), finish=get('finish'), code=get('code');
  const seek=get('seek'), toggle=get('toggle'), timeLabel=get('elapsed');
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const names={rose:'Роза',stem:'Роза на стебле',lilies:'Сияющие лилии'};
  const defaultWish=get('draft').placeholder;
  const clamp=x=>Math.max(0,Math.min(x,1));
  const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0');
  let model=null, preview=false, running=false, origin=0, frameId=0, drawn=-1, position=0;
  let restartOnPlay=false, resumeWhenVisible=false, resumeAfterDrag=false, dragging=false;
  let active=true;
  let generation=0, lines=0, captions=[], lightsRequest;

  function setupCode(kind,wish) {
    code.replaceChildren();
    const lily=kind==='lilies', stem=kind==='stem';
    get('filename').textContent=lily?'lilies_gift.js':stem?'rose_stem.js':'rose_gift.js';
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
    return lineNo;
  }
  function setIcon(icon,label) {
    toggle.querySelector('use').setAttribute('href','#'+icon);
    toggle.setAttribute('aria-label',label);
    scene.querySelector('.play').hidden=running;
    scene.setAttribute('aria-label',running?'Приостановить анимацию':'Воспроизвести анимацию');
  }
  function showTime(t) {
    if(!preview) return;
    if(!dragging) seek.value=String(t);
    const pretty=clock(t);
    if(timeLabel.textContent!==pretty)timeLabel.textContent=pretty;
    seek.setAttribute('aria-valuetext',pretty+' из '+clock(model.end));
    seek.style.setProperty('--fraction',String(clamp(t/model.end)*100)+'%');
  }
  function paint(time) {
    position=time;
    const progress=clamp((time-.64)/(model.end-2.2));
    code.style.transform='translate3d(0,'+(-progress*(lines-6.12)/lines*100)+'%,0)';
    const alpha=Math.max(...captions.map(([a,b])=>clamp((time-a)*1.8)*clamp((b-time)*1.8)));
    get('poem').style.opacity=alpha;
    stage.style.opacity=clamp((model.end-time)/1.1);
    model.draw(time);
    showTime(time);
  }
  function end() {
    stopClock();
    position=model.end;
    stage.hidden=true; finish.hidden=false;
    setIcon('repeat','Смотреть ещё раз');
    showTime(position);
    if(document.activeElement===scene)get('again').focus({preventScroll:true});
  }
  function animate(now){
    if(!model || !running)return;
    const t=Math.max(0,(now-origin)*.001);
    if(t>=model.end) return end();
    if(now-drawn>=32 || drawn===-1){
      paint(t); drawn=now;
    }
    frameId=requestAnimationFrame(animate);
  }
  function stopClock() {
    running=false;
    cancelAnimationFrame(frameId);
    frameId=0;
  }
  function pause() {
    if(!running)return;
    stopClock();
    setIcon('play','Продолжить');
  }
  function play(reset=false) {
    if(!model || running) return;
    if(reset || restartOnPlay || position>=model.end)position=0;
    restartOnPlay=false;
    stage.hidden=false; finish.hidden=true;
    running=true; drawn=-1;
    setIcon('pause','Пауза');
    origin=performance.now()-position*1000;
    frameId=requestAnimationFrame(animate);
  }
  function switchState() {
    if(running)pause(); else play();
  }
  function jumpTo(time) {
    if(!model || !preview)return;
    restartOnPlay=false;
    if(time>=model.end) return end();
    stage.hidden=false; finish.hidden=true;
    paint(time);
    if(running)origin=performance.now()-time*1000;
    setIcon(running?'pause':'play',running?'Пауза':'Продолжить');
    scene.querySelector('.play').hidden=dragging || running;
  }
  scene.addEventListener('click',switchState);
  toggle.addEventListener('click',switchState);
  get('again').addEventListener('click',()=>play(true));
  seek.addEventListener('pointerdown',e=>{
    if(!model || !preview)return;
    seek.setPointerCapture?.(e.pointerId);
    dragging=true;
    resumeAfterDrag=running;
    pause();
  });
  seek.addEventListener('input',()=>jumpTo(seek.valueAsNumber));
  function release(){
    if(!dragging || !model)return;
    dragging=false;
    if(resumeAfterDrag && position<model.end) play();
    else if(position<model.end) setIcon('play','Продолжить');
    resumeAfterDrag=false;
  }
  seek.addEventListener('lostpointercapture',release);
  seek.addEventListener('pointercancel',release);
  seek.addEventListener('change',release);
  function syncActivity(){
    if(document.hidden || !active){
      if(running) {resumeWhenVisible=true;pause();}
    }
    else if(resumeWhenVisible){resumeWhenVisible=false;play();}
  }
  function setActive(value){active=value;syncActivity();}
  document.addEventListener('visibilitychange',syncActivity);
  function lightData() {
    if(!lightsRequest)lightsRequest=new Promise(resolve=>{
      const script=document.createElement('script');
      script.src='lilies.js';
      script.onload=script.onerror=resolve;
      document.head.append(script);
    });
    return lightsRequest;
  }
  function close() {
    // Invalidate a pending lily download before switching to a different flower.
    generation++;
    stopClock();
    model=null;
    position=0;
    resumeWhenVisible=resumeAfterDrag=restartOnPlay=dragging=false;
    stage.hidden=finish.hidden=get('loading').hidden=true;
    get('viewer').hidden=true;
  }
  function setPreview(asPreview) {
    preview=asPreview;
    get('viewer').classList.toggle('preview',preview);
    get('navigation').hidden=get('transport').hidden=!preview;
    if(model && preview)showTime(position);
  }
  async function open(kind,wish,asPreview) {
    close();
    const session=generation;
    setPreview(asPreview);
    const lily=kind==='lilies';
    document.title=names[kind]+' · CodeFlower';
    stage.setAttribute('aria-label',names[kind]+' из светящихся букв');
    get('viewer').hidden=false;
    get('wish').textContent=wish || 'Пусть согревает.';
    lines=setupCode(kind,wish);
    captions=lily?[[6.2,11],[29,34.8],[50.8,56.5]]:[[13.7,18.3],[27.2,32]];
    toggle.disabled=seek.disabled=true;
    seek.value='0';
    seek.style.setProperty('--fraction','0%');
    timeLabel.textContent='0:00';
    get('duration').textContent=clock(lily?60:36);
    if(lily && !window.lilyLight) {
      get('loading').hidden=false;
      await lightData();
    }
    if(session!==generation)return;
    get('loading').hidden=true;
    model=FlowerModel.create(get('flower'),kind,lily?window.lilyLight:null);
    toggle.disabled=seek.disabled=false;
    seek.max=String(model.end);
    get('duration').textContent=clock(model.end);
    if(motion.matches){
      stage.hidden=false;
      paint(lily?18:30);
      restartOnPlay=true;
      setIcon('play','Воспроизвести с начала');
    } else if(document.hidden || !active) resumeWhenVisible=true;
    else play();
  }
  window.FlowerPlayer={open,close,setActive,setPreview};
})();
