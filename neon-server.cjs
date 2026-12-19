// Optional, reversible compatibility patch for SillyTavern's Google AI Studio adapter.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const anchor = '    const body = getGeminiBody();';
const code = [
    '    // Social Memory: Neon only',
    "    if (!useVertexAi && model === 'gemini-4-neon' && !body.generationConfig.thinkingConfig) {",
    "        if (request.body.social_memory_neon === 'low') body.generationConfig.thinkingConfig = { thinkingLevel: 'low' };",
    "        if (request.body.social_memory_neon === '1024') body.generationConfig.thinkingConfig = { thinkingBudget: 1024 };",
    '    }',
].join('\n');

function patch(source, remove=false) {
    const block=anchor+(source.includes('\r\n')?'\r\n':'\n')+code.replaceAll('\n',source.includes('\r\n')?'\r\n':'\n');
    if(source.includes(block)) return remove?source.replace(block,anchor):source;
    if(source.includes('Social Memory: Neon only') || source.split(anchor).length!==2 ||
        !source.includes('const model = String(request.body.model);') || !source.includes('if (useVertexAi)'))
        throw Error('Unsupported server source. No changes made.');
    return remove?source:source.replace(anchor,block);
}
module.exports={patch};
if(require.main===module){
    const remove=process.argv[2]==='undo';
    let root=__dirname;
    const relative='src/endpoints/backends/chat-completions.js';
    while(!fs.existsSync(path.join(root,relative)) || !fs.existsSync(path.join(root,'server.js'))){
        if(path.dirname(root)===root) throw Error('Run from the installed extension under SillyTavern.');
        root=path.dirname(root);
    }
    const file=path.join(root,relative);
    const source=fs.readFileSync(file,'utf8');
    const next=patch(source,remove);
    if(next===source){ console.log('Already in requested state.'); process.exit(0); }
    const check=spawnSync(process.execPath,['--input-type=module','--check'],{input:next,encoding:'utf8'});
    if(check.status!==0) throw Error('Syntax check failed. No changes made.');
    const temp=file+'.social-memory.tmp';
    fs.writeFileSync(temp,next,{flag:'wx'});
    if(fs.readFileSync(file,'utf8')!==source) throw Error('Server source changed. Original left untouched.');
    fs.renameSync(temp,file);
    console.log(remove?'Neon patch removed. Restart SillyTavern.':'Neon patch installed. Restart SillyTavern.');
}
