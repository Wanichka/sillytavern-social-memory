import {hash} from './core.js';
import {estimate} from './context.js';
export function profiles(c) {
    return (c.extensionSettings?.connectionManager?.profiles??[])
        .filter(p=>c.CONNECT_API_MAP?.[p.api]?.selected==='openai');
}
export function identify(c,id) {
    if(id) {
        const profile=profiles(c).find(p=>p.id===id);
        if(!profile) throw Error('Select an available Chat Completion profile.');
        return hash(JSON.stringify([profile.id,profile.api,profile.proxy,profile['api-url']]));
    }
    const o=c.chatCompletionSettings;
    if(c.mainApi!=='openai' || !o) throw Error('Select a Chat Completion connection.');
    if(o.chat_completion_source!=='custom' && !o.reverse_proxy) throw Error('Configure a reverse proxy or select a separate profile.');
    return hash(JSON.stringify([o.chat_completion_source,o.reverse_proxy,o.custom_url]));
}
export async function request(c,cfg,batch,signal,resize) {
    if(!cfg.model.trim() || cfg.connection!==identify(c,cfg.profile)) throw Error('Check the model ID and save the connection settings.');
    let messages=batch.messages;
    const overrides={model:cfg.model.trim(),temperature:batch.origin==='recap'||cfg.mode==='observer'?0.1:0.55};
    if(overrides.model==='gemini-4-neon' && (cfg.neonThinking??'low')!=='auto'){
        overrides.reasoning_effort='low';
        if(cfg.profile || c.chatCompletionSettings?.chat_completion_source==='makersuite')
            overrides.social_memory_neon=cfg.neonThinking==='1024'?'1024':'low';
    }
    let prompt=messages.map(m=>m.content).join('\n');
    let counted=await c.getTokenCountAsync?.(prompt).catch(()=>0);
    if(counted>cfg.input && resize && !signal.aborted){
        const budget=Math.floor(cfg.input*cfg.input*0.9/counted);
        Object.assign(batch,resize(budget));
        messages=batch.messages;
        prompt=messages.map(m=>m.content).join('\n');
        counted=await c.getTokenCountAsync(prompt).catch(()=>0);
    }
    if(counted && counted>cfg.input) throw Error('SillyTavern counted '+counted+' tokens. Increase the input budget.');
    if(signal.aborted) throw Error('Request canceled.');
    let raw;
    if(cfg.profile) {
        raw=await c.ConnectionManagerRequestService.sendRequest(cfg.profile,messages,cfg.output,
            {includePreset:false,includeInstruct:false,stream:false,extractData:false,signal},overrides);
    } else {
        const o=c.chatCompletionSettings;
        const data={...overrides,messages,stream:false,max_tokens:cfg.output,chat_completion_source:o.chat_completion_source};
        if(o.chat_completion_source==='custom') {
            data.custom_url=o.custom_url;
            for(const k of ['custom_prompt_post_processing','custom_include_body','custom_exclude_body','custom_include_headers']) data[k]=o[k];
        } else {
            data.reverse_proxy=o.reverse_proxy;
            data.proxy_password=o.proxy_password;
        }
        raw=await c.ChatCompletionService.sendRequest(data,false,signal);
    }
    const content=raw?.choices?.[0]?.message?.content ?? raw?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text).join('') ?? raw?.content;
    if(typeof content!=='string'||!content.trim()) throw Error('The model returned no text. Check the ID, connection and output limit.');
    const usage=raw.usage??raw.usageMetadata??{};
    return {content, input:usage.prompt_tokens??usage.promptTokenCount??(counted||estimate(prompt)),
        output:usage.completion_tokens??usage.candidatesTokenCount??estimate(content)};
}
