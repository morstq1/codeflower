import {readFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {route, placeholder} from './gifts.mjs';

export class TelegramError extends Error {
  constructor(method,status,retry=0) {
    super('Telegram '+method+' · '+(status || 'сеть недоступна'));
    this.status=status;
    this.retry=retry;
  }
}
export function api(token, signal, request=fetch) {
  if(!/^\d{4,18}:[a-zA-Z0-9_-]{20,128}$/.test(token || '')) throw Error('Проверьте BOT_TOKEN в .env');
  return async (method,params={})=>{
    const form=params instanceof FormData;
    const timeout=AbortSignal.timeout(method==='getUpdates'?45000:15000);
    let response, body;
    try {
      response=await request('https://api.telegram.org/bot'+token+'/'+method,{
        method:'POST',redirect:'error', signal:signal?AbortSignal.any([signal,timeout]):timeout,
        headers:form?{}:{'content-type':'application/json'},
        body:form?params:JSON.stringify(params)
      });
      body=await response.json();
    } catch { throw new TelegramError(method,response?.status || 0); }
    if(!response.ok || !body?.ok)
      throw new TelegramError(method,body?.error_code || response.status,body?.parameters?.retry_after);
    return body.result;
  };
}

export async function setGalleryMenu(call,base) {
  await call('setChatMenuButton',{
    menu_button:{type:'web_app',text:'Цветы',web_app:{url:base}}
  });
}
export async function setup(call,base) {
  await setGalleryMenu(call,base);
  await call('setMySettings',{supports_inline_queries:true,inline_query_placeholder:placeholder});
  await call('setMyName',{name:'CodeFlower'});
  await call('setMyCommands',{commands:[
    {command:'start',description:'Как подарить цветок'},
    {command:'preview',description:'Посмотреть все цветы'},
    {command:'rose',description:'Посмотреть розу сверху'},
    {command:'lilies',description:'Посмотреть букет лилий'},
    {command:'stem',description:'Посмотреть розу на стебле'}
  ]});
  const jpg=await readFile(new URL('../assets/avatar.jpg',import.meta.url));
  const form=new FormData();
  form.set('photo', JSON.stringify({type:'static',photo:'attach://avatar'}));
  form.set('avatar', new Blob([jpg],{type:'image/jpeg'}),'rose.jpg');
  await call('setMyProfilePhoto',form);
}

export async function startPolling(call, context, signal, log=console) {
  let offset=0, backoff=1;
  const allowed_updates=['inline_query','message'];
  while(!signal.aborted){
    try {
      const updates=await call('getUpdates',{offset,timeout:30,allowed_updates,limit:32});
      if(!Array.isArray(updates))throw new TelegramError('getUpdates',502);
      // A slow /start response must not block other users' inline results.
      for(let i=0;i<updates.length;i+=8){
        const batch=updates.slice(i,i+8);
        await Promise.all(batch.map(async update=>{
          const request=route(update,context);
          if(!request)return;
          try { await call(...request); }
          catch(error) {
            if(signal.aborted)return;
            if(error.status===401) throw error;
            if(error.retry>0 && error.retry<=10) {
              await wait(error.retry*1000,undefined,{signal});
              try {await call(...request); return;} catch { /* do not repeat stale queries */ }
            }
            log.warn('Telegram отклонил ответ: '+request[0]+' ('+(error.status||'сеть')+')');
          }
        }));
        for(const update of batch)offset=Math.max(offset,update.update_id+1);
      }
      backoff=1;
    } catch(error) {
      if(signal.aborted)break;
      if(error.status===409)throw Error('Конфликт getUpdates. Остановите вторую копию бота или проверьте webhook.');
      if([401,403,404].includes(error.status))throw Error('Telegram отклонил BOT_TOKEN.');
      const delay=Math.max(backoff,Number(error.retry)||0);
      log.warn('Нет ответа Telegram. Повтор через '+delay+' с.');
      await wait(delay*1000,undefined,{signal}).catch(()=>{});
      backoff=Math.min(backoff*2,30);
    }
  }
}
