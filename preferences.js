import {defaults} from './core.js';

const fields=['profile','model','language','mode','intensity','interval','input','output','injection','spoilers','neonThinking','connection'];

function pick(cfg){
    if(typeof cfg?.model!=='string' || !cfg.model.trim()) return null;
    return Object.fromEntries(fields.map(k=>[k,typeof cfg[k]===typeof defaults[k]?cfg[k]:defaults[k]]));
}

export function sharedSettings(c){
    return pick(c.extensionSettings?.waniSocialMemory?.preferences);
}

export function rememberSettings(c,cfg){
    const prefs=pick(cfg);
    if(!prefs || !c.extensionSettings || !c.saveSettingsDebounced) return;
    const store=c.extensionSettings.waniSocialMemory??={};
    if(JSON.stringify(store.preferences)===JSON.stringify(prefs)) return;
    store.preferences=prefs;
    c.saveSettingsDebounced();
}

export function openSettings(c,db){
    const prefs=sharedSettings(c);
    if(!prefs) rememberSettings(c,db.settings);
    else if(!db.settings.model && !db.settings.enabled){
        db.settings={...defaults,...prefs,enabled:false};
    }
}
