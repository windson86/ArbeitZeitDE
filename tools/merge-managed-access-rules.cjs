
'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const flag="auth != null && auth.uid.matches(/^werkregie_[a-f0-9-]{36}$/) && root.child('employeeCredentials').child(auth.uid).child('mode').val() === 'managed'";
const credentials="/employeeCredentials/$uid/.read";
function build(live,reference) {
    assert(live?.rules?.['.read']===false&&live.rules['.write']===false);
    assert(reference?.rules?.['.read']===false&&reference.rules['.write']===false);
    const out=structuredClone(live); const changed=[];
    function walk(node, spec, path) {
        for(const [name,before] of Object.entries(node)) {
            const here=path+'/'+name;
            const candidate=spec?.[name];
            if (name==='.read'||name==='.write') {
                if(typeof before!=='boolean'&&typeof before!=='string')throw Error('Unexpected rules value '+here);
                if(before===candidate)continue;
                assert(before===false||typeof before==='string','Broad live access needs manual review: '+here);
                assert(candidate===undefined||candidate===false||typeof candidate==='string','Broad candidate access needs review: '+here);
                if (!spec || candidate===undefined) {
                    if (before===false)continue;
                    node[name]='('+flag+') ? false : ('+before+')';
                } else {
                    if(here===credentials)assert(typeof candidate==='string'&&candidate.includes('auth.uid === $uid'),'Missing self-read guard');
                    node[name]='('+flag+') ? ('+candidate+') : ('+before+')';
                }
                assert(node[name].length<128000,'Rule is too long: '+here);
                changed.push(here);
            } else if(!name.startsWith('.')&&before&&typeof before==='object'&&!Array.isArray(before))walk(before,candidate,here);
        }
    }
    walk(out.rules,reference.rules,'');
    assert(changed.includes(credentials),'Missing employee password state rule');
    return {out,changed};
}
module.exports=build;
if(require.main===module){
    const [before,ref,target]=process.argv.slice(2);
    assert(before&&ref&&target,'Usage: node tools/merge-managed-access-rules.cjs live.json reference.json candidate.json');
    const parse=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    const {out,changed}=build(parse(before),parse(ref));
    fs.writeFileSync(target,JSON.stringify(out,null,2)+'\n');
    console.log('Prepared '+changed.length+' scoped rule variants. Nothing was deployed.');
}
