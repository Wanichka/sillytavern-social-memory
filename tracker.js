// Read only the active chat. Never write back or use a cross-chat fallback.
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function tracker(c={}) {
    const source=(c.chatMetadata??c.chat_metadata)?.rm_tracker_memory??{};
    const owners=new Map(), people=[];
    for(const [name,item] of Object.entries(source)) {
        if(!item||typeof item!=='object'||!norm(name)) continue;
        const aliases=[...(Array.isArray(item.aliases)?item.aliases:[]),item.displayName]
            .filter(a=>typeof a==='string' && norm(a) && norm(a)!==norm(name));
        people.push({name,aliases,item});
        owners.set(norm(name),name);
    }
    const primary=new Set(owners.keys());
    for(const {name,aliases} of people) for(const a of aliases) {
        const k=norm(a);
        if(!primary.has(k)) owners.set(k,owners.has(k)&&owners.get(k)!==name?null:name);
    }
    const canonical=name=>owners.get(norm(name))||name.trim();
    const names=[...owners.keys()].filter(k=>owners.get(k)).sort((a,b)=>b.length-a.length);
    const re=names.length?new RegExp('(?<![\\p{L}\\p{N}_])(?:'+names.map(escape).join('|')+')(?![\\p{L}\\p{N}_])','giu'):null;
    const resolve=text=>re?text.normalize('NFKC').replace(re,canonical):text;
    const player=new Set([c.name1,'{{user}}','user','player'].filter(Boolean).map(norm));
    const pair=s=>s.split(/\s*(?:→|->|↔|⇄|—|,|;|\||\/)\s*/).map(canonical);
    const isPlayer=r=>r.kind==='relationship' && pair(r.people).some(n=>player.has(norm(n)));
    const key=s=>{
        const parts=pair(resolve(s)).map(norm);
        return /[↔⇄]/.test(s)?parts.sort().join('↔'):parts.join('→');
    };
    function filter(ops,records=[]) {
        const seen=new Set(records.filter(r=>r.kind==='relationship').map(r=>key(r.people)));
        return ops.flatMap(op=>{
            if(op.op==='archive') return [op];
            const row={...op,people:resolve(op.people),known:resolve(op.known)};
            if(row.kind==='relationship'){
                if(isPlayer(row)) return [];
                const ids=pair(row.people);
                if(c.name1 && (ids.length!==2 || ids.some(n=>!n) || norm(ids[0])===norm(ids[1]))) return [];
                const k=key(row.people);
                if(op.op==='add' && seen.has(k)) return [];
                if(op.op==='update' && records.some(r=>r.id!==op.id && r.kind==='relationship' && key(r.people)===k)) return [];
                seen.add(k);
            }
            return [row];
        });
    }
    function relevant(text) {
        if(!re) return [];
        const matches=[...text.normalize('NFKC').matchAll(re)].map(m=>canonical(m[0]));
        return [...new Set(matches.reverse())].slice(0,5).map(name=>{
            const {aliases,item}=people.find(p=>p.name===name);
            const ref={name,aliases:aliases.filter(a=>canonical(a)===name).slice(0,5)};
            for(const axis of ['trust','love','desire','hostility','jealousy']) {
                if(typeof item[axis]==='number'||typeof item[axis]==='string') ref[axis]=item[axis];
            }
            if(typeof item.dynamic==='string') ref.dynamic=item.dynamic.slice(0,140);
            return ref;
        });
    }
    const roster=people.map(({name,aliases})=>[name,...aliases.filter(a=>canonical(a)===name)]);
    return {resolve,isPlayer,filter,relevant,roster};
}

// Approximate spellings are suggestions only. Never apply without user review.
const latin='a b v g d e e zh z i y k l m n o p r s t u f h ts ch sh shch _ y _ e yu ya'.split(' ');
const letters=Object.fromEntries([...'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'].map((ch,i)=>[ch,latin[i]]));
function sound(name) {
    return norm(name).replace(/[а-яё]/g,ch=>letters[ch]).replace(/[_ьъ'’.-]/g,'')
        .replace(/\bjea/g,'zha').replace(/dzh|j/g,'dzh').replace(/th/g,'t')
        .replace(/aw\b/g,'o').replace(/engui/g,'ingvi').replace(/gui/g,'gvi').replace(/w/g,'v')
        .replace(/c(?![hei])/g,'k').replace(/kh/g,'h');
}
export function nameSuggestions(records,links) {
    const index=new Map(), result=new Map();
    for(const [name,...aliases] of links.roster) {
        if(!/[а-яё]/i.test(name)) continue;
        for(const candidate of [name,...aliases]){
            const k=sound(candidate);
            if(!index.has(k)) index.set(k,new Set());
            index.get(k).add(name);
        }
    }
    for(const r of records) {
        if(r.origin!=='recap'||r.stamp?.startsWith('manual-')) continue;
        for(const value of r.people.split(/\s*(?:→|->|↔|⇄|—|,|;|\||\/)\s*/)){
            const from=value.trim();
            if(!/^[a-z][a-z .’'-]*$/i.test(from)) continue;
            const options=index.get(sound(from));
            if(options?.size===1 && !links.roster.some(([n])=>norm(n)===norm(from)))
                result.set(from,[...options][0]);
        }
    }
    return result;
}
export function renameRecap(records,map) {
    if(!map.size) return 0;
    const keys=new Map([...map].map(([k,v])=>[norm(k),v]));
    const re=new RegExp('(?<![\\p{L}\\p{N}_])(?:'+[...keys.keys()].sort((a,b)=>b.length-a.length).map(escape).join('|')+')(?![\\p{L}\\p{N}_])','giu');
    let count=0;
    for(const r of records){
        if(r.origin!=='recap'||r.stamp?.startsWith('manual-')) continue;
        const before=r.people;
        for(const k of ['people','known','text']) if(r[k]) r[k]=r[k].replace(re,m=>keys.get(norm(m))??m);
        if(before!==r.people) count++;
    }
    return count;
}

export function mirrorPairs(records){
    const pairs=[],seen=new Map();
    for(const r of records){
        if(r.kind!=='relationship'||r.origin!=='recap'||r.archived||r.pinned) continue;
        const names=r.people.split(/\s*(?:→|->)\s*/).map(norm);
        if(names.length!==2||names[0]===names[1]) continue;
        const [a,b]=names;
        const other=seen.get(b+'→'+a);
        if(other){pairs.push([other,r]);seen.delete(b+'→'+a);}
        else seen.set(a+'→'+b,r);
    }
    return pairs;
}
