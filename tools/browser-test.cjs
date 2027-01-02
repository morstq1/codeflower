// Optional integration test. Install Playwright separately or use an existing installation.
// No Telegram requests, no credentials. Runs a full real-time cycle of all three gifts.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const {appHandler,contextFor}=await import('../server.mjs');
  const {answer}=await import('../bot/gifts.mjs');
  const ctx=contextFor({username:'TestFlowerBot',has_main_web_app:true,supports_inline_queries:true},'https://example.org/');
  const server=require('node:http').createServer(appHandler(ctx));
  const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/';
  const unexpected=[];
  try {
    const wish='С теплом, <Лена>! 🌷';
    const cards=answer({id:'i',query:wish,offset:''},ctx).results;
    await Promise.all(cards.map(async(card,i)=>{
      const url=new URL(card.reply_markup.inline_keyboard[0][0].url);
      const data=url.searchParams.get('startapp');
      const [width,height]=[[390,844],[432,691],[360,780]][i];
      const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true});
      page.on('pageerror',e=>unexpected.push(e.message));
      page.on('response',r=>{if(r.status()>=400)unexpected.push(r.url()+' '+r.status());});
      await page.route('**/*',route=>{
        if(route.request().url().startsWith(base))return route.continue();
        unexpected.push('Unexpected request');return route.abort();
      });
      await page.addInitScript(()=>{
        window.tgEvents=[];
        window.Telegram={WebApp:{
          ready:()=>tgEvents.push('ready'), expand:()=>tgEvents.push('expand'),
          isVersionAtLeast:()=>true, setHeaderColor:c=>tgEvents.push(c),
          setBackgroundColor:c=>tgEvents.push(c),setBottomBarColor:c=>tgEvents.push(c)
        }};
        const raf=window.requestAnimationFrame.bind(window);
        window.framesSeen=0;
        window.requestAnimationFrame=fn=>raf(t=>{window.framesSeen++;fn(t);});
      });
      const began=Date.now();
      await page.goto(base+'?tgWebAppStartParam='+data);
      await page.waitForFunction(()=>window.framesSeen>=4);
      assert.equal(await page.textContent('#filename'),['rose_gift.js','lilies_gift.js','rose_stem.js'][i]);
      assert.equal(await page.textContent('#wish'),wish);
      assert.deepEqual(await page.evaluate(()=>tgEvents),['ready','expand','#000000','#000000','#000000']);
      assert.equal(await page.getAttribute('#bot','href'),'https://t.me/TestFlowerBot');
      await page.waitForTimeout(3800);
      assert.ok(await page.evaluate(()=>{
        const cv=document.querySelector('canvas'), ctx=cv.getContext('2d');
        const pixels=ctx.getImageData(0,0,cv.width,cv.height).data;
        let points=0;
        for(let i=0;i<pixels.length;i+=4) if(pixels[i]+pixels[i+1]+pixels[i+2]>180)points++;
        return points>3000 && !document.querySelector('#finish').offsetWidth &&
          document.querySelector('.editor').getBoundingClientRect().bottom<=innerHeight+1;
      }));
      if(i===2){
        await page.tap('#scene');
        await page.waitForSelector('.play',{state:'visible'});
        const pos=await page.evaluate(()=>document.querySelector('#code').style.transform);
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(()=>document.querySelector('#code').style.transform),pos);
        await page.tap('#scene');
        await page.waitForSelector('.play',{state:'hidden'});
      }
      await page.waitForSelector('#again',{state:'visible',timeout:70000});
      const took=(Date.now()-began)/1000;
      const duration=i===1?60:36;
      assert.ok(took>=duration-.25 && took<duration+7,took+' seconds');
      console.log(card.title, took,'s;',await page.evaluate(()=>framesSeen),'animation frames');
      await page.tap('#again');
      await page.waitForSelector('#stage',{state:'visible'});
      assert.equal(await page.isVisible('#finish'),false);
      await page.close();
    }));
    const reduced=await browser.newPage({reducedMotion:'reduce'});
    await reduced.goto(base+'#gift=stem');
    await reduced.waitForSelector('.play',{state:'visible'});
    assert.equal(await reduced.textContent('#filename'),'rose_stem.js');
    await reduced.click('#scene');
    await reduced.waitForSelector('.play',{state:'hidden'});
    await reduced.close();
    assert.deepEqual(unexpected,[]);
    console.log('Passed: inline launch, motion, timing, message, pause, replay, reduced motion.');
  }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
