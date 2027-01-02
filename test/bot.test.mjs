import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {answer, clean, gifts, greeting, giftUrl, route} from '../bot/gifts.mjs';
import {api,setup,setGalleryMenu,startPolling} from '../bot/client.mjs';
import {appHandler,contextFor,webAddress} from '../server.mjs';

const base='https://flowers.example.org/';
const bot={username:'ExampleFlowerBot',has_main_web_app:true,supports_inline_queries:true};
const ctx=contextFor(bot,base);
const query={id:'99',offset:'',query:''};

test('пустой инлайн-запрос возвращает три разных подарка в нужном порядке',()=>{
  const [method,reply]=route({inline_query:query},ctx);
  assert.equal(method,'answerInlineQuery');
  assert.equal(reply.inline_query_id,'99');
  assert.deepEqual(reply.results.map(r=>r.title),['Роза','Букет лилий','Роза на стебле']);
  assert.equal(new Set(reply.results.map(r=>r.id)).size,3);
  assert.equal(reply.is_personal,true);
  reply.results.forEach((card,i)=>{
    const id=gifts[i].id;
    const [[button]]=card.reply_markup.inline_keyboard;
    assert.deepEqual(button,{text:'Открыть подарок',url:'https://t.me/ExampleFlowerBot?startapp='+id});
    assert.equal(card.input_message_content.message_text,'CodeFlower\n'+greeting);
    assert.deepEqual(card.input_message_content.entities,[{type:'bold',offset:0,length:10}]);
    assert.equal(card.thumbnail_url,base+id+'.jpg');
    assert.ok(Buffer.byteLength(card.id)<65);
  });
  assert.equal(answer({...query,offset:'1'},ctx).results.length,0);
});
test('пожелания передаются как текст, сохраняют кириллицу и эмодзи',()=>{
  for(const text of ['<i>Для тебя 🌹</i>', '👨‍👨‍👧‍👦'.repeat(30),'Ш'.repeat(256),'🌷'.repeat(200)]){
    const reply=answer({...query,query:text},ctx);
    assert.equal(reply.cache_time,0);
    for(const result of reply.results) {
      const arg=new URL(result.reply_markup.inline_keyboard[0][0].url).searchParams.get('startapp');
      assert.match(arg,/^[A-Za-z0-9_-]{1,512}$/);
      const decoded=Buffer.from(arg.slice(arg.indexOf('_')+1),'base64url').toString('utf8');
      assert.equal(decoded,clean(text));
      assert.ok(Array.from(decoded).length<=120);
      assert.equal(result.input_message_content.message_text,'CodeFlower\n'+decoded);
      assert.equal(result.input_message_content.parse_mode,undefined);
    }
  }
});
test('до настройки приложения доступен предпросмотр, кнопок с внешним сайтом нет',()=>{
  const disabled=contextFor({...bot,has_main_web_app:false},base);
  assert.throws(()=>giftUrl(disabled,'stem',''),/Mini App/);
  for(const off of [disabled,contextFor({...bot,supports_inline_queries:false},base)]){
    const reply=answer(query,off);
    assert.deepEqual(reply.results,[]);
    assert.equal(reply.cache_time,0);
    assert.equal(reply.button.web_app.url,base+'?from=inline');
    const menu=route({message:{chat:{id:123,type:'private'},text:'/start'}},off)[1];
    assert.deepEqual(menu.reply_markup.inline_keyboard,[[{text:'Посмотреть цветы',web_app:{url:base}}]]);
  }
});
test('именованное приложение и главное приложение открывают подарки через Telegram',()=>{
  const named=contextFor({...bot,has_main_web_app:false},base,'petals');
  assert.equal(named.canSend,true);
  assert.equal(giftUrl(named,'rose',''),'https://t.me/ExampleFlowerBot/petals?startapp=rose');
  for(const context of [ctx,named])for(const gift of answer(query,context).results)
    assert.equal(new URL(gift.reply_markup.inline_keyboard[0][0].url).hostname,'t.me');
  assert.throws(()=>contextFor(bot,base,'name/path'));
  assert.equal(webAddress('https://example.net/gift'),'https://example.net/gift/');
  for (const bad of [undefined,'https://localhost','http://example.org','https://foo@example.net','https://x.net/?secret=1'])assert.throws(()=>webAddress(bad));
});
test('команды для предпросмотра работают только в личном чате с ботом',()=>{
  const cmd=(text,type='private')=>route({message:{chat:{id:3,type},text}},ctx);
  assert.equal(cmd('/start','group'),null);
  for(const command of ['/start','/preview','/preview@ExampleFlowerBot']) {
    assert.deepEqual(cmd(command)[1].reply_markup.inline_keyboard,[
      [{text:'Посмотреть цветы',web_app:{url:base}}],
      [{text:'Выбрать чат',switch_inline_query:''}]
    ]);
  }
  for(const {id} of gifts)assert.equal(cmd('/'+id)[1].reply_markup.inline_keyboard[0][0].web_app.url,base+'?flower='+id);
  assert.equal(route({edited_message:{}},ctx),null);
});
test('установка отправляет фото как JPG, включает inline, не трогает webhook',async()=>{
  const ops=[];
  await setup(async(...args)=>ops.push(args),base);
  assert.deepEqual(ops.map(pair=>pair[0]),['setChatMenuButton','setMySettings','setMyName','setMyCommands','setMyProfilePhoto']);
  assert.equal(ops[0][1].menu_button.web_app.url,base);
  assert.equal(ops[1][1].supports_inline_queries,true);
  assert.ok(ops[3][1].commands.some(item=>item.command==='preview'));
  const photo=ops[4][1];
  assert.equal(JSON.parse(photo.get('photo')).photo,'attach://avatar');
  assert.equal(photo.get('avatar').type,'image/jpeg');
  assert.ok(photo.get('avatar').size>1000);
});
test('настройка только меню не меняет имя, фото или команды существующего бота',async()=>{
  const ops=[];
  const path=base+'mini/';
  await setGalleryMenu(async(...args)=>ops.push(args),path);
  assert.deepEqual(ops,[['setChatMenuButton',{menu_button:{type:'web_app',text:'Цветы',web_app:{url:path}}}]]);
});
test('кнопка над инлайн-результатами сохраняет черновик и открывает галерею',()=>{
  const wish='С днём рождения, Женя! 🌸';
  const reply=answer({...query,query:wish},ctx);
  const target=new URL(reply.button.web_app.url);
  assert.equal(target.origin,new URL(base).origin);
  assert.equal(target.searchParams.get('from'),'inline');
  assert.equal(target.searchParams.has('pick'),false);
  assert.equal(Buffer.from(target.searchParams.get('note'),'base64url').toString('utf8'),wish);
  assert.equal(reply.results.length,3);
  assert.equal(answer(query,ctx).button.web_app.url,base+'?from=inline');
});
test('после предпросмотра выбирается один цветок без служебной подписи в сообщении',()=>{
  for(const gift of gifts){
    for(const text of ['','Для тебя 🌹','[Роза] Одна на миллион!','<em>С любовью!</em>']){
      const prefix='['+gift.title+']';
      const reply=answer({...query,query:prefix+(text?' '+text:'')},ctx);
      assert.equal(reply.results.length,1);
      const item=reply.results[0];
      assert.equal(item.title,gift.title);
      assert.equal(item.input_message_content.message_text,'CodeFlower\n'+(text||greeting));
      assert.equal(item.reply_markup.inline_keyboard[0][0].url,giftUrl(ctx,gift.id,text));
      assert.equal(new URL(reply.button.web_app.url).searchParams.get('pick'),gift.id);
    }
  }
  assert.equal(answer({...query,query:'[Пожелание] Для тебя!'},ctx).results.length,3);
});
test('отмена long polling и подтверждение update_id, в том числе при протухшем запросе',async()=>{
  const controller=new AbortController(), sent=[],offsets=[];
  const mock=async(method,params)=>{
    if(method==='getUpdates'){
      assert.deepEqual(params.allowed_updates,['inline_query','message']);
      offsets.push(params.offset);
      if(offsets.length===1)return [{update_id:41,inline_query:query},{update_id:44,message:{text:'/start',chat:{id:1,type:'private'}}}];
      controller.abort();
      return [];
    }
    sent.push(method);
    if(method==='answerInlineQuery') throw Object.assign(Error('expired'),{status:400});
  };
  await startPolling(mock,ctx,controller.signal,{warn(){}});
  assert.deepEqual(offsets,[0,45]);
  assert.deepEqual(sent,['answerInlineQuery','sendMessage']);
});
test('вторая копия не конкурирует с работающим ботом',async()=>{
  await assert.rejects(startPolling(async()=>{throw Object.assign(Error('conflict'),{status:409});},ctx,new AbortController().signal),/Конфликт/);
});
test('ошибки транспорта не раскрывают токен',async()=>{
  const fake='54321:'+('x'.repeat(35));
  const call=api(fake,undefined,async raw=>{throw Error(raw);});
  await assert.rejects(call('getMe'),e=>!e.message.includes(fake) && !e.message.includes('https:'));
  assert.throws(()=>api('not a token'));
});
test('микросервер публикует только файлы мини-приложения',()=>{
  const app=appHandler(ctx);
  function request(url,method='GET',headers={}) {
    const res={setHeader(){},writeHead(status,values){this.status=status;this.headers=values;},end(body){this.body=body;}};
    app({method,url,headers},res);
    return res;
  }
  assert.equal(request('/?tgWebAppStartParam=stem').status,200);
  assert.equal(request('/healthz').status,200);
  assert.equal(request('/config.js').body.toString(),'window.codeFlowerName="ExampleFlowerBot";window.codeFlowerCanSend=true;');
  for(const p of ['/../.env','/.env','/server.mjs','/bot/client.mjs','/.git/config','/assets/avatar.png','/__proto__'])assert.equal(request(p).status,404);
  assert.equal(request('/','POST').status,405);
  const big=request('/lilies.js','GET',{'accept-encoding':'gzip'});
  assert.ok(big.body.length<1200000);
  for(const {id} of gifts) {
    assert.equal(request('/'+id+'.jpg').headers['Content-Type'],'image/jpeg');
    assert.equal(request('/'+id+'.webp').headers['Content-Type'],'image/webp');
  }
  assert.ok(request('/').body.toString().includes('id="gallery"'));
  for(const path of ['/gallery.js','/gallery.css'])assert.equal(request(path).status,200);
});
test('проверена сетка и длина всех образцов света из референса',()=>{
  const obj={window:{}};
  runInNewContext(readFileSync('web/lilies.js','utf8'),obj);
  const {pixels,width,height,offsets}=obj.window.lilyLight;
  const bytes=Buffer.from(pixels,'base64');
  assert.equal(width*height,9612);
  assert.equal(offsets.at(-1),bytes.length);
  for(let f=0;f<offsets.length-1;f++){
    let p=offsets[f], count=0;
    while(p<offsets[f+1]){
      const cell=bytes[p++];
      const n=(cell%128)+1;
      count+=n;
      if(cell>=128)p+=n;
    }
    assert.equal(p,offsets[f+1]);assert.ok(count<=width*height);
  }
});
