import { createHash } from 'node:crypto';

export const gifts = [
  { id: 'rose', title: 'Роза', hint: 'Медленно раскрывается крупным планом · 36 с' },
  { id: 'lilies', title: 'Букет лилий', hint: 'Поворот, вид сверху и атласный бант · 1 мин' },
  { id: 'stem', title: 'Роза на стебле', hint: 'От бутона до распустившейся розы · 36 с' }
];
export const greeting = 'Пусть сегодняшний день станет чуть теплее.';
export const placeholder = 'Выберите цветок или напишите пожелание';
const previewOff = { is_disabled: true };

// Optional text travels with the link. Limit both its UTF-8 bytes and code points.
// It is visible to anyone who can read the message and is never logged by the bot.
export function clean(text='') {
  const value = text.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().normalize('NFC');
  if (Array.from(value).length <= 120 && Buffer.byteLength(value) <= 360) return value;
  let result='';
  const parts=new Intl.Segmenter('ru',{granularity:'grapheme'}).segment(value);
  for(const {segment} of parts) {
    if(Array.from(result+segment).length>119 || Buffer.byteLength(result+segment)>357) break;
    result+=segment;
  }
  return result.trimEnd()+'…';
}
export function payload(id, wish) {
  return wish ? id+'_'+Buffer.from(wish).toString('base64url') : id;
}
export function giftUrl(context,id,wish) {
  if(context.app==null)throw Error('Для отправки подарков подключите Mini App в Telegram.');
  return 'https://t.me/'+context.username+context.app+'?startapp='+payload(id,wish);
}
function content(wish) {
  return {
    message_text: 'CodeFlower\n'+(wish || greeting),
    entities: [{type:'bold',offset:0,length:10}],
    link_preview_options:previewOff
  };
}
// A plain @username query still offers all three flowers. After previewing
// a particular one, switchInlineQuery prefixes its title to narrow the results.
export function readSelection(input='') {
  const value=input.trim();
  const choice=gifts.find(g=>value==='['+g.title+']' || value.startsWith('['+g.title+'] '));
  return {choice,wish:clean(choice ? value.slice(choice.title.length+2) : value)};
}
export function answer(query,context) {
  const {choice,wish}=readSelection(query.query);
  const gallery=new URL(context.base);
  gallery.searchParams.set('from','inline');
  if(choice) gallery.searchParams.set('pick',choice.id);
  if(wish) gallery.searchParams.set('note',Buffer.from(wish).toString('base64url'));
  return {
    inline_query_id: query.id, is_personal:true, cache_time: wish || !context.canSend?0:30, next_offset:'',
    button:{text:'Посмотреть цветы', web_app:{url:gallery.href}},
    // Keep the preview available during setup, but never send a website or a dead link.
    results: query.offset || !context.canSend ? [] : (choice?[choice]:gifts).map(({id,title,hint})=>{
      const key=createHash('sha256').update(payload(id,wish)).digest('hex').slice(0,20);
      return {
        type:'article', id:id+'-'+key, title,
        description: wish || hint,
        thumbnail_url:context.base+id+'.jpg', thumbnail_width:320, thumbnail_height:320,
        input_message_content:content(wish),
        // web_app is only permitted in a private bot conversation. A direct
        // Mini App link correctly opens from an inline message in another chat.
        reply_markup:{inline_keyboard:[[{text:'Открыть подарок',url:giftUrl(context,id,wish)}]]}
      };
    })
  };
}
export function personal(message,context) {
  const command=(message.text || '').trim().split(/\s/)[0].split('@')[0].toLowerCase();
  const id=command.slice(1);
  if(command.startsWith('/') && gifts.some(g=>g.id===id)) {
    const {message_text, ...fields}=content();
    return {chat_id:message.chat.id, text:message_text, ...fields,
      reply_markup:{inline_keyboard:[[{text:'Открыть подарок',web_app:{url:context.base+'?flower='+id}}]]}};
  }
  return {
    chat_id:message.chat.id,
    text:[
      'Посмотрите, как распускаются цветы из букв, и добавьте своё пожелание.',
      context.canSend
        ? 'Чтобы отправить подарок, выберите чат или введите @'+context.username+' и пробел в переписке с получателем.'
        : 'Сейчас доступен предпросмотр. Отправка появится после настройки бота.'
    ].join('\n\n'),
    reply_markup:{inline_keyboard:[
      [{text:'Посмотреть цветы',web_app:{url:context.base}}],
      ...(context.canSend?[[{text:'Выбрать чат',switch_inline_query:''}]]:[])
    ]}
  };
}
export function route(update,context) {
  if(update.inline_query) return ['answerInlineQuery',answer(update.inline_query,context)];
  const message=update.message;
  if(message?.chat?.type==='private' && message.text && !message.from?.is_bot)
    return ['sendMessage',personal(message,context)];
  return null;
}
