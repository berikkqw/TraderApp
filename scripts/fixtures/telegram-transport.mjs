/** Isolated smoke transport. No message or credential leaves this process. */
export function installTelegramTransport() {
  const previous=globalThis.fetch;
  globalThis.__telegramSmoke={posts:[],edits:[],methods:[]};
  globalThis.fetch=async(input,options)=>{
    const url=new URL(String(input));
    if(url.origin!=='https://api.telegram.org')return previous(input,options);
    const method=url.pathname.split('/').at(-1);
    globalThis.__telegramSmoke.methods.push(method);
    let result;
    if(method==='getMe')result={id:123456789,is_bot:true,username:'trader_test_bot'};
    else if(method==='getChat')result={id:-1001234567890,type:'channel',title:'Synthetic signal channel'};
    else if(method==='getChatMember')result={status:'administrator',can_post_messages:true};
    else if(method==='sendMessage'){
      const body=JSON.parse(options.body);globalThis.__telegramSmoke.posts.push(body);
      result={message_id:globalThis.__telegramSmoke.posts.length};
    } else if(method==='editMessageText'){
      const body=JSON.parse(options.body);globalThis.__telegramSmoke.edits.push(body);result={message_id:body.message_id};
    } else throw new Error('Unexpected Telegram method in smoke');
    return new Response(JSON.stringify({ok:true,result}));
  };
}
