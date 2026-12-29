import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const html=readFileSync(new URL('./receipt.html', import.meta.url),'utf8');
const analyze=Function(html.split('<script id="engine">')[1].split('</script>')[0]+';return analyze')();
const log=(...items)=>analyze(items.map(x=>JSON.stringify(x)).join('\n'));
const usage=n=>({type:'event_msg',payload:{type:'token_count',info:{total_token_usage:{input_tokens:n,cached_input_tokens:5,output_tokens:2,reasoning_output_tokens:1}}}});
const items=Function(html.split('<script id="engine">')[1].split('</script>')[0]+';return items')();
const model={type:'turn_context',payload:{model:'gpt-6.3-astra'}};
const task={type:'event_msg',payload:{type:'user_message',message:'Fix private secret'}};
test('Price deltas, repeated snapshots and private labels',()=>{
  const row=log(model,task,usage(10),usage(10),task,usage(25));
  const bill=items([row]);
  assert.deepEqual(bill.map(t=>t.tokens),[12,15]);
  assert.deepEqual(bill.map(t=>t.usd),[122/1e6,120/1e6]);
  assert(!JSON.stringify(row).includes('secret'));
});
test('Missing model, missing usage, override and resets',()=>{
  assert.equal(items([log(task,usage(10))])[0].usd,null);
  assert.equal(items([log(task,usage(10))],[1,2,3])[0].usd,21/1e6);
  assert.equal(items([log(model,task)])[0].tokens,null);
  assert.equal(items([log(model,task,usage(25),usage(10))])[0].usd,null);
});
test('Three tasks reconcile with the session receipt',()=>{
  const u=(input_tokens,cached_input_tokens,output_tokens)=>({type:'event_msg',payload:{type:'token_count',info:{total_token_usage:{input_tokens,cached_input_tokens,output_tokens}}}});
  const r=log(model,task,u(9500,4100,1200),task,u(18620,9280,2410),task,u(34800,16900,4180));
  const lines=items([r]);
  assert.deepEqual(lines.map(t=>t.tokens),[10700,10330,17950]);
  assert.equal(r.total,38980);
  assert.equal(lines.reduce((a,t)=>a+t.usd,0).toFixed(4),'0.3172');
});
