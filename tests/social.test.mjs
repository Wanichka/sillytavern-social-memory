import {interfaceLanguage,saveInterfaceLanguage,languageNames,translate,statusText} from '../i18n.js';
import test from 'node:test';
import {patch} from '../neon-server.cjs';

test('Neon compatibility is reversible and only affects marked Google calls',async()=>{
    const source = [
        'const model = String(request.body.model);',
        'if (useVertexAi) {}',
        '    const body = getGeminiBody();',
        'return body.generationConfig.thinkingConfig;',
    ].join('\r\n');
    const installed=patch(source);
    assert.equal(patch(installed),installed);
    assert.equal(patch(installed,true),source);
    assert.throws(()=>patch('unrecognized'));
    const build=new Function('request','useVertexAi','getGeminiBody',installed);
    const run=(body,vertex=false)=>build({body},vertex,()=>({generationConfig:{}}));
    const c={mainApi:'openai',chatCompletionSettings:{chat_completion_source:'makersuite',reverse_proxy:'https://example.invalid',reasoning_effort:'high'}};
    let payload;
    c.ChatCompletionService={sendRequest:async data=>{payload=data;return {content:'{"changes":[]}'}}};
    const model='gemini-4-neon';
    const send=async(neonThinking,id=model)=>{
        await request(c,{model:id,connection:identify(c,''),output:10000,input:4000,neonThinking},{messages:[]},new AbortController().signal);
        return run(payload);
    };
    assert.deepEqual(await send(undefined),{thinkingLevel:'low'});
    assert.deepEqual(await send('1024'),{thinkingBudget:1024});
    assert.equal(run(payload,true),undefined);
    assert.equal(run({model}),undefined);
    assert.equal(await send('auto'),undefined);
    assert.equal(await send('low','gemini-4-carbon'),undefined);
    assert.equal(payload.reasoning_effort,undefined);
    assert.equal(c.chatCompletionSettings.reasoning_effort,'high');
});
import assert from 'node:assert/strict';
import {memoryLanguages,empty,latestRecap,syncRecap,undoChanged,parseReply,commit,makeRow,extract} from '../core.js';
import {prepare, injection,estimate} from '../context.js';
import {fileKey,read,persist} from '../storage.js';
import {identify,request} from '../service.js';

const recap='<npcs_facts>\n- Mina: engineer.\n- Sol: navigator.\n</npcs_facts>\n<secrets>\n- A lost book.\n</secrets>';
const chat=[{is_user:true,mes:recap},{is_user:true,name:'Player',mes:'Hello'},
    {name:'Mina',mes:'<scene_prep>private</scene_prep>Hi!<infoblock><date>01/04</date><char_thoughts>Book</char_thoughts><outfit>big</outfit></infoblock>'}];
const addition={op:'add',kind:'intention',people:'Mina',known:'Mina',text:'Return the book 📖'};
function setup() {
    const d=empty();
    syncRecap(d,latestRecap(chat));
    d.last=0; d.settings.enabled=true;
    return d;
}
test('reads latest valid recap and tracks only changed entries',()=>{
    const d=setup();
    const newer=[...chat,{is_user:true,mes:recap.replace('engineer','writer')},{is_user:true,mes:'<npcs_facts>'}];
    d.pending=[];
    syncRecap(d,latestRecap(newer));
    assert.equal(d.recap.at,3);
    assert.equal(d.pending.length,1);
    assert.equal(syncRecap(d,latestRecap(newer)),false);
    assert.equal(latestRecap([{mes:recap}]),null);
});
test('strip prep and infoblock except context and thoughts',()=>{
    const t=JSON.stringify(extract(chat[2]));
    assert.match(t,/Book/);assert.doesNotMatch(t,/private|outfit|big/);
    assert.equal(extract({mes:'(OOC: test)'}),'');
});
test('hiding messages and replacing the recap preserve existing social ties',()=>{
    const d=setup();
    commit(d,prepare(chat,d,'Player'),[addition]);
    const hidden=chat.map(m=>({...m,is_system:true}));
    assert.equal(undoChanged(d,hidden),false);
    syncRecap(d,latestRecap([...hidden,{is_user:true,mes:recap.replace('engineer','writer')}]));
    assert.equal(d.last,3);
    assert.equal(undoChanged(d,[]),false);
    assert.equal(d.records[0].text,addition.text);
});
test('three long exchanges fit one budget and keep each ending',()=>{
    const d=setup();
    const turns=[chat[0],...Array.from({length:6},(_,i)=>({is_user:i%2===0,mes:'start'+'é'.repeat(5400)+'end'}))];
    const b=prepare(turns,d,'Player');
    assert.equal(b.end,6);
    assert.ok(estimate(b.messages.map(m=>m.content).join(' '))<=d.settings.input);
    assert.ok(JSON.parse(b.messages[1].content).turns.every(t=>t[1].endsWith('end')));
});
test('profile override and tokenizer resizing use one model request',async()=>{
    const d=setup(),profile={id:'side',api:'mock',model:'other'};
    let calls=0,counts=0;
    const c={extensionSettings:{connectionManager:{profiles:[profile]}},CONNECT_API_MAP:{mock:{selected:'openai'}},
        getTokenCountAsync:async()=>++counts===1?4200:3500,
        ConnectionManagerRequestService:{sendRequest:async(id,m,n,opts,o)=>{
            calls++;
            assert.equal(id,'side'); assert.equal(o.model,'cheap'); assert.equal(opts.includePreset,false);
            return {candidates:[{content:{parts:[{thought:true,text:'skip'},{text:'{"changes":[]}'}]}}]};
        }}};
    const cfg={...d.settings,connection:identify(c,'side'),profile:'side',model:'cheap'};
    const build=input=>prepare(chat,{...d,settings:{...cfg,input}},'Player');
    const r=await request(c,cfg,build(cfg.input),new AbortController().signal,build);
    assert.equal(r.content,'{"changes":[]}');assert.equal(calls,1);assert.equal(counts,2);
});
test('new entries, swipe rollback, manual edit survives',()=>{
    const d=setup(),b=prepare(chat,d,'Player');
    assert.equal(commit(d,b,[addition,addition]),1);
    assert.equal(undoChanged(d,chat),false);
    const prev=structuredClone(d);
    const swiped=[...chat.slice(0,2),{...chat[2],swipe_id:1}];
    assert.equal(undoChanged(d,swiped),true);
    assert.equal(d.records.length,0);
    assert.equal(d.last,0); assert.equal(d.pending.length,3);
    prev.records[0].stamp='manual';
    undoChanged(prev,chat.slice(0,2));
    assert.equal(prev.records.length,1);
});
test('archive is reversible, pinned facts cannot be changed by the model',()=>{
    const d=setup(),row=makeRow(addition,'id','');
    d.records.push(row);
    const b=prepare(chat,d,'Player');
    const ops=parseReply('{"changes":[{"op":"archive","id":"id"}]}',b.allowed);
    commit(d,b,ops);assert.equal(d.records[0].archived,true);
    undoChanged(d,chat.slice(0,1));assert.equal(d.records[0].archived,false);
    d.records[0].pinned=true;
    assert.equal(commit(d,b,ops),0);
});
test('reject invalid model operations and stale IDs',()=>{
    assert.throws(()=>parseReply('{"changes":[{"op":"archive","id":"x"}]}',new Set()));
    assert.throws(()=>parseReply('{"changes":[{"op":"drop"}]}',new Set()));
    assert.throws(()=>parseReply('partial',new Set()));
    assert.deepEqual(parseReply('{"changes":[]}',new Set()),[]);
});
test('Director permits a quiet turn at every intensity without inventing a social change',()=>{
    for(const intensity of ['low','medium','high']) {
        const d=setup();
        Object.assign(d.settings,{mode:'director',intensity});
        d.records.push(makeRow(addition,'id',''));
        const batch=prepare(chat,d,'Player');
        const prompt=batch.messages[0].content;
        assert.match(prompt,/Friendship, cooperation, attraction, rivalry and intrigue are all optional/);
        assert.match(prompt,/No quota/);
        assert.match(prompt,/Never force drama/);
        const before=structuredClone(d.records);
        assert.equal(commit(d,batch,parseReply('{"changes":[]}',batch.allowed)),0);
        assert.deepEqual(d.records,before);
    }
});
test('memory language applies to every mode and recap review independently of source language',()=>{
    const d=setup();
    const before=structuredClone(d.recap);
    for(const mode of ['observer','simulator','director']) {
        for(const [code,name] of Object.entries(memoryLanguages)) {
            Object.assign(d.settings,{mode,language:code});
            for(const review of [false,true]) {
                const b=prepare(chat,d,'Player',review);
                const prompt=b.messages[0].content;
                assert.ok(prompt.includes('memory descriptions in '+name+','));
                assert.ok(prompt.includes('Keep JSON keys, IDs and enum values unchanged.'));
                if(review) assert.match(prompt,/No simulation/);
                if(code!=='en') assert.doesNotMatch(prompt,/descriptions in English/);
            }
        }
    }
    assert.deepEqual(d.recap,before);
});
test('older settings default to English and arbitrary language strings never enter the prompt',()=>{
    const d=setup();
    delete d.settings.language;
    const prompt=()=>prepare(chat,d,'Player').messages[0].content;
    assert.match(prompt(),/descriptions in English/);
    const original=prompt();
    for(const code of ['unsupported','constructor','__proto__',null]) {
        d.settings.language=code;
        assert.equal(prompt(),original);
    }
});
test('switching languages keeps earlier entries and does not change the main roleplay language',()=>{
    const d=setup();
    const b=prepare(chat,d,'Player');
    commit(d,b,[addition]);
    const original=injection(d,'Mina');
    d.settings.language='ru';
    assert.equal(injection(d,'Mina'),original);
    assert.match(original,/Keep the roleplay language unchanged/);
    const next=prepare([...chat,{name:'Mina',mes:'A visitor arrived.'}],d,'Player');
    const text='Она хочет вернуть книгу.';
    const changes=parseReply(JSON.stringify({changes:[{...addition,op:'update',id:d.records[0].id,text}]}),next.allowed);
    commit(d,next,changes);
    assert.equal(d.records[0].text,text);
    assert.ok(injection(d,'Mina').includes(text));
});
test('recap extraction does not advance chat cursor or simulate',()=>{
    const d=setup();
    d.settings.mode='director';
    const b=prepare(chat,d,'Player',true);
    assert.match(b.messages[0].content,/No simulation/);
    assert.equal(b.end,0);
    assert.equal(b.used.length,3);
});
test('prompt limited, archived and disabled records omitted',()=>{
    const d=setup();
    d.records=Array.from({length:50},(_,i)=>makeRow({...addition,text:String(i)+' '+addition.text},String(i),''));
    d.records[1].archived=true;d.records[1].text='do not show';
    const p=injection(d,'Mina');
    assert.ok(estimate(p)<=450);assert.match(p,/Mina/);assert.doesNotMatch(p,/do not show/);
    d.settings.enabled=false;assert.equal(injection(d,''),'');
});
test('disk storage via Tavern, unicode, backup and conflicting writer',async()=>{
    const files=new Map();
    const c={chatId:'one',name2:'first',getRequestHeaders:()=>({})};
    const key=fileKey(c);
    assert.notEqual(key,fileKey({...c,chatId:'two'}));
    globalThis.SillyTavern={getContext:()=>c};
    globalThis.fetch=async (url,opts)=>{
        if(url==='/api/files/upload'){
            const {name,data}=JSON.parse(opts.body);
            files.set('/user/files/'+name,Buffer.from(data,'base64').toString('utf8'));
            return Response.json({path:'/user/files/'+name});
        }
        return files.has(url)?new Response(files.get(url)):new Response(null,{status:404});
    };
    const d=await read(key);
    d.settings.language='ru';
    d.records.push(makeRow(addition,'id',''));
    d.settings.output=10000;
    await persist(key,d);
    const stale=await read(key);
    await persist(key,d);
    assert.equal((await read(key,true)).rev,1);
    assert.equal((await read(key)).settings.language,'ru');
    assert.equal((await read(key)).settings.output,10000);
    assert.equal((await read(key)).settings.injection,450);
    assert.equal((await read(fileKey({...c,chatId:'other'}))).settings.language,'en');
    assert.equal((await read(key)).records[0].text,addition.text);
    await assert.rejects(persist(key,stale));
});
test('side request uses override without changing main model or supplying full preset',async()=>{
    const c={mainApi:'openai',chatCompletionSettings:{chat_completion_source:'makersuite',reverse_proxy:'https://example.invalid',google_model:'main'},
        ChatCompletionService:{sendRequest:async p=>{
            assert.equal(p.max_tokens,10000);assert.equal(p.model,'test');assert.equal(p.messages.length,2);
            return {choices:[{message:{content:'{"changes":[]}'}}],usage:{prompt_tokens:123,completion_tokens:10}};
        }}};
    const db=setup();
    const cfg={...db.settings,output:10000,connection:identify(c,''),model:'test'};
    const r=await request(c,cfg,prepare(chat,db,'Player'),new AbortController().signal);
    assert.equal(r.input,123);assert.equal(c.chatCompletionSettings.google_model,'main');
    c.chatCompletionSettings.reverse_proxy='changed';
    await assert.rejects(request(c,cfg,prepare(chat,db,'Player'),new AbortController().signal));
});

test('only English and Russian are offered for both independent language settings',()=>{
    assert.deepEqual(Object.keys(memoryLanguages),['en','ru']);
    assert.deepEqual(Object.keys(languageNames),['en','ru']);
    const d=setup();
    d.settings.language='es';
    assert.match(prepare(chat,d,'Player').messages[0].content,/descriptions in English/);
    const c={getCurrentLocale:()=> 'ru-RU',extensionSettings:{},saveSettingsDebounced(){this.saved=true;}};
    assert.equal(interfaceLanguage(c),'ru');
    assert.equal(interfaceLanguage({getCurrentLocale:()=> 'fr'}),'en');
    d.settings.language='ru';
    const before=prepare(chat,d,'Player').messages;
    saveInterfaceLanguage(c,'en');
    assert.equal(c.saved,true);
    assert.equal(interfaceLanguage({...c,chatId:'other'}),'en');
    assert.deepEqual(prepare(chat,d,'Player').messages,before);
    saveInterfaceLanguage(c,'ru');
    saveInterfaceLanguage(c,'fr');
    assert.equal(interfaceLanguage(c),'ru');
    assert.equal(d.settings.language,'ru');
});
test('panel translates status counters and errors without changing identifiers',()=>{
    assert.equal(translate('ru','Settings'),'Настройки');
    for(const text of ['Recap #7 · entries: 31','Changes: 3 · input 100 / output 26',
        'Could not save sample.json · HTTP 403','SillyTavern counted 146 tokens. Increase the input budget.',
        'No new replies to analyze.','Invalid JSON. No changes were saved.']){
        assert.equal(statusText('en',text),text);
        const ru=statusText('ru',text);
        assert.match(ru,/[а-яё]/i);
        assert.deepEqual(ru.match(/\d+/g),text.match(/\d+/g));
    }
    assert.equal(statusText('ru','Provider error 123'),'Provider error 123');
});

test('initialize from all recap entries, keep prior ties and resume',async()=>{
    const {relationshipBatches}=await import('../context.js');
    const {addRelationships}=await import('../core.js');
    const d=setup(); d.pending=[];
    d.settings.language='ru';
    d.recap.entries=Array.from({length:25},(_,i)=>({id:String(i),section:'npcs_facts',value:'Example '+i}));
    const batches=relationshipBatches(d,'Player');
    assert.equal(batches.length,3);
    assert.match(batches[0].messages[0].content,/Russian/);
    const row={...addition,kind:'relationship',people:'A → B',directional:true};
    const reply=JSON.stringify({changes:[row,{...row,people:'B → A'}]});
    assert.equal(addRelationships(d,batches[0],reply),2);
    assert.equal(relationshipBatches(d,'Player').length,2);
    assert.throws(()=>addRelationships(d,batches[1],JSON.stringify({changes:[addition]})));
    for(const b of batches.slice(1))assert.equal(addRelationships(d,b,reply),0);
    assert.equal(relationshipBatches(d,'Player').length,0);
    assert.equal(d.last,0);
});

test('read-only alias bridge, short names, player exclusion and independent plans',async()=>{
    const {tracker}=await import('../tracker.js');
    const data={Ли:{aliases:['Капитан Ли'],love:75,dynamic:'Close'},Mina:{trust:40}};
    const copy=structuredClone(data);
    const links=tracker({name1:'Player',chatMetadata:{rm_tracker_memory:data}});
    const op={...addition,kind:'relationship',people:'Капитан Ли → Mina'};
    assert.equal(links.resolve('Капитан Ли и Лилия'),'Ли и Лилия');
    assert.equal(links.relevant('Ли')[0].love,75);
    assert.deepEqual(links.relevant('Лилия'),[]);
    assert.equal(links.filter([op])[0].people,'Ли → Mina');
    assert.equal(links.filter([op],[{...op,people:'Ли → Mina'}]).length,0);
    for(const people of ['Player → Mina','Mina -> Player']){
        assert.equal(links.filter([{...op,people}]).length,0);
        assert.equal(links.filter([{...addition,people}]).length,1);
    }
    const d=setup();
    d.records=[makeRow({...op,people:'Mina → Player'},'old','')];
    assert.equal(injection(d,'Mina',links),'');
    const b=prepare([...chat,{name:'Mina',mes:'Ли'}],d,'Player',false,links);
    assert.ok(JSON.parse(b.messages[1].content).playerContext.some(p=>p.love===75));
    assert.deepEqual(data,copy);
});

test('stalled primary upload can be aborted and retried after reloading',async t=>{
    const files=new Map();
    const ctrl=new AbortController();
    const key='timeout-test';
    t.mock.method(globalThis,'fetch',async(url,opts)=>{
        if(url!=='/api/files/upload') return files.has(url)?new Response(files.get(url)):new Response(null,{status:404});
        const {name,data}=JSON.parse(opts.body);
        if(opts.signal===ctrl.signal && name===key+'.json'){
            ctrl.abort(new DOMException('Timed out','TimeoutError'));
            opts.signal.throwIfAborted();
        }
        files.set('/user/files/'+name,Buffer.from(data,'base64'));
        return Response.json({path:'/user/files/'+name});
    });
    const db=await read(key);
    db.settings.output=4000;
    await persist(key,db);
    db.settings.output=9000;
    await assert.rejects(persist(key,db,ctrl.signal),{name:'TimeoutError'});
    const next=await read(key);
    assert.equal(next.settings.output,4000);
    next.settings.output=9000;
    await persist(key,next);
    assert.equal((await read(key)).settings.output,9000);
});

test('recap roster and local spelling preview preserve ambiguous and edited names',async()=>{
    const {tracker,nameSuggestions,renameRecap}=await import('../tracker.js');
    const links=tracker({chatMetadata:{rm_tracker_memory:{Мина:{aliases:['Мина Рэй']},Тео:{},Тэо:{}}}});
    const d=setup();
    d.settings.language='ru';
    const {relationshipBatches}=await import('../context.js');
    const messages=relationshipBatches(d,'Player',links)[0].messages;
    assert.deepEqual(JSON.parse(messages[1].content).roster[0],['Мина','Мина Рэй']);
    const row={people:'Mina → Theo',known:'Mina',text:'Mina, Minaret',origin:'recap'};
    const rows=[row,{...row,stamp:'manual-5'}];
    const map=nameSuggestions(rows,links);
    assert.deepEqual([...map],[['Mina','Мина']]);
    assert.equal(renameRecap(rows,map),1);
    assert.equal(row.text,'Мина, Minaret');
    assert.equal(row.known,'Мина');
    assert.equal(rows[1].people,'Mina → Theo');
});

test('shared ties deduplicate across batches, distinct attitudes survive and review excludes pins',async()=>{
    const {tracker,mirrorPairs}=await import('../tracker.js');
    const {addRelationships}=await import('../core.js');
    const d=setup(), links=tracker({name1:'Player'});
    const row={...addition,kind:'relationship',people:'A → B'};
    const reverse={...row,people:'B → A',text:'Reverse description'};
    const add=(...changes)=>addRelationships(d,{used:[]},JSON.stringify({changes}),links);
    assert.equal(add(row,reverse),1);
    assert.equal(add({...reverse,people:'B ↔ A'}),0);
    assert.equal(add({...row,directional:true},{...reverse,directional:true}),2);
    assert.equal(mirrorPairs(d.records).length,1);
    d.records.at(-1).pinned=true;
    assert.equal(mirrorPairs(d.records).length,0);
});

test('shared preferences seed once, isolate data and never enable another chat',async()=>{
    const {openSettings,rememberSettings,sharedSettings}=await import('../preferences.js');
    let writes=0;
    const c={extensionSettings:{waniSocialMemory:{uiLanguage:'ru'}},saveSettingsDebounced(){writes++;}};
    const first=empty(),next=empty(),other=empty();
    Object.assign(first.settings,{model:'side',profile:'id',language:'ru',enabled:true,output:10000,neonThinking:'1024',connection:'fingerprint',password:'fake'});
    first.records.push({text:'private'});
    other.settings.model='custom';
    openSettings(c,first);
    openSettings(c,other);
    openSettings(c,next);
    assert.equal(writes,1);
    assert.equal(other.settings.model,'custom');
    assert.equal(next.settings.enabled,false);
    assert.equal(next.records.length,0);
    for(const k of ['model','profile','language','output','neonThinking','connection']) assert.equal(next.settings[k],first.settings[k]);
    assert.equal('password' in sharedSettings(c),false);
    assert.equal(c.extensionSettings.waniSocialMemory.uiLanguage,'ru');
    next.settings.output=5000;
    assert.equal(sharedSettings(c).output,10000);
    rememberSettings(c,next.settings);
    assert.equal(sharedSettings(c).output,5000);
    assert.equal(first.settings.output,10000);
});

test('backlog, retries, reloads and duplicate events respect the selected cadence',async()=>{
    const {cadence}=await import('../context.js');
    for(const interval of [1,3,5]){
        const db=setup(), history=[chat[0]];
        db.settings.interval=interval;
        const reply=()=>history.push({name:'NPC',mes:'Turn '+history.length});
        for(let i=0;i<11;i++) reply();
        assert.equal(cadence(history,db).due,true);
        const first=prepare(history,db,'Player');
        db.attemptThrough=cadence(history,db).tail;
        const reopened=JSON.parse(JSON.stringify(db));
        assert.equal(cadence(history,reopened).due,false);
        assert.equal(cadence(history,reopened).count,11);
        assert.equal(reopened.last,0);
        history.push({is_user:true,mes:'Hello'},{is_system:true,mes:'note'},{mes:'OOC: test'});
        for(let i=0;i<interval;i++){
            assert.equal(cadence(history,reopened).due,false);
            reply();
        }
        assert.equal(cadence(history,reopened).due,true);
        const retry=prepare(history,reopened,'Player');
        assert.equal(retry.end,first.end);
        reopened.attemptThrough=cadence(history,reopened).tail;
        commit(reopened,retry,[]);
        assert.equal(cadence(history,reopened).count,11);
        assert.equal(cadence(history,reopened).due,false);
        assert.ok(prepare(history,reopened,'Player').end>retry.end);
        reopened.settings.interval=0;
        reply();
        assert.equal(cadence(history,reopened).due,false);
    }
});

test('Director keeps subjective motives private and player relationships in the tracker',async()=>{
    const {tracker}=await import('../tracker.js');
    const d=setup(), links=tracker({name1:'Player'});
    d.settings.mode='director';
    const b=prepare(chat,d,'Player');
    const ops=links.filter([{...addition,kind:'relationship',people:'Mina → Player'},
        {...addition,kind:'motive',known:'Sol',text:'Envies Player privately'}],d.records);
    assert.equal(commit(d,b,ops),1);
    assert.equal(d.records[0].known,'Mina');
    assert.match(injection(d,'Mina',links),/Envies Player privately/);
});
test('Director proposes canon or original NPCs without establishing an encounter',()=>{
    const d=setup();
    d.settings.mode='director';
    const b=prepare(chat,d,'Player');
    assert.match(b.messages[0].content,/canon characters adapted to the current setting or AU and original NPCs/);
    const idea={...addition,kind:'candidate',people:'Sol',text:'Possible visiting student'};
    commit(d,b,parseReply(JSON.stringify({changes:[idea]}),b.allowed));
    const prompt=injection(d,'Sol');
    assert.match(prompt,/candidate is optional/);
    assert.match(prompt,/Possible visiting student/);
    assert.equal(d.records[0].known,'');
    assert.ok(estimate(prompt)<=450);
    const next=[...chat,{name:'Mina',mes:'Sol arrives as a visiting student.'}];
    const batch=prepare(next,d,'Player');
    const id=d.records[0].id;
    const update={...idea,id,op:'update',kind:'character',text:'Visiting student'};
    commit(d,batch,parseReply(JSON.stringify({changes:[update]}),batch.allowed));
    assert.equal(d.records.length,1);
    assert.equal(d.records[0].kind,'character');
    assert.equal(d.records[0].id,id);
});
test('Other modes and recap imports cannot access or add Director proposals and motives',()=>{
    for(const mode of ['director','observer','simulator']){
        const d=setup();
        d.settings.mode=mode;
        const ops=['candidate','motive'].map(kind=>({...addition,kind,text:'Director only'}));
        d.records=ops.map(op=>makeRow(op,op.kind,''));
        if(mode!=='director') assert.equal(injection(d,'Mina'),'');
        const b=prepare(chat,d,'Player',mode==='director');
        assert.doesNotMatch(JSON.stringify(b.messages),/Director only/);
        assert.equal(commit(d,b,ops.map(op=>({...op,text:'Another idea'}))),0);
    }
});

test('Director alone prioritizes existing ties and requires a specific reason for a candidate',()=>{
    for(const mode of ['director','simulator','observer']){
        const d=setup();
        d.settings.mode=mode;
        d.settings.input=2000;
        const system=prepare(chat,d,'Player').messages[0].content;
        if(mode!=='director'){
            assert.doesNotMatch(system,/original recurring character|new candidate/);
            continue;
        }
        for(const rule of ['Prioritize existing relationships','even on consecutive turns','original NPCs equally','brief personal history','specific event','up to 400 characters']){
            assert.ok(system.includes(rule),rule);
        }
    }
});
test('A 400-character Russian candidate fits the default injection budget alone',()=>{
    const d=setup();
    d.settings.mode='director';
    const b=prepare(chat,d,'Player');
    const text='я'.repeat(396)+'тест';
    const idea={...addition,kind:'candidate',people:'Путешественница',text};
    commit(d,b,parseReply(JSON.stringify({changes:[idea]}),b.allowed));
    const result=injection(d,'');
    assert.ok(result.includes(text));
    assert.ok(estimate(result)<=450);
});

test('regular maintenance allows five operations, excludes locked rows and stays out of recap imports',()=>{
    const d=setup();
    d.records=Array.from({length:6},(_,i)=>makeRow({...addition,kind:'intention',text:'Plan '+i},String(i),''));
    d.records[4].pinned=true;
    const batch=prepare(chat,d,'Player');
    assert.match(batch.messages[0].content,/Archive fulfilled/);
    assert.match(batch.messages[0].content,/Maximum 5 operations/);
    assert.doesNotMatch(prepare(chat,d,'Player',true).messages[0].content,/Archive fulfilled/);
    const ops=d.records.map(r=>({op:'archive',id:r.id}));
    const parse=n=>parseReply(JSON.stringify({changes:ops.slice(0,n)}),batch.allowed);
    assert.throws(()=>parse(6),/5 operations/);
    assert.equal(commit(d,batch,parse(5)),4);
    assert.equal(d.records[4].archived,false);
});
