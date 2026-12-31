import {readFileSync,writeFileSync,statSync,readdirSync,mkdtempSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';

function currentLog(){
  const id=process.env.CODEX_THREAD_ID;
  if(!id||!/^[a-f0-9-]{32,36}$/i.test(id))return;
  const home=process.env.CODEX_HOME||join(homedir(),'.codex');
  const entries=readdirSync(join(home,'sessions'),{recursive:true,withFileTypes:true});
  const matches=entries.filter(e=>e.isFile()&&e.name.endsWith('-'+id+'.jsonl'));
  if(matches.length===1)return join(matches[0].parentPath,matches[0].name);
}

function main(){
  const path=process.argv[2]||currentLog();
  if(!path||!path.endsWith('.jsonl'))throw Error();
  const stat=statSync(path);
  if(!stat.isFile()||stat.size>64*1024*1024)throw Error();
  const html=readFileSync(new URL('./receipt.html',import.meta.url),'utf8');
  // Evaluate only the bundled parser. Session data is always passed as a string.
  const engine=html.split('<script id="engine">')[1].split('</script>')[0];
  const {analyze,items}=Function(engine+';return {analyze,items}')();
  const row=analyze(readFileSync(path,'utf8'));
  if(row.source!=='Codex')throw Error();
  const list=items([row]);
  const usd=n=>n==null?'—':n>0&&n<.0001?'<$0.0001':'$'+n.toFixed(4);
  const file=join(mkdtempSync(join(tmpdir(),'wydi-')),'receipt.html');
  const snapshot=JSON.stringify(row).replaceAll('<','\\u003c');
  writeFileSync(file,html.replace('const snapshot=null;',()=> 'const snapshot='+snapshot+';'),{mode:0o600});
  console.log('ITEM | TOKENS | EST. API USD (standard short context)');
  list.forEach((t,i)=>console.log(i+1,t.label,'|',t.tokens??'—','|',usd(t.usd)));
  const total=list.every(t=>t.usd!=null)?list.reduce((s,t)=>s+t.usd,0):null;
  console.log('TOTAL |',list.every(t=>t.known)?row.total:'—','|',usd(total));
  console.log(file);
}
try{main()}catch{
  console.error('Could not generate receipt. Supply one readable Codex .jsonl file up to 64 MiB and check temporary storage.');
  process.exitCode=1;
}
