// Optional local integration with an unmodified official Telegram Web App SDK.
// Supply a previously downloaded copy via TELEGRAM_SDK_PATH. No real API calls.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {createServer}=require('node:http');
const {chromium}=require('playwright');

(async()=>{
  assert.ok(process.env.TELEGRAM_SDK_PATH,'Set TELEGRAM_SDK_PATH to telegram-web-app.js');
  const sdk=readFileSync(process.env.TELEGRAM_SDK_PATH);
  const {appHandler,contextFor}=await import('../server.mjs');
  const {answer,personal,gifts}=await import('../bot/gifts.mjs');
  const ctx=contextFor({username:'TestFlowerBot',has_main_web_app:true,supports_inline_queries:true},'https://example.org/');
  const server=createServer(appHandler(ctx));
  const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/';
  const launch='#tgWebAppVersion=9.5&tgWebAppPlatform=android&tgWebAppBotInline=1';
  const errors=[];
  try {
    const page=await browser.newPage({viewport:{width:390,height:794},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(10000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(base))return route.continue();
      if(url==='https://telegram.org/js/telegram-web-app.js')
        return route.fulfill({body:sdk,contentType:'text/javascript'});
      errors.push('Unexpected request');return route.abort();
    });
    await page.addInitScript(()=>{
      window.posts=[];
      window.TelegramWebviewProxy={
        postEvent(type,json){window.posts.push({type,data:JSON.parse(json)});}
      };
    });
    const post=type=>page.evaluate(t=>posts.findLast(evt=>evt.type===t)?.data,type);
    const receive=(type,data={})=>page.evaluate(
      ([event,params])=>Telegram.WebView.receiveEvent(event,params),[type,data]);
    async function open(path){
      await page.goto(path);
      await page.waitForFunction(()=>window.posts?.some(evt=>evt.type==='web_app_ready'));
      assert.ok(await page.evaluate(()=>posts.some(evt=>evt.type==='web_app_expand')));
    }
    const note='Для тебя, Маша! 🌸';
    await open(base+launch);
    await receive('viewport_changed',{height:740,is_state_stable:true,is_expanded:true});
    await receive('safe_area_changed',{top:20,right:0,bottom:9,left:0});
    await receive('content_safe_area_changed',{top:32,right:0,bottom:0,left:0});
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body).paddingTop),'52px');
    assert.equal(await page.evaluate(()=>document.body.offsetHeight),740);
    await page.fill('#draft',note);
    await page.tap('[data-kind=stem]');
    assert.equal((await post('web_app_setup_back_button')).is_visible,true);
    const main=await post('web_app_setup_main_button');
    assert.equal(main.text,'Выбрать чат');
    assert.ok(main.is_visible && main.is_active);
    assert.equal(await page.isVisible('#choose'),false);
    assert.equal(await page.isVisible('#back'),false);
    assert.equal(await post('web_app_switch_inline_query'),undefined);
    assert.equal((await post('web_app_trigger_haptic_feedback')).type,'selection_change');
    await receive('visibility_changed',{is_visible:false});
    assert.equal(await page.getAttribute('#toggle','aria-label'),'Продолжить');
    await receive('visibility_changed',{is_visible:true});
    assert.equal(await page.getAttribute('#toggle','aria-label'),'Пауза');
    await receive('main_button_pressed');
    const chosen=await post('web_app_switch_inline_query');
    assert.deepEqual(chosen,{query:'[Роза на стебле] '+note,chat_types:['users','groups']});
    await receive('back_button_pressed');
    await page.waitForSelector('#gallery:visible');
    assert.equal((await post('web_app_setup_main_button')).is_visible,false);
    assert.equal((await post('web_app_setup_back_button')).is_visible,false);
    assert.equal(await page.inputValue('#draft'),note);
    const result=answer({id:'i',query:chosen.query,offset:''},ctx);
    assert.equal(result.results.length,1);
    const gift=new URL(result.results[0].reply_markup.inline_keyboard[0][0].url);
    assert.equal(gift.host,'t.me');
    await open(result.button.web_app.url.replace(ctx.base,base)+launch);
    assert.equal((await post('web_app_setup_main_button')).text,'Вернуться в чат');
    await receive('main_button_pressed');
    assert.deepEqual(await post('web_app_switch_inline_query'),{query:chosen.query,chat_types:[]});
    const init=encodeURIComponent('start_param='+gift.searchParams.get('startapp'));
    await open(base+launch+'&tgWebAppData='+init);
    assert.equal(await page.textContent('#filename'),'rose_stem.js');
    assert.equal(await page.textContent('#wish'),note);
    assert.equal(await page.isVisible('#gallery'),false);
    assert.equal(await page.isVisible('#transport'),false);
    assert.ok(!(await post('web_app_setup_main_button'))?.is_visible);
    assert.equal(await post('web_app_switch_inline_query'),undefined);

    // Compare the same deterministic frame for each of the three launch paths.
    // Reduced motion holds each flower on its poster frame until tapped.
    await page.emulateMedia({reducedMotion:'reduce'});
    const still=async name=>{
      await page.waitForSelector('#scene .play:visible');
      assert.equal(await page.isVisible('#navigation'),false);
      assert.equal(await page.isVisible('#transport'),false);
      assert.ok(!(await post('web_app_setup_main_button'))?.is_visible);
      const path=process.env.SNAPSHOT_DIR && process.env.SNAPSHOT_DIR+'/'+name+'.png';
      return page.screenshot({animations:'disabled',path});
    };
    async function compare(a,b,label) {
      if(a.equals(b))return;
      // Chromium can round a few antialiased pixels on the editor's curved border
      // differently after a layout change. Check decoded pixels, not PNG encoding.
      const {pixels,delta}=await page.evaluate(async images=>{
        const [left,right]=await Promise.all(images.map(async image=>{
          const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
          const frame=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
          const ctx=new OffscreenCanvas(frame.width,frame.height).getContext('2d');
          ctx.drawImage(frame,0,0);
          return ctx.getImageData(0,0,frame.width,frame.height).data;
        }));
        if(left.length!==right.length)throw Error('Different viewport sizes');
        let pixels=0,delta=0;
        for(let i=0;i<left.length;i+=4){
          let d=0;
          for(let j=i;j<i+4;j++)d=Math.max(d,Math.abs(left[j]-right[j]));
          if(d)pixels++;
          delta=Math.max(delta,d);
        }
        return {pixels,delta};
      },[a.toString('base64'),b.toString('base64')]);
      assert.ok(pixels<=32 && delta<=1,label+' changed '+pixels+' pixels by up to '+delta);
    }
    for (const {id,title} of gifts) {
      const chat=personal({text:'/'+id,chat:{id:123}},ctx);
      const testURL=chat.reply_markup.inline_keyboard[0][0].web_app.url;
      await open(testURL.replace(ctx.base,base)+launch);
      const direct=await still(id+'-test');
      const results=answer({id:'i',query:'['+title+']',offset:''},ctx).results;
      const param=new URL(results[0].reply_markup.inline_keyboard[0][0].url).searchParams.get('startapp');
      await open(base+'?tgWebAppStartParam='+param+launch);
      await compare(direct,await still(id+'-gift'),title+' gift');
      await open(base+launch);
      await page.tap('[data-kind="'+id+'"]');
      await page.waitForSelector('#scene .play:visible');
      await page.tap('#as-gift');
      await compare(direct,await still(id+'-native'),title+' preview');
      await receive('back_button_pressed');
      assert.equal(await page.isVisible('#transport'),true);
      assert.equal((await post('web_app_setup_main_button')).is_visible,true);
      await receive('back_button_pressed');
      await page.waitForSelector('#gallery:visible');
      console.log(title,'matches in bot, inline gift and full preview.');
    }
    assert.deepEqual(errors,[]);
    console.log('Passed: official SDK, native buttons, safe areas, haptics, minimize, inline, recipient.');
  }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
