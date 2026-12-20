// Pure functions. Recap discovery and history reconciliation never call a model.
export const sections = {
    npcs_facts: 'Characters', npcs_mentioned: 'Mentions', memorable_events: 'Timeline',
    visited_locations: 'Locations', secrets: 'Secrets', current_relationships: 'Relationships',
    planned_events: 'Plans', active_quests: 'Active quests',
};
export const directorTypes = {motive: 'Private motive', candidate: 'Potential NPC'};
export const types = {
    ...directorTypes,
    character: 'Character', relationship: 'Relationship', intention: 'Intention',
    event: 'Event', secret: 'Secret',
};
export const modes = {
    observer: 'Record only explicit facts from the evidence. No simulation.',
    simulator: 'Also develop existing relationships or intentions offscreen if supported. Do not start unrelated subplots.',
    director: 'NPCs may independently form or revise ties, pursue goals offscreen, initiate contact, clash or reconcile. Feelings may be spontaneous, mixed, biased or one-sided. No prior conflict or wrongdoing is required. Friendship, cooperation, attraction, rivalry and intrigue are all optional. Never force drama.',
};
export const memoryLanguages = {en:'English', ru:'Russian'};
export function memoryLanguage(code) {
    return Object.hasOwn(memoryLanguages,code) ? code : 'en';
}
export const defaults = {
    enabled: false, profile: '', model: '', language: 'en', mode: 'simulator', intensity: 'medium', neonThinking:'low',
    interval: 3, input: 4000, output: 500, injection: 450, spoilers: false, connection: '',
};

// Non-cryptographic identity for deduplication, available over HTTP on a LAN too.
export function hash(s) {
    let a = 0x811c9dc5, b = 0x9747b28c;
    for (let i=0; i<s.length; i++) {
        a = Math.imul(a ^ s.charCodeAt(i), 16777619);
        b = Math.imul(b ^ s.charCodeAt(i), 0x5bd1e995);
    }
    return (a>>>0).toString(16).padStart(8,'0') + (b>>>0).toString(16).padStart(8,'0');
}
export function parseRecap(text, at = -1) {
    if (!/<npcs_facts\s*>/i.test(text)) return null;
    const entries = [];
    for (const section of Object.keys(sections)) {
        const match = text.match(new RegExp('<'+section+'\\s*>([\\s\\S]*?)<\\/'+section+'\\s*>','i'));
        if (!match) continue;
        for (const line of match[1].split(/^\s*[-*•]\s+/m).map(s=>s.trim()).filter(Boolean)) {
            const value = line.replace(/\s+/g,' ');
            entries.push({section, value, id:hash(section + ':' + value)});
        }
    }
    if (!entries.some(r=>r.section==='npcs_facts') || !entries.some(r=>r.section!=='npcs_facts')) return null;
    return { at, entries, key:hash(entries.map(r=>r.id).join('/')) };
}
export function latestRecap(chat) {
    for (let i=chat.length-1;i>=0;i--) {
        const m=chat[i];
        if (!m?.is_user && !m?.is_system) continue;
        const recap=parseRecap(String(m.mes??''),i);
        if (recap) return recap;
    }
    return null;
}
export function delta(old, recap) {
    const seen=new Set(old?.entries.map(x=>x.id));
    return (recap?.entries??[]).filter(x=>!seen.has(x.id));
}
export function fingerprint(m) {
    // Hiding a message from the prompt must not undo the story.
    return hash(JSON.stringify([m?.is_user,m?.name,m?.send_date,m?.swipe_id??0,m?.mes]));
}
export function clean(s, length=450) {
    return String(s??'').replace(/[<>{}\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim().slice(0,length);
}
export function extract(m) {
    if (!m || m.is_system || !m.mes || /<npcs_facts\s*>/i.test(m.mes)) return '';
    const get=tag=>m.mes.match(new RegExp('<'+tag+'>([\\s\\S]*?)<\\/'+tag+'>','i'))?.[1]??'';
    const body=m.mes.replace(/<(scene_prep|infoblock|think|reasoning)>[\s\S]*?(?:<\/\1>|$)/gi,'').trim();
    if (!body || /^[\[(]?\s*ooc\s*:/i.test(body)) return '';
    const context=['date','time','location','char_thoughts'].map(tag=>[tag,clean(get(tag),950)]).filter(x=>x[1]);
    return [clean(m.name,70),clean(body,14000),...context];
}
export function empty() {
    return { version:1, rev:0, settings:{...defaults}, records:[], log:[], recap:null, pending:[],
        last:-1, stats:{calls:0,input:0,output:0}, rosterOffset:0 };
}
export function validate(data) {
    if (data?.version!==1 || !Array.isArray(data.records) || !Array.isArray(data.log)
        || !Array.isArray(data.pending) || !Number.isInteger(data.last) || !data.settings || !data.stats
        || data.records.some(r=>!Object.hasOwn(types,r.kind)||!r.id||!r.text)
        || (data.recap && !Array.isArray(data.recap.entries))) throw Error('Invalid Social Memory file.');
    return data;
}
export function syncRecap(db, recap) {
    if (!recap || (db.recap?.key===recap.key && db.recap.at===recap.at)) return false;
    // A fresh injected recap closes the previous chapter. Keep its social facts
    // even if the player subsequently removes the old messages from context.
    if(recap.at>=0 && recap.at>db.last) {
        db.log=[];
        db.last=recap.at;
    }
    const ids=new Set([...db.pending,...delta(db.recap,recap).map(r=>r.id)]);
    db.pending=recap.entries.map(r=>r.id).filter(id=>ids.has(id));
    db.recap=recap;
    return true;
}
export function undoChanged(db, chat) {
    const index=db.log.findIndex(l=>l.refs.some(([i,key])=>!chat[i] || fingerprint(chat[i])!==key));
    if(index<0) return false;
    for(const entry of db.log.splice(index).reverse()) {
        for (const {id,before,after} of entry.changes.slice().reverse()) {
            const i=db.records.findIndex(x=>x.id===id);
            if(i<0 || db.records[i].stamp!==after) continue; // manual edits take priority
            if(before) db.records[i]=before;
            else db.records.splice(i,1);
        }
        db.last=entry.last;
        db.pending=[...new Set([...entry.used,...db.pending])];
    }
    return true;
}
export function makeRow(item,id,date,origin='manual') {
    const row={id,kind:item.kind, people:clean(item.people,180),known:clean(item.kind==='motive'?item.people:item.kind==='candidate'?'':item.known,180),
        text:clean(item.text,520),date:clean(date,42),origin,pinned:false,archived:false};
    if (!Object.hasOwn(types,row.kind) || !row.people || !row.text) throw Error('Check the entry type, participants and description.');
    row.stamp=hash(JSON.stringify(row));
    return row;
}
export function parseReply(raw, allowed, initializing=false) {
    const src=String(raw).trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'');
    const data=JSON.parse(src);
    if (!Array.isArray(data?.changes) || data.changes.length>(initializing?16:3)) throw Error('Expected JSON with a changes array of up to 3 operations.');
    const seen=new Set();
    for(const op of data.changes) {
        if(initializing && (op?.op!=='add'||op.kind!=='relationship')) throw Error('Unknown operation.');
        if(!op || !['add','update','archive'].includes(op.op)) throw Error('Unknown operation.');
        if(op.op!=='add') {
            if(!allowed.has(op.id) || seen.has(op.id)) throw Error('Unknown or duplicate ID.');
            seen.add(op.id);
        }
        if(op.op!=='archive') {
            if(['text','people','known'].some(k=>typeof op[k]!=='string')) throw Error('Incomplete entry.');
            makeRow(op,'test','');
        }
    }
    return data.changes;
}
export function commit(db,batch,ops) {
    const changes=[];
    for (const op of ops) {
        const i=op.op==='add' ? -1 : db.records.findIndex(r=>r.id===op.id);
        const before=db.records[i];
        if (batch.origin!=='director' && (Object.hasOwn(directorTypes,op.kind) || Object.hasOwn(directorTypes,before?.kind))) continue;
        if (before?.pinned || before?.archived || (op.op!=='add' && !before)) continue;
        const id=before?.id || 's'+hash(JSON.stringify([batch.refs,op.kind,op.people,op.text]));
        const row=op.op==='archive' ? {...before,archived:true,stamp:hash(before.stamp+'archive')}
            : makeRow(op,id,batch.date,batch.origin);
        if (i<0 && db.records.some(r=>r.id===id || (!r.archived && r.kind===row.kind && r.text===row.text))) continue;
        if(i<0) db.records.push(row);
        else db.records[i]=row;
        changes.push({id,before,after:row.stamp});
    }
    db.log.push({refs:batch.refs, last:db.last, changes, used:batch.used});
    db.last=batch.end;
    const used=new Set(batch.used);
    db.pending=db.pending.filter(id=>!used.has(id));
    db.rosterOffset++;
    return changes.length;
}

export function addRelationships(db,batch,content,links) {
    const ops=parseReply(content,new Set(),true).map(op=>{
        if(op.directional===true) return op;
        const names=op.people.split(/\s*(?:→|->|↔|⇄)\s*/);
        return names.length===2?{...op,people:names.join(' ↔ ')}:op;
    });
    const key=s=>{
        const text=(links?links.resolve(s):s).toLowerCase().replace(/->/g,'→').replace(/\s+/g,'');
        return text.split(/[↔⇄]/).sort().join('↔');
    };
    const seen=new Set(db.records.filter(r=>r.kind==='relationship').map(r=>key(r.people)));
    let count=0;
    for(const op of links?links.filter(ops,db.records):ops) {
        const pair=key(clean(op.people,180));
        if(seen.has(pair)) continue;
        seen.add(pair);
        db.records.push(makeRow(op,'init-'+hash(pair),'','recap'));
        count++;
    }
    const ids=new Set(batch.used);
    db.initializedEntries=[...new Set([...(db.initializedEntries??[]),...ids])];
    db.pending=db.pending.filter(id=>!ids.has(id));
    return count;
}
