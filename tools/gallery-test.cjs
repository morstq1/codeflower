// Exercise the sender and recipient flows locally with an in-memory Telegram stub.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const snapshots=process.env.SNAPSHOT_DIR;
const picture=async(page,name)=>snapshots && page.screenshot({path:path.join(snapshots,name+'.png')});

(async()=>{
  const {appHandler,contextFor}=await import('../server.mjs');
  const {answer,personal,gifts}=await import('../bot/gifts.mjs');
  const ctx=contextFor({username:'TestFlowerBot',has_main_web_app:true,supports_inline_queries:true},'https://example.org/mini/');
  const server=require('node:http').createServer(appHandler(ctx));
  const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/mini/';
  const local=url=>url.replace(ctx.base,base);
  const errors=[];
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.route('**/*',route=>{
      if(route.request().url().startsWith(base))return route.continue();
      errors.push('Unknown network request');return route.abort();
    });
    await page.addInitScript(()=>{
      window.picks=[];
      window.Telegram={WebApp:{
        isVersionAtLeast:()=>true, ready(){}, expand(){},
        BackButton:{onClick(callback){window.nativeBack=callback;},show(){window.backVisible=true;},hide(){window.backVisible=false;}},
        switchInlineQuery(...args){window.picks.push(args);}
      }};
    });
    const menu=personal({text:'/start',chat:{id:123}},ctx).reply_markup.inline_keyboard[0][0];
    await page.goto(local(menu.web_app.url));
    await page.waitForFunction(()=>[...document.images].every(p=>p.complete&&p.naturalWidth===1080));
    const sizes=[[390,844],[375,667],[320,568],[412,892],[844,390],[1220,860]];
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      assert.equal(await page.locator('.option:visible').count(),3);
      const bounds=await page.evaluate(()=>{
        const g=document.getElementById('gallery');
        return {height:g.clientHeight,scroll:g.scrollHeight,overflow:g.scrollWidth-g.clientWidth,
          clipped:Array.from(g.querySelectorAll('.option,.caption,.caption strong')).some(e=>e.scrollWidth-e.clientWidth>1)};
      });
      assert.equal(bounds.overflow,0);
      assert.equal(bounds.clipped,false);
      console.log('Gallery',width,height,bounds);
      await picture(page,'catalog-'+width);
    }
    await page.setViewportSize({width:390,height:844});
    const note='Для тебя, Маша! <3 🌸';
    await page.fill('#draft','💐'.repeat(150));
    assert.equal(await page.inputValue('#draft'),'💐'.repeat(90));
    await page.fill('#draft',note);
    for(const [i,gift] of gifts.entries()){
      await page.tap('[data-kind="'+gift.id+'"]');
      await page.waitForFunction(()=>document.querySelector('#stage').offsetHeight>0 && !document.querySelector('#seek').disabled);
      assert.equal(await page.textContent('#selected'),gift.title);
      assert.equal(await page.textContent('#wish'),note);
      assert.equal(await page.isVisible('#navigation'),true);
      assert.equal(await page.isVisible('#gallery'),false);
      assert.equal(await page.evaluate(()=>backVisible),true);
      assert.equal(await page.isVisible('#back'),false);
      assert.equal(await page.getAttribute('#seek','max'),i===1?'60':'36');
      await page.tap('#toggle');
      assert.equal(await page.getAttribute('#toggle','aria-label'),'Продолжить');
      const box=await page.locator('#seek').boundingBox();
      await page.touchscreen.tap(box.x+box.width*.5,box.y+box.height*.5);
      assert.ok(Math.abs((await page.inputValue('#seek'))-(i===1?30:18))<1);
      assert.equal(await page.getAttribute('#toggle','aria-label'),'Продолжить');
      await page.locator('#seek').focus();
      await page.keyboard.press('End');
      assert.equal(await page.isVisible('#finish'),true);
      assert.equal(await page.textContent('#wish'),note);
      if(i===0)await picture(page,'final-preview');
      await page.keyboard.press('Home');
      assert.equal(await page.isVisible('#finish'),false);
      await page.locator('#seek').evaluate((el,t)=>{
        el.value=t; el.dispatchEvent(new Event('input',{bubbles:true}));
      },[27,18,31][i]);
      assert.equal(await page.textContent('#elapsed'),'0:'+String([27,18,31][i]));
      await page.tap('#toggle');
      await page.waitForTimeout(330);
      assert.equal(await page.getAttribute('#toggle','aria-label'),'Пауза');
      await picture(page,'preview-'+gift.id);
      if(i===1){
        await page.setViewportSize({width:800,height:390});
        await picture(page,'preview-landscape');
        await page.setViewportSize({width:390,height:844});
      }
      assert.equal((await page.evaluate(()=>picks)).length,i);
      await page.tap('#choose');
      const [input,types]=await page.evaluate(()=>picks.at(-1));
      assert.deepEqual(types,['users','groups']);
      const reply=answer({query:input,id:'preview',offset:''},ctx);
      assert.equal(reply.results.length,1);
      const card=reply.results[0];
      assert.equal(card.title,gift.title);
      assert.equal(card.input_message_content.message_text,'CodeFlower\n'+note);
      if(i===2)await page.goBack();
      else await page.evaluate(()=>nativeBack());
      await page.waitForSelector('#gallery:visible');
      assert.equal(await page.inputValue('#draft'),note);
      assert.equal(await page.evaluate(()=>backVisible),false);
    }
    const inline=answer({query:note,id:'test',offset:''},ctx).button.web_app.url;
    await page.goto(local(inline));
    assert.equal(await page.inputValue('#draft'),note);
    await page.tap('[data-kind=rose]');
    assert.equal(await page.textContent('#choose span'),'Вернуться в чат');
    await page.tap('#choose');
    assert.deepEqual(await page.evaluate(()=>picks),[['[Роза] '+note]]);
    const chosen=answer({query:'[Роза] '+note,id:'i',offset:''},ctx);
    await page.goto(local(chosen.button.web_app.url));
    assert.equal(await page.isVisible('#stage'),true);
    assert.equal(await page.textContent('#selected'),'Роза');
    const data=new URL(chosen.results[0].reply_markup.inline_keyboard[0][0].url).searchParams.get('startapp');
    await page.goto(base+'?tgWebAppStartParam='+data);
    assert.equal(await page.isVisible('#stage'),true);
    for(const id of ['#gallery','#navigation','#transport','#choose'])
      assert.equal(await page.isVisible(id),false);
    assert.equal(await page.textContent('#wish'),note);
    assert.equal(await page.evaluate(()=>document.images[0].hasAttribute('src')),false);
    await page.waitForTimeout(1450);
    await picture(page,'recipient');
    await page.close();

    const offline=await browser.newPage({viewport:{width:375,height:667},reducedMotion:'reduce'});
    await offline.goto(base);
    await offline.click('[data-kind=stem]');
    assert.equal(await offline.isVisible('#choose'),false);
    assert.equal(await offline.isVisible('.play'),true);
    await offline.click('#back');
    await offline.waitForSelector('#gallery:visible');
    await offline.close();

    // A slow bouquet download must not replace the rose chosen in the meantime.
    const slow=await browser.newPage({viewport:{width:375,height:667}});
    slow.on('pageerror',e=>errors.push(e.message));
    let release, requested;
    const gate=new Promise(done=>{release=done;});
    const pending=new Promise(done=>{requested=done;});
    await slow.route('**/lilies.js',async route=>{
      requested();
      await gate;
      return route.continue();
    });
    await slow.goto(base);
    await slow.click('[data-kind=lilies]');
    await pending;
    assert.equal(await slow.isVisible('#loading'),true);
    await slow.click('#back');
    await slow.click('[data-kind=rose]');
    release();
    await slow.waitForFunction(()=>window.lilyLight && document.querySelector('#code').style.transform);
    assert.equal(await slow.textContent('#filename'),'rose_gift.js');
    assert.equal(await slow.getAttribute('#seek','max'),'36');
    await slow.close();
    assert.deepEqual(errors,[]);
    console.log('Passed: gallery, three previews, wish, seek, native back, inline choice and direct gift.');
  }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
