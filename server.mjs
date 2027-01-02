import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {api,setup,startPolling,setGalleryMenu} from './bot/client.mjs';

export function webAddress(raw) {
  let url;
  try {url=new URL(raw);} catch {throw Error('Задайте WEBAPP_URL=https://ваш-домен/');}
  if(url.protocol!=='https:' || url.username || url.password || url.search || url.hash ||
     ['localhost','127.0.0.1','[::1]','0.0.0.0'].includes(url.hostname))
    throw Error('Для Telegram нужен публичный WEBAPP_URL по HTTPS без параметров.');
  if(!url.pathname.endsWith('/')) url.pathname+='/';
  return url.href;
}
export function contextFor(bot,base,shortName='') {
  if(!/^[a-zA-Z0-9_]{5,32}$/.test(bot.username))throw Error('У бота нет корректного username.');
  if(shortName && !/^[a-zA-Z0-9_]{3,30}$/.test(shortName))throw Error('Проверьте APP_SHORT_NAME.');
  const app=shortName?'/'+shortName:(bot.has_main_web_app?'':null);
  return {username:bot.username,base,app,canSend:app!==null && Boolean(bot.supports_inline_queries)};
}

const mime = {js:'text/javascript; charset=utf-8',html:'text/html; charset=utf-8',
  css:'text/css; charset=utf-8',jpg:'image/jpeg',webp:'image/webp'};
export function appHandler(context) {
  const prefix=new URL(context.base).pathname;
  const files=new Map();
  for(const name of ['index.html','model.js','lilies.js','player.js','style.css','gallery.css','gallery.js','config.js','rose.webp','stem.webp','lilies.webp','rose.jpg','stem.jpg','lilies.jpg']){
    const data=name==='config.js'?Buffer.from('window.codeFlowerName='+JSON.stringify(context.username)+
      ';window.codeFlowerCanSend='+Boolean(context.canSend)+';'):
      readFileSync(new URL('./web/'+name,import.meta.url));
    const type=mime[name.split('.').pop()];
    files.set(name,{data,type,gz:!type.startsWith('image/')&&data.length>500?gzipSync(data):null});
  }
  return (req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; script-src 'self' https://telegram.org; object-src 'none'; form-action 'none'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org");
    if(!['GET','HEAD'].includes(req.method)) {res.writeHead(405,{'Allow':'GET, HEAD'});return res.end();}
    const path=req.url.split('?')[0];
    if(path==='/healthz' || path===prefix+'healthz'){
      res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('ok');
    }
    if(prefix!=='/' && path===prefix.slice(0,-1)){
      res.writeHead(308,{Location:prefix+req.url.slice(path.length)});return res.end();
    }
    const key=path.startsWith(prefix)?path.slice(prefix.length):path.slice(1);
    const file=files.get(key||'index.html');
    if(!file) {res.writeHead(404);return res.end('Not found');}
    const useGzip=file.gz && /\bgzip\b/.test(req.headers['accept-encoding']||'');
    const data=useGzip?file.gz:file.data;
    if(useGzip)res.setHeader('Content-Encoding','gzip');
    res.writeHead(200,{'Content-Type':file.type,'Content-Length':data.length,'Vary':'Accept-Encoding',
      'Cache-Control':file.type.startsWith('image/')?'public, max-age=3600':'no-cache'});
    res.end(req.method==='HEAD'?undefined:data);
  };
}
async function main(){
  const preview=process.argv.includes('--preview'), configure=process.argv.includes('--setup');
  if(!preview && existsSync('.env')) process.loadEnvFile('.env');
  const controller=new AbortController();
  const {signal}=controller;
  const call=preview?null:api(process.env.BOT_TOKEN,signal);
  const base=preview?'http://localhost/':webAddress(process.env.WEBAPP_URL);
  const me=preview?null:await call('getMe');
  if(!preview && process.argv.includes('--menu')) {
    await setGalleryMenu(call,base);
    console.log('Кнопка «Цветы» добавлена в меню @'+me.username+'.');
    return;
  }
  if(configure && !preview) {
    await setup(call,base);
    console.log('Готово. Меню, Inline Mode, имя, команды и аватар установлены для @'+me.username+'.');
    console.log('В @BotFather укажите для Main Mini App адрес '+base);
    return;
  }
  const context=preview?{base,username:''}:contextFor(me,base,process.env.APP_SHORT_NAME);
  if(me){
    const hook=await call('getWebhookInfo');
    if(hook.url)throw Error('Уже задан webhook. Он сохранён. Для long polling используйте свободного бота.');
    if(!me.supports_inline_queries)console.warn('Включите Inline Mode через @BotFather → /setinline или npm run setup.');
    if(context.app===null)console.warn('Подключите Main Mini App в @BotFather и перезапустите бота. До этого доступен только предпросмотр.');
  }
  const port=Number(process.env.PORT||3000);
  const host=preview?'127.0.0.1':process.env.HOST||'127.0.0.1';
  const server=createServer(appHandler(context));
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,host,ok);});
  console.log('CodeFlower · '+(preview?'http://127.0.0.1:'+port:base+' · @'+me.username));
  function stop(){controller.abort();server.close();}
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  if(call) {
    try {await startPolling(call,context,signal);}
    finally {stop();}
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
