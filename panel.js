import {sharedSettings} from './preferences.js';
import {tracker,nameSuggestions,mirrorPairs} from './tracker.js';
import {makeRow,types,sections,memoryLanguage} from './core.js';
import {estimate} from './context.js';
import {interfaceLanguage, saveInterfaceLanguage, languageNames, translate, statusText} from './i18n.js';
import {profiles} from './service.js';

const labels={observer:'Observer',simulator:'Simulator',director:'Director'};
function el(tag,props={},...children) {
    const node=Object.assign(document.createElement(tag),props);
    node.append(...children);
    return node;
}
function download(key,db) {
    const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    el('a',{href:url,download:key+'.json'}).click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function pick(fn) {
    const input=el('input',{type:'file',accept:'.json,.txt,.md'});
    input.onchange=async()=>{if(input.files[0]) fn(await input.files[0].text());};
    input.click();
}
export function panel(handlers) {
    let lang='en';
    const t=text=>translate(lang,text);
    const button=(text,onclick,cls='')=>el('button',{type:'button',textContent:t(text),onclick,className:cls});
    const label=(title,input)=>el('label',{},t(title),input);
    const select=(options,value,localize=true)=>el('select',{},...Object.entries(options)
        .map(([v,title])=>new Option(localize?t(title):title,v,false,v===String(value))));
    const launch=button('◈ Social',()=>{root.hidden=false;launch.hidden=true;},'wsm-launch');
    const close=button('×',()=>{root.hidden=true;launch.hidden=false;},'wsm-close');
    const gear=button('⚙',()=>openTab(tab==='Settings'?returnTab:'Settings'),'wsm-gear');
    const title=el('strong',{},'Social Memory');
    const head=el('header',{},title,gear,close);
    const status=el('div',{className:'wsm-status',role:'status'});
    const meter=el('div',{className:'wsm-meter'});
    const summary=el('div',{className:'wsm-summary'},meter,status);
    const nav=el('div',{className:'wsm-nav'});
    const actions=el('div',{className:'wsm-actions'});
    const body=el('div',{className:'wsm-body'});
    const root=el('section',{id:'wani-sm',hidden:true},head,nav,summary,body,actions);
    document.body.append(launch,root);
    let s,c,busy,tab='Memory',returnTab='Memory',filter='',which='',reveal=false,editor=false,page=0;
    const act=(k,v)=>handlers.action(k,v);
    function openTab(name) {
        if(name==='Settings') returnTab=tab;
        tab=name;
        filter=''; which=''; page=0; editor=false;
        draw();
        body.scrollTop=0;
    }
    function languagePicker(fields) {
        const input=select(languageNames,lang,false);
        input.onchange=()=>{
            const draft=fields && Object.fromEntries(Object.entries(fields)
                .map(([k,v])=>[k,v.type==='checkbox'?v.checked:v.value]));
            saveInterfaceLanguage(c,input.value);
            const dirty=editor;
            editor=false;
            draw(draft);
            editor=dirty;
        };
        return label('Interface language',input);
    }
    function draw(draft){
        const db=s?.db;
        lang=interfaceLanguage(c);
        root.lang=lang;
        close.title=t('Close');
        gear.title=t('Settings');
        gear.setAttribute('aria-label',gear.title);
        gear.setAttribute('aria-pressed',String(tab==='Settings'));
        gear.hidden=!db||s.error;
        const count=db?.records.filter(r=>!r.archived).length;
        title.textContent='Social Memory'+(count!==undefined && !db.settings.spoilers?' ('+count+')':'');
        status.textContent=s?.msg==='Ready'?'':statusText(lang,s?.msg??'');
        if(editor && db && !s.error) return;
        nav.replaceChildren();
        actions.replaceChildren();
        meter.textContent='';
        if(!db||s.error) {
            body.replaceChildren(languagePicker(),button('Reload file',handlers.reset));
            return;
        }
        for(const name of ['Memory','Recap','Archive']) {
            const item=button(name,()=>openTab(name));
            item.setAttribute('aria-pressed',String(name===tab));
            nav.append(item);
        }
        const cfg=db.settings;
        const badge=(cfg.enabled?'● ':'○ ')+t(cfg.enabled?labels[cfg.mode]:'Off');
        if(tab==='Memory') meter.textContent=badge+' · '+t('Pending')+': '+(s.count??0)+(cfg.enabled && cfg.interval>0?' · '+t('Auto')+' '+Math.min(s.fresh??0,cfg.interval)+'/'+cfg.interval:'')+' · '+t('Prompt')+' ≈ '+estimate(s.prompt||'')+' '+t('tokens');
        const run=button(busy?'Stop':'Update',()=>busy?handlers.stop():handlers.run(false),'primary');
        const add=button('+ Add entry',()=>edit());
        const hint=el('small',{},t(!cfg.model?'Set a model ID in Settings to analyze replies. You can already browse the recap.':'Update sends one request using the selected connection.'));
        body.replaceChildren();
        if(tab==='Settings') return settings(db,draft);
        if(tab==='Recap') {
            actions.append(busy?run:button('Review batch',()=>handlers.run(true),'primary'),
                button('Load file',()=>pick(data=>act('recap',data))),
                button('Use chat',()=>act('auto')));
            if(!busy && db.recap) body.append(button('Initialize relationships',()=>handlers.run('init'),'primary'));
            if(!busy && cfg.language==='ru' && (!cfg.spoilers || reveal)){
                const map=nameSuggestions(db.records,tracker(c));
                if(map.size) body.append(button('Match names',()=>{
                    const preview=[...map].map(([a,b])=>a+' → '+b).join('\n');
                    if(confirm(t('Replace names in recap records? Check spelling and case.')+'\n\n'+preview))
                        act('rename',{map,rev:db.rev});
                }));
            }
            const source=db.manualRecap?t('Imported file'):db.recap?t('Chat message #')+db.recap.at:t('No recap found');
            body.append(el('small',{},source+' · '+t('Entries')+': '+(db.recap?.entries.length??0)+
                ' · '+t('Pending review')+': '+db.pending.length+'. '+
                t('Review batch sends one batch to the model. Local parsing is free.')));
        } else if(tab==='Memory') {
            actions.append(run,add);
            if(!busy && (!cfg.spoilers || reveal)){
                const pairs=mirrorPairs(db.records);
                if(pairs.length) body.append(button('Review mirrors',()=>{
                    const ids=[];
                    for(const [a,b] of pairs){
                        const describe=r=>r.people+'\n'+r.text+'\n'+t('Known by')+': '+(r.known||t('unknown'));
                        if(confirm(t('Mark the first as shared (↔) and archive the second? Cancel skips this pair.')+'\n\n'+describe(a)+'\n\n'+describe(b))) ids.push([a.id,b.id]);
                    }
                    if(ids.length) act('mirrors',{ids,rev:db.rev});
                }));
            }
            if(!cfg.model) body.append(hint);
            else run.title=hint.textContent;
        }
        if(cfg.spoilers || reveal) body.append(button(reveal?'Hide spoilers':'Show entries',()=>{reveal=!reveal;draw();}));
        if(cfg.spoilers && !reveal) return;
        const search=el('input',{placeholder:t('Search'),type:'search',value:filter});
        const isSource=tab==='Recap';
        const options=select({'':'All',...(isSource?sections:types)},which);
        const list=el('div',{className:'wsm-list'});
        search.setAttribute('aria-label',t('Search'));
        options.setAttribute('aria-label',t('Type'));
        const hasEntries=isSource?db.recap?.entries.length:db.records.some(r=>r.archived===(tab==='Archive'));
        if(hasEntries || filter || which) nav.append(el('div',{className:'wsm-filters'},search,options));
        body.append(list);
        function rows() {
            const items=(isSource?db.recap?.entries??[]:db.records.filter(r=>r.archived===(tab==='Archive')).reverse()
                .sort((a,b)=>Number(b.pinned)-Number(a.pinned)))
                .filter(r=>(!which||(r.kind??r.section)===which)&&
                    [r.people,r.text,r.known,r.value].join(' ').toLowerCase().includes(filter.toLowerCase()));
            list.replaceChildren();
            if(!items.length && (tab!=='Memory'||cfg.model||hasEntries)) list.append(el('p',{},t('No entries yet.')));
            page=Math.min(page,Math.max(0,Math.ceil(items.length/15)-1));
            for(const r of items.slice(page*15,page*15+15)){
                const box=el('article');
                if(isSource) box.append(el('small',{},t(sections[r.section])),el('div',{},r.value));
                else {
                    const remove=button('×',()=>{if(confirm(t('Delete this entry?'))) act('remove',r);},'wsm-delete');
                    remove.title=t('Delete');
                    remove.setAttribute('aria-label',remove.title);
                    box.append(el('div',{className:'wsm-card-head'},el('strong',{},r.people),remove),
                        el('div',{},r.text),el('div',{},t('Known by')+': '+(r.known||t('unknown'))),
                        el('small',{},[t(types[r.kind]),r.date,t(labels[r.origin]||({manual:'Manual',recap:'Recap'})[r.origin])].filter(Boolean).join(' · ')));
                    box.append(el('div',{className:'wsm-row'},
                        button('Edit',()=>edit(r)),
                        button(r.pinned?'Unpin':'Pin',()=>act('row',{...r,pinned:!r.pinned})),
                        button(r.archived?'Restore':'Archive entry',()=>act('row',{...r,archived:!r.archived}))));
                }
                list.append(box);
            }
            if(items.length>15) list.append(el('div',{className:'wsm-row'},
                button('←',()=>{page=Math.max(0,page-1);rows();body.scrollTop=0;}),
                String(page+1)+' / '+Math.ceil(items.length/15),
                button('→',()=>{page++;rows();body.scrollTop=0;})));
        }
        search.oninput=()=>{filter=search.value;page=0;rows();};
        options.onchange=()=>{which=options.value;page=0;rows();};
        rows();
        body.scrollTop=0;
    }
    function edit(r={}) {
        editor=true;
        meter.textContent='';
        status.textContent='';
        actions.replaceChildren();
        nav.querySelector('.wsm-filters')?.remove();
        nav.querySelectorAll('button').forEach(item=>item.setAttribute('aria-pressed','false'));
        body.scrollTop=0;
        const kind=select(types,r.kind||'relationship');
        const people=el('input',{value:r.people||'',placeholder:t('From → To'),maxLength:180});
        const text=el('textarea',{value:r.text||'',rows:4,maxLength:520});
        const known=el('input',{value:r.known||'',maxLength:180});
        const date=el('input',{value:r.date||'',maxLength:42});
        body.replaceChildren(label('Type',kind),label('Participants',people),label('Description',text),
            label('Known by',known),label('Story date',date));
        actions.append(button('Save',()=>{
                    try{
                        const row=makeRow({kind:kind.value,people:people.value,text:text.value,known:known.value},
                            r.id||'m'+Date.now(),date.value);
                        editor=false;
                        act('row',{...r,...row,archived:!!r.archived,pinned:!!r.pinned});
                    }catch(e){status.textContent=statusText(lang,e.message);}
                },'primary'),button('Cancel',()=>{editor=false;draw();}));
    }
    function settings(db,draft) {
        const cfg=db.settings;
        const prof={'':t('Current Chat Completion proxy'),...Object.fromEntries(profiles(c).map(p=>[p.id,p.name]))};
        if(cfg.profile && !prof[cfg.profile]) prof[cfg.profile]=t('Profile unavailable');
        const fields={};
        body.append(languagePicker(fields));
        const prefs=sharedSettings(c);
        if(prefs) body.append(button('Load shared settings',()=>{
            editor=false;
            draw({...prefs,enabled:fields.enabled.checked});
            editor=true;
        }));
        body.append(el('small',{},t('Saving a model updates defaults for new chats. Enabling memory applies only to this chat.')));
        const field=(k,title,input)=>{
            if(draft && Object.hasOwn(draft,k)){
                if(input.type==='checkbox') input.checked=draft[k];
                else input.value=draft[k];
            }
            fields[k]=input;
            input.oninput=()=>{editor=true;};
            body.append(label(title,input));
        };
        const num=(k,min,max)=>el('input',{type:'number',value:cfg[k],min,max});
        field('enabled','Enable memory for this chat',el('input',{type:'checkbox',checked:cfg.enabled}));
        field('profile','Connection',select(prof,cfg.profile,false));
        field('model','Model ID',el('input',{value:cfg.model,placeholder:t('Exact model ID from your proxy'),maxLength:160}));
        field('language','Memory language',select(languageNames,memoryLanguage(cfg.language),false));
        body.append(el('small',{},t('Applies to new and updated entries. Existing entries and the source recap stay as written.')));
        field('mode','Mode',select(labels,cfg.mode));
        field('intensity','Intensity',select({low:'Low',medium:'Medium',high:'High'},cfg.intensity));
        field('interval','Frequency',select({0:'Manual only',1:'Every reply',3:'Every 3 replies',5:'Every 5 replies'},cfg.interval));
        field('input','Input budget (tokens)',num('input',2000,24000));
        field('output','Max output (tokens)',num('output',150,10000));
        field('neonThinking','Neon thinking',select({low:'Low effort','1024':'1024 tokens',auto:'Provider default'},cfg.neonThinking??'low'));
        body.append(el('small',{},t('Google AI Studio may require the optional Neon server patch. Budget support depends on your proxy.')));
        field('injection','Main prompt budget (tokens)',num('injection',0,3000));
        field('spoilers','Hide spoilers by default',el('input',{type:'checkbox',checked:cfg.spoilers}));
        body.append(el('small',{},t('Analysis sends selected chat excerpts, thoughts and facts to the chosen model. Charges may apply. SillyTavern saves this chat’s memory on its server.')));
        actions.append(button('Save settings',()=>{
            const data={};
            for(const [k,v] of Object.entries(fields)){
                if(!v.reportValidity()) return;
                data[k]=v.type==='checkbox'?v.checked:typeof cfg[k]==='number'?Number(v.value):v.value.trim();
            }
            editor=false;reveal=false;
            act('settings',data);
        },'primary'));
        body.append(el('small',{},t('Successful requests')+': '+db.stats.calls+' · '+t('input')+' ≈ '+db.stats.input+' · '+t('output')+' ≈ '+db.stats.output),
            el('div',{className:'wsm-row'},button('Export JSON',()=>download(s.key,db)),
                button('Import JSON',()=>pick(t=>{if(confirm(t('Replace this chat’s memory with the contents of the JSON file?'))) act('import',t);})),
                button('Reload file',handlers.reset)),el('small',{},s.key+'.json'));
    }
    const connect=()=>{
        if(window.WaniRoleplayTools?.version===1) window.WaniRoleplayTools.register({
            id:'social-memory',title:'Social Memory',defaultPage:{id:'social-memory',name:'Social'},
            element:root,launcher:launch,controls:head,minHeight:220,display:'flex',
            onMount(){root.hidden=false;},onRelease(){root.hidden=true;launch.hidden=false;},
        });
    };
    window.addEventListener('wani-roleplay-tools:ready',connect);
    connect();
    return {render(next,ctx,working){
        if(s!==next){editor=false;tab='Memory';returnTab='Memory';filter='';which='';reveal=false;page=0;}
        s=next;c=ctx;busy=working;
        draw();
    }};
}
