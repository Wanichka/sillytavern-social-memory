import {empty,hash,validate} from './core.js';

export function fileKey(c){
    const id=c.getCurrentChatId?.() || c.chatId;
    if(!id) return '';
    const owner=c.groupId ? 'group:'+c.groupId : c.characters?.[c.characterId]?.avatar || c.name2;
    return owner ? 'social-memory-'+hash(JSON.stringify([owner,id])) : '';
}
export async function read(key,backup=false,signal=AbortSignal.timeout(20000)) {
    const name=key+(backup?'-backup':'')+'.json';
    const response=await fetch('/user/files/'+name,{cache:'no-store',signal});
    if (response.status===404 && !backup) return empty();
    if (!response.ok) throw Error('Could not read '+name+' · HTTP '+response.status);
    return validate(await response.json());
}
export async function upload(name,data,signal=AbortSignal.timeout(20000)) {
    const bytes=new TextEncoder().encode(JSON.stringify(data));
    let binary='';
    for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    const r=await fetch('/api/files/upload',{method:'POST',signal,headers:SillyTavern.getContext().getRequestHeaders(),
        body:JSON.stringify({name,data:btoa(binary)})});
    if(!r.ok || !(await r.json()).path?.endsWith('/'+name)) throw Error('Could not save '+name+' · HTTP '+r.status);
}
export async function persist(key,next,signal=AbortSignal.timeout(30000)) {
    const write=async()=>{
        const prev=await read(key,false,signal);
        if(prev.rev!==next.rev) throw Error('Another tab changed this file. Reload it to continue.');
        if(prev.rev) await upload(key+'-backup.json',prev,signal);
        const snapshot={...next,rev:prev.rev+1};
        await upload(key+'.json',snapshot,signal);
        next.rev=snapshot.rev;
    };
    if(globalThis.navigator?.locks) return navigator.locks.request(key,{signal},write);
    return write();
}
