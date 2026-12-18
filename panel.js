import {makeRow,types,sections,memoryLanguages,memoryLanguage} from './core.js';
import {estimate} from './context.js';
import {profiles} from './service.js';

const labels={observer:'Observer',simulator:'Simulator',director:'Director'};
function el(tag,props={},...children) {
    const node=Object.assign(document.createElement(tag),props);
    node.append(...children);
    return node;
}
const button=(text,onclick,cls='')=>el('button',{type:'button',textContent:text,onclick,className:cls});
const label=(s,input)=>el('label',{},s,input);
const select=(options,value)=>el('select',{},...Object.entries(options).map(([v,t])=>new Option(t,v,false,v===String(value))));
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
    const launch=button('◈ Social',()=>{root.hidden=false;launch.hidden=true;},'wsm-launch');
    const close=button('×',()=>{root.hidden=true;launch.hidden=false;},'wsm-close');
    const controls=el('div',{className:'wsm-row'},close);
    const head=el('header',{},el('strong',{},'Social Memory'),controls);
    const status=el('div',{className:'wsm-status',role:'status'});
    const nav=el('div',{className:'wsm-row'});
    const body=el('div',{className:'wsm-body'});
    const root=el('section',{id:'wani-sm',hidden:true},head,status,nav,body);
    document.body.append(launch,root);
    let s,c,busy,tab='Memory',filter='',which='',reveal=false,editor=false,page=0;
    const act=(k,v)=>handlers.action(k,v);
    function draw(){
        const db=s?.db;
        status.textContent=s?.msg??'';
        nav.replaceChildren();
        if(!db||s.error) {
            body.replaceChildren(button('Reload file',handlers.reset));
            return;
        }
        for(const name of ['Memory','Recap','Archive','Settings']) nav.append(button(name,()=>{
            tab=name;filter='';which='';page=0;editor=false;draw();
        },name===tab?'chosen':''));
        if(editor) return;
        const cfg=db.settings;
        const badge=(cfg.enabled?'● ':'○ ')+(cfg.enabled?labels[cfg.mode]:'Off');
        const meter=el('div',{className:'wsm-meter'},badge+' · new replies: '+(s.count??0)+' · prompt ≈ '+estimate(s.prompt||'')+' tokens');
        const run=button(busy?'Stop':'Update',()=>busy?handlers.stop():handlers.run(false),'primary');
        const add=button('+ Add entry',()=>edit());
        const hint=el('small',{},!cfg.model?'Set a model ID in Settings to analyze replies. You can already browse the recap.':'Update sends one request using the selected connection.');
        body.replaceChildren(meter);
        if(tab==='Settings') return settings(db);
        if(tab==='Recap') {
            body.append(el('div',{className:'wsm-row'},
                button('Review batch',()=>handlers.run(true),'primary'),
                button('Load file',()=>pick(data=>act('recap',data))),
                button('Use chat',()=>act('auto'))));
            body.append(el('small',{},(db.manualRecap?'Imported file':db.recap?'Chat message #'+db.recap.at:'No recap found')+
                ' · '+(db.recap?.entries.length??0)+' entries · pending review: '+db.pending.length+
                '. Review batch sends one batch to the model. Local parsing is free.'));
        } else if(tab==='Memory') body.append(el('div',{className:'wsm-row'},run,add),hint);
        if(cfg.spoilers || reveal) body.append(button(reveal?'Hide spoilers':'Show entries',()=>{reveal=!reveal;draw();}));
        if(cfg.spoilers && !reveal) return;
        const search=el('input',{placeholder:'Search',type:'search',value:filter});
        const isSource=tab==='Recap';
        const options=select({'':'All',...(isSource?sections:types)},which);
        const list=el('div',{className:'wsm-list'});
        body.append(el('div',{className:'wsm-row'},search,options),list);
        function rows() {
            const items=(isSource?db.recap?.entries??[]:db.records.filter(r=>r.archived===(tab==='Archive')).reverse()
                .sort((a,b)=>Number(b.pinned)-Number(a.pinned)))
                .filter(r=>(!which||(r.kind??r.section)===which)&&
                    [r.people,r.text,r.known,r.value].join(' ').toLowerCase().includes(filter.toLowerCase()));
            list.replaceChildren();
            if(!items.length) list.append(el('p',{},'No entries yet.'));
            page=Math.min(page,Math.max(0,Math.ceil(items.length/15)-1));
            for(const r of items.slice(page*15,page*15+15)){
                const box=el('article');
                if(isSource) box.append(el('small',{},sections[r.section]),el('div',{},r.value));
                else {
                    box.append(el('small',{},[types[r.kind],r.date,labels[r.origin]||({manual:'Manual',recap:'Recap'})[r.origin]].filter(Boolean).join(' · ')),
                        el('strong',{},r.people),el('div',{},r.text),el('small',{},'Known by: '+(r.known||'unknown')));
                    box.append(el('div',{className:'wsm-row'},
                        button('Edit',()=>edit(r)),
                        button(r.pinned?'Unpin':'Pin',()=>act('row',{...r,pinned:!r.pinned})),
                        button(r.archived?'Restore':'Archive entry',()=>act('row',{...r,archived:!r.archived})),
                        button('Delete',()=>{if(confirm('Delete this entry?')) act('remove',r);})));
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
        const kind=select(types,r.kind||'relationship');
        const people=el('input',{value:r.people||'',placeholder:'From → To',maxLength:180});
        const text=el('textarea',{value:r.text||'',rows:4,maxLength:520});
        const known=el('input',{value:r.known||'',maxLength:180});
        const date=el('input',{value:r.date||'',maxLength:42});
        body.replaceChildren(label('Type',kind),label('Participants',people),label('Description',text),
            label('Known by',known),label('Story date',date),el('div',{className:'wsm-row'},
                button('Save',()=>{
                    try{
                        const row=makeRow({kind:kind.value,people:people.value,text:text.value,known:known.value},
                            r.id||'m'+Date.now(),date.value);
                        editor=false;
                        act('row',{...r,...row,archived:!!r.archived,pinned:!!r.pinned});
                    }catch(e){status.textContent=e.message;}
                },'primary'),button('Cancel',()=>{editor=false;draw();})));
    }
    function settings(db) {
        const cfg=db.settings;
        const prof={'':'Current Chat Completion proxy',...Object.fromEntries(profiles(c).map(p=>[p.id,p.name]))};
        if(cfg.profile && !prof[cfg.profile]) prof[cfg.profile]='Profile unavailable';
        const fields={};
        const field=(k,title,input)=>{
            fields[k]=input;
            input.oninput=()=>{editor=true;};
            body.append(label(title,input));
        };
        const num=(k,min,max)=>el('input',{type:'number',value:cfg[k],min,max});
        field('enabled','Enable memory for this chat',el('input',{type:'checkbox',checked:cfg.enabled}));
        field('profile','Connection',select(prof,cfg.profile));
        field('model','Model ID',el('input',{value:cfg.model,placeholder:'Exact model ID from your proxy',maxLength:160}));
        field('language','Memory language',select(memoryLanguages,memoryLanguage(cfg.language)));
        body.append(el('small',{},'Applies to new and updated entries. Existing entries and the source recap stay as written.'));
        field('mode','Mode',select(labels,cfg.mode));
        field('intensity','Intensity',select({low:'Low',medium:'Medium',high:'High'},cfg.intensity));
        field('interval','Frequency',select({0:'Manual only',1:'Every reply',3:'Every 3 replies',5:'Every 5 replies'},cfg.interval));
        field('input','Input budget (tokens)',num('input',2000,24000));
        field('output','Max output (tokens)',num('output',150,4000));
        field('injection','Main prompt budget (tokens)',num('injection',0,3000));
        field('spoilers','Hide spoilers by default',el('input',{type:'checkbox',checked:cfg.spoilers}));
        body.append(el('small',{},'Analysis sends selected chat excerpts, thoughts and facts to the chosen model. Charges may apply. SillyTavern saves this chat’s memory on its server.'));
        body.append(button('Save settings',()=>{
            const data={};
            for(const [k,v] of Object.entries(fields)){
                if(!v.reportValidity()) return;
                data[k]=v.type==='checkbox'?v.checked:typeof cfg[k]==='number'?Number(v.value):v.value.trim();
            }
            editor=false;reveal=false;
            act('settings',data);
        },'primary'));
        body.append(el('small',{},'Successful requests: '+db.stats.calls+' · input ≈ '+db.stats.input+' · output ≈ '+db.stats.output),
            el('div',{className:'wsm-row'},button('Export JSON',()=>download(s.key,db)),
                button('Import JSON',()=>pick(t=>{if(confirm('Replace this chat’s memory with the contents of the JSON file?')) act('import',t);})),
                button('Reload file',handlers.reset)),el('small',{},s.key+'.json'));
    }
    const connect=()=>{
        if(window.WaniRoleplayTools?.version===1) window.WaniRoleplayTools.register({
            id:'social-memory',title:'Social Memory',defaultPage:{id:'social-memory',name:'Social'},
            element:root,launcher:launch,controls,minHeight:220,display:'flex',
            onMount(){root.hidden=false;},onRelease(){root.hidden=true;launch.hidden=false;},
        });
    };
    window.addEventListener('wani-roleplay-tools:ready',connect);
    connect();
    return {render(next,ctx,working){
        if(s!==next){editor=false;tab='Memory';filter='';which='';reveal=false;page=0;}
        s=next;c=ctx;busy=working;
        draw();
    }};
}
