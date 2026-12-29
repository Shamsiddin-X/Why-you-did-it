import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const html=readFileSync(new URL('./index.html', import.meta.url),'utf8');
const analyze=Function(html.split('<script id="engine">')[1].split('</script>')[0]+';return analyze')();
const log=(...items)=>analyze(items.map(x=>JSON.stringify(x)).join('\n'));
const usage=n=>({type:'event_msg',payload:{type:'token_count',info:{total_token_usage:{input_tokens:n,cached_input_tokens:5,output_tokens:2,reasoning_output_tokens:1}}}});
test('Codex cumulative snapshots and subset counters',()=>{
 const r=log(usage(10),usage(22),usage(22));
 assert.deepEqual([r.total,r.input,r.cached,r.output],[24,17,5,2]);
});
test('Claude repeated message IDs and cache writes',()=>{
 const a={type:'assistant',message:{id:'m',usage:{input_tokens:12,cache_read_input_tokens:2,cache_creation_input_tokens:3,output_tokens:4},content:[{type:'tool_use',id:'t',name:'Read',input:{file_path:'secret.txt'}}]}};
 const r=log(a,a,{type:'user',message:{content:[{type:'tool_result',tool_use_id:'t',is_error:true}]}});
 assert.equal(r.total,21);assert.equal(r.tools.read,1);assert.equal(r.errors,1);assert(!JSON.stringify(r).includes('secret'));
});
test('Edit breaks a repeat sequence',()=>{
 const item=payload=>({type:'response_item',payload});
 const read=item({type:'function_call',name:'exec_command',arguments:'{"command":"cat a"}'});
 const r=log(read,read,item({type:'custom_tool_call',name:'apply_patch'}),read,item({type:'function_call_output',output:'Exit code: 1'}));
 assert.equal(r.repeats,1);assert.equal(r.tools.edit,1);assert.equal(r.errors,1)
});
test('Unknown logs and partial lines',()=>{const r=analyze('{bad\n{}\nnull');assert.equal(r.invalid,2);assert.equal(r.records,0)});

test('UI sample, local upload and anonymized receipt',async()=>{
  const nodes = new Map();
  const node=()=>({style:{},append(){},replaceChildren(){}});
  const document={createElement:node,getElementById(id){
    if(!nodes.has(id))nodes.set(id,node());
    return nodes.get(id);
  }};
  const app=Function('document','analyze',html.split('<script>')[1].split('</script>')[0]+';return {openLogs,report:()=>receipt}')(document,analyze);
  assert.equal(app.report().total,38980);
  await app.openLogs([{name:'secret.jsonl',size:42,text:async()=>JSON.stringify(usage(45))}]);
  assert.equal(app.report().total,47);
  assert.equal(app.report().sample,false);
  assert(!JSON.stringify(app.report()).includes('secret'));
});
