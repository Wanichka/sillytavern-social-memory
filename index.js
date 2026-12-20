import {openSettings,rememberSettings} from './preferences.js';
import {tracker,renameRecap} from './tracker.js';
import {interfaceLanguage} from './i18n.js';
import { addRelationships, latestRecap, syncRecap, undoChanged, parseReply, commit, fingerprint, validate, defaults, parseRecap } from './core.js';
import { relationshipBatches, cadence, prepare, injection, recent } from './context.js';
import { fileKey, read, persist } from './storage.js';
import { identify, request } from './service.js';
import { panel } from './panel.js';

const context=()=>SillyTavern.getContext();
let current=null, active=null, timer, saving=Promise.resolve();
const id='wani_social_memory';
const ui=panel({action,run,reset,stop:()=>active?.abort()});

function valid(s) {
    return !!s && current===s && s.key===fileKey(context());
}
function prompt(s) {
    const c=context();
    const text=valid(s) && s.db && !s.error ? injection(s.db,recent(c.chat),tracker(c)) : '';
    c.setExtensionPrompt(id,text,1,1,false,0);
    if(s) s.prompt=text;
}
function show(s,msg) {
    if(current!==s) return;
    if(msg!==undefined) s.msg=msg;
    prompt(s);
    ui.render(s,context(),!!active);
}
function report(s,e) {
    if(current!==s) return;
    if(e?.name==='TimeoutError') return show(s,'File operation timed out. Reload the file and verify settings.');
    const message=e?.name==='AbortError'?'Canceled':String(e?.message||'Error');
    show(s,/JSON|Unexpected|token .*position|unterminated/i.test(message)?'Invalid JSON. No changes were saved.':message.slice(0,180));
}
function change(s,fn) {
    const op=saving.then(async()=>{
        if(!valid(s) || !s.db || s.error) return false;
        const next=structuredClone(s.db);
        if(fn(next)===false) return false;
        try { await persist(s.key,next); }
        catch(e) { s.error=true;throw e; }
        s.db=next;
        return true;
    });
    saving=op.catch(()=>{});
    return op;
}
async function reset(){
    clearTimeout(timer);
    active?.abort();
    active=null;
    const s=current={key:fileKey(context()),db:null,msg:'',error:false};
    show(s,s.key?'Loading memory…':'Open a chat to get started.');
    if(!s.key) return;
    try {
        await saving;
        if(!valid(s)) return;
        s.db=await read(s.key);
        if(!valid(s)) return;
        openSettings(context(),s.db);
        await reconcile(s,true);
    } catch(e) {s.error=true;report(s,e);}
}
async function reconcile(s,opening=false) {
    if(!valid(s)||s.error||!s.db) return;
    const chat=context().chat;
    const recap=latestRecap(chat);
    let status=opening?'Ready':s.msg;
    await change(s,db=>{
        let changed=false;
        if(recap && !db.manualRecap && syncRecap(db,recap)) {
            status='Recap #'+recap.at+' · entries: '+recap.entries.length;
            changed=true;
        }
        if(undoChanged(db,chat)) {
            status='Chat history changed. Affected automatic updates were undone.';
            changed=true;
        }
        if(!db.rev) {
            // Do not bill for a backlog when first opening an old chat.
            db.last=Math.max(recap?.at??-1,chat.length-1);
            // Until the first request, keep the current turn available for manual analysis.
            if(chat.length && !chat.at(-1).is_user && !chat.at(-1).is_system) {
                db.last=Math.max(recap?.at??-1,chat.length-(chat.at(-2)?.is_user?3:2),-1);
            }
            changed=true;
        } else if(db.last>=chat.length) {db.last=chat.length-1;changed=true;}
        if(recap && !db.manualRecap && db.last<recap.at) {db.last=recap.at;changed=true;}
        // Old installations may already have a backlog. Start a fresh interval
        // without silently processing or dropping the outstanding turns.
        if(!Number.isInteger(db.attemptThrough)){
            const state=cadence(chat,db);
            db.attemptThrough=opening && state.due ? state.tail : db.last;
            changed=true;
        } else if(db.attemptThrough>=chat.length){
            db.attemptThrough=chat.length-1;
            changed=true;
        }
        return changed;
    });
    if(!valid(s)||s.error) return;
    Object.assign(s,cadence(chat,s.db));
    show(s,status);
}
function schedule(automatic=false){
    clearTimeout(timer);
    const s=current;
    if(!valid(s)||!s.db||s.error) return;
    timer=setTimeout(async()=>{
        try {
            await reconcile(s);
            if(!valid(s)) return;
            if(automatic && s.due && !active) await run(false,true);
        } catch(e) {report(s,e);}
    },automatic?1400:350);
}
async function initialize(s,ctrl) {
    const c=context(), cfg=s.db.settings;
    const ru=interfaceLanguage(c)==='ru';
    const batches=relationshipBatches(s.db,c.name1,tracker(c));
    if(!batches.length) return show(s,!s.db.recap?'No valid recap sections found.':'No new recap entries.');
    if(!cfg.model) throw Error('Enter the model ID used by your proxy.');
    const n=batches.length;
    if(!confirm(ru?'Разобрать связи из пересказа? Платных запросов до '+n+' к '+cfg.model+'. Пустой ответ пропустим до следующего запуска. Два подряд остановят разбор.':
        'Initialize relationships from the recap? Up to '+n+' billable requests to '+cfg.model+'. Empty replies will be deferred. Two in a row stop the run.')) return show(s,'Canceled');
    let count=0, deferred=0, consecutive=0;
    for(const [i,batch] of batches.entries()){
        if(!valid(s)||ctrl.signal.aborted) return;
        const rev=s.db.rev;
        show(s,(ru?'Разбор связей ':'Relationships ')+(i+1)+'/'+n);
        const timeout=setTimeout(()=>ctrl.abort(),90000);
        let result;
        try {result=await request(c,cfg,batch,ctrl.signal);}
        catch(e){
            if(ctrl.signal.aborted || !valid(s) || !/Candidate text empty|The model returned no text/i.test(e?.message)) throw e;
            deferred++;
            if(++consecutive>=2) break;
            continue;
        }
        finally {clearTimeout(timeout);}
        consecutive=0;
        if(!valid(s)||ctrl.signal.aborted) return;
        const applied=await change(s,db=>{
            if(db.rev!==rev||ctrl.signal.aborted) return false;
            count+=addRelationships(db,batch,result.content,tracker(context()));
            db.stats.calls++;
            db.stats.input+=result.input;
            db.stats.output+=result.output;
        });
        if(!applied) return show(s,'The chat changed during analysis. Result discarded.');
    }
    const pending=s.db.recap.entries.filter(r=>!(s.db.initializedEntries??[]).includes(r.id)).length;
    show(s,(ru?'Добавлено связей: ':'Relationships added: ')+count+(deferred?
        (ru?' · Пустых ответов: ':' · Empty replies: ')+deferred+(ru?' · Осталось записей: ':' · Entries left: ')+pending:''));
}
async function run(importing=false,automatic=false) {
    const s=current;
    if(!valid(s)) return reset();
    if(active||!s.db||s.error) return;
    const ctrl=active=new AbortController();
    const limit=importing==='init'?null:setTimeout(()=>ctrl.abort(),90000);
    try {
        if(importing==='init') show(s,'Preparing initialization…');
        await reconcile(s);
        if(!valid(s)||s.error||ctrl.signal.aborted) return;
        if(importing==='init') return await initialize(s,ctrl);
        const c=context(),db=s.db,cfg=db.settings;
        if(automatic && !s.due) return;
        const build=input=>prepare(c.chat,{...db,settings:{...cfg,input}},c.name1,importing,tracker(c));
        const batch=build(cfg.input);
        if(batch.refs.some(([i])=>i<0)) throw Error('Invalid message reference.');
        show(s,importing?'Reviewing a recap batch…':'Analyzing recent turns…');
        let expectedRev=db.rev;
        if(!importing){
            const tail=s.tail;
            // Reserve before billing, even if the request times out or returns invalid JSON.
            const reserved=await change(s,next=>{
                if(next.rev!==db.rev || ctrl.signal.aborted) return false;
                next.attemptThrough=tail;
            });
            if(!reserved || !valid(s) || ctrl.signal.aborted) return;
            expectedRev=db.rev+1;
            Object.assign(s,cadence(context().chat,s.db));
            if(batch.refs.some(([i,h])=>fingerprint(context().chat[i])!==h))
                return show(s,'The chat changed during analysis. Result discarded.');
        }
        const result=await request(c,cfg,batch,ctrl.signal,build);
        if(!valid(s)||ctrl.signal.aborted) return;
        const ops=tracker(context()).filter(parseReply(result.content,batch.allowed),db.records);
        let count=0;
        const applied=await change(s,next=>{
            if(ctrl.signal.aborted || next.rev!==expectedRev || batch.refs.some(([i,h])=>fingerprint(context().chat[i])!==h)) return false;
            count=commit(next,batch,ops);
            next.stats.calls++;
            next.stats.input+=result.input;
            next.stats.output+=result.output;
        });
        if(valid(s)) {
            Object.assign(s,cadence(context().chat,s.db));
            s.msg=applied?'Changes: '+count+' · input '+result.input+' / output '+result.output:'The chat changed during analysis. Result discarded.';
        }
    } catch(e) {
        report(s,ctrl.signal.aborted?new DOMException('Canceled','AbortError'):e);
    } finally {
        clearTimeout(limit);
        if(active===ctrl) active=null;
        if(valid(s)) show(s);
    }
}
async function action(kind,value) {
    const s=current;
    if(!valid(s)||!s.db||s.error) return;
    active?.abort();
    if(kind==='settings') show(s,'Saving settings…');
    try {
        const saved=await change(s,db=>{
            if(kind==='mirrors'){
                if(db.rev!==value.rev) throw Error('Another tab changed this file. Reload it to continue.');
                for(const [keep,hide] of value.ids){
                    const a=db.records.find(r=>r.id===keep), b=db.records.find(r=>r.id===hide);
                    if(!a||!b||a.pinned||b.pinned) continue;
                    a.people=a.people.replace(/→|->/,'↔');
                    b.archived=true;
                    a.stamp=b.stamp='manual-'+Date.now();
                }
            } else if(kind==='rename'){
                if(db.rev!==value.rev) throw Error('Another tab changed this file. Reload it to continue.');
                renameRecap(db.records,value.map);
            } else if(kind==='settings'){
                const cfg={...defaults,...value};
                if(!cfg.model && cfg.enabled) throw Error('Enter the model ID used by your proxy.');
                try {cfg.connection=cfg.model?identify(context(),cfg.profile):'';}
                catch(e) {if(cfg.enabled) throw e;cfg.connection='';}
                db.settings=cfg;
            } else if(kind==='import'){
                const copy=validate(JSON.parse(value));
                Object.assign(db,{initializedEntries:[]},copy,{rev:db.rev,settings:{...db.settings,enabled:false},log:[],attemptThrough:context().chat.length-1,last:context().chat.length-1});
                if(db.recap) {db.recap.at=-1;db.manualRecap=true;}
            } else if(kind==='recap') {
                const recap=parseRecap(value);
                if(!recap) throw Error('No valid recap sections found.');
                syncRecap(db,recap);
                db.manualRecap=true;
            } else if(kind==='auto') {
                db.manualRecap=false;
                const rec=latestRecap(context().chat);
                if(rec) syncRecap(db,rec);
            } else {
                const idx=db.records.findIndex(r=>r.id===value.id);
                if(kind==='remove') {
                    if(idx>=0) db.records.splice(idx,1);
                } else {
                    value.stamp='manual-'+Date.now();
                    if(idx<0) db.records.push(value);
                    else db.records[idx]=value;
                }
            }
        });
        if(!saved || !valid(s)) return;
        if(kind==='settings') rememberSettings(context(),s.db.settings);
        Object.assign(s,cadence(context().chat,s.db));
        show(s,'Saved to disk');
    }catch(e){report(s,e);}
}
const c=context(),events=c.eventTypes;
for(const name of ['CHAT_CHANGED','CHAT_DELETED']) if(events[name]) c.eventSource.on(events[name],reset);
for(const name of ['MESSAGE_SENT','MESSAGE_EDITED','MESSAGE_SWIPED','MESSAGE_SWIPE_DELETED','MESSAGE_DELETED','MESSAGE_UPDATED','MESSAGE_RECEIVED','GENERATION_ENDED']) {
    if(events[name]) c.eventSource.on(events[name],()=>schedule(name==='GENERATION_ENDED'||name==='MESSAGE_RECEIVED'));
}
globalThis.waniSocialMemoryPrepare=async(_chat,_size,_abort,type)=>{
    if(!valid(current)) await reset();
    if(!current?.db) return;
    try {
        await reconcile(current);
        if(['quiet','impersonate'].includes(type)) prompt(null);
    } catch(e) {report(current,e);}
};
c.eventSource.on(events.APP_READY,reset);
reset();
