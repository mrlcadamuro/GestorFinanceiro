{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>(Number(n)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const fmtK=n=>{const a=Math.abs(n);return (n<0?'-':'')+(a>=1000?(a/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' mil':Math.round(a).toString())};
const uid=()=>Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-4);
const pad=n=>String(n).padStart(2,'0');
const now=new Date();
const TODAY=`${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
const CUR=TODAY.slice(0,7);
const ym=d=>String(d).slice(0,7);
const addM=(m,n)=>{let [y,mo]=m.split('-').map(Number);mo+=n;while(mo>12){mo-=12;y++}while(mo<1){mo+=12;y--}return `${y}-${pad(mo)}`};
const dim=m=>{const [y,mo]=m.split('-').map(Number);return new Date(y,mo,0).getDate()};
const mName=m=>{const [y,mo]=m.split('-').map(Number);const t=new Date(y,mo-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});return t[0].toUpperCase()+t.slice(1)};
const mShort=m=>{const [y,mo]=m.split('-').map(Number);return new Date(y,mo-1,1).toLocaleDateString('pt-BR',{month:'short'}).replace('.','')};
const dayName=d=>{const [y,mo,da]=d.split('-').map(Number);return new Date(y,mo-1,da).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'short'})};
const parseBR=s=>{s=String(s??'').trim().replace(/[R$\s]/g,'');if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');const n=Number(s);return isFinite(n)?n:NaN};
const TYPES={despesa:'Despesa',receita:'Receita',transferencia:'Transferência'};
const ACCT_TYPES={corrente:'Conta corrente',poupanca:'Poupança',carteira:'Dinheiro',investimento:'Investimento',cartao:'Cartão de crédito'};
const PALETTE=['#3561d8','#d10f58','#0a8f5a','#b45309','#7c3aed','#0891b2','#be185d','#4d7c0f','#c2410c','#475569','#9333ea','#0f766e'];

const DEFAULT_CATS=[['Moradia','despesa',0],['Contas da casa','despesa',0],['Mercado','despesa',0],['Alimentação','despesa',0],['Transporte','despesa',0],['Saúde','despesa',0],['Educação','despesa',0],['Lazer','despesa',0],['Assinaturas','despesa',0],['Compras','despesa',0],['Impostos e taxas','despesa',0],['Outros gastos','despesa',0],['Salário','receita',0],['Renda extra','receita',0],['Rendimentos','receita',0],['Reembolsos','receita',0],['Outras receitas','receita',0]];
const mkCats=budgets=>DEFAULT_CATS.map(([name,kind],i)=>({id:'c'+i,name,kind,color:PALETTE[i%PALETTE.length],budget:(budgets&&budgets[name])||0}));

let S=null; // {accounts,categories,recurring,tx}
const V={tab:'inicio',month:CUR,filter:'todos',acct:'',q:'',chat:[],busy:false};
let store={mode:'local',kind:'local',backend:null,sample:undefined,dirty:new Set(),cfgDirty:false,timer:null,status:'Salvo neste aparelho'};

/* ---------- data helpers ---------- */
const acct=id=>S.accounts.find(a=>a.id===id);
const cat=id=>S.categories.find(c=>c.id===id);
const acctName=id=>acct(id)?.name||'—';
function balance(id){const a=acct(id);let b=Number(a?.initial)||0;for(const t of S.tx){if(!t.paid)continue;if(t.to===id)b+=t.amount;if(t.from===id)b-=t.amount}return b}
function monthTx(m){return S.tx.filter(t=>ym(t.date)===m)}
function summary(m){const tx=monthTx(m);let inc=0,exp=0;for(const t of tx){if(t.type==='receita')inc+=t.amount;if(t.type==='despesa')exp+=t.amount}return{inc,exp,res:inc-exp,tx}}
function recStatus(r,m){if(r.start&&m<r.start)return null;const t=S.tx.find(t=>t.rec===r.id&&ym(t.date)===m);const day=Math.min(r.day,dim(m));const due=`${m}-${pad(day)}`;if(t)return{st:'pago',t,due};if(due<TODAY)return{st:'atrasado',due};return{st:'pendente',due}}
function route(t){
  if(t.type==='despesa')return `${acctName(t.from)} → ${t.payee||cat(t.cat)?.name||'despesa'}`;
  if(t.type==='receita')return `${t.payee||cat(t.cat)?.name||'receita'} → ${acctName(t.to)}`;
  return `${acctName(t.from)} → ${acctName(t.to)}`;
}
function totals(){let contas=0,cartoes=0;for(const a of S.accounts){const b=balance(a.id);if(a.type==='cartao')cartoes+=b;else contas+=b}return{contas,cartoes,liq:contas+cartoes}}
function forecast(m){let f=0;for(const r of S.recurring){if(!r.active)continue;const s=recStatus(r,m);if(!s||s.st==='pago')continue;if(r.type==='receita')f+=r.amount;else if(r.type==='despesa'&&acct(r.from)?.type!=='cartao')f-=r.amount}for(const t of monthTx(m))if(!t.paid){if(t.type==='receita')f+=t.amount;if(t.type==='despesa'&&acct(t.from)?.type!=='cartao')f-=t.amount}return f}

/* ---------- storage ---------- */
const LS='gestor-financeiro-v1';
function lsGet(){try{const s=localStorage.getItem(LS);return s?JSON.parse(s):null}catch(e){return null}}
function lsSet(){try{localStorage.setItem(LS,JSON.stringify(S))}catch(e){}}
function touch(months,cfg){(months||[]).forEach(m=>m&&store.dirty.add(m));if(cfg)store.cfgDirty=true;lsSet();clearTimeout(store.timer);store.timer=setTimeout(flush,700)}
async function flush(){
  if(!store.backend||!S)return;
  const dirty=[...store.dirty];store.dirty.clear();const cfg=store.cfgDirty;store.cfgDirty=false;
  try{
    if(cfg)await store.backend.put('config',{accounts:S.accounts,categories:S.categories,recurring:S.recurring,v:1});
    for(const m of dirty){const items=monthTx(m);if(items.length)await store.backend.put('m-'+m,{items});else await store.backend.del('m-'+m)}
    setStatus('Salvo na nuvem');
  }catch(e){dirty.forEach(m=>store.dirty.add(m));if(cfg)store.cfgDirty=true;setStatus('Falha ao salvar, tentando de novo');clearTimeout(store.timer);store.timer=setTimeout(flush,5000)}
}
function setStatus(s){store.status=s;const el=$('#st');if(el)el.textContent=s}
async function loadFrom(backend){
  const rows=await Promise.race([backend.list(),new Promise((_,r)=>setTimeout(()=>r(new Error('timeout')),15000))]);
  let cfg=null;const tx=[];
  for(const {key,value} of rows){if(!value)continue;if(key==='config')cfg=value;else if(key.startsWith('m-')&&Array.isArray(value.items))tx.push(...value.items)}
  store.backend=backend;store.mode='cloud';
  if(cfg){S={accounts:cfg.accounts||[],categories:cfg.categories||mkCats(),recurring:cfg.recurring||[],tx};lsSet();setStatus('Salvo na nuvem')}
  else if(S){touch([...new Set(S.tx.map(t=>ym(t.date)))],true);setStatus('Enviando para a nuvem')} // leva o que está neste aparelho
  else setStatus('Salvo na nuvem');
  render();
}
/* Dentro do Claude: banco do próprio artifact + IA do Claude */
async function initClaude(c){
  store.kind='claude';
  const [db,user]=await Promise.all([c.use('db'),c.use('user')]);
  c.use('sample').then(s=>{store.sample=s}).catch(()=>{store.sample=null});
  if(!db||!user)return;
  const id=await user.id();if(!id)return;
  const base='data/users/'+id;
  await loadFrom({
    put:(k,v)=>db.doc(base+'/'+k).set(v),
    del:k=>db.doc(base+'/'+k).delete(),
    list:async()=>(await db.collection(base).get()).docs.map(d=>({key:d.id,value:d.data()}))
  });
}
/* Site próprio: Supabase (login + banco) e IA pela rota /api/ai */
async function initSite(){
  store.kind='site';store.sample=null;
  if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('/sw.js').catch(()=>{});
  let cfg=null;try{const r=await fetch('/api/config');if(r.ok)cfg=await r.json()}catch(e){}
  if(!cfg||!cfg.supabaseUrl||!cfg.supabaseAnonKey||!window.supabase){setStatus('Salvo neste aparelho');return}
  const sb=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);store.sb=sb;store.ai=!!cfg.ai;
  const start=async session=>{
    if(!session){store.needLogin=true;render();return}
    if(store.uid===session.user.id)return;
    store.needLogin=false;store.uid=session.user.id;store.email=session.user.email;
    const uid=session.user.id;
    await loadFrom({
      put:async(k,v)=>{const {error}=await sb.from('user_data').upsert({user_id:uid,key:k,value:v,updated_at:new Date().toISOString()});if(error)throw error},
      del:async k=>{const {error}=await sb.from('user_data').delete().eq('user_id',uid).eq('key',k);if(error)throw error},
      list:async()=>{const {data,error}=await sb.from('user_data').select('key,value').eq('user_id',uid);if(error)throw error;return data}
    });
  };
  sb.auth.onAuthStateChange((ev,session)=>{if(ev==='SIGNED_OUT'){store.uid=null;store.needLogin=true;store.backend=null;render()}else if(session)start(session).catch(()=>setStatus('Sem conexão; salvo neste aparelho'))});
  const {data}=await sb.auth.getSession();await start(data.session);
}
async function initCloud(){
  try{const c=window.claude;if(c&&c.use)await initClaude(c);else await initSite()}
  catch(e){setStatus('Salvo neste aparelho')}
}
function loginView(){return `<div class="welcome"><h1>Entrar</h1><p class="muted">Seus dados ficam guardados na sua conta e aparecem em qualquer aparelho. Digite seu e-mail e enviamos um link de acesso.</p>
<form id="loginf"><label class="field"><span>E-mail</span><input type="text" inputmode="email" autocomplete="email" name="email" required></label><button class="btn">Receber link de acesso</button></form>
<p class="small muted" id="loginmsg" style="margin-top:14px"></p></div>`}

/* ---------- demo ---------- */
function demo(){
  let seed=20261130;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;const rr=(a,b)=>Math.round((a+rnd()*(b-a))*100)/100;
  const A=[{id:'a1',name:'Conta corrente',type:'corrente',initial:3200,color:'#3561d8'},{id:'a2',name:'Poupança',type:'poupanca',initial:15000,color:'#0a8f5a'},{id:'a3',name:'Carteira',type:'carteira',initial:150,color:'#b45309'},{id:'a4',name:'Cartão de crédito',type:'cartao',initial:0,limit:8000,closeDay:3,dueDay:10,color:'#d10f58'}];
  const C=mkCats({'Mercado':1400,'Alimentação':700,'Transporte':400,'Lazer':500,'Compras':600,'Assinaturas':200});
  const cid=n=>C.find(c=>c.name===n).id;
  const R=[
    {id:'r1',desc:'Salário',type:'receita',amount:9500,cat:cid('Salário'),to:'a1',payee:'Empresa',day:5,active:true,start:addM(CUR,-5)},
    {id:'r2',desc:'Aluguel',type:'despesa',amount:2200,cat:cid('Moradia'),from:'a1',payee:'Imobiliária',day:5,active:true,start:addM(CUR,-5)},
    {id:'r3',desc:'Condomínio',type:'despesa',amount:650,cat:cid('Moradia'),from:'a1',payee:'Condomínio',day:10,active:true,start:addM(CUR,-5)},
    {id:'r4',desc:'Plano de saúde',type:'despesa',amount:480,cat:cid('Saúde'),from:'a1',payee:'Operadora',day:12,active:true,start:addM(CUR,-5)},
    {id:'r5',desc:'Internet e celular',type:'despesa',amount:179.9,cat:cid('Contas da casa'),from:'a4',payee:'Operadora',day:15,active:true,start:addM(CUR,-5)},
    {id:'r6',desc:'Streaming',type:'despesa',amount:55.9,cat:cid('Assinaturas'),from:'a4',payee:'Streaming',day:18,active:true,start:addM(CUR,-5)},
    {id:'r7',desc:'Academia',type:'despesa',amount:109.9,cat:cid('Saúde'),from:'a4',payee:'Academia',day:8,active:true,start:addM(CUR,-5)},
    {id:'r8',desc:'Guardar na poupança',type:'transferencia',amount:800,from:'a1',to:'a2',day:6,active:true,start:addM(CUR,-5)}];
  const T=[];const today=Number(TODAY.slice(8));
  const add=(date,o)=>T.push({id:uid(),date,paid:true,...o});
  let prevCard=1850;
  for(let k=-5;k<=0;k++){
    const m=addM(CUR,k);const last=k===0?today:dim(m);const D=d=>`${m}-${pad(Math.min(d,last))}`;
    for(const r of R){if(k===0&&(r.id==='r4'||r.id==='r6'))continue;if(r.day>last)continue;add(D(r.day),{type:r.type,amount:r.amount,desc:r.desc,cat:r.cat,from:r.from,to:r.to,payee:r.payee,rec:r.id})}
    if(10<=last)add(D(10),{type:'transferencia',amount:Math.round(prevCard*100)/100,desc:'Pagamento da fatura',from:'a1',to:'a4'});
    let card=0;const buy=(n,a,b,catn,payees,cardP)=>{for(let i=0;i<n;i++){const d=1+Math.floor(rnd()*last);const onCard=rnd()<cardP;const v=rr(a,b);if(onCard)card+=v;add(D(d),{type:'despesa',amount:v,desc:payees[Math.floor(rnd()*payees.length)],cat:cid(catn),from:onCard?'a4':(rnd()<.2?'a3':'a1'),payee:''})}};
    buy(4+Math.floor(rnd()*3),90,420,'Mercado',['Supermercado','Atacadão','Hortifruti'],.6);
    buy(7+Math.floor(rnd()*5),18,95,'Alimentação',['Almoço','Delivery','Padaria','Café'],.8);
    buy(5+Math.floor(rnd()*4),14,70,'Transporte',['Combustível','App de transporte','Estacionamento'],.7);
    buy(2+Math.floor(rnd()*3),45,260,'Lazer',['Cinema','Restaurante','Show','Bar'],.9);
    buy(1+Math.floor(rnd()*3),60,480,'Compras',['Loja online','Farmácia','Roupas'],.8);
    if(rnd()<.5)add(D(20),{type:'receita',amount:rr(400,1500),desc:'Trabalho extra',cat:cid('Renda extra'),to:'a1',payee:'Cliente'});
    add(D(Math.min(28,last)),{type:'receita',amount:rr(60,120),desc:'Rendimento da poupança',cat:cid('Rendimentos'),to:'a2',payee:'Banco'});
    prevCard=card+R.filter(r=>r.from==='a4').reduce((s,r)=>s+r.amount,0);
  }
  return{accounts:A,categories:C,recurring:R,tx:T,demo:true};
}
function fresh(){return{accounts:[{id:uid(),name:'Conta corrente',type:'corrente',initial:0,color:'#3561d8'},{id:uid(),name:'Carteira',type:'carteira',initial:0,color:'#b45309'}],categories:mkCats(),recurring:[],tx:[]}}
function setAll(data){S=data;touch([...new Set(S.tx.map(t=>ym(t.date)))],true);render()}

/* ---------- icons ---------- */
const ic={
inicio:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
lanc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
fixos:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M8 14l2.5 2.5L16 12"/></svg>',
contas:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
ia:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>'};
const TABS=[['inicio','Início'],['lanc','Lançamentos'],['fixos','Fixos'],['contas','Contas'],['ia','Assistente']];

/* ---------- render ---------- */
function render(){
  const root=$('#root');
  if(store.needLogin){root.innerHTML=loginView();return}
  if(!S){root.innerHTML=welcome();return}
  const body={inicio:vInicio,lanc:vLanc,fixos:vFixos,contas:vContas,ia:vIA}[V.tab]();
  root.innerHTML=`<div class="app"><nav class="nav"><div class="brand">Gestor Financeiro</div>${TABS.map(([k,l])=>`<button data-tab="${k}" aria-current="${V.tab===k}">${ic[k]}<span>${l}</span></button>`).join('')}</nav><main>${body}</main></div>${V.tab!=='ia'?'<button class="fab" data-act="newtx">+ Lançar</button>':''}`;
  if(V.tab==='inicio'){drawChart();drawSankey()}
  if(V.tab==='ia'){const c=$('#chatend');if(c)c.scrollIntoView({block:'end'})}
}
function welcome(){return `<div class="welcome"><h1>Seu dinheiro, com origem e destino.</h1>
<p class="muted">Cada real que entra mostra de onde veio e em qual conta caiu. Cada real que sai mostra de qual conta ou cartão saiu e para onde foi.</p>
<ul><li>Contas, poupança, dinheiro e cartões de crédito com fatura</li><li>Gastos fixos cadastrados uma vez, com aviso do que vence e do que atrasou</li><li>Orçamento por categoria e resumo do mês</li><li>Assistente com IA: escreva “gastei 40 no almoço no cartão” e ele lança para você</li></ul>
<div class="acts" style="justify-content:flex-start;margin-top:20px"><button class="btn" data-act="start-fresh">Começar do zero</button><button class="btn ghost" data-act="start-demo">Explorar com dados de exemplo</button></div>
<p class="small muted" style="margin-top:16px">Dá para apagar o exemplo depois em Contas › Zerar dados.</p></div>`}

function monthNav(){return `<div class="mnav"><button data-act="m-prev" aria-label="Mês anterior">‹</button><strong>${esc(mName(V.month))}</strong><button data-act="m-next" aria-label="Próximo mês">›</button></div>`}

function vInicio(){
  const m=V.month,s=summary(m),T=totals(),f=m===CUR?forecast(m):null;
  const exp=s.tx.filter(t=>t.type==='despesa');
  const byCat={};for(const t of exp)byCat[t.cat]=(byCat[t.cat]||0)+t.amount;
  const cats=S.categories.filter(c=>c.kind==='despesa'&&(byCat[c.id]||c.budget)).map(c=>({c,v:byCat[c.id]||0})).sort((a,b)=>b.v-a.v);
  const mx=Math.max(1,...cats.map(x=>Math.max(x.v,x.c.budget||0)));
  const budTot=S.categories.reduce((a,c)=>a+(c.kind==='despesa'?Number(c.budget)||0:0),0);
  const flows=S.accounts.map(a=>{let i=0,o=0;for(const t of s.tx){if(t.to===a.id)i+=t.amount;if(t.from===a.id)o+=t.amount}return{a,i,o}}).filter(x=>x.i||x.o);
  const due=S.recurring.filter(r=>r.active).map(r=>({r,s:recStatus(r,m)})).filter(x=>x.s&&x.s.st!=='pago').sort((a,b)=>a.s.due<b.s.due?-1:1);
  return `<section class="band"><div class="wrap bandgrid"><div>
  <div class="mnav" style="justify-content:space-between;flex-wrap:wrap;gap:8px">${monthNav()}<span class="status" id="st">${esc(store.status)}</span></div>
  <div class="small" style="color:#b9c3dd;margin-top:14px">Saldo nas contas hoje</div>
  <div class="bal num">${fmt(T.contas)}</div>
  <div class="small" style="color:#b9c3dd">${T.cartoes<0?`Faturas em aberto: <b class="num" style="color:#ff86ad">${fmt(-T.cartoes)}</b> · `:''}Patrimônio: <b class="num" style="color:#fff">${fmt(T.liq)}</b></div>
  <div class="figs"><div><span>Entrou</span><b class="num gIn">${fmt(s.inc)}</b></div><div><span>Saiu</span><b class="num gOut">${fmt(s.exp)}</b></div><div><span>Sobrou</span><b class="num">${fmt(s.res)}</b></div></div>
  ${f!==null&&due.length?`<div class="prev">Com os ${due.length} fixos que faltam, o saldo nas contas fecha o mês em <b class="num">${fmt(T.contas+f)}</b>.</div>`:''}
  <form class="ask" id="quick"><input id="quickin" placeholder="Ex.: gastei 42,90 no almoço no cartão" autocomplete="off" aria-label="Lançar escrevendo"><button>Lançar</button></form>
  </div><div class="fig" id="chart" aria-label="Entradas e saídas dos últimos seis meses"></div></div></section>
  <div class="wrap"><div class="cols">
  <div class="card wide"><header><h2>Caminho do dinheiro em ${esc(mName(m).split(' ')[0].toLowerCase())}</h2><span class="small muted">de onde veio › em qual conta passou › para onde foi</span></header><div class="sk" id="sankey"></div></div>
  <div class="stackc"><div class="card"><header><h2>Fixos que faltam pagar</h2><button class="lnk" data-tab="fixos">Ver todos</button></header>
  ${due.length?due.map(({r,s})=>recRow(r,s,m)).join(''):`<div class="empty">${S.recurring.length?'Tudo pago neste mês.':'Cadastre aluguel, internet, salário e outros fixos na aba Fixos.'}</div>`}</div>
  <div class="card"><header><h2>Entrou e saiu por conta</h2></header>
  ${flows.length?`<div class="flow"><span class="h">Conta</span><span class="h" style="text-align:right">Entrou</span><span class="h" style="text-align:right">Saiu</span>${flows.map(x=>`<span class="ttl">${esc(x.a.name)}</span><span class="num in" style="text-align:right">${fmt(x.i)}</span><span class="num out" style="text-align:right">${fmt(x.o)}</span>`).join('')}</div><p class="small muted" style="margin:10px 0 0">Inclui transferências entre suas contas, como pagar a fatura ou guardar na poupança.</p>`:'<div class="empty">Sem movimento neste mês.</div>'}</div></div>
  <div class="stackc"><div class="card"><header><h2>Gastos por categoria</h2><span class="small muted">${budTot?`Orçamento ${fmt(budTot)}`:''}</span></header>
  ${cats.length?cats.map(({c,v})=>{const over=c.budget&&v>c.budget;return `<div class="crow"><div class="top"><span>${esc(c.name)}</span><span class="num ${over?'out':''}"><b>${fmt(v)}</b>${c.budget?` <span class="muted">de ${fmt(c.budget)}</span>`:''}</span></div><div class="bar"><i style="width:${v/mx*100}%;background:${over?'var(--out)':esc(c.color)}"></i>${c.budget?`<i style="left:calc(${c.budget/mx*100}% - 2px);width:2px;background:var(--ink);border-radius:0"></i>`:''}</div></div>`}).join(''):'<div class="empty">Nenhum gasto neste mês.</div>'}</div>
  <div class="card"><header><h2>Últimos lançamentos</h2><button class="lnk" data-tab="lanc">Ver todos</button></header>
  ${s.tx.length?[...s.tx].sort((a,b)=>a.date<b.date?1:-1).slice(0,6).map(txRow).join(''):'<div class="empty">Nada lançado neste mês ainda.</div>'}</div>
  </div></div></div>`;
}
function txRow(t){
  const c=cat(t.cat);const col=t.type==='transferencia'?'var(--tr)':(c?.color||'#475569');
  const sign=t.type==='receita'?'+':t.type==='despesa'?'−':'';const cls=t.type==='receita'?'in':t.type==='despesa'?'out':'tr';
  const letter=t.type==='transferencia'?'⇄':esc((c?.name||'?')[0]);
  return `<div class="row click" data-edit="${esc(t.id)}"><div class="dot" style="background:${esc(col)}">${letter}</div><div><div class="ttl">${esc(t.desc||c?.name||TYPES[t.type])} ${t.paid?'':'<span class="tag pend">pendente</span>'}</div><div class="route">${esc(route(t))}</div></div><div class="amt num ${cls}">${sign} ${fmt(t.amount)}</div></div>`;
}
function recRow(r,s,m){
  const st=s.st==='pago'?'<span class="tag ok">pago</span>':s.st==='atrasado'?`<span class="tag late">venceu dia ${Number(s.due.slice(8))}</span>`:`<span class="tag pend">vence dia ${Number(s.due.slice(8))}</span>`;
  const cls=r.type==='receita'?'in':r.type==='despesa'?'out':'tr';
  const btn=s.st==='pago'?'':`<button class="btn sm" data-pay="${esc(r.id)}" data-m="${m}">${r.type==='receita'?'Recebi':'Paguei'}</button>`;
  return `<div class="row"><div class="dot" style="background:${esc(r.type==='transferencia'?'var(--tr)':cat(r.cat)?.color||'#475569')}">${Number(s.due.slice(8))}</div><div><div class="ttl">${esc(r.desc)} ${st}</div><div class="route">${esc(route(r))}</div></div><div style="display:grid;justify-items:end;gap:4px"><span class="amt num ${cls}">${fmt(s.t?s.t.amount:r.amount)}</span>${btn}</div></div>`;
}
function drawChart(){
  const el=$('#chart');if(!el)return;
  const months=[...Array(6)].map((_,i)=>addM(V.month,i-5));const data=months.map(m=>summary(m));
  const draw=()=>{
    const W=el.clientWidth,H=el.clientHeight;if(!W||!H)return;
    const L=8,R=8,Tp=34,B=46,cw=(W-L-R)/6,mx=Math.max(1,...data.map(d=>Math.max(d.inc,d.exp)));
    const y=v=>Tp+(H-Tp-B)*(1-v/mx);const bw=Math.min(22,cw*.28);
    let g=`<text x="${L}" y="14" fill="#b9c3dd" font-size="13">Entradas <tspan fill="#5ff0b0">■</tspan>  Saídas <tspan fill="#ff86ad">■</tspan>  últimos 6 meses</text>`;
    g+=`<line x1="${L}" x2="${W-R}" y1="${H-B}" y2="${H-B}" stroke="rgba(255,255,255,.25)"/>`;
    data.forEach((d,i)=>{const cx=L+cw*i+cw/2;const sel=months[i]===V.month;
      g+=`<rect x="${cx-bw-2}" y="${y(d.inc)}" width="${bw}" height="${H-B-y(d.inc)}" rx="3" fill="#5ff0b0" opacity="${sel?1:.55}"/>`;
      g+=`<rect x="${cx+2}" y="${y(d.exp)}" width="${bw}" height="${H-B-y(d.exp)}" rx="3" fill="#ff86ad" opacity="${sel?1:.55}"/>`;
      g+=`<text x="${cx}" y="${H-B+18}" text-anchor="middle" fill="${sel?'#fff':'#b9c3dd'}" font-size="13" font-weight="${sel?700:400}">${esc(mShort(months[i]))}</text>`;
      if(W>=360||i%2===1)g+=`<text x="${cx}" y="${H-B+36}" text-anchor="middle" fill="${d.res>=0?'#5ff0b0':'#ff86ad'}" font-size="13">${d.res>=0?'+':''}${esc(fmtK(d.res))}</text>`;
    });
    el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
  };
  draw();if(window.ResizeObserver){const ro=new ResizeObserver(draw);ro.observe(el)}
}

function drawSankey(){
  const el=$('#sankey');if(!el)return;
  const tx=monthTx(V.month).filter(t=>t.type!=='transferencia');
  if(!tx.length){el.style.height='auto';el.innerHTML='<div class="empty">Sem entradas ou saídas neste mês.</div>';return}
  const L={},Rt={},M={},lk=[];
  const inc=tx.filter(t=>t.type==='receita'),exp=tx.filter(t=>t.type==='despesa');
  const ecat={};exp.forEach(t=>{const n=cat(t.cat)?.name||'Outros';ecat[n]=(ecat[n]||0)+t.amount});
  const top=Object.entries(ecat).sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0]);
  const add=(o,k,v)=>o[k]=(o[k]||0)+v;
  const pair={};
  inc.forEach(t=>{const l=cat(t.cat)?.name||'Receitas',a=t.to;add(L,l,t.amount);add(M,a,0);pair['L|'+l+'|'+a]=(pair['L|'+l+'|'+a]||0)+t.amount});
  exp.forEach(t=>{let r=cat(t.cat)?.name||'Outros';if(!top.includes(r))r='Outros gastos';const a=t.from;add(Rt,r,t.amount);add(M,a,0);pair['R|'+a+'|'+r]=(pair['R|'+a+'|'+r]||0)+t.amount});
  const mIn={},mOut={};for(const k in pair){const [s,x,y]=k.split('|');if(s==='L')add(mIn,y,pair[k]);else add(mOut,x,pair[k])}
  const ord=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
  const lN=ord(L),rN=ord(Rt),mN=Object.keys(M).sort((a,b)=>Math.max(mIn[b]||0,mOut[b]||0)-Math.max(mIn[a]||0,mOut[a]||0));
  const draw=()=>{
    const W=el.clientWidth,H=el.clientHeight;if(!W||!H)return;
    const gap=8,bw=10,x0=0,x2=W-bw,x1=(W-bw)/2;
    const tot=(names,f)=>names.reduce((s,n)=>s+f(n),0);
    const cols=[[lN,n=>L[n]],[mN,n=>Math.max(mIn[n]||0,mOut[n]||0)],[rN,n=>Rt[n]]];
    const k=Math.min(...cols.map(([ns,f])=>(H-gap*(ns.length-1))/Math.max(1,tot(ns,f))));
    const pos={};
    cols.forEach(([ns,f],ci)=>{const used=tot(ns,f)*k+gap*(ns.length-1);let y=(H-used)/2;ns.forEach(n=>{const h=Math.max(2,f(n)*k);pos[ci+':'+n]={y,h,oi:y,oo:y};y+=h+gap})});
    let g='';const cIn='var(--in)',cOut='var(--out)';
    const band=(xa,ya,xb,yb,h,c)=>{const mx=(xa+xb)/2;return `<path d="M${xa},${ya}C${mx},${ya} ${mx},${yb} ${xb},${yb}L${xb},${yb+h}C${mx},${yb+h} ${mx},${ya+h} ${xa},${ya+h}Z" fill="${c}" opacity=".28"/>`};
    lN.forEach(l=>mN.forEach(a=>{const v=pair['L|'+l+'|'+a];if(!v)return;const h=v*k,A=pos['0:'+l],B=pos['1:'+a];g+=band(x0+bw,A.oo,x1,B.oi,h,cIn);A.oo+=h;B.oi+=h}));
    mN.forEach(a=>rN.forEach(r=>{const v=pair['R|'+a+'|'+r];if(!v)return;const h=v*k,A=pos['1:'+a],B=pos['2:'+r];g+=band(x1+bw,A.oo,x2,B.oi,h,cOut);A.oo+=h;B.oi+=h}));
    const node=(ci,n,x,c,label,anchor,lx)=>{const p=pos[ci+':'+n];g+=`<rect x="${x}" y="${p.y}" width="${bw}" height="${p.h}" rx="2" fill="${c}"/>`;if(p.h>=13||W>=600&&p.h>=6){const short=W<520&&label.length>14?label.slice(0,13)+'…':label;g+=`<text x="${lx}" y="${p.y+p.h/2+4}" text-anchor="${anchor}">${esc(short)}</text>`}};
    const lv=(n,v)=>W>=600?`${n}  R$ ${fmtK(v)}`:n;
    lN.forEach(n=>node(0,n,x0,cIn,lv(n,L[n]),'start',x0+bw+6));
    mN.forEach(n=>node(1,n,x1,acct(n)?.color||'var(--tr)',acctName(n),'middle',x1+bw/2));
    rN.forEach(n=>node(2,n,x2,cOut,lv(n,Rt[n]),'end',x2-6));
    el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fluxo do dinheiro no mês">${g}</svg>`;
    el.querySelectorAll('text[text-anchor=middle]').forEach(t=>{t.setAttribute('font-weight','700')});
  };
  draw();if(window.ResizeObserver){const ro2=new ResizeObserver(draw);ro2.observe(el)}
}

function vLanc(){
  let tx=monthTx(V.month);
  if(V.filter!=='todos')tx=tx.filter(t=>t.type===V.filter);
  if(V.acct)tx=tx.filter(t=>t.from===V.acct||t.to===V.acct);
  if(V.q){const q=V.q.toLowerCase();tx=tx.filter(t=>[t.desc,t.payee,cat(t.cat)?.name,acctName(t.from),acctName(t.to)].join(' ').toLowerCase().includes(q))}
  tx.sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0);
  const days={};tx.forEach(t=>(days[t.date]=days[t.date]||[]).push(t));
  let inc=0,exp=0;tx.forEach(t=>{if(t.type==='receita')inc+=t.amount;if(t.type==='despesa')exp+=t.amount});
  return `<div class="wrap page"><div class="ptitle"><h1>Lançamentos</h1>${monthNav().replace('class="mnav"','class="mnav" style="color:var(--ink)"').replaceAll('rgba(255,255,255,.1)','')}</div>
  <div class="chips">${[['todos','Todos'],['receita','Entradas'],['despesa','Saídas'],['transferencia','Transferências']].map(([k,l])=>`<button class="chip" data-filter="${k}" aria-pressed="${V.filter===k}">${l}</button>`).join('')}</div>
  <div class="two" style="margin-bottom:6px"><select id="facct" aria-label="Filtrar por conta"><option value="">Todas as contas e cartões</option>${S.accounts.map(a=>`<option value="${esc(a.id)}" ${V.acct===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select><input type="search" id="fq" placeholder="Buscar" value="${esc(V.q)}"></div>
  <p class="small muted" style="margin:6px 0 0">${tx.length} lançamentos · <span class="in num">+ ${fmt(inc)}</span> · <span class="out num">− ${fmt(exp)}</span></p>
  <div class="card" style="margin-top:12px;padding-top:4px">${tx.length?Object.keys(days).map(d=>{let tot=0;days[d].forEach(t=>{if(t.type==='receita')tot+=t.amount;if(t.type==='despesa')tot-=t.amount});return `<div class="dayh"><span>${esc(dayName(d))}</span><span class="num">${tot>=0?'+':''}${fmt(tot)}</span></div>${days[d].map(txRow).join('')}`}).join(''):'<div class="empty">Nenhum lançamento encontrado.</div>'}</div></div>`;
}
function monthNavInk(){return monthNav()}

function vFixos(){
  const m=V.month;const list=[...S.recurring].sort((a,b)=>a.day-b.day);
  let out=0,inn=0,pend=0;list.filter(r=>r.active).forEach(r=>{if(r.type==='despesa')out+=r.amount;if(r.type==='receita')inn+=r.amount;const s=recStatus(r,m);if(s&&s.st!=='pago'&&r.type==='despesa')pend+=r.amount});
  return `<div class="wrap page"><div class="ptitle"><h1>Gastos fixos</h1><div class="mnav">${monthNav().replace(/<div class="mnav">|<\/div>$/g,'')}</div></div>
  <div class="figs" style="margin:0 0 14px;grid-template-columns:repeat(auto-fit,minmax(9em,1fr))"><div style="background:var(--soft)"><span class="muted">Fixos de saída por mês</span><b class="num out">${fmt(out)}</b></div><div style="background:var(--soft)"><span class="muted">Fixos de entrada</span><b class="num in">${fmt(inn)}</b></div><div style="background:var(--soft)"><span class="muted">Falta pagar neste mês</span><b class="num">${fmt(pend)}</b></div></div>
  <div class="card"><header><h2>${esc(mName(m))}</h2><button class="btn sm" data-act="newrec">+ Novo fixo</button></header>
  ${list.length?list.map(r=>{const s=r.active?recStatus(r,m):null;return s?`<div data-editrec="${esc(r.id)}" class="click">${recRow(r,s,m)}</div>`:`<div class="row click" data-editrec="${esc(r.id)}"><div class="dot" style="background:var(--line)">${r.day}</div><div><div class="ttl">${esc(r.desc)} <span class="tag">${r.active?'começa depois':'pausado'}</span></div><div class="route">${esc(route(r))}</div></div><div class="amt num">${fmt(r.amount)}</div></div>`}).join(''):'<div class="empty">Cadastre aqui o que se repete todo mês: aluguel, condomínio, internet, plano de saúde, assinaturas, salário. Depois é só tocar em “Paguei”.</div>'}
  </div><p class="small muted">Toque em um fixo para editar. Valor que varia (luz, água)? Ao tocar em “Paguei” você ajusta o valor do mês.</p></div>`;
}

function vContas(){
  const T=totals();
  return `<div class="wrap page"><div class="ptitle"><h1>Contas e cartões</h1><button class="btn sm" data-act="newacct">+ Nova conta ou cartão</button></div>
  <div class="figs" style="margin:0 0 14px;grid-template-columns:repeat(auto-fit,minmax(9em,1fr))"><div style="background:var(--soft)"><span class="muted">Nas contas</span><b class="num">${fmt(T.contas)}</b></div><div style="background:var(--soft)"><span class="muted">Faturas</span><b class="num out">${fmt(-Math.min(0,T.cartoes))}</b></div><div style="background:var(--soft)"><span class="muted">Patrimônio</span><b class="num">${fmt(T.liq)}</b></div></div>
  <div class="card">${S.accounts.map(a=>{const b=balance(a.id);const card=a.type==='cartao';const used=card?Math.max(0,-b):0;return `<div class="acc"><div class="dot" style="background:${esc(a.color||'#475569')}">${esc(a.name[0]||'?')}</div><div class="click" data-editacct="${esc(a.id)}"><div class="ttl">${esc(a.name)}</div><div class="route">${esc(ACCT_TYPES[a.type]||'')}${card&&a.dueDay?` · vence dia ${Number(a.dueDay)}`:''}</div>${card&&a.limit?`<div class="bar"><i style="width:${Math.min(100,used/a.limit*100)}%;background:var(--out)"></i></div><div class="small muted">${fmt(a.limit-used)} livres de ${fmt(a.limit)}</div>`:''}</div><div style="display:grid;justify-items:end;gap:4px"><span class="amt num ${b<0?'out':''}">${card?(used?fmt(used):'Sem fatura'):fmt(b)}</span>${card&&used?`<button class="btn sm" data-payinv="${esc(a.id)}">Pagar fatura</button>`:''}</div></div>`}).join('')}</div>
  <div class="card" style="margin-top:18px"><header><h2>Categorias e orçamento</h2><button class="btn sm ghost" data-act="newcat">+ Categoria</button></header>
  <p class="small muted" style="margin-top:0">Defina quanto quer gastar por mês em cada categoria. O Início avisa quando passar.</p>
  ${S.categories.filter(c=>c.kind==='despesa').map(c=>`<div class="row click" data-editcat="${esc(c.id)}"><div class="dot" style="background:${esc(c.color)}">${esc(c.name[0])}</div><div class="ttl">${esc(c.name)}</div><div class="num muted">${c.budget?fmt(c.budget):'sem limite'}</div></div>`).join('')}
  <h3 style="margin:14px 0 4px">Receitas</h3>${S.categories.filter(c=>c.kind==='receita').map(c=>`<div class="row click" data-editcat="${esc(c.id)}"><div class="dot" style="background:${esc(c.color)}">${esc(c.name[0])}</div><div class="ttl">${esc(c.name)}</div><div></div></div>`).join('')}</div>
  <div class="card" style="margin-top:18px"><h2>Seus dados</h2><p class="small muted">${store.mode!=='cloud'?'Salvos só neste aparelho. Faça backups.':store.kind==='claude'?'Salvos na sua conta Claude, só você vê. Uma cópia fica neste aparelho.':'Salvos na sua conta'+(store.email?' ('+esc(store.email)+')':'')+'. Uma cópia fica neste aparelho.'}</p>
  <div class="acts" style="justify-content:flex-start"><button class="btn sm ghost" data-act="backup">Copiar backup</button><button class="btn sm ghost" data-act="restore">Restaurar backup</button><button class="btn sm danger" data-act="reset">Zerar dados</button>${store.kind==='site'&&store.uid?'<button class="btn sm ghost" data-act="logout">Sair</button>':''}${installEvt?'<button class="btn sm" data-act="install">Instalar app</button>':''}</div></div></div>`;
}

function mdLite(s){const lines=esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').split('\n');let h='',ul=false;for(const l of lines){const m=l.match(/^\s*[-•*]\s+(.*)/);if(m){if(!ul){h+='<ul>';ul=true}h+=`<li>${m[1]}</li>`;continue}if(ul){h+='</ul>';ul=false}if(l.trim())h+=`<p>${l}</p>`}if(ul)h+='</ul>';return h}
function vIA(){
  const sugg=['Como foi meu mês?','Onde posso economizar?','Quanto ainda falta pagar de fixos?','Compare com o mês passado'];
  const avail=aiReady();
  return `<div class="wrap page" style="max-width:820px"><div class="ptitle"><h1>Assistente</h1>${V.chat.length?'<button class="lnk" data-act="clearchat">Nova conversa</button>':''}</div>
  ${!avail?`<div class="card small">${store.kind==='site'?'O assistente ainda não está ligado neste site: falta configurar a chave da API do Claude no servidor.':'O assistente funciona com o app aberto dentro do Claude.'}</div>`:''}
  <div class="chat">${V.chat.length?'':`<div class="msg a"><p>Oi, Murilo. Eu vejo suas contas, lançamentos e fixos. Pergunte o que quiser ou me diga um gasto que eu preparo o lançamento para você confirmar.</p></div>`}
  ${V.chat.map((c,i)=>c.role==='user'?`<div class="msg u">${esc(c.content)}</div>`:`<div class="msg a">${mdLite(c.content||'…')}${(c.drafts||[]).map((d,j)=>draftCard(d,i,j)).join('')}</div>`).join('')}
  ${V.busy&&!(V.chat.at(-1)?.role==='assistant')?'<div class="msg a">Pensando…</div>':''}<div id="chatend"></div></div>
  ${V.chat.length?'':`<div class="chips" style="margin-top:14px">${sugg.map(s=>`<button class="chip" data-ask="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}
  <form class="chatin" id="chatf"><input type="text" id="chatq" placeholder="Pergunte ou diga um gasto" autocomplete="off" ${V.busy?'disabled':''}><button class="btn" ${V.busy?'disabled':''}>Enviar</button></form></div>`;
}
function draftCard(d,i,j){if(d.saved)return `<div class="draft small"><b>Lançado:</b> ${esc(d.desc)} · ${fmt(d.amount)}</div>`;return `<div class="draft"><div class="ttl">${esc(TYPES[d.type]||'')}: ${esc(d.desc||'')} <span class="num">${fmt(d.amount)}</span></div><div class="route">${esc(route(d))} · ${esc(d.date)}</div><div class="acts" style="justify-content:flex-start"><button class="btn sm" data-draft="${i}:${j}">Revisar e salvar</button></div></div>`}

/* ---------- sheets ---------- */
function sheet(html){closeSheet();const bg=document.createElement('div');bg.className='sheetbg';bg.id='sheetbg';bg.innerHTML=`<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;document.body.appendChild(bg);bg.addEventListener('click',e=>{if(e.target===bg)closeSheet()});const f=bg.querySelector('input:not([type=hidden]),select');if(f&&matchMedia('(min-width:900px)').matches)f.focus()}
function closeSheet(){const b=$('#sheetbg');if(b)b.remove()}
const opts=(list,sel,blank)=>(blank?`<option value="">${blank}</option>`:'')+list.map(x=>`<option value="${esc(x.id)}" ${x.id===sel?'selected':''}>${esc(x.name)}</option>`).join('');

function txForm(t,isRec){
  t={type:'despesa',date:TODAY,paid:true,...t};
  const typ=t.type;const ca=S.categories.filter(c=>c.kind===(typ==='receita'?'receita':'despesa'));
  const ex=isRec?S.recurring.find(r=>r.id===t.id):S.tx.find(x=>x.id===t.id);
  sheet(`<h2>${isRec?(ex?'Editar fixo':'Novo gasto fixo'):(ex?'Editar lançamento':'Novo lançamento')}</h2>
  <form id="txf" data-rec="${isRec?1:''}"><input type="hidden" name="id" value="${esc(t.id||'')}"><input type="hidden" name="rec" value="${esc(t.rec||'')}"><input type="hidden" name="type" value="${esc(typ)}">
  <div class="seg">${Object.entries(TYPES).map(([k,l])=>`<button type="button" data-ttype="${k}" aria-pressed="${typ===k}">${l}</button>`).join('')}</div>
  <label class="field"><span>Valor</span><input type="text" inputmode="decimal" name="amount" class="bigamt num" value="${t.amount?String(t.amount).replace('.',','):''}" placeholder="0,00" required></label>
  <label class="field"><span>Descrição</span><input type="text" name="desc" value="${esc(t.desc||'')}" placeholder="${typ==='receita'?'Ex.: Salário':typ==='despesa'?'Ex.: Mercado do mês':'Ex.: Pagar fatura'}"></label>
  ${typ!=='transferencia'?`<label class="field"><span>Categoria</span><select name="cat">${opts(ca,t.cat||ca[0]?.id)}</select></label>`:''}
  <div class="two">
  ${typ!=='receita'?`<label class="field"><span>Sai de</span><select name="from" required>${opts(S.accounts,t.from||(typ==='transferencia'?S.accounts.find(a=>a.type!=='cartao')?.id:S.accounts[0]?.id))}</select></label>`:`<label class="field"><span>De quem</span><input type="text" name="payee" value="${esc(t.payee||'')}" placeholder="Ex.: Empresa"></label>`}
  ${typ!=='despesa'?`<label class="field"><span>Entra em</span><select name="to" required>${opts(S.accounts,t.to||(typ==='transferencia'?(S.accounts.find(a=>a.type==='cartao')||S.accounts[1]||S.accounts[0])?.id:S.accounts[0]?.id))}</select></label>`:`<label class="field"><span>Para quem</span><input type="text" name="payee" value="${esc(t.payee||'')}" placeholder="Ex.: Supermercado"></label>`}
  </div>
  ${isRec?`<div class="two"><label class="field"><span>Dia do mês</span><input type="number" name="day" min="1" max="31" value="${Number(t.day)||5}" required></label><label class="field"><span>A partir de</span><input type="text" name="start" value="${esc(t.start||CUR)}" pattern="\\d{4}-\\d{2}" placeholder="AAAA-MM"></label></div>
  <label class="field" style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="active" ${t.active!==false?'checked':''}> <span>Ativo</span></label>`
  :`<div class="two"><label class="field"><span>Data</span><input type="date" name="date" value="${esc(t.date)}" required></label><label class="field"><span>Situação</span><select name="paid"><option value="1" ${t.paid?'selected':''}>${typ==='receita'?'Recebido':'Pago'}</option><option value="" ${t.paid?'':'selected'}>Pendente</option></select></label></div>`}
  <div class="acts"><div>${ex?`<button type="button" class="btn danger" data-del="${isRec?'rec':'tx'}" data-id="${esc(t.id)}">Excluir</button>`:''}</div><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Salvar</button></div></div></form>`);
}
function readTx(form){
  const f=new FormData(form);const g=k=>f.get(k)??'';
  const o={id:g('id')||uid(),type:g('type'),amount:Math.round(parseBR(g('amount'))*100)/100,desc:String(g('desc')).trim(),cat:g('cat')||'',from:g('from')||'',to:g('to')||'',payee:String(g('payee')).trim()};
  if(o.type==='despesa')o.to='';if(o.type==='receita')o.from='';if(o.type==='transferencia'){o.cat='';o.payee=''}
  return{o,g};
}
function saveTx(form){
  const {o,g}=readTx(form);
  if(!(o.amount>0))return toast('Informe um valor maior que zero');
  if(o.type==='transferencia'&&o.from===o.to)return toast('Escolha contas diferentes');
  if(form.dataset.rec){
    Object.assign(o,{day:Math.max(1,Math.min(31,Number(g('day'))||1)),start:/^\d{4}-\d{2}$/.test(g('start'))?g('start'):CUR,active:!!g('active')});
    const i=S.recurring.findIndex(r=>r.id===o.id);if(i>=0)S.recurring[i]=o;else S.recurring.push(o);touch([],true);
  }else{
    Object.assign(o,{date:g('date')||TODAY,paid:!!g('paid')});if(g('rec'))o.rec=g('rec');
    const i=S.tx.findIndex(t=>t.id===o.id);const months=[ym(o.date)];if(i>=0){months.push(ym(S.tx[i].date));S.tx[i]=o}else S.tx.push(o);touch(months);
    if(form.dataset.draft){const [a,b]=form.dataset.draft.split(':').map(Number);const d=V.chat[a]?.drafts?.[b];if(d)Object.assign(d,o,{saved:true})}
  }
  closeSheet();toast('Salvo');render();
}
function acctForm(a){
  a={type:'corrente',initial:0,color:PALETTE[S.accounts.length%PALETTE.length],...a};const ex=S.accounts.find(x=>x.id===a.id);
  sheet(`<h2>${ex?'Editar':'Nova'} conta ou cartão</h2><form id="acctf"><input type="hidden" name="id" value="${esc(a.id||'')}">
  <label class="field"><span>Nome</span><input type="text" name="name" value="${esc(a.name||'')}" placeholder="Ex.: Nubank, Itaú, Carteira" required></label>
  <label class="field"><span>Tipo</span><select name="type" id="atype">${Object.entries(ACCT_TYPES).map(([k,l])=>`<option value="${k}" ${a.type===k?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="field"><span id="ainl">${a.type==='cartao'?'Fatura atual (quanto deve hoje)':'Saldo de hoje'}</span><input type="text" inputmode="decimal" name="initial" value="${String(a.type==='cartao'?-(a.initial||0):(a.initial||0)).replace('.',',')}"></label>
  <div class="two" id="cardf" ${a.type==='cartao'?'':'hidden'}><label class="field"><span>Limite</span><input type="text" inputmode="decimal" name="limit" value="${esc(a.limit||'')}"></label><label class="field"><span>Vence dia</span><input type="number" name="dueDay" min="1" max="31" value="${esc(a.dueDay||'')}"></label></div>
  <div class="acts"><div>${ex?`<button type="button" class="btn danger" data-del="acct" data-id="${esc(a.id)}">Excluir</button>`:''}</div><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Salvar</button></div></div></form>`);
  $('#atype').addEventListener('change',e=>{const c=e.target.value==='cartao';$('#cardf').hidden=!c;$('#ainl').textContent=c?'Fatura atual (quanto deve hoje)':'Saldo de hoje'});
}
function catForm(c){
  c={kind:'despesa',color:PALETTE[S.categories.length%PALETTE.length],budget:0,...c};const ex=S.categories.find(x=>x.id===c.id);
  sheet(`<h2>${ex?'Editar':'Nova'} categoria</h2><form id="catf"><input type="hidden" name="id" value="${esc(c.id||'')}">
  <label class="field"><span>Nome</span><input type="text" name="name" value="${esc(c.name||'')}" required></label>
  <div class="two"><label class="field"><span>Tipo</span><select name="kind"><option value="despesa" ${c.kind==='despesa'?'selected':''}>Gasto</option><option value="receita" ${c.kind==='receita'?'selected':''}>Receita</option></select></label>
  <label class="field"><span>Orçamento por mês</span><input type="text" inputmode="decimal" name="budget" value="${c.budget?String(c.budget).replace('.',','):''}" placeholder="sem limite"></label></div>
  <div class="acts"><div>${ex?`<button type="button" class="btn danger" data-del="cat" data-id="${esc(c.id)}">Excluir</button>`:''}</div><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Salvar</button></div></div></form>`);
}
function confirmSheet(title,text,label,fn){sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><span></span><div style="display:flex;gap:8px"><button class="btn ghost" data-act="close">Cancelar</button><button class="btn" id="okbtn" style="background:var(--out);color:#fff">${esc(label)}</button></div></div>`);$('#okbtn').onclick=()=>{fn();closeSheet();render()}}
let toastT;function toast(s){let t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';t.className='toast';document.body.appendChild(t)}t.textContent=s;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,2600)}

/* ---------- AI ---------- */
async function getSample(){if(store.sample===undefined){try{store.sample=window.claude?.use?await window.claude.use('sample'):null}catch(e){store.sample=null}}return store.sample}
function ctx(){
  return `Hoje é ${TODAY}. Contas (id, nome, tipo): ${S.accounts.map(a=>`${a.id}|${a.name}|${a.type}`).join('; ')}. Categorias (id, nome, tipo): ${S.categories.map(c=>`${c.id}|${c.name}|${c.kind}`).join('; ')}.`;
}
const aiReady=()=>store.kind==='site'?!!(store.ai&&store.uid):store.sample!==null;
/* Site próprio: o servidor (/api/ai) conversa com o Claude e as ferramentas rodam aqui no aparelho */
async function siteLoop(msgs,drafts,onText){
  const tools=aiTools(drafts);const {data}=await store.sb.auth.getSession();const token=data.session?.access_token;
  for(let i=0;i<8;i++){
    const r=await fetch('/api/ai',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({messages:msgs,context:ctx()+' Mês aberto na tela: '+V.month+'.'})});
    if(!r.ok){const e=new Error('http');e.code=r.status===429?'rate_limited':r.status===401||r.status===403?'not_granted':'error';throw e}
    const m=await r.json();msgs.push({role:'assistant',content:m.content});
    const text=m.content.filter(b=>b.type==='text').map(b=>b.text).join('\n\n');if(text&&onText)onText(text);
    const uses=m.content.filter(b=>b.type==='tool_use');
    if(m.stop_reason!=='tool_use'||!uses.length)return text;
    const results=[];for(const u of uses){const t=tools.find(t=>t.name===u.name);let out,err=false;try{if(!t)throw new Error('ferramenta desconhecida');out=await t.execute(u.input||{})}catch(e){out='Erro: '+e.message;err=true}results.push({type:'tool_result',tool_use_id:u.id,content:typeof out==='string'?out:JSON.stringify(out).slice(0,30000),is_error:err})}
    msgs.push({role:'user',content:results});
  }
  return '';
}
async function quickAdd(text){
  if(store.kind==='site'){
    if(!aiReady()){txForm({desc:text});return toast('IA indisponível. Complete o lançamento.')}
    toast('Entendendo…');const drafts=[];
    try{await siteLoop([{role:'user',content:'Registre este lançamento usando a ferramenta propor_lancamento, sem fazer perguntas: '+text}],drafts);txForm(drafts[0]||{desc:text})}
    catch(e){txForm({desc:text});toast('Não entendi, complete o lançamento')}
    return;
  }
  return quickAddClaude(text);
}
async function quickAddClaude(text){
  const sample=await getSample();
  if(!sample){txForm({desc:text});return toast('IA indisponível aqui. Complete o lançamento.')}
  toast('Entendendo…');
  try{
    const r=await sample.json(`Você converte uma frase em português sobre dinheiro em um lançamento financeiro. ${ctx()}
Responda só com JSON: {"type":"despesa"|"receita"|"transferencia","amount":número,"desc":"descrição curta","cat":"id da categoria ou vazio","from":"id da conta de onde sai (despesa/transferência) ou vazio","to":"id da conta onde entra (receita/transferência) ou vazio","payee":"para quem / de quem, ou vazio","date":"AAAA-MM-DD"}.
"cartão" ou "crédito" indica a conta de tipo cartao; "pix", "débito" ou nada indica a conta corrente principal; "dinheiro" indica carteira. "ontem" é a véspera de hoje.
Frase: ${text}`,{modelTier:'quick'});
    const d=sanitizeDraft(r);txForm(d);
  }catch(e){txForm({desc:text});toast(e?.code==='not_granted'?'Permissão da IA negada':'Não entendi, complete o lançamento')}
}
function sanitizeDraft(r){r=r||{};const type=TYPES[r.type]?r.type:'despesa';const okA=id=>acct(id)?id:'';const okC=id=>cat(id)?id:'';return{type,amount:Math.abs(parseBR(r.amount))||'',desc:String(r.desc||'').slice(0,80),cat:okC(r.cat),from:okA(r.from),to:okA(r.to),payee:String(r.payee||'').slice(0,60),date:/^\d{4}-\d{2}-\d{2}$/.test(r.date)?r.date:TODAY,paid:true}}
function monthReport(m){const s=summary(m);const byCat={};s.tx.filter(t=>t.type==='despesa').forEach(t=>{const n=cat(t.cat)?.name||'Sem categoria';byCat[n]=(byCat[n]||0)+t.amount});const bud={};S.categories.filter(c=>c.budget).forEach(c=>bud[c.name]=c.budget);return{mes:m,entradas:+s.inc.toFixed(2),saidas:+s.exp.toFixed(2),resultado:+s.res.toFixed(2),gastos_por_categoria:byCat,orcamentos:bud,qtd_lancamentos:s.tx.length}}
function txBrief(t){return{data:t.date,tipo:t.type,valor:t.amount,descricao:t.desc,categoria:cat(t.cat)?.name||'',sai_de:acct(t.from)?.name||'',entra_em:acct(t.to)?.name||'',para_de_quem:t.payee||'',pago:!!t.paid}}
function aiTools(drafts){return[
  {name:'resumo_mes',description:'Resumo de um mês: entradas, saídas, resultado, gastos por categoria e orçamentos. Recebe mes no formato AAAA-MM.',inputSchema:{type:'object',properties:{mes:{type:'string'}},required:['mes']},execute:i=>monthReport(/^\d{4}-\d{2}$/.test(String(i.mes))?String(i.mes):V.month)},
  {name:'listar_lancamentos',description:'Lista lançamentos de um mês (AAAA-MM), opcionalmente filtrando por tipo (despesa, receita, transferencia) e por texto. Retorna até 150 itens com origem e destino.',inputSchema:{type:'object',properties:{mes:{type:'string'},tipo:{type:'string'},busca:{type:'string'}},required:['mes']},execute:i=>{let t=monthTx(String(i.mes));if(i.tipo)t=t.filter(x=>x.type===i.tipo);if(i.busca){const q=String(i.busca).toLowerCase();t=t.filter(x=>JSON.stringify(txBrief(x)).toLowerCase().includes(q))}return t.slice(0,150).map(txBrief)}},
  {name:'saldos',description:'Saldo atual de cada conta e cartão (cartão negativo = fatura em aberto), com totais.',execute:()=>({contas:S.accounts.map(a=>({nome:a.name,tipo:ACCT_TYPES[a.type],saldo:+balance(a.id).toFixed(2),limite:a.limit||undefined})),...totals()})},
  {name:'gastos_fixos',description:'Lista os gastos e receitas fixos com a situação num mês (AAAA-MM): pago, pendente ou atrasado.',inputSchema:{type:'object',properties:{mes:{type:'string'}},required:['mes']},execute:i=>S.recurring.map(r=>{const s=recStatus(r,String(i.mes));return{descricao:r.desc,tipo:r.type,valor:r.amount,dia:r.day,origem_destino:route(r),ativo:r.active,situacao:s?s.st:'fora do período'}})},
  {name:'propor_lancamento',description:'Mostra ao usuário um rascunho de lançamento para ele revisar e salvar. Use quando ele contar um gasto, receita ou transferência. Campos: type, amount, desc, cat (id), from (id conta), to (id conta), payee, date AAAA-MM-DD.',inputSchema:{type:'object',properties:{type:{type:'string'},amount:{type:'number'},desc:{type:'string'},cat:{type:'string'},from:{type:'string'},to:{type:'string'},payee:{type:'string'},date:{type:'string'}},required:['type','amount']},execute:i=>{drafts.push(sanitizeDraft(i));return 'Rascunho exibido. O usuário precisa tocar em "Revisar e salvar".'}}
]}
async function ask(q){
  q=q.trim();if(!q||V.busy)return;
  V.chat.push({role:'user',content:q});V.busy=true;render();
  if(store.kind==='site'){
    const drafts=[];const msg={role:'assistant',content:'',drafts};V.api=V.api||[];V.api.push({role:'user',content:q});
    if(!aiReady()){msg.content='O assistente ainda não está configurado neste site.';V.chat.push(msg);V.busy=false;return render()}
    V.chat.push(msg);render();
    try{const text=await siteLoop(V.api,drafts,t=>{msg.content=t});msg.content=text||(drafts.length?'Preparei o lançamento abaixo para você conferir.':'Pronto.')}
    catch(e){V.api.pop();msg.content=e.code==='rate_limited'?'Muitas perguntas seguidas. Tente de novo em instantes.':e.code==='not_granted'?'Sua sessão expirou. Entre de novo.':'Não consegui responder agora. Tente de novo.'}
    if(V.api.length>40)V.api=V.api.slice(-30).filter((m,i,a)=>!(i===0&&m.role!=='user'));
    V.busy=false;return render();
  }
  const sample=await getSample();
  if(!sample){V.chat.push({role:'assistant',content:'O assistente só funciona com o app aberto dentro do Claude por enquanto.'});V.busy=false;return render()}
  const lim=await (sample.limits?sample.limits().catch(()=>({})):{});
  const drafts=[];const msg={role:'assistant',content:'',drafts};
  const sys=`Você é o assistente financeiro dentro do app pessoal "Gestor Financeiro" do Murilo. Responda em português do Brasil, direto e curto (até 8 linhas), com valores em R$. Use as ferramentas para consultar os dados reais antes de responder; nunca invente números. Para registrar algo, use propor_lancamento: você não salva sozinho, o usuário confirma. ${ctx()} Mês aberto na tela: ${V.month}.`;
  const hist=V.chat.slice(0,-1).slice(-8).map(c=>({role:c.role,content:c.content||'(rascunho)'}));
  const useTools=!!lim.tools;
  const extra=useTools?'':`\nDados: ${JSON.stringify({mes:monthReport(V.month),anterior:monthReport(addM(V.month,-1)),saldos:aiTools([])[2].execute()})}`;
  const input=[...hist.length?[{role:'user',content:sys+extra+'\n\n(Início da conversa)'},{role:'assistant',content:'Certo.'},...hist]:[],{role:'user',content:hist.length?q:sys+extra+'\n\nPergunta: '+q}];
  // collapse consecutive same-role turns
  const merged=[];for(const t of input){const l=merged.at(-1);if(l&&l.role===t.role)l.content+='\n\n'+t.content;else merged.push({...t})}
  V.chat.push(msg);
  try{
    const r=await sample(merged,{modelTier:'default',cache:false,...(useTools?{tools:aiTools(drafts)}:{}),onText:({text})=>{msg.content=text;const last=document.querySelectorAll('.msg.a');const el=last[last.length-1];if(el&&V.tab==='ia')el.innerHTML=mdLite(text)}});
    msg.content=r.text;
  }catch(e){msg.content=e?.code==='not_granted'?'Você não permitiu o uso da IA nesta página.':e?.code==='rate_limited'?'Muitas perguntas seguidas. Tente de novo em instantes.':'Não consegui responder agora. Tente de novo.'}
  V.busy=false;render();
}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const b=e.target.closest('button,[data-edit],[data-editrec],[data-editacct],[data-editcat]');if(!b)return;const d=b.dataset;
  if(d.tab){V.tab=d.tab;render();scrollTo(0,0);return}
  if(d.pay){e.stopPropagation();const r=S.recurring.find(x=>x.id===d.pay);const s=recStatus(r,d.m);return txForm({type:r.type,amount:r.amount,desc:r.desc,cat:r.cat,from:r.from,to:r.to,payee:r.payee,date:s.due>TODAY?TODAY:s.due,rec:r.id,paid:true})}
  if(d.payinv){const a=acct(d.payinv);return txForm({type:'transferencia',amount:Math.max(0,-balance(a.id)),desc:'Pagamento da fatura',to:a.id,from:S.accounts.find(x=>x.type==='corrente')?.id})}
  if(d.ttype){const f=$('#txf');const {o,g}=readTx(f);const base={...o,amount:o.amount||'',type:d.ttype,date:g('date')||TODAY,paid:!!g('paid')||!f.querySelector('[name=paid]'),rec:g('rec'),day:g('day'),start:g('start'),active:!!g('active')||!f.dataset.rec};if(o.type!==d.ttype){base.cat='';if(d.ttype==='receita'&&!base.to)base.to=o.from}const draft=f.dataset.draft;txForm(base,!!f.dataset.rec);if(draft)$('#txf').dataset.draft=draft;return}
  if(d.filter){V.filter=d.filter;return render()}
  if(d.ask){return ask(d.ask)}
  if(d.draft){const [i,j]=d.draft.split(':').map(Number);const dr=V.chat[i]?.drafts?.[j];if(dr){txForm(dr);$('#txf').dataset.draft=d.draft}return}
  if(d.del){const id=d.id;const what={tx:'este lançamento',rec:'este gasto fixo (os lançamentos já pagos continuam)',acct:'esta conta e todos os lançamentos dela',cat:'esta categoria'}[d.del];
    return confirmSheet('Excluir?',`Tem certeza que quer excluir ${what}?`,'Excluir',()=>{
      if(d.del==='tx'){const t=S.tx.find(x=>x.id===id);S.tx=S.tx.filter(x=>x.id!==id);touch([t&&ym(t.date)])}
      if(d.del==='rec'){S.recurring=S.recurring.filter(x=>x.id!==id);touch([],true)}
      if(d.del==='acct'){const ms=new Set();S.tx=S.tx.filter(t=>{if(t.from===id||t.to===id){ms.add(ym(t.date));return false}return true});S.accounts=S.accounts.filter(x=>x.id!==id);S.recurring=S.recurring.filter(r=>r.from!==id&&r.to!==id);touch([...ms],true)}
      if(d.del==='cat'){S.categories=S.categories.filter(x=>x.id!==id);touch([],true)}
      toast('Excluído')})}
  if(d.edit){const t=S.tx.find(x=>x.id===d.edit);if(t)txForm(t);return}
  if(d.editrec){const r=S.recurring.find(x=>x.id===d.editrec);if(r)txForm(r,true);return}
  if(d.editacct){const a=acct(d.editacct);if(a)acctForm({...a,initial:a.initial});return}
  if(d.editcat){const c=cat(d.editcat);if(c)catForm(c);return}
  switch(d.act){
    case 'start-demo':return setAll(demo());
    case 'start-fresh':setAll(fresh());V.tab='contas';render();return toast('Ajuste os saldos das suas contas');
    case 'm-prev':V.month=addM(V.month,-1);return render();
    case 'm-next':V.month=addM(V.month,1);return render();
    case 'newtx':return txForm({});
    case 'newrec':return txForm({day:5,active:true},true);
    case 'newacct':return acctForm({});
    case 'newcat':return catForm({});
    case 'close':return closeSheet();
    case 'clearchat':V.chat=[];V.api=[];return render();
    case 'logout':S=null;try{localStorage.removeItem(LS)}catch(e){}store.sb?.auth.signOut();return;
    case 'install':installEvt?.prompt();installEvt=null;return render();
    case 'backup':{const s=JSON.stringify(S);navigator.clipboard?.writeText(s).then(()=>toast('Backup copiado. Cole num lugar seguro.'),()=>sheet(`<h2>Backup</h2><p class="small muted">Copie o texto abaixo.</p><textarea readonly style="min-height:200px">${esc(s)}</textarea><div class="acts"><span></span><button class="btn" data-act="close">Fechar</button></div>`));return}
    case 'restore':return sheet(`<h2>Restaurar backup</h2><form id="restf"><textarea name="j" placeholder="Cole aqui o backup" style="min-height:200px" required></textarea><p class="small muted">Isso substitui todos os dados atuais.</p><div class="acts"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Restaurar</button></div></div></form>`);
    case 'reset':return confirmSheet('Zerar dados?','Apaga contas, lançamentos e fixos. Não dá para desfazer.','Zerar tudo',()=>{const ms=[...new Set(S.tx.map(t=>ym(t.date)))];S.tx=[];touch(ms);S=null;try{localStorage.removeItem(LS)}catch(e){}if(store.backend)store.backend.del('config').catch(()=>{});})
  }
});
document.addEventListener('submit',e=>{
  e.preventDefault();const f=e.target;
  if(f.id==='txf')return saveTx(f);
  if(f.id==='loginf'){const email=String(new FormData(f).get('email')||'').trim();const msg=$('#loginmsg');msg.textContent='Enviando…';store.sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin}}).then(({error})=>{msg.textContent=error?'Não deu certo: '+error.message:'Pronto. Abra o link que chegou no seu e-mail neste aparelho.'});return}
  if(f.id==='quick'){const v=$('#quickin').value.trim();if(v)quickAdd(v);else txForm({});return}
  if(f.id==='chatf'){const v=$('#chatq').value;return ask(v)}
  if(f.id==='acctf'){const g=k=>new FormData(f).get(k)??'';const type=g('type');let ini=parseBR(g('initial')||0)||0;if(type==='cartao')ini=-Math.abs(ini);const a={id:g('id')||uid(),name:String(g('name')).trim()||'Conta',type,initial:ini,limit:type==='cartao'?parseBR(g('limit'))||0:undefined,dueDay:type==='cartao'?Number(g('dueDay'))||undefined:undefined};const i=S.accounts.findIndex(x=>x.id===a.id);a.color=i>=0?S.accounts[i].color:PALETTE[S.accounts.length%PALETTE.length];if(i>=0)S.accounts[i]=a;else S.accounts.push(a);touch([],true);closeSheet();render();return}
  if(f.id==='catf'){const g=k=>new FormData(f).get(k)??'';const c={id:g('id')||uid(),name:String(g('name')).trim()||'Categoria',kind:g('kind'),budget:parseBR(g('budget'))||0};const i=S.categories.findIndex(x=>x.id===c.id);c.color=i>=0?S.categories[i].color:PALETTE[S.categories.length%PALETTE.length];if(i>=0)S.categories[i]=c;else S.categories.push(c);touch([],true);closeSheet();render();return}
  if(f.id==='restf'){try{const d=JSON.parse(new FormData(f).get('j'));if(!Array.isArray(d.accounts)||!Array.isArray(d.tx))throw 0;const old=S?[...new Set(S.tx.map(t=>ym(t.date)))]:[];S={accounts:d.accounts,categories:d.categories||mkCats(),recurring:d.recurring||[],tx:d.tx};touch([...old,...S.tx.map(t=>ym(t.date))],true);closeSheet();render();toast('Backup restaurado')}catch(err){toast('Backup inválido')}}
});
document.addEventListener('change',e=>{if(e.target.id==='facct'){V.acct=e.target.value;render()}});
document.addEventListener('input',e=>{if(e.target.id==='fq'){V.q=e.target.value;const pos=e.target.selectionStart;render();const n=$('#fq');n.focus();n.setSelectionRange(pos,pos)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});

/* ---------- boot ---------- */
let installEvt=null;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e});
S=lsGet();render();initCloud();
}
