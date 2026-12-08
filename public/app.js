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
/* ---------- marca e plano ---------- */
const BRAND='Rumo';
const LOGO='<svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#0b1f4b"/><path d="M19 45c0-14 26-12 26-26" stroke="#fff" stroke-width="5.5" fill="none" stroke-linecap="round"/><circle cx="19" cy="45" r="7.5" fill="#3ddc97"/><circle cx="45" cy="19" r="7.5" fill="#ff5c8a"/></svg>';
// Preços mostrados no app; mantenha iguais aos da página de vendas (public/index.html) e aos do Mercado Pago.
const PRICE={mes:'R$ 14,90',ano:'R$ 119,00',anoMes:'R$ 9,92'};
const PREMIUM_FEATS={ia:'Assistente com IA sem limite: pergunte, lance escrevendo, falando ou pela foto do comprovante',importar:'Importar extrato e fatura do banco (OFX e CSV)',metas:'Metas de economia com quanto guardar por mês',relatorio:'Relatório completo em PDF e planilha para Excel'};
const FEAT_WHY={ia:'Suas perguntas grátis deste mês acabaram.',importar:'Importar extrato faz parte do Premium.',metas:'Metas de economia fazem parte do Premium.',relatorio:'Relatórios e planilhas fazem parte do Premium.'};
let store={mode:'local',kind:'local',backend:null,sample:undefined,dirty:new Set(),cfgDirty:false,timer:null,status:'Salvo neste aparelho'};

/* ---------- data helpers ---------- */
const acct=id=>S.accounts.find(a=>a.id===id);
const cat=id=>S.categories.find(c=>c.id===id);
const acctName=id=>acct(id)?.name||'—';
// Saldo de hoje: lançamentos futuros (como parcelas dos próximos meses) ainda não contam.
const C=window.RumoCore;
function balance(id){return C.balance(S,id,TODAY)}
// Parcelas e outros lançamentos já marcados para meses seguintes num cartão (ocupam o limite).
function futureOn(id){const c=C.cardState(S,id,TODAY);return C.r2(c.future.reduce((s,v)=>s+v.total,0))}
const goal=id=>(S.goals||[]).find(g=>g.id===id);
function goalSaved(g){return C.goalSaved(S,g,TODAY)}
function monthsUntil(m){const [y1,m1]=CUR.split('-').map(Number),[y2,m2]=m.split('-').map(Number);return (y2-y1)*12+(m2-m1)+1}
function goalInfo(g){return C.goalInfo(S,g,TODAY)}
function avgMonthlyExp(){let tot=0,k=0;for(let i=1;i<=3;i++){const e=summary(addM(CUR,-i)).exp;if(e){tot+=e;k++}}return k?tot/k:summary(CUR).exp}
const addDays=(d,n)=>{const [y,m,da]=d.split('-').map(Number);const x=new Date(y,m-1,da+n);return `${x.getFullYear()}-${pad(x.getMonth()+1)}-${pad(x.getDate())}`};
const daysTo=d=>{const [y,m,da]=d.split('-').map(Number);const [y0,m0,d0]=TODAY.split('-').map(Number);return Math.round((new Date(y,m-1,da)-new Date(y0,m0-1,d0))/864e5)};
// Avisos: fixos e lançamentos pendentes vencendo nos próximos dias ou atrasados, e faturas de cartão.
function alerts(){return C.alerts(S,TODAY)}
function whenTxt(due){const n=daysTo(due);return n<0?(n===-1?'venceu ontem':`venceu há ${-n} dias`):n===0?'vence hoje':n===1?'vence amanhã':`vence em ${n} dias`}
function monthTx(m){return S.tx.filter(t=>ym(t.date)===m)}
function summary(m){return C.summary(S,m)}
function recStatus(r,m){return C.recStatus(S,r,m,TODAY)}
function route(t){return C.route(S,t)}
function totals(){return C.totals(S,TODAY)}
function forecast(m){return C.forecast(S,m,TODAY)}

/* ---------- storage ---------- */
const LS='gestor-financeiro-v1';
function lsGet(){try{const s=localStorage.getItem(LS);const d=s?JSON.parse(s):null;if(d){d.goals=d.goals||[];d.settings=d.settings||{}}return d}catch(e){return null}}
function lsSet(){try{localStorage.setItem(LS,JSON.stringify(S))}catch(e){}}
function touch(months,cfg){(months||[]).forEach(m=>m&&store.dirty.add(m));if(cfg)store.cfgDirty=true;lsSet();clearTimeout(store.timer);store.timer=setTimeout(flush,700)}
async function flush(){
  if(!store.backend||!S)return;
  const dirty=[...store.dirty];store.dirty.clear();const cfg=store.cfgDirty;store.cfgDirty=false;
  try{
    if(cfg)await store.backend.put('config',{accounts:S.accounts,categories:S.categories,recurring:S.recurring,goals:S.goals||[],settings:S.settings||{},v:2});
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
  if(cfg){S={accounts:cfg.accounts||[],categories:cfg.categories||mkCats(),recurring:cfg.recurring||[],goals:cfg.goals||[],settings:cfg.settings||{},tx};lsSet();setStatus('Salvo na nuvem')}
  else if(S){touch([...new Set(S.tx.map(t=>ym(t.date)))],true);setStatus('Enviando para a nuvem')} // leva o que está neste aparelho
  else setStatus('Salvo na nuvem');
  render();
}
/* Dentro do Claude: banco do próprio artifact + IA do Claude */
async function initClaude(c){
  store.kind='claude';
  const [db,user]=await Promise.all([c.use('db'),c.use('user')]);
  c.use('sample').then(s=>{store.sample=s}).catch(()=>{store.sample=null});
  c.use('dictation').then(d=>{store.dict=d;if(S)render()}).catch(()=>{});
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
  const sb=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);store.sb=sb;store.ai=!!cfg.ai;store.wa=!!cfg.wa;
  const start=async session=>{
    if(!session){store.needLogin=true;render();return}
    if(store.uid===session.user.id)return;
    store.needLogin=false;store.uid=session.user.id;store.email=session.user.email;loadPlan().then(afterPayment);
    const uid=session.user.id;
    await loadFrom({
      put:async(k,v)=>{const {error}=await sb.from('user_data').upsert({user_id:uid,key:k,value:v,updated_at:new Date().toISOString()});if(error)throw error},
      del:async k=>{const {error}=await sb.from('user_data').delete().eq('user_id',uid).eq('key',k);if(error)throw error},
      list:async()=>{const {data,error}=await sb.from('user_data').select('key,value').eq('user_id',uid);if(error)throw error;return data}
    });
    pullInbox();if(!store.inboxT){store.inboxT=setInterval(()=>{if(!document.hidden)pullInbox()},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pullInbox()})}
  };
  sb.auth.onAuthStateChange((ev,session)=>{if(ev==='SIGNED_OUT'){store.uid=null;store.needLogin=true;store.backend=null;render()}else if(session)start(session).catch(()=>setStatus('Sem conexão; salvo neste aparelho'))});
  const {data}=await sb.auth.getSession();await start(data.session);
}
async function initCloud(){
  try{const c=window.claude;if(c&&c.use)await initClaude(c);else await initSite()}
  catch(e){setStatus('Salvo neste aparelho')}
  if(!store.locked)handleShare();
  maybeWeekly();
}
function loginView(){return `<div class="welcome login"><a class="wordmark" href="/">${LOGO}<span>${BRAND}</span></a><h1>Entre na sua conta</h1><p class="muted">Digite seu e-mail e enviamos um link de acesso. Não tem conta? O mesmo link cria uma, grátis. Seus dados aparecem em qualquer aparelho.</p>
<form id="loginf"><label class="field"><span>E-mail</span><input type="text" inputmode="email" autocomplete="email" name="email" required></label><button class="btn">Receber link de acesso</button></form>
<p class="small muted" id="loginmsg" style="margin-top:14px" role="status"></p><p class="small muted legal">Ao entrar você concorda com os <a href="/termos">Termos de uso</a> e a <a href="/privacidade">Política de privacidade</a>.</p></div>`}

/* ---------- plano (Grátis / Premium) ---------- */
// Sem cobrança configurada no servidor (store.billing=false) tudo fica liberado, como no uso pessoal.
const isPremium=()=>!store.billing||store.plan==='premium';
function needPremium(feat){if(isPremium())return false;upgradeSheet(feat);return true}
async function authHeader(){const {data}=await store.sb.auth.getSession();return {authorization:'Bearer '+(data.session?.access_token||'')}}
async function loadPlan(){
  try{const r=await fetch('/api/me',{headers:await authHeader()});if(!r.ok)return;const m=await r.json();
    Object.assign(store,{billing:!!m.billing,plan:m.plan||'free',until:m.until||null,aiLeft:m.aiLeft,aiLimit:m.aiLimit,renews:!!m.renews});render();return m}catch(e){}
}
function upgradeSheet(feat){
  sheet(`<div class="upg"><div class="upgh">${LOGO}<div><h2>${BRAND} Premium</h2>${feat&&FEAT_WHY[feat]?`<p class="muted small">${esc(FEAT_WHY[feat])}</p>`:''}</div></div>
  <ul class="checks">${Object.values(PREMIUM_FEATS).map(t=>`<li>${esc(t)}</li>`).join('')}<li>Tudo do plano Grátis: contas, cartões, fixos, orçamento e Caminho do dinheiro</li></ul>
  <div class="prices"><button class="price" data-act="checkout" data-period="ano"><span class="tag ok">Mais escolhido</span><b>${PRICE.ano}<small>/ano</small></b><span class="muted small">Pix ou cartão, pagamento único por 12 meses (sai ${PRICE.anoMes} por mês)</span></button>
  <button class="price" data-act="checkout" data-period="mes"><b>${PRICE.mes}<small>/mês</small></b><span class="muted small">no cartão, renova todo mês, cancele quando quiser</span></button></div>
  <p class="small muted">Pagamento seguro pelo Mercado Pago. Seus dados continuam seus no plano Grátis, sempre.</p>
  <div class="acts"><span></span><button class="btn ghost" data-act="close">Agora não</button></div></div>`)
}
async function checkout(period){
  toast('Abrindo o pagamento…');
  try{const r=await fetch('/api/checkout',{method:'POST',headers:{'content-type':'application/json',...await authHeader()},body:JSON.stringify({period})});
    const m=await r.json().catch(()=>({}));if(r.ok&&m.url){location.href=m.url;return}
    toast(r.status===501?'A assinatura abre em breve':r.status===409?'Sua assinatura mensal já está ativa':'Não consegui abrir o pagamento. Tente de novo.')}catch(e){toast('Sem conexão. Tente de novo.')}
}
// Volta do Mercado Pago: o aviso de pagamento pode levar alguns segundos para chegar
async function afterPayment(){
  const m=location.search.match(/[?&]assinatura=(ok|pendente|erro)/);if(!m)return;history.replaceState(null,'',location.pathname);
  if(m[1]==='erro')return toast('O pagamento não foi concluído. Tente de novo quando quiser.');
  if(m[1]==='pendente')return toast('Pagamento em análise. O Premium libera assim que for aprovado.');
  toast('Pagamento recebido. Liberando o Premium…');
  for(const w of [2000,4000,8000,15000]){await new Promise(r=>setTimeout(r,w));const p=await loadPlan();if(p?.plan==='premium'){toast('Premium liberado. Aproveite!');return}}
  toast('O Premium aparece em instantes. Se demorar, abra o app de novo.');
}
function cancelSub(){
  confirmSheet('Cancelar a renovação?','O Premium continua até o fim do mês já pago e depois sua conta volta ao plano Grátis, com todos os dados.','Cancelar renovação',async()=>{
    try{const r=await fetch('/api/cancel',{method:'POST',headers:await authHeader()});if(!r.ok)throw 0;store.renews=false;toast('Renovação cancelada');render()}catch(e){toast('Não consegui cancelar agora. Tente de novo.')}
  });
}
function planCard(){
  if(store.kind!=='site'||!store.billing)return '';
  const prem=store.plan==='premium';
  return `<div class="card plan${prem?' prem':''}" style="margin-top:18px"><header><h2>Seu plano: ${prem?'Premium':'Grátis'}</h2>${prem?'<span class="tag ok">Ativo</span>':''}</header>
  <p class="small muted" style="margin-top:0">${prem?(store.until?'Renova ou vence em '+esc(new Date(store.until).toLocaleDateString('pt-BR'))+'.':'Todos os recursos liberados.'):`Assistente com IA: ${Number(store.aiLeft)||0} de ${Number(store.aiLimit)||0} perguntas grátis restantes este mês.`}</p>
  ${prem?(store.renews?`<p class="small muted">Assinatura mensal no cartão.</p><button class="btn sm ghost" data-act="cancel-sub">Cancelar renovação</button>`:(store.until?`<button class="btn sm ghost" data-act="checkout" data-period="ano">Renovar por mais 12 meses</button>`:'')):`<button class="btn" data-act="upgrade">Conhecer o Premium</button>`}</div>`
}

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
  const G=[{id:'g1',name:'Reserva de emergência',target:30000,base:9000,acct:'a2',deadline:addM(CUR,14),color:'#0a8f5a'},{id:'g2',name:'Viagem de férias',target:8000,base:1200,acct:'a2',deadline:addM(CUR,8),color:'#7c3aed'}];
  for(const t of T)if(t.desc==='Guardar na poupança')t.goal='g1';
  // uma compra parcelada no cartão: começou há 2 meses, em 6x
  {const g=uid(),m0=addM(CUR,-2);for(let k=0;k<6;k++){const m=addM(m0,k);T.push({id:uid(),date:`${m}-${pad(Math.min(14,dim(m)))}`,paid:true,type:'despesa',amount:349.83,desc:`Notebook (${k+1}/6)`,cat:cid('Compras'),from:'a4',payee:'Loja online',inst:{g,n:k+1,of:6,total:2098.98}})}}
  // pagamentos da fatura do exemplo = total exato de cada fatura (pelo ciclo de fechamento)
  {const RC=window.RumoCore,card=A[3];const tot={};for(const t of T)if(t.from==='a4'){const k=RC.invoiceKey(card,t.date);tot[k]=(tot[k]||0)+t.amount}
   for(const t of T)if(t.to==='a4'&&t.type==='transferencia'){const k=ym(t.date);t.amount=Math.round((tot[k]||0)*100)/100;t.inv=k;t.desc='Pagamento da fatura de '+RC.mesNome(k)}
   card.initial=0;card.since=addM(CUR,-6)+'-01';const first=RC.invoiceKey(card,T.filter(t=>t.from==='a4').map(t=>t.date).sort()[0]);for(const k in tot)if(k<first)delete tot[k]}
  return{accounts:A,categories:C,recurring:R,goals:G,settings:{},tx:T.filter(t=>!(t.to==='a4'&&t.type==='transferencia'&&!t.amount)),demo:true};
}
function fresh(){return{accounts:[{id:uid(),name:'Conta corrente',type:'corrente',initial:0,color:'#3561d8'},{id:uid(),name:'Carteira',type:'carteira',initial:0,color:'#b45309'}],categories:mkCats(),recurring:[],goals:[],settings:{},tx:[]}}
function setAll(data){S=data;touch([...new Set(S.tx.map(t=>ym(t.date)))],true);render()}

/* ---------- icons ---------- */
const ic={
inicio:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
lanc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
fixos:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M8 14l2.5 2.5L16 12"/></svg>',
contas:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
ia:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>'};
Object.assign(ic,{
check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
pen:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
mic:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
cam:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
clip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/></svg>',
lock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
eye:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
eyeoff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>'});
const TABS=[['inicio','Início'],['ia','Assessor'],['lanc','Lançamentos'],['fixos','Fixos'],['contas','Contas']];

/* ---------- render ---------- */
function render(){
  const root=$('#root');
  if(store.locked){root.innerHTML=lockView();return}
  if(store.needLogin){root.innerHTML=loginView();return}
  if(W){root.innerHTML=wizardView();return}
  if(!S){root.innerHTML=welcome();return}
  const body={inicio:vInicio,lanc:vLanc,fixos:vFixos,contas:vContas,ia:vIA}[V.tab]();
  root.innerHTML=`<div class="app"><nav class="nav"><div class="brand">${LOGO}<span>${BRAND}</span></div>${TABS.map(([k,l])=>`<button data-tab="${k}" aria-current="${V.tab===k}">${ic[k]}<span>${l}</span></button>`).join('')}</nav><main>${body}</main></div>${V.tab!=='ia'?'<button class="fab" data-act="quick">+ Lançar</button>':''}`;
  if(V.tab==='contas'){securityCard();waCard()}
  if(V.tab==='inicio'){drawChart();drawSankey()}
  if(V.tab==='ia'){const c=$('#chatend');if(c)c.scrollIntoView({block:'end'})}
}
function welcome(){return `<div class="welcome"><div class="wordmark">${LOGO}<span>${BRAND}</span></div><h1>Seu dinheiro, com origem e destino.</h1>
<p class="muted">Cada real que entra mostra de onde veio e em qual conta caiu. Cada real que sai mostra de qual conta ou cartão saiu e para onde foi.</p>
<ul><li>Contas, poupança, dinheiro e cartões de crédito com fatura</li><li>Gastos fixos cadastrados uma vez, com aviso do que vence e do que atrasou</li><li>Orçamento por categoria e resumo do mês</li><li>Assistente com IA: escreva “gastei 40 no almoço no cartão” e ele lança para você</li></ul>
<div class="acts" style="justify-content:flex-start;margin-top:20px"><button class="btn" data-act="start-wizard">Começar (2 minutos)</button><button class="btn ghost" data-act="start-demo">Explorar com dados de exemplo</button></div>
<p class="small muted" style="margin-top:16px">Dá para apagar o exemplo depois em Contas › Zerar dados. Prefere cadastrar tudo sozinho? <button class="lnk" data-act="start-fresh">Começar em branco</button></p></div>`}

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
  <div class="mnav" style="justify-content:space-between;flex-wrap:wrap;gap:8px">${monthNav()}<span class="status"><span id="st">${esc(store.status)}</span><button class="eyeb" data-act="hide" aria-label="${HIDE?'Mostrar valores':'Esconder valores'}" title="${HIDE?'Mostrar valores':'Esconder valores'}">${HIDE?ic.eyeoff:ic.eye}</button></span></div>
  <div class="small" style="color:#b9c3dd;margin-top:14px">Saldo nas contas hoje</div>
  <div class="bal num">${fmt(T.contas)}</div>
  <div class="small" style="color:#b9c3dd">${T.cartoes<0?`Faturas em aberto: <b class="num" style="color:#ff86ad">${fmt(-T.cartoes)}</b> · `:''}Patrimônio: <b class="num" style="color:#fff">${fmt(T.liq)}</b></div>
  <div class="figs"><div><span>Entrou</span><b class="num gIn">${fmt(s.inc)}</b></div><div><span>Saiu</span><b class="num gOut">${fmt(s.exp)}</b></div><div><span>Sobrou</span><b class="num">${fmt(s.res)}</b></div></div>
  ${f!==null&&due.length?`<div class="prev">Com os ${due.length} fixos que faltam, o saldo nas contas fecha o mês em <b class="num">${fmt(T.contas+f)}</b>.</div>`:''}
  <form class="ask" id="quick"><input id="quickin" placeholder="Diga ao assessor: gastei 42,90 no almoço no cartão" autocomplete="off" aria-label="Falar com o assessor">${voiceOk()?`<button type="button" class="askic" data-act="q-voice" aria-label="Falar">${ic.mic}</button>`:''}${aiReady()?`<button type="button" class="askic" data-act="q-photo" aria-label="Foto do comprovante">${ic.cam}</button>`:''}<button>Lançar</button></form><input type="file" id="photoin" accept="image/*" capture="environment" hidden>
  </div><div class="fig" id="chart" aria-label="Entradas e saídas dos últimos seis meses"></div></div></section>
  <div class="wrap">${m===CUR?alertsCard():''}<div class="cols">${m===CUR?`<div class="wide">${weeklyCard()}</div>`:''}
  <div class="card wide"><header><h2>Caminho do dinheiro em ${esc(mName(m).split(' ')[0].toLowerCase())}</h2><span class="small muted">de onde veio › em qual conta passou › para onde foi</span></header><div class="sk" id="sankey"></div></div>
  <div class="stackc"><div class="card"><header><h2>Fixos que faltam pagar</h2><button class="lnk" data-tab="fixos">Ver todos</button></header>
  ${due.length?due.map(({r,s})=>recRow(r,s,m)).join(''):`<div class="empty">${S.recurring.length?'Tudo pago neste mês.':'Cadastre aluguel, internet, salário e outros fixos na aba Fixos.'}</div>`}</div>
  ${goalsCard()}
  <div class="card"><header><h2>Entrou e saiu por conta</h2></header>
  ${flows.length?`<div class="flow"><span class="h">Conta</span><span class="h" style="text-align:right">Entrou</span><span class="h" style="text-align:right">Saiu</span>${flows.map(x=>`<span class="ttl">${esc(x.a.name)}</span><span class="num in" style="text-align:right">${fmt(x.i)}</span><span class="num out" style="text-align:right">${fmt(x.o)}</span>`).join('')}</div><p class="small muted" style="margin:10px 0 0">Inclui transferências entre suas contas, como pagar a fatura ou guardar na poupança.</p>`:'<div class="empty">Sem movimento neste mês.</div>'}</div></div>
  <div class="stackc"><div class="card"><header><h2>Gastos por categoria</h2><span class="small muted">${budTot?`Orçamento ${fmt(budTot)}`:''}</span></header>
  ${cats.length?cats.map(({c,v})=>{const over=c.budget&&v>c.budget;return `<div class="crow"><div class="top"><span>${esc(c.name)}</span><span class="num ${over?'out':''}"><b>${fmt(v)}</b>${c.budget?` <span class="muted">de ${fmt(c.budget)}</span>`:''}</span></div><div class="bar"><i style="width:${v/mx*100}%;background:${over?'var(--out)':esc(c.color)}"></i>${c.budget?`<i style="left:calc(${c.budget/mx*100}% - 2px);width:2px;background:var(--ink);border-radius:0"></i>`:''}</div></div>`}).join(''):'<div class="empty">Nenhum gasto neste mês.</div>'}</div>
  <div class="card"><header><h2>Últimos lançamentos</h2><button class="lnk" data-tab="lanc">Ver todos</button></header>
  ${s.tx.length?[...s.tx].sort((a,b)=>a.date<b.date?1:-1).slice(0,6).map(txRow).join(''):'<div class="empty">Nada lançado neste mês ainda.</div>'}</div>
  </div></div></div>`;
}
function alertsCard(){
  const list=alerts();if(!list.length)return '';
  const late=list.filter(x=>x.due<TODAY&&x.kind!=='close').length;const nClose=list.filter(x=>x.kind==='close').length;
  return `<div class="alerts ${late?'late':''}" role="status"><div class="ah"><b>${late?`${late} ${late>1?'contas atrasadas':'conta atrasada'}`:list.length===nClose?(nClose>1?'Faturas fechando':'Fatura fechando'):`${list.length-nClose} ${list.length-nClose>1?'contas vencem':'conta vence'} nos próximos dias`}</b><button class="lnk" data-act="alertcfg">Ajustar avisos</button></div>
  ${list.slice(0,6).map(x=>`<div class="arow"><div><div class="ttl">${esc(x.name)}</div><div class="route">${x.kind==='close'?`${x.due===TODAY?'hoje':'amanhã'}: compras a partir daí vão para a próxima fatura`:`${esc(whenTxt(x.due))} · dia ${Number(x.due.slice(8))}${x.from?' · '+esc(x.from):''}`}</div></div><span class="num amt">${fmt(x.amount)}</span>${x.kind==='rec'?`<button class="btn sm" data-pay="${esc(x.r.id)}" data-m="${x.m}">Paguei</button>`:x.kind==='card'?`<button class="btn sm" data-payinv="${esc(x.a.id)}" data-inv="${x.inv}">Pagar</button>`:x.kind==='close'?`<button class="btn sm ghost" data-invs="${esc(x.a.id)}">Ver</button>`:`<button class="btn sm" data-edit="${esc(x.t.id)}">Abrir</button>`}</div>`).join('')}</div>`;
}
function goalsCard(){
  const G=S.goals||[];
  return `<div class="card"><header><h2>Metas de economia</h2><button class="btn sm ghost" data-act="newgoal">+ Meta</button></header>
  ${G.length?G.map(goalRow).join(''):`<div class="empty" style="padding:8px 0 4px">Guarde dinheiro com um objetivo. Uma reserva de emergência costuma ser 6 meses de gastos${avgMonthlyExp()?`, para você cerca de <b class="num">${fmt(Math.round(avgMonthlyExp()*6/100)*100)}</b>`:''}.<div style="margin-top:10px"><button class="btn sm" data-act="newgoal-emerg">Criar reserva de emergência</button></div></div>`}</div>`;
}
function goalRow(g){
  const i=goalInfo(g);const done=i.left<=0;
  return `<div class="crow"><div class="top"><button class="lnk ttl" style="color:var(--ink);text-align:left" data-editgoal="${esc(g.id)}">${esc(g.name)}</button><b class="num">${fmt(i.saved)}</b></div>
  <div class="bar"><i style="width:${i.pct}%;background:${esc(g.color||'var(--in)')}"></i></div>
  <div class="gline"><span class="small muted">${Math.floor(i.pct)}% de <span class="num">${fmt(g.target)}</span> · ${done?'Meta alcançada!':i.per?`guarde <b class="num">${fmt(i.per)}</b> por mês até ${esc(mShort(g.deadline))}/${g.deadline.slice(2,4)}`:`faltam <span class="num">${fmt(i.left)}</span>`}</span>${done?'':`<button class="btn sm" data-savegoal="${esc(g.id)}">Guardar</button>`}</div></div>`;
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
  const tx=monthTx(V.month).filter(t=>t.type!=='transferencia'&&!t.adj);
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
  <div class="acts" style="justify-content:flex-start;margin:-4px 0 14px"><button class="btn sm ghost" data-act="import">Importar extrato ou fatura</button><button class="btn sm ghost" data-act="export">Exportar relatório</button></div>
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
  </div><p class="small muted">Toque em um fixo para editar. Valor que varia (luz, água)? Ao tocar em “Paguei” você ajusta o valor do mês.</p>
  <div class="card" style="margin-top:18px"><h2>Avisos de vencimento</h2><p class="small muted">O Início mostra o que vence ${Number(S.settings?.alertDays??3)?`nos próximos ${Number(S.settings?.alertDays??3)} dias`:'hoje'} e o que atrasou, incluindo faturas de cartão.${store.kind!=='claude'?' Para ser lembrado mesmo com o app fechado, coloque os fixos na agenda do celular: cada um vira um lembrete mensal com alarme um dia antes.':''}</p>
  <div class="acts" style="justify-content:flex-start"><button class="btn sm ghost" data-act="alertcfg">Mudar antecedência</button>${store.kind!=='claude'?'<button class="btn sm" data-act="ics">Adicionar à agenda do celular</button>':''}</div></div></div>`;
}

function acctRow(a){
  const b=balance(a.id);const card=a.type==='cartao';const chk=`<button class="lnk small ${!a.checked||daysTo(a.checked)<-30?'nudge':''}" data-check="${esc(a.id)}">${a.checked?`Conferido ${esc(brDate(a.checked).slice(0,5))}`:'Conferir com o banco'}</button>`;
  const head=`<div class="dot" style="background:${esc(a.color||'#475569')}">${esc(a.name[0]||'?')}</div>`;
  if(!card)return `<div class="acc">${head}<div class="click" data-editacct="${esc(a.id)}"><div class="ttl">${esc(a.name)}</div><div class="route">${esc(ACCT_TYPES[a.type]||'')}</div></div><div style="display:grid;justify-items:end;gap:4px"><span class="amt num ${b<0?'out':''}">${fmt(b)}</span>${chk}</div></div>`;
  const c=C.cardState(S,a.id,TODAY);const pay=c.toPay[0];const fut=C.r2(c.future.reduce((s,v)=>s+v.total,0));
  return `<div class="acc">${head}<div class="click" data-editacct="${esc(a.id)}"><div class="ttl">${esc(a.name)}</div><div class="route">fecha dia ${c.days.close}${c.days.estimated?' (estimado)':''} · vence dia ${c.days.due}</div>
  ${a.limit?`<div class="bar"><i style="width:${Math.min(100,c.used/a.limit*100)}%;background:var(--out)"></i></div><div class="small muted">${fmt(c.free)} livres de ${fmt(a.limit)}${fut?` · ${fmt(fut)} em parcelas futuras`:''}</div>`:fut?`<div class="small muted">${fmt(fut)} em parcelas futuras</div>`:''}</div>
  <div style="display:grid;justify-items:end;gap:4px">${pay?`<span class="small ${pay.status==='atrasada'?'out':'muted'}">${esc(pay.name)} ${pay.status==='atrasada'?'atrasada':'vence '+C.brDate(pay.due)}</span><span class="amt num out">${fmt(pay.left)}</span>`:''}
  ${c.open?`<span class="small muted">${pay?'Aberta: ':esc(c.open.name)+' (aberta)'} <b class="num">${fmt(c.open.total)}</b></span>`:''}
  <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><button class="btn sm ghost" data-invs="${esc(a.id)}">Ver faturas</button>${pay||(c.open&&c.open.left>0)?`<button class="btn sm" data-payinv="${esc(a.id)}" data-inv="${(pay||c.open).key}">Pagar</button>`:''}</div>${chk}</div></div>`;
}
function vContas(){
  const T=totals();
  return `<div class="wrap page"><div class="ptitle"><h1>Contas e cartões</h1><button class="btn sm" data-act="newacct">+ Nova conta ou cartão</button></div>
  <div class="figs" style="margin:0 0 14px;grid-template-columns:repeat(auto-fit,minmax(9em,1fr))"><div style="background:var(--soft)"><span class="muted">Nas contas</span><b class="num">${fmt(T.contas)}</b></div><div style="background:var(--soft)"><span class="muted">Faturas</span><b class="num out">${fmt(-Math.min(0,T.cartoes))}</b></div><div style="background:var(--soft)"><span class="muted">Patrimônio</span><b class="num">${fmt(T.liq)}</b></div></div>
  <div class="card">${S.accounts.map(acctRow).join('')}</div>
  <div class="card" id="wacard" style="margin-top:18px"></div>
  <div class="card" style="margin-top:18px"><header><h2>Categorias e orçamento</h2><button class="btn sm ghost" data-act="newcat">+ Categoria</button></header>
  <p class="small muted" style="margin-top:0">Defina quanto quer gastar por mês em cada categoria. O Início avisa quando passar.</p>
  ${S.categories.filter(c=>c.kind==='despesa').map(c=>`<div class="row click" data-editcat="${esc(c.id)}"><div class="dot" style="background:${esc(c.color)}">${esc(c.name[0])}</div><div class="ttl">${esc(c.name)}</div><div class="num muted">${c.budget?fmt(c.budget):'sem limite'}</div></div>`).join('')}
  <h3 style="margin:14px 0 4px">Receitas</h3>${S.categories.filter(c=>c.kind==='receita').map(c=>`<div class="row click" data-editcat="${esc(c.id)}"><div class="dot" style="background:${esc(c.color)}">${esc(c.name[0])}</div><div class="ttl">${esc(c.name)}</div><div></div></div>`).join('')}</div>
  ${planCard()}
  <div class="card" style="margin-top:18px" id="seccard"></div>
  <div class="card" style="margin-top:18px"><h2>Seus dados</h2><p class="small muted">${store.mode!=='cloud'?'Salvos só neste aparelho. Faça backups.':store.kind==='claude'?'Salvos na sua conta Claude, só você vê. Uma cópia fica neste aparelho.':'Salvos na sua conta'+(store.email?' ('+esc(store.email)+')':'')+'. Uma cópia fica neste aparelho.'}</p>
  <div class="acts" style="justify-content:flex-start"><button class="btn sm ghost" data-act="import">Importar extrato</button><button class="btn sm ghost" data-act="export">Exportar relatório</button><button class="btn sm ghost" data-act="backup">Copiar backup</button><button class="btn sm ghost" data-act="restore">Restaurar backup</button><button class="btn sm danger" data-act="reset">Zerar dados</button>${store.kind==='site'&&store.uid?'<button class="btn sm ghost" data-act="logout">Sair</button>':''}${installEvt?'<button class="btn sm" data-act="install">Instalar app</button>':''}</div></div></div>`;
}

function mdLite(s){const lines=esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/(^|\s)\*([^*\n]+)\*/g,'$1<b>$2</b>').split('\n');let h='',ul=false;for(const l of lines){const m=l.match(/^\s*[-•*]\s+(.*)/);if(m){if(!ul){h+='<ul>';ul=true}h+=`<li>${m[1]}</li>`;continue}if(ul){h+='</ul>';ul=false}if(l.trim())h+=`<p>${l}</p>`}if(ul)h+='</ul>';return h}
function vIA(){
  const sugg=['gastei 45 no mercado','Qual a fatura do cartão?','O que vence esta semana?','Como fecha meu mês?','Quanto gastei com mercado?'];
  const avail=aiReady();
  return `<div class="wrap page" style="max-width:820px"><div class="ptitle"><h1>Assessor</h1>${V.chat.length?'<button class="lnk" data-act="clearchat">Nova conversa</button>':''}</div>
  ${avail&&store.kind==='site'&&!isPremium()?`<div class="quota small"><span>Plano Grátis: <b>${Number(store.aiLeft)||0} de ${Number(store.aiLimit)||0}</b> perguntas à IA restantes este mês. Lançar e as respostas rápidas não contam.</span><button class="lnk" data-act="upgrade">Sem limite no Premium</button></div>`:''}
  <div class="chat">${V.chat.length?'':`<div class="msg a"><p>Oi! Me diga o que gastou ou recebeu, do jeito que você falaria: <b>“gastei 45 no mercado no Nubank”</b>, <b>“tênis 300 em 3x no cartão”</b>, <b>“recebi 2.500 de salário”</b>.</p><p>Eu mostro como entendi e <b>só gravo quando você confirmar</b>. Depois mostro o comprovante: o saldo da conta ou a fatura do cartão como ficaram.</p><p>Também respondo: qual a fatura, o que vence, quanto gastei e como o mês deve fechar.${avail?'':' <span class="muted">(Perguntas mais abertas precisam da IA ligada.)</span>'}</p></div>`}
  ${V.chat.map((c,i)=>c.role==='user'?`<div class="msg u">${esc(c.content)}</div>`:`<div class="msg a">${c.content?mdLite(c.content):''}${(c.drafts||[]).map((d,j)=>draftCard(d,i,j)).join('')}</div>`).join('')}
  ${V.busy&&!(V.chat.at(-1)?.role==='assistant'&&V.chat.at(-1).content)?'<div class="msg a">Pensando…</div>':''}<div id="chatend"></div></div>
  ${V.chat.length?'':`<div class="chips" style="margin-top:14px">${sugg.map(s=>`<button class="chip" data-ask="${esc(s)}">${esc(s)}</button>`).join('')}</div>`}
  <form class="chatin" id="chatf"><input type="text" id="chatq" placeholder="${pendingDraft()?'Corrija (“foi 52”, “no Inter”) ou diga outra coisa':'Diga um gasto ou pergunte'}" autocomplete="off" ${V.busy?'disabled':''}>${voiceOk()?`<button type="button" class="askic ink" data-act="q-voice" aria-label="Falar">${ic.mic}</button>`:''}${aiReady()?`<button type="button" class="askic ink" data-act="q-photo" aria-label="Foto do comprovante">${ic.cam}</button>`:''}<button class="btn" ${V.busy?'disabled':''}>Enviar</button></form><input type="file" id="photoin" accept="image/*" hidden></div>`;
}

/* ---------- sheets ---------- */
function sheet(html){closeSheet();const bg=document.createElement('div');bg.className='sheetbg';bg.id='sheetbg';bg.innerHTML=`<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;document.body.appendChild(bg);bg.addEventListener('click',e=>{if(e.target===bg)closeSheet()});const f=bg.querySelector('input:not([type=hidden]),select');if(f&&matchMedia('(min-width:900px)').matches)f.focus()}
function closeSheet(){const b=$('#sheetbg');if(b)b.remove()}
const opts=(list,sel,blank)=>(blank?`<option value="">${blank}</option>`:'')+list.map(x=>`<option value="${esc(x.id)}" ${x.id===sel?'selected':''}>${esc(x.name)}</option>`).join('');

function txForm(t,isRec){
  t={type:'despesa',date:TODAY,paid:true,...t};
  const typ=t.type;const ca=S.categories.filter(c=>c.kind===(typ==='receita'?'receita':'despesa'));
  const ex=isRec?S.recurring.find(r=>r.id===t.id):S.tx.find(x=>x.id===t.id);
  sheet(`<h2>${isRec?(ex?'Editar fixo':'Novo gasto fixo'):(ex?'Editar lançamento':'Novo lançamento')}</h2>
  <form id="txf" data-rec="${isRec?1:''}"><input type="hidden" name="id" value="${esc(t.id||'')}"><input type="hidden" name="rec" value="${esc(t.rec||'')}"><input type="hidden" name="inv" value="${esc(t.inv||'')}"><input type="hidden" name="type" value="${esc(typ)}">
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
  :`<div class="two"><label class="field"><span>${!ex&&typ==='despesa'?'Data da compra':'Data'}</span><input type="date" name="date" value="${esc(t.date)}" required></label><label class="field"><span>Situação</span><select name="paid"><option value="1" ${t.paid?'selected':''}>${typ==='receita'?'Recebido':'Pago'}</option><option value="" ${t.paid?'':'selected'}>Pendente</option></select></label></div>
  ${!ex&&typ==='despesa'?`<label class="field"><span>Parcelas</span><select name="parcelas">${[...Array(24)].map((_,i)=>`<option value="${i+1}" ${Number(t.parcelas||1)===i+1?'selected':''}>${i?`${i+1}x (o valor acima é o total)`:'À vista'}</option>`).join('')}</select></label>`:''}
  ${t.inst?`<p class="small muted" style="margin-top:-4px">Parcela ${t.inst.n} de ${t.inst.of} de uma compra de ${fmt(t.inst.total)}. Mudanças valem só para esta parcela; excluir apaga a compra inteira.</p>`:''}`}
  ${typ==='transferencia'&&(S.goals||[]).length?`<label class="field"><span>Conta para a meta</span><select name="goal"><option value="">Nenhuma</option>${(S.goals||[]).map(gl=>`<option value="${esc(gl.id)}" ${t.goal===gl.id?'selected':''}>${esc(gl.name)}</option>`).join('')}</select></label>`:''}
  <div class="acts"><div>${ex?`<button type="button" class="btn danger" data-del="${isRec?'rec':'tx'}" data-id="${esc(t.id)}">Excluir</button>`:''}</div><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Salvar</button></div></div></form>`);
}
function readTx(form){
  const f=new FormData(form);const g=k=>f.get(k)??'';
  const o={id:g('id')||uid(),type:g('type'),amount:Math.round(parseBR(g('amount'))*100)/100,desc:String(g('desc')).trim(),cat:g('cat')||'',from:g('from')||'',to:g('to')||'',payee:String(g('payee')).trim()};
  if(o.type==='despesa')o.to='';if(o.type==='receita')o.from='';if(o.type==='transferencia'){o.cat='';o.payee='';if(g('goal'))o.goal=g('goal');if(g('inv'))o.inv=g('inv')}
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
    const i=S.tx.findIndex(t=>t.id===o.id);let made;
    if(i<0){made=C.draftToTx(S,{...o,parcelas:Number(g('parcelas'))||1},uid);S.tx.push(...made);touch([...new Set(made.map(t=>ym(t.date)))])}
    else{if(S.tx[i].inst)o.inst=S.tx[i].inst;if(S.tx[i].imp)o.imp=S.tx[i].imp;if(S.tx[i].via)o.via=S.tx[i].via;const months=[ym(o.date),ym(S.tx[i].date)];S.tx[i]=o;touch(months);made=[o]}
    if(form.dataset.draft){const [a,b]=form.dataset.draft.split(':').map(Number);const d=V.chat[a]?.drafts?.[b];if(d&&!d.saved){Object.assign(d,o);closeSheet();return commitDraft(a,b,made)}}
  }
  closeSheet();toast('Salvo');render();
}
function acctForm(a){
  a={type:'corrente',initial:0,color:PALETTE[S.accounts.length%PALETTE.length],...a};const ex=S.accounts.find(x=>x.id===a.id);
  sheet(`<h2>${ex?'Editar':'Nova'} conta ou cartão</h2><form id="acctf"><input type="hidden" name="id" value="${esc(a.id||'')}">
  <label class="field"><span>Nome</span><input type="text" name="name" value="${esc(a.name||'')}" placeholder="Ex.: Nubank, Itaú, Carteira" required></label>
  <label class="field"><span>Tipo</span><select name="type" id="atype">${Object.entries(ACCT_TYPES).map(([k,l])=>`<option value="${k}" ${a.type===k?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="field"><span id="ainl">${a.type==='cartao'?'Fatura atual (quanto deve hoje)':'Saldo de hoje'}</span><input type="text" inputmode="decimal" name="initial" value="${String(a.type==='cartao'?-(a.initial||0):(a.initial||0)).replace('.',',')}"></label>
  <div class="two" id="cardf" ${a.type==='cartao'?'':'hidden'}><label class="field"><span>Limite</span><input type="text" inputmode="decimal" name="limit" value="${esc(a.limit||'')}"></label><label class="field"><span>Vence dia</span><input type="number" name="dueDay" min="1" max="31" value="${esc(a.dueDay||'')}"></label><label class="field"><span>Fecha dia</span><input type="number" name="closeDay" min="1" max="31" value="${esc(a.closeDay||'')}" placeholder="ex.: 3"></label></div><p class="small muted" id="cardh" ${a.type==='cartao'?'':'hidden'} style="margin-top:-4px">O dia em que a fatura fecha está no app do banco. Compras a partir desse dia vão para a fatura seguinte.</p>
  <div class="acts"><div>${ex?`<button type="button" class="btn danger" data-del="acct" data-id="${esc(a.id)}">Excluir</button>`:''}</div><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Salvar</button></div></div></form>`);
  $('#atype').addEventListener('change',e=>{const c=e.target.value==='cartao';$('#cardf').hidden=!c;$('#cardh').hidden=!c;$('#ainl').textContent=c?'Fatura atual (quanto deve hoje)':'Saldo de hoje'});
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

/* ---------- metas ---------- */
const savingAccts=()=>S.accounts.filter(a=>a.type!=='cartao');
function goalForm(g){
  g={target:'',base:0,acct:(S.accounts.find(a=>a.type==='poupanca'||a.type==='investimento')||savingAccts()[0])?.id,color:PALETTE[((S.goals||[]).length+2)%PALETTE.length],...g};const ex=goal(g.id);
  sheet(`<h2>${ex?'Editar meta':'Nova meta de economia'}</h2><form id="goalf"><input type="hidden" name="id" value="${esc(g.id||'')}">
  <label class="field"><span>Nome</span><input type="text" name="name" value="${esc(g.name||'')}" placeholder="Ex.: Reserva de emergência, Viagem, Carro" required></label>
  <div class="two"><label class="field"><span>Quanto quer juntar</span><input type="text" inputmode="decimal" name="target" class="num" value="${g.target?String(g.target).replace('.',','):''}" placeholder="0,00" required></label>
  <label class="field"><span>Já tem guardado</span><input type="text" inputmode="decimal" name="base" class="num" value="${g.base?String(g.base).replace('.',','):''}" placeholder="0,00"></label></div>
  <div class="two"><label class="field"><span>Onde o dinheiro fica</span><select name="acct">${opts(savingAccts(),g.acct)}</select></label>
  <label class="field"><span>Até quando (opcional)</span><input type="month" name="deadline" value="${esc(g.deadline||'')}" placeholder="AAAA-MM" min="${CUR}"></label></div>
  <p class="small muted" style="margin-top:0">Com uma data, o app calcula quanto guardar por mês. Cada vez que você toca em “Guardar”, vira uma transferência para essa conta.</p>
  <div class="acts"><div>${ex?`<button type="button" class="btn danger" data-del="goal" data-id="${esc(g.id)}">Excluir</button>`:''}</div><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Salvar</button></div></div></form>`);
}
function saveGoalForm(f){
  const g=k=>new FormData(f).get(k)??'';const target=parseBR(g('target'));if(!(target>0))return toast('Informe quanto quer juntar');
  const dl=String(g('deadline'));const o={id:g('id')||uid(),name:String(g('name')).trim()||'Meta',target,base:parseBR(g('base')||0)||0,acct:g('acct'),deadline:/^\d{4}-\d{2}$/.test(dl)?dl:''};
  S.goals=S.goals||[];const i=S.goals.findIndex(x=>x.id===o.id);o.color=i>=0?S.goals[i].color:PALETTE[(S.goals.length+2)%PALETTE.length];if(i>=0)S.goals[i]=o;else S.goals.push(o);
  touch([],true);closeSheet();render();toast('Meta salva');
}
function saveGoalSheet(g){
  const i=goalInfo(g);const src=savingAccts().filter(a=>a.id!==g.acct);const sug=i.per?Math.ceil(i.per*100)/100:'';
  sheet(`<h2>Guardar para ${esc(g.name)}</h2><form id="savegf" data-goal="${esc(g.id)}">
  <label class="field"><span>Valor</span><input type="text" inputmode="decimal" name="amount" class="bigamt num" value="${sug?String(sug).replace('.',','):''}" placeholder="0,00" required></label>
  <div class="two"><label class="field"><span>Sai de</span><select name="from">${opts(src,(src.find(a=>a.type==='corrente')||src[0])?.id)}<option value="">Já está em ${esc(acctName(g.acct))} (só registrar)</option></select></label>
  <label class="field"><span>Vai para</span><input type="text" value="${esc(acctName(g.acct))}" disabled></label></div>
  <p class="small muted" style="margin-top:0">${i.per?`Sugestão: ${fmt(i.per)} por mês para chegar a ${fmt(g.target)} até ${esc(mName(g.deadline).toLowerCase())}.`:`Faltam ${fmt(i.left)}.`}</p>
  <div class="acts"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Guardar</button></div></div></form>`);
}
function doSaveGoal(f){
  const g=goal(f.dataset.goal);if(!g)return closeSheet();const fd=new FormData(f);const v=Math.round(parseBR(fd.get('amount'))*100)/100;if(!(v>0))return toast('Informe um valor');
  const from=fd.get('from');
  if(from){S.tx.push({id:uid(),date:TODAY,paid:true,type:'transferencia',amount:v,desc:'Guardar: '+g.name,from,to:g.acct,cat:'',payee:'',goal:g.id});touch([CUR])}
  else{g.base=Math.round(((Number(g.base)||0)+v)*100)/100;touch([],true)}
  closeSheet();render();toast(goalInfo(g).left<=0?'Meta alcançada!':'Guardado');
}

/* ---------- avisos ---------- */
function alertCfgSheet(){
  const d=Number(S.settings?.alertDays??3);
  sheet(`<h2>Avisos de vencimento</h2><form id="alertf"><label class="field"><span>Avisar com quantos dias de antecedência</span><select name="days">${[0,1,2,3,5,7,10].map(n=>`<option value="${n}" ${n===d?'selected':''}>${n?n+(n>1?' dias':' dia'):'Só no dia'}</option>`).join('')}</select></label>
  <p class="small muted">Aparecem no Início: gastos fixos, lançamentos pendentes e faturas de cartão com dia de vencimento.</p>
  <div class="acts"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Salvar</button></div></div></form>`);
}
// Arquivo de agenda (.ics): cada fixo vira um evento mensal com alarme na véspera.
function icsFile(){
  const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';const L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Rumo//PT-BR','CALSCALE:GREGORIAN','X-WR-CALNAME:Contas a pagar'];
  const txt=s=>String(s).replace(/[\\;,]/g,m=>'\\'+m).replace(/\n/g,' ');
  const ev=(id,title,desc,day,start)=>{const m=start&&start>CUR?start:CUR;const d=Math.min(day,28);L.push('BEGIN:VEVENT','UID:'+id+'@gestor-financeiro','DTSTAMP:'+stamp,`DTSTART;VALUE=DATE:${m.replace('-','')}${pad(d)}`,`RRULE:FREQ=MONTHLY;BYMONTHDAY=${day>28?-1:day}`,'SUMMARY:'+txt(title),'DESCRIPTION:'+txt(desc),'TRANSP:TRANSPARENT','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+txt(title),'TRIGGER:-PT15H','END:VALARM','END:VEVENT')};
  let n=0;for(const r of S.recurring){if(!r.active||r.type==='receita')continue;ev('rec-'+r.id,`${r.desc} ${fmt(r.amount)}`,`Pagar ${r.desc} (${route(r)}). Depois toque em Paguei no app.`,r.day,r.start);n++}
  for(const a of S.accounts)if(a.type==='cartao'&&a.dueDay){ev('card-'+a.id,'Fatura do '+a.name,'Vencimento da fatura do cartão '+a.name+'.',a.dueDay);n++}
  L.push('END:VCALENDAR');return{n,text:L.join('\r\n')};
}

/* ---------- arquivos ---------- */
async function saveFile(filename,data,mime){
  if(store.kind==='claude'){
    let dl=null;try{dl=await window.claude.use('downloads')}catch(e){}
    if(!dl)return toast('Baixar arquivos não está disponível aqui');
    try{await dl.save({filename,data});toast('Arquivo salvo')}catch(e){if(e?.code!=='declined')toast('Não deu para salvar o arquivo')}
    return;
  }
  const url=URL.createObjectURL(new Blob([data],{type:mime}));const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
}

/* ---------- exportar ---------- */
function periodMonths(p){
  if(p==='mes')return [V.month];
  if(p==='3m')return [addM(V.month,-2),addM(V.month,-1),V.month];
  if(p==='ano'){const y=V.month.slice(0,4);return [...Array(12)].map((_,i)=>`${y}-${pad(i+1)}`)}
  const ms=[...new Set(S.tx.map(t=>ym(t.date)))].sort();return ms.length?ms:[V.month];
}
function periodLabel(p,ms){return p==='mes'?mName(ms[0]):p==='ano'?'Ano de '+ms[0].slice(0,4):`${mName(ms[0])} a ${mName(ms[ms.length-1]).toLowerCase()}`}
function exportSheet(){
  sheet(`<h2>Exportar relatório</h2><form id="expf"><label class="field"><span>Período</span><select name="p"><option value="mes">${esc(mName(V.month))}</option><option value="3m">Últimos 3 meses (até ${esc(mName(V.month).toLowerCase())})</option><option value="ano">Ano de ${V.month.slice(0,4)}</option><option value="tudo">Tudo</option></select></label>
  <div class="opt"><div><b>Relatório completo</b><div class="small muted">Resumo, gastos por categoria, contas, fixos, metas e todos os lançamentos. ${store.kind==='claude'?'Salva como página (.html) que abre em qualquer navegador e pode ser impressa em PDF.':'Abre pronto para imprimir ou salvar em PDF.'}</div></div><button class="btn sm" name="fmt" value="rel">${store.kind==='claude'?'Salvar':'Abrir'}</button></div>
  <div class="opt"><div><b>Planilha</b><div class="small muted">Todos os lançamentos do período num arquivo .csv que abre no Excel ou no Google Planilhas.</div></div><button class="btn sm" name="fmt" value="csv">Baixar</button></div>
  <div class="acts"><span></span><button type="button" class="btn ghost" data-act="close">Fechar</button></div></form>`);
}
function txInPeriod(ms){const set=new Set(ms);return S.tx.filter(t=>set.has(ym(t.date))).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0)}
const brDate=d=>`${d.slice(8)}/${d.slice(5,7)}/${d.slice(0,4)}`;
const brNum=n=>(Number(n)||0).toFixed(2).replace('.',',');
function csvFile(ms){
  const q=v=>{v=String(v??'');return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const rows=[['Data','Tipo','Descrição','Categoria','Sai de','Entra em','Para / de quem','Valor','Situação','Parcela','Meta']];
  for(const t of txInPeriod(ms))rows.push([brDate(t.date),TYPES[t.type],t.desc,cat(t.cat)?.name||'',t.from?acctName(t.from):'',t.to?acctName(t.to):'',t.payee||'',(t.type==='despesa'?'-':'')+brNum(t.amount),t.paid?(t.type==='receita'?'Recebido':'Pago'):'Pendente',t.inst?`${t.inst.n}/${t.inst.of}`:'',goal(t.goal)?.name||'']);
  return '\ufeff'+rows.map(r=>r.map(q).join(';')).join('\r\n');
}
function reportHtml(p){
  const ms=periodMonths(p);const tx=txInPeriod(ms);let inc=0,exp=0;const byCat={},byAcct={};
  for(const t of tx){if(t.type==='receita')inc+=t.amount;if(t.type==='despesa'){exp+=t.amount;const n=cat(t.cat)?.name||'Sem categoria';byCat[n]=(byCat[n]||0)+t.amount}
    for(const [id,k] of [[t.from,'o'],[t.to,'i']])if(id){byAcct[id]=byAcct[id]||{i:0,o:0};byAcct[id][k]+=t.amount}}
  const T=totals();const cats=Object.entries(byCat).sort((a,b)=>b[1]-a[1]);
  const perMonth=ms.length>1?ms.map(m=>({m,...summary(m)})).filter(x=>x.tx.length):[];
  const tr=(cells,cls)=>`<tr${cls?` class="${cls}"`:''}>${cells.map((c,i)=>`<td${i&&(typeof c==='number'||i===cells.length-1||/%$/.test(c))?' class="n"':''}>${typeof c==='number'?esc(fmt(c)):c}</td>`).join('')}</tr>`;
  const title=periodLabel(p,ms);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relatório financeiro · ${esc(title)}</title>
<style>body{font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f1830;max-width:880px;margin:0 auto;padding:28px 20px}h1{font-size:26px;margin:0}h2{font-size:17px;margin:26px 0 8px;border-bottom:2px solid #0b1f4b;padding-bottom:4px}.sub{color:#5a6378;margin:4px 0 18px}
.k{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.k div{background:#f3f5fa;border-radius:8px;padding:10px}.k span{display:block;font-size:12px;color:#5a6378}.k b{font-size:18px}
table{width:100%;border-collapse:collapse}td,th{padding:5px 6px;border-bottom:1px solid #e2e6ef;text-align:left;vertical-align:top}th{font-size:12px;color:#5a6378;font-weight:600}.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.in{color:#0a8f5a}.out{color:#d10f58}.mu{color:#5a6378}
@media print{body{padding:0}h2{break-after:avoid}tr{break-inside:avoid}}@media(max-width:600px){.k{grid-template-columns:1fr 1fr}}</style></head><body>
<h1>Relatório financeiro</h1><p class="sub">${esc(title)} · gerado em ${esc(brDate(TODAY))}</p>
<div class="k"><div><span>Entrou</span><b class="in">${esc(fmt(inc))}</b></div><div><span>Saiu</span><b class="out">${esc(fmt(exp))}</b></div><div><span>Sobrou</span><b>${esc(fmt(inc-exp))}</b></div><div><span>Patrimônio hoje</span><b>${esc(fmt(T.liq))}</b></div></div>
${perMonth.length?`<h2>Mês a mês</h2><table><tr><th>Mês</th><th class="n">Entrou</th><th class="n">Saiu</th><th class="n">Sobrou</th></tr>${perMonth.map(x=>tr([esc(mName(x.m)),x.inc,x.exp,x.res])).join('')}</table>`:''}
<h2>Gastos por categoria</h2>${cats.length?`<table><tr><th>Categoria</th><th class="n">Valor</th><th class="n">% dos gastos</th>${p==='mes'?'<th class="n">Orçamento</th>':''}</tr>${cats.map(([n,v])=>{const c=S.categories.find(x=>x.name===n);return tr([esc(n),v,`${(v/exp*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%`,...(p==='mes'?[c?.budget?`${esc(fmt(c.budget))}${v>c.budget?' <span class="out">passou</span>':''}`:'<span class="mu">—</span>']:[])])}).join('')}</table>`:'<p class="mu">Sem gastos no período.</p>'}
<h2>Entrou e saiu por conta</h2><table><tr><th>Conta ou cartão</th><th class="n">Entrou</th><th class="n">Saiu</th><th class="n">Saldo hoje</th></tr>${S.accounts.map(a=>{const x=byAcct[a.id]||{i:0,o:0};return tr([esc(a.name),x.i,x.o,balance(a.id)])}).join('')}</table>
${S.recurring.length?`<h2>Gastos e receitas fixos</h2><table><tr><th>Dia</th><th>Descrição</th><th>Origem › destino</th><th class="n">Valor</th></tr>${[...S.recurring].filter(r=>r.active).sort((a,b)=>a.day-b.day).map(r=>tr([String(r.day),esc(r.desc),`<span class="mu">${esc(route(r))}</span>`,r.amount])).join('')}</table>`:''}
${(S.goals||[]).length?`<h2>Metas de economia</h2><table><tr><th>Meta</th><th class="n">Guardado</th><th class="n">Objetivo</th><th class="n">Progresso</th></tr>${S.goals.map(g=>{const i=goalInfo(g);return tr([esc(g.name)+(g.deadline?` <span class="mu">até ${esc(mName(g.deadline).toLowerCase())}</span>`:''),i.saved,g.target,`${Math.floor(i.pct)}%`])}).join('')}</table>`:''}
<h2>Lançamentos (${tx.length})</h2><table><tr><th>Data</th><th>Descrição</th><th>Origem › destino</th><th class="n">Valor</th></tr>${tx.map(t=>tr([esc(brDate(t.date)),esc(t.desc||cat(t.cat)?.name||TYPES[t.type])+(t.paid?'':' <span class="mu">(pendente)</span>'),`<span class="mu">${esc(route(t))}</span>`,`<span class="${t.type==='receita'?'in':t.type==='despesa'?'out':''}">${t.type==='receita'?'+ ':t.type==='despesa'?'− ':''}${esc(fmt(t.amount))}</span>`])).join('')}</table>
</body></html>`;
}
function doExport(p,kind){
  const ms=periodMonths(p);const name=p==='mes'?ms[0]:p==='ano'?ms[0].slice(0,4):p==='3m'?`${ms[0]}_a_${ms[2]}`:'completo';
  if(kind==='csv')return saveFile(`lancamentos-${name}.csv`,csvFile(ms),'text/csv;charset=utf-8');
  const html=reportHtml(p);
  if(store.kind==='claude')return saveFile(`relatorio-${name}.html`,html,'text/html');
  const w=window.open('','_blank');
  if(!w)return saveFile(`relatorio-${name}.html`,html,'text/html');
  w.document.open();w.document.write(html.replace('</body>','<script>setTimeout(()=>print(),400)<\/script></body>'));w.document.close();
}

/* ---------- importar extrato (OFX / CSV) ---------- */
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
function guessCat(desc,type){return C.guessCat(S,desc,type)}
function parseDate(s){s=String(s||'').trim();let m;
  if((m=s.match(/^(\d{4})-(\d{2})-(\d{2})/)))return `${m[1]}-${m[2]}-${m[3]}`;
  if((m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))){let y=m[3];if(y.length===2)y='20'+y;return `${y}-${pad(m[2])}-${pad(m[1])}`}
  if((m=s.match(/^(\d{4})(\d{2})(\d{2})/)))return `${m[1]}-${m[2]}-${m[3]}`;return null}
function parseOFX(txt){
  const out=[];const blocks=txt.split(/<STMTTRN>/i).slice(1);
  const f=(b,tag)=>{const m=b.match(new RegExp('<'+tag+'>([^<\\r\\n]*)','i'));return m?m[1].trim():''};
  for(const b of blocks){const date=parseDate(f(b,'DTPOSTED'));const amt=parseBR(f(b,'TRNAMT'));if(!date||!isFinite(amt)||!amt)continue;
    const memo=f(b,'MEMO'),name=f(b,'NAME');out.push({date,amount:amt,desc:(memo&&name&&!memo.includes(name)?name+' '+memo:memo||name||'Sem descrição').replace(/\s+/g,' '),fitid:f(b,'FITID')})}
  return out;
}
function splitCSV(line,d){const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const c=line[i];if(q){if(c==='"'){if(line[i+1]==='"'){cur+='"';i++}else q=false}else cur+=c}else if(c==='"')q=true;else if(c===d){out.push(cur);cur=''}else cur+=c}out.push(cur);return out.map(s=>s.trim())}
function parseCSV(txt){
  const lines=txt.split(/\r?\n/).filter(l=>l.trim());if(lines.length<2)return [];
  const head=lines.slice(0,5).join('\n');const d=[';','\t',','].sort((a,b)=>head.split(b).length-head.split(a).length)[0];
  const rows=lines.map(l=>splitCSV(l,d));
  // acha a linha de cabeçalho (alguns bancos põem linhas de título antes)
  let hi=rows.findIndex(r=>r.some(c=>/^(data|date)/i.test(norm(c)))&&r.some(c=>/valor|amount|quantia|value|credito|debito|entrada|saida/i.test(norm(c))));
  let ci={};
  if(hi>=0){const h=rows[hi].map(norm);const find=re=>h.findIndex(x=>re.test(x));
    ci={date:find(/^(data|date)/),amount:find(/^(valor|amount|quantia|value)/),desc:find(/descri|title|titulo|historico|lancamento|estabelecimento|memo|detalhe|nome/),cred:find(/credito|entrada/),deb:find(/debito|saida/),id:find(/identificador|^id$|documento/)};
    if(ci.desc<0)ci.desc=h.findIndex((x,i)=>i!==ci.date&&i!==ci.amount&&i!==ci.cred&&i!==ci.deb);
  }else{ // sem cabeçalho: adivinha pelas colunas
    const r=rows[0];ci={date:r.findIndex(c=>parseDate(c)),amount:r.findIndex(c=>/^-?\s*(R\$)?\s*-?[\d.]+,\d{2}$|^-?\d+\.\d{2}$/.test(c.trim())),desc:-1,cred:-1,deb:-1,id:-1};
    ci.desc=r.reduce((best,c,i)=>i!==ci.date&&i!==ci.amount&&c.length>(r[best]?.length||0)?i:best,-1);hi=-1;
  }
  if(ci.date<0||(ci.amount<0&&ci.cred<0&&ci.deb<0))return [];
  const out=[];for(const r of rows.slice(hi+1)){const date=parseDate(r[ci.date]);if(!date)continue;
    let amt=ci.amount>=0?parseBR(r[ci.amount]):(parseBR(r[ci.cred])||0)-Math.abs(parseBR(r[ci.deb])||0);if(!isFinite(amt)||!amt)continue;
    out.push({date,amount:amt,desc:(r[ci.desc]||'Sem descrição').replace(/\s+/g,' '),fitid:ci.id>=0?r[ci.id]:''})}
  return out;
}
let IMP=null; // estado da importação em andamento
function importSheet(){
  const def=V.acct||S.accounts[0]?.id;
  sheet(`<h2>Importar extrato ou fatura</h2><form id="impf">
  <p class="small muted" style="margin-top:0">No app ou site do banco, exporte o extrato da conta ou a fatura do cartão em <b>OFX</b> ou <b>CSV</b> (às vezes aparece como “Money”, “Excel” ou “planilha”). Você revisa tudo antes de entrar.</p>
  <label class="field"><span>De qual conta ou cartão é o arquivo?</span><select name="acct" required>${opts(S.accounts,def)}</select></label>
  <label class="field"><span>Arquivo</span><input type="file" name="file" accept=".ofx,.qfx,.csv,.txt,text/csv,application/x-ofx"></label>
  <details class="small"><summary class="muted" style="cursor:pointer">Ou cole o conteúdo</summary><textarea name="paste" placeholder="Cole aqui as linhas do extrato" style="margin-top:8px"></textarea></details>
  <div class="acts"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Continuar</button></div></div></form>`);
}
async function readImport(f){
  const fd=new FormData(f);const a=acct(fd.get('acct'));const file=fd.get('file');let txt=String(fd.get('paste')||'');
  if(file&&file.size){const buf=await file.arrayBuffer();txt=new TextDecoder('utf-8').decode(buf);if(txt.includes('\ufffd'))txt=new TextDecoder('windows-1252').decode(buf)}
  if(!txt.trim())return toast('Escolha um arquivo ou cole o extrato');
  const isOfx=/<OFX>|<STMTTRN>/i.test(txt);let rows=isOfx?parseOFX(txt):parseCSV(txt);
  if(!rows.length)return toast('Não reconheci as linhas desse arquivo. Tente o formato OFX.');
  // fatura de cartão em CSV costuma trazer as compras positivas: inverte para gastos serem negativos
  const flip=!isOfx&&a.type==='cartao'&&rows.filter(r=>r.amount>0).length>rows.length/2;
  IMP={acct:a.id,flip,rows:rows.map((r,i)=>({...r,i}))};prepImport();showImport();
}
function prepImport(){
  const a=acct(IMP.acct);
  const used=new Set();
  for(const r of IMP.rows){
    const amt=IMP.flip?-r.amount:r.amount;r.type=amt<0?'despesa':'receita';r.value=Math.round(Math.abs(amt)*100)/100;
    r.dup=S.tx.some(t=>(r.fitid&&t.imp===r.fitid)||(t.date===r.date&&Math.abs(t.amount-r.value)<0.005&&(t.from===a.id||t.to===a.id)));
    // no cartão, créditos costumam ser o pagamento da fatura (já lançado como transferência) ou estornos
    r.payment=a.type==='cartao'&&r.type==='receita'&&/pagamento|pgto|payment/i.test(norm(r.desc));
    r.on=!r.dup&&!r.payment;if(r.cat===undefined)r.cat=guessCat(r.desc,r.type);
    r.rec=r.type==='despesa'?S.recurring.find(x=>x.active&&x.type==='despesa'&&Math.abs(x.amount-r.value)<0.005&&!used.has(x.id+ym(r.date))&&!S.tx.some(t=>t.rec===x.id&&ym(t.date)===ym(r.date)))?.id||'':'';
    if(r.rec&&r.on)used.add(r.rec+ym(r.date));
  }
}
function showImport(){
  const a=acct(IMP.acct);const on=IMP.rows.filter(r=>r.on);
  const catsFor=t=>S.categories.filter(c=>c.kind===(t==='receita'?'receita':'despesa'));
  sheet(`<h2>Conferir importação</h2><form id="impok">
  <p class="small muted" style="margin-top:0">${IMP.rows.length} linhas em <b>${esc(a.name)}</b>. Desmarque o que não quer trazer e ajuste as categorias. ${IMP.rows.some(r=>r.dup)?'Itens que parecem já lançados vêm desmarcados.':''}</p>
  <div class="acts" style="justify-content:flex-start;margin:0 0 8px"><button type="button" class="btn sm ghost" data-imp="all">Marcar todos</button><button type="button" class="btn sm ghost" data-imp="none">Desmarcar todos</button><button type="button" class="btn sm ghost" data-imp="flip">Inverter entradas e saídas</button></div>
  <div class="implist">${IMP.rows.map(r=>`<div class="irow ${r.on?'':'off'}"><input type="checkbox" data-impon="${r.i}" ${r.on?'checked':''} aria-label="Importar ${esc(r.desc)}">
  <div><div class="ttl">${esc(r.desc)}</div><div class="route">${esc(brDate(r.date))}${r.dup?' · <b>parece já lançado</b>':''}${r.payment?' · pagamento da fatura':''}${r.rec?' · fixo: '+esc(S.recurring.find(x=>x.id===r.rec)?.desc):''}</div>
  <select data-impcat="${r.i}" aria-label="Categoria">${opts(catsFor(r.type),r.cat)}</select></div>
  <span class="num amt ${r.type==='receita'?'in':'out'}">${r.type==='receita'?'+':'−'} ${fmt(r.value)}</span></div>`).join('')}</div>
  <div class="acts" style="position:sticky;bottom:calc(-20px - env(safe-area-inset-bottom,0px));background:var(--panel);padding:10px 0"><span class="small muted" id="impsum">${impSum()}</span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn" id="impbtn" ${on.length?'':'disabled'}>Importar ${on.length}</button></div></div></form>`);
}
function impSum(){const on=IMP.rows.filter(r=>r.on);let tin=0,tout=0;on.forEach(r=>r.type==='despesa'?tout+=r.value:tin+=r.value);return `${on.length} selecionados · <span class="in num">+ ${fmt(tin)}</span> · <span class="out num">− ${fmt(tout)}</span>`}
function updImp(){const s=$('#impsum');if(s)s.innerHTML=impSum();const b=$('#impbtn');if(b){const n=IMP.rows.filter(r=>r.on).length;b.textContent='Importar '+n;b.disabled=!n}}
function doImport(){
  const a=acct(IMP.acct);const ms=new Set();let n=0;
  for(const r of IMP.rows){if(!r.on)continue;const t={id:uid(),date:r.date,paid:true,type:r.type,amount:r.value,desc:r.desc.slice(0,80),cat:r.cat,from:r.type==='despesa'?a.id:'',to:r.type==='receita'?a.id:'',payee:'',imp:r.fitid||undefined};if(r.rec)t.rec=r.rec;S.tx.push(t);ms.add(ym(r.date));n++}
  touch([...ms]);IMP=null;closeSheet();
  const last=[...ms].sort().pop();if(last){V.month=last;V.tab='lanc'}render();toast(`${n} lançamentos importados`);
}

/* ---------- lançar rápido: escolher como ---------- */
function quickSheet(){
  const ai=aiReady();
  sheet(`<h2>Lançar</h2><div class="qgrid">
  <button class="qbtn" data-act="q-type">${ic.pen}<b>Digitar</b><span>valor, conta e categoria</span></button>
  <button class="qbtn" data-act="q-voice" ${voiceOk()?'':'disabled'}>${ic.mic}<b>Falar</b><span>${voiceOk()?'“gastei 50 no mercado no débito”':'indisponível neste navegador'}</span></button>
  <button class="qbtn" data-act="q-photo" ${ai?'':'disabled'}>${ic.cam}<b>Foto do comprovante</b><span>${ai?'nota, recibo ou Pix: a IA lê':'precisa do assistente ligado'}</span></button>
  <button class="qbtn" data-act="q-paste" ${ai?'':'disabled'}>${ic.clip}<b>Colar aviso do banco</b><span>${ai?'notificação ou comprovante do Pix':'precisa do assistente ligado'}</span></button>
  </div><p class="small muted" style="margin:12px 0 0">Tudo vira um rascunho para você conferir antes de salvar.</p>
  <input type="file" id="photoin" accept="image/*" hidden>`);
}
/* ---------- voz ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const voiceOk=()=>store.kind==='claude'?!!store.dict:!!SR;
let VOICE=null;
function voiceSheet(){
  sheet(`<h2>Fale o lançamento</h2><p class="muted small" style="margin-top:0">Ex.: “paguei 120 de luz no pix”, “almoço 38 reais no cartão”, “recebi 500 de freela”.</p>
  <div class="vbox"><span class="vdot"></span><p id="vtext" class="vtext">Ouvindo…</p></div>
  <div class="acts"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="v-cancel">Cancelar</button><button type="button" class="btn" data-act="v-done">Pronto</button></div></div>`);
  VOICE={text:'',partial:''};
  const show=()=>{const el=$('#vtext');if(el)el.textContent=(VOICE.text+' '+VOICE.partial).trim()||'Ouvindo…'};
  if(store.kind==='claude'){
    const d=store.dict;VOICE.off=[d.onPartial(({text})=>{VOICE.partial=text;show()}),d.onFinal(({text})=>{VOICE.text+=text;VOICE.partial='';show()})];
    d.start({language:'pt-BR'}).catch(e=>{if(e?.code!=='stopped'){closeVoice();toast(e?.code==='not_granted'?'Microfone não liberado':'Não deu para ouvir agora')}});
  }else{
    const r=new SR();r.lang='pt-BR';r.interimResults=true;r.continuous=false;VOICE.r=r;
    r.onresult=e=>{let fin='',part='';for(const x of e.results)(x.isFinal?(fin+=x[0].transcript):(part+=x[0].transcript));VOICE.text=fin;VOICE.partial=part;show()};
    r.onerror=e=>{if(e.error!=='aborted'){closeVoice();toast(e.error==='not-allowed'?'Microfone não liberado':'Não entendi, tente de novo')}};
    r.onend=()=>{if(VOICE&&!VOICE.cancel)voiceDone()};
    try{r.start()}catch(e){toast('Não deu para ouvir agora')}
  }
}
function closeVoice(){if(!VOICE)return;VOICE.cancel=true;try{VOICE.r?.abort()}catch(e){}(VOICE.off||[]).forEach(f=>{try{f()}catch(e){}});if(store.kind==='claude')store.dict?.stop().catch(()=>{});VOICE=null;closeSheet()}
async function voiceDone(){
  if(!VOICE)return;const v=VOICE;v.cancel=true;
  if(store.kind==='claude'){try{await store.dict.stop()}catch(e){}}else{try{v.r.stop()}catch(e){}}
  (v.off||[]).forEach(f=>{try{f()}catch(e){}});
  const text=(v.text+' '+v.partial).trim();VOICE=null;closeSheet();
  if(!text)return toast('Não ouvi nada');
  assess(text);
}
/* ---------- foto / aviso colado: a IA lê e monta o rascunho ---------- */
function shrinkImage(file){return new Promise((res,rej)=>{const img=new Image();const url=URL.createObjectURL(file);img.onload=()=>{const k=Math.min(1,1400/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);c.toBlob(b=>b?res(b):rej(new Error('img')),'image/jpeg',.8)};img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('img'))};img.src=url})}
const blobToB64=b=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(',')[1]);fr.readAsDataURL(b)});
const READ_HINT='Este conteúdo é um comprovante, nota fiscal, recibo, comprovante de Pix ou aviso/notificação de banco. Identifique UM lançamento: valor total pago ou recebido, data, estabelecimento ou pessoa. Pix enviado ou compra = despesa; Pix ou transferência recebida = receita; entre duas contas da lista = transferencia. Se citar "crédito"/"cartão" use a conta do tipo cartao; se citar o banco, use a conta com esse nome.';
async function aiRead(text,image){
  closeSheet();
  if(!aiReady())return toast('O assistente não está ligado aqui');
  toast(image?'Lendo o comprovante…':'Lendo o aviso…');
  try{
    let d;
    if(store.kind==='site'){
      const drafts=[];const content=[];
      if(image)content.push({type:'image',source:{type:'base64',media_type:'image/jpeg',data:await blobToB64(image)}});
      content.push({type:'text',text:`${READ_HINT} Use a ferramenta propor_lancamento, sem perguntas.${text?'\n\nTexto:\n'+text:''}`});
      await siteLoop([{role:'user',content}],drafts);d=drafts[0];
    }else{
      const sample=await getSample();if(!sample)throw new Error('no');
      const r=await sample.json(`Você converte um comprovante em um lançamento financeiro. ${ctx()}\n${READ_HINT}\nResponda só com JSON: {"type":"despesa"|"receita"|"transferencia","amount":número,"desc":"descrição curta","cat":"id da categoria ou vazio","from":"id da conta de onde sai ou vazio","to":"id da conta onde entra ou vazio","payee":"estabelecimento ou pessoa","date":"AAAA-MM-DD"}.${text?'\nTexto:\n'+text:'\nA imagem está anexada.'}`,{modelTier:'default',...(image?{images:[image]}:{})});
      d=sanitizeDraft(r);
    }
    if(!d||!d.amount)throw new Error('vazio');
    V.tab='ia';V.chat.push({role:'user',content:image?'📷 Foto do comprovante':'Aviso do banco: '+String(text).slice(0,90)});say('Li assim. Confere e confirma:',[d]);render();
  }catch(e){if(e?.code==='upgrade')return;txForm({desc:text?text.slice(0,60):''});toast(e?.code==='not_granted'?'Permissão da IA negada':'Não consegui ler. Complete o lançamento.')}
}
function pasteSheet(prefill){
  sheet(`<h2>Colar aviso do banco</h2><form id="pastef"><p class="small muted" style="margin-top:0">Copie a notificação do banco ou o texto do comprovante do Pix e cole aqui.${store.kind==='site'?' No Android, também dá para compartilhar o aviso ou o print direto para o app.':''}</p>
  <textarea name="t" required placeholder="Ex.: Pix enviado: R$ 85,00 para Maria Silva em 30/11 às 14:02">${esc(prefill||'')}</textarea>
  <div class="acts"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Ler e preparar</button></div></div></form>`);
}
// Conteúdo compartilhado com o app pelo celular (Android: Compartilhar > Finanças)
async function handleShare(){
  if(!/[?&]share=1/.test(location.search))return;
  history.replaceState(null,'',location.pathname);
  try{const c=await caches.open('gf-share');const t=await c.match('/share/text');const i=await c.match('/share/image');const text=t?await t.text():'';const img=i?await i.blob():null;await c.delete('/share/text');await c.delete('/share/image');
    if(!S)return;if(img)aiRead(text,await shrinkImage(img).catch(()=>img));else if(text)pasteSheet(text)}catch(e){}
}

/* ---------- conferir saldo com o banco ---------- */
function checkSheet(a){
  const card=a.type==='cartao';const b=balance(a.id);const cur=card?Math.max(0,-b):b;
  sheet(`<h2>Conferir ${esc(a.name)}</h2><form id="checkf" data-acct="${esc(a.id)}">
  <p class="small muted" style="margin-top:0">${card?'Abra o app do banco e veja quanto está a fatura atual (o que você deve hoje).':'Abra o app do banco e veja o saldo de agora.'} No Gestor está <b class="num">${fmt(cur)}</b>.</p>
  <label class="field"><span>${card?'Fatura no banco':'Saldo no banco'}</span><input type="text" inputmode="decimal" name="v" class="bigamt num" placeholder="0,00" required></label>
  <div id="checkdiff" class="small"></div>
  <div class="acts"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Conferir</button></div></div></form>`);
}
function doCheck(f){
  const a=acct(f.dataset.acct);const v=parseBR(new FormData(f).get('v'));if(!isFinite(v))return toast('Informe o valor');
  const card=a.type==='cartao';const real=card?-Math.abs(v):v;const diff=Math.round((real-balance(a.id))*100)/100;
  if(Math.abs(diff)<0.01){a.checked=TODAY;touch([],true);closeSheet();render();return toast('Tudo certo: bate com o banco')}
  const box=$('#checkdiff');const more=diff>0;
  box.innerHTML=`<div class="diffbox"><b>Diferença de <span class="num">${fmt(Math.abs(diff))}</span></b><p>${card?(more?'A fatura no banco está menor':'A fatura no banco está maior'):(more?'No banco tem mais do que aqui':'No banco tem menos do que aqui')}. Pode ser algo que não foi lançado. Veja os últimos lançamentos desta conta ou ajuste de uma vez.</p>
  <div class="acts" style="justify-content:flex-start"><button type="button" class="btn sm ghost" data-act="check-see" data-id="${esc(a.id)}">Ver lançamentos</button><button type="button" class="btn sm ghost" data-act="check-missing" data-id="${esc(a.id)}" data-diff="${diff}">Lançar o que faltou</button><button type="button" class="btn sm" data-act="check-adjust" data-id="${esc(a.id)}" data-diff="${diff}">Ajustar saldo</button></div></div>`;
}
function adjustBalance(id,diff){
  const a=acct(id);diff=Number(diff);
  S.tx.push({id:uid(),date:TODAY,paid:true,type:diff>0?'receita':'despesa',amount:Math.abs(diff),desc:'Ajuste de saldo',cat:'',from:diff<0?id:'',to:diff>0?id:'',payee:'Conferência com o banco',adj:true});
  a.checked=TODAY;touch([CUR],true);closeSheet();render();toast('Saldo ajustado. Fica registrado em Lançamentos.');
}

/* ---------- resumo da semana ---------- */
function weekStats(){
  const d7=addDays(TODAY,-6),d14=addDays(TODAY,-13);let w=0,pw=0;const byCat={};
  for(const t of S.tx){if(t.type!=='despesa'||t.adj||t.date>TODAY)continue;if(t.date>=d7){w+=t.amount;const n=cat(t.cat)?.name||'Outros';byCat[n]=(byCat[n]||0)+t.amount}else if(t.date>=d14)pw+=t.amount}
  const top=Object.entries(byCat).sort((a,b)=>b[1]-a[1]).slice(0,3);
  const s=summary(CUR);let pin=0,pout=0;
  for(const r of S.recurring){if(!r.active)continue;const st=recStatus(r,CUR);if(!st||st.st==='pago')continue;if(r.type==='receita')pin+=r.amount;if(r.type==='despesa')pout+=r.amount}
  const goalsMonth=(S.goals||[]).reduce((x,g)=>x+(goalInfo(g).per||0),0);
  const goalsDone=S.tx.filter(t=>t.goal&&ym(t.date)===CUR).reduce((x,t)=>x+t.amount,0);
  const free=s.inc+pin-s.exp-pout-Math.max(0,goalsMonth-goalsDone);const daysLeft=dim(CUR)-Number(TODAY.slice(8))+1;
  return{w,pw,top,free,daysLeft,perDay:free/daysLeft,goalsMonth};
}
function weeklyCard(){
  const k=weekStats();const ws=S.settings?.weekly;const fresh=ws&&daysTo(ws.date)>-7;
  const ch=k.pw?Math.round((k.w-k.pw)/k.pw*100):null;
  return `<div class="card weekly"><header><h2>Sua semana</h2>${aiReady()?`<button class="lnk" data-act="weekly-ai">${fresh?'Atualizar resumo':'Resumo da IA'}</button>`:''}</header>
  <div class="wk"><div><span class="muted small">Gastou em 7 dias</span><b class="num">${fmt(k.w)}</b>${ch!==null?`<span class="small ${ch>0?'out':'in'}">${ch>0?'+':''}${ch}% que na semana anterior</span>`:''}</div>
  <div><span class="muted small">Ainda pode gastar até o fim do mês</span><b class="num ${k.free<0?'out':''}">${fmt(k.free)}</b><span class="small muted">${k.free>0?`cerca de ${fmt(k.perDay)} por dia`:'o mês já está no vermelho'}</span></div></div>
  ${k.top.length?`<p class="small muted" style="margin:10px 0 0">Mais gastos: ${k.top.map(([n,v])=>`${esc(n)} <span class="num">${fmt(v)}</span>`).join(' · ')}</p>`:''}
  ${fresh?`<div class="aiw">${mdLite(ws.text)}<p class="small muted" style="margin:6px 0 0">Resumo de ${esc(brDate(ws.date))}</p></div>`:''}
  <p class="small muted" style="margin:8px 0 0">Conta o que entrou e saiu, os fixos que faltam${k.goalsMonth?' e o que guardar para as metas':''}.</p></div>`;
}
async function weeklyAI(auto){
  if(!aiReady()||store.weeklyBusy)return;store.weeklyBusy=true;if(!auto)toast('Preparando o resumo…');
  const k=weekStats();const data={hoje:TODAY,semana:{gastou:+k.w.toFixed(2),semana_anterior:+k.pw.toFixed(2),maiores:k.top},mes:monthReport(CUR),pode_gastar_ate_fim_do_mes:+k.free.toFixed(2),por_dia:+k.perDay.toFixed(2),dias_restantes:k.daysLeft,vencimentos:alerts().map(x=>({nome:x.name,vence:x.due,valor:x.amount})),metas:aiTools([])[5].execute()};
  const prompt=`Escreva o resumo semanal das finanças do usuário, em português do Brasil, em no máximo 4 linhas curtas com marcadores: onde mais gastou na semana, comparação com a semana anterior, quanto ainda pode gastar até o fim do mês (por dia) e um conselho prático. Use só estes dados, valores em R$:\n${JSON.stringify(data)}`;
  try{
    let text='';
    if(store.kind==='site'){text=await siteLoop([{role:'user',content:prompt+'\nNão use ferramentas.'}],[])}
    else{const s=await getSample();if(!s)throw 0;text=(await s(prompt,{modelTier:'quick',cache:false})).text}
    if(text){S.settings=S.settings||{};S.settings.weekly={date:TODAY,text:text.trim()};touch([],true);render()}
  }catch(e){if(!auto)toast('Não consegui gerar o resumo agora')}
  store.weeklyBusy=false;
}
function maybeWeekly(){ // no site, gera sozinho uma vez por semana ao abrir
  if(store.kind!=='site'||!S||!aiReady()||!isPremium())return;const ws=S.settings?.weekly;if(ws&&daysTo(ws.date)>-7)return;weeklyAI(true);
}

/* ---------- começo guiado ---------- */
const BANKS=['Nubank','Itaú','Bradesco','Banco do Brasil','Caixa','Santander','Inter','C6 Bank','PicPay','Mercado Pago','BTG','Sicredi'];
const FIXOS=[['Salário','receita','Salário',5],['Aluguel','despesa','Moradia',5],['Condomínio','despesa','Moradia',10],['Luz','despesa','Contas da casa',15],['Água','despesa','Contas da casa',15],['Internet','despesa','Contas da casa',10],['Celular','despesa','Contas da casa',10],['Plano de saúde','despesa','Saúde',10],['Academia','despesa','Saúde',5],['Streaming','despesa','Assinaturas',15],['Escola ou faculdade','despesa','Educação',10],['Financiamento','despesa','Moradia',10]];
let W=null;
function startWizard(){W={step:1,accts:{},cards:{},fixos:{},cash:true};render()}
function wizardView(){
  const st=W.step;const dots=[1,2,3].map(i=>`<i class="${i<=st?'on':''}"></i>`).join('');
  let body='';
  if(st===1)body=`<h1>Onde está seu dinheiro?</h1><p class="muted">Toque nos bancos em que você tem conta e coloque o saldo de hoje. Dá para mudar tudo depois.</p>
    <div class="chips">${BANKS.map(b=>`<button type="button" class="chip" data-wz="acct" data-name="${esc(b)}" aria-pressed="${!!W.accts[b]}">${esc(b)}</button>`).join('')}<button type="button" class="chip" data-wz="cash" aria-pressed="${W.cash}">Dinheiro na carteira</button></div>
    <div class="wzlist">${Object.keys(W.accts).map(b=>`<label class="wzrow"><span>${esc(b)}</span><input type="text" inputmode="decimal" class="num" data-wzv="accts|${esc(b)}|v" value="${esc(W.accts[b].v||'')}" placeholder="Saldo de hoje"><select data-wzv="accts|${esc(b)}|t"><option value="corrente" ${W.accts[b].t!=='poupanca'?'selected':''}>Conta corrente</option><option value="poupanca" ${W.accts[b].t==='poupanca'?'selected':''}>Poupança</option></select></label>`).join('')}
    ${W.cash?`<label class="wzrow"><span>Carteira</span><input type="text" inputmode="decimal" class="num" data-wzv="cashv" value="${esc(W.cashv||'')}" placeholder="Quanto tem"><span></span></label>`:''}</div>
    <div class="small muted" style="margin-top:8px">Outro banco? <input type="text" id="wzother" placeholder="Nome" style="width:auto;display:inline-block;padding:6px 10px"> <button type="button" class="btn sm ghost" data-wz="other">Adicionar</button></div>`;
  if(st===2)body=`<h1>Cartões de crédito</h1><p class="muted">Quais cartões você usa? Com o dia de vencimento, o app avisa antes da fatura vencer.</p>
    <div class="chips">${BANKS.map(b=>`<button type="button" class="chip" data-wz="card" data-name="${esc(b)}" aria-pressed="${!!W.cards[b]}">${esc(b)}</button>`).join('')}</div>
    <div class="wzlist">${Object.keys(W.cards).map(b=>`<div class="wzrow c3"><span>${esc(b)}</span><input type="text" inputmode="decimal" class="num" data-wzv="cards|${esc(b)}|f" value="${esc(W.cards[b].f||'')}" placeholder="Fatura atual"><input type="text" inputmode="decimal" class="num" data-wzv="cards|${esc(b)}|l" value="${esc(W.cards[b].l||'')}" placeholder="Limite"><input type="number" min="1" max="31" data-wzv="cards|${esc(b)}|d" value="${esc(W.cards[b].d||'')}" placeholder="Vence dia"></div>`).join('')||'<p class="small muted">Não usa cartão? É só seguir.</p>'}</div>`;
  if(st===3){const srcs=wzSources();body=`<h1>O que se repete todo mês</h1><p class="muted">Marque seus gastos e receitas fixos. O app avisa quando vencerem e calcula como o mês vai fechar.</p>
    <div class="chips">${FIXOS.map(([n])=>`<button type="button" class="chip" data-wz="fixo" data-name="${esc(n)}" aria-pressed="${!!W.fixos[n]}">${esc(n)}</button>`).join('')}</div>
    <div class="wzlist">${Object.keys(W.fixos).map(n=>{const f=W.fixos[n],rec=FIXOS.find(x=>x[0]===n)[1]==='receita';return `<div class="wzrow c3"><span>${esc(n)}</span><input type="text" inputmode="decimal" class="num" data-wzv="fixos|${esc(n)}|v" value="${esc(f.v||'')}" placeholder="Valor"><input type="number" min="1" max="31" data-wzv="fixos|${esc(n)}|d" value="${esc(f.d||'')}" placeholder="Dia"><select data-wzv="fixos|${esc(n)}|s" aria-label="${rec?'Entra em':'Sai de'}">${srcs.filter(x=>!rec||!x.card).map(x=>`<option value="${esc(x.key)}" ${f.s===x.key?'selected':''}>${rec?'entra em ':'sai de '}${esc(x.name)}</option>`).join('')}</select></div>`}).join('')}</div>`}
  return `<div class="welcome wizard"><div class="wzdots">${dots}<span class="small muted">Passo ${st} de 3</span></div>${body}
  <div class="acts" style="margin-top:22px"><button type="button" class="btn ghost" data-wz="${st===1?'cancel':'back'}">${st===1?'Voltar':'Anterior'}</button><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-wz="skip">${st===3?'Pular':'Pular etapa'}</button><button type="button" class="btn" data-wz="next">${st===3?'Concluir':'Continuar'}</button></div></div></div>`;
}
function wzSources(){const out=Object.keys(W.accts).map(b=>({key:'a|'+b,name:b,card:false}));if(W.cash)out.push({key:'cash',name:'Carteira',card:false});Object.keys(W.cards).forEach(b=>out.push({key:'c|'+b,name:'Cartão '+b,card:true}));if(!out.length)out.push({key:'a|Conta corrente',name:'Conta corrente',card:false});return out}
function wzFinish(){
  const A=[];const map={};let i=0;const col=()=>PALETTE[(i++)%PALETTE.length];
  const accts=Object.keys(W.accts).length?W.accts:{'Conta corrente':{}};
  for(const b in accts){const a={id:uid(),name:b+(accts[b].t==='poupanca'?' Poupança':''),type:accts[b].t==='poupanca'?'poupanca':'corrente',initial:parseBR(accts[b].v||0)||0,color:col()};A.push(a);map['a|'+b]=a.id}
  if(W.cash){const a={id:uid(),name:'Carteira',type:'carteira',initial:parseBR(W.cashv||0)||0,color:'#b45309'};A.push(a);map.cash=a.id}
  for(const b in W.cards){const c=W.cards[b];const a={id:uid(),name:'Cartão '+b,type:'cartao',initial:-Math.abs(parseBR(c.f||0)||0),limit:parseBR(c.l||0)||0,dueDay:Number(c.d)||undefined,color:col()};A.push(a);map['c|'+b]=a.id}
  const C=mkCats();const R=[];
  for(const n in W.fixos){const f=W.fixos[n];const [,type,catn,day]=FIXOS.find(x=>x[0]===n);const v=parseBR(f.v||0);if(!(v>0))continue;const src=map[f.s]||A.find(a=>a.type!=='cartao')?.id;
    R.push({id:uid(),desc:n,type,amount:v,cat:C.find(c=>c.name===catn)?.id||'',from:type==='despesa'?src:'',to:type==='receita'?src:'',payee:'',day:Math.max(1,Math.min(31,Number(f.d)||day)),active:true,start:(Number(f.d)||day)<Number(TODAY.slice(8))?addM(CUR,1):CUR})} // o que já venceu neste mês provavelmente já foi pago
  W=null;setAll({accounts:A,categories:C,recurring:R,goals:[],settings:{},tx:[]});V.tab='inicio';render();toast('Pronto! Agora é só lançar.');
}
function wzClick(d,btn){
  const st=W.step;
  if(d.wz==='acct'){W.accts[d.name]?delete W.accts[d.name]:W.accts[d.name]={t:'corrente'}}
  else if(d.wz==='cash')W.cash=!W.cash;
  else if(d.wz==='card'){W.cards[d.name]?delete W.cards[d.name]:W.cards[d.name]={}}
  else if(d.wz==='fixo'){if(W.fixos[d.name])delete W.fixos[d.name];else{const src=wzSources();const rec=FIXOS.find(x=>x[0]===d.name)[1]==='receita';W.fixos[d.name]={d:FIXOS.find(x=>x[0]===d.name)[3],s:(rec?src.find(x=>!x.card):src.find(x=>x.card&&/streaming|academia/i.test(d.name))||src[0])?.key}}}
  else if(d.wz==='other'){const n=$('#wzother')?.value.trim();if(n)W.accts[n]={t:'corrente'}}
  else if(d.wz==='cancel'){W=null}
  else if(d.wz==='back')W.step=st-1;
  else if(d.wz==='next'||d.wz==='skip'){if(d.wz==='skip'){if(st===1){W.accts={}}if(st===2)W.cards={};if(st===3)W.fixos={}}if(st===3)return wzFinish();W.step=st+1}
  render();if(d.wz==='next'||d.wz==='back'||d.wz==='skip')scrollTo(0,0);
}

/* ---------- privacidade: esconder valores e bloqueio por digital/rosto ---------- */
const LKEY='gf-lock';
let HIDE=false;try{HIDE=localStorage.getItem('gf-hide')==='1'}catch(e){}
function applyHide(){document.documentElement.classList.toggle('hidev',HIDE)}
function toggleHide(){HIDE=!HIDE;try{localStorage.setItem('gf-hide',HIDE?'1':'0')}catch(e){}applyHide();render()}
const lockId=()=>{try{return localStorage.getItem(LKEY)}catch(e){return null}};
const b64u=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64u=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function bioAvailable(){try{return store.kind!=='claude'&&!!window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()}catch(e){return false}}
async function enableLock(){
  try{const cred=await navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rp:{name:BRAND,id:location.hostname},user:{id:crypto.getRandomValues(new Uint8Array(16)),name:store.email||'gestor',displayName:'Gestor Financeiro'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'preferred'},timeout:60000}});
    localStorage.setItem(LKEY,b64u(cred.rawId));toast('Pronto: o app vai pedir sua digital ou rosto ao abrir');render()}
  catch(e){toast('Não foi ativado')}
}
function disableLock(){try{localStorage.removeItem(LKEY)}catch(e){}toast('Desbloqueio desligado');render()}
async function unlock(){
  try{await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),allowCredentials:[{type:'public-key',id:unb64u(lockId())}],userVerification:'required',timeout:60000,rpId:location.hostname}});store.locked=false;render();setTimeout(handleShare,50)}
  catch(e){toast('Não reconheceu. Tente de novo.')}
}
function lockView(){return `<div class="welcome lock"><div class="lockic">${ic.lock}</div><h1>${BRAND}</h1><p class="muted">Use sua digital ou rosto para abrir.</p><button class="btn" data-act="unlock">Desbloquear</button>
  <p class="small muted" style="margin-top:28px">Não funcionou? <button class="lnk" data-act="lock-reset">Entrar de novo pelo e-mail</button></p></div>`}
let hiddenAt=0;
document.addEventListener('visibilitychange',()=>{if(document.hidden)hiddenAt=Date.now();else if(lockId()&&store.kind!=='claude'&&hiddenAt&&Date.now()-hiddenAt>120000){store.locked=true;closeSheet();render()}});
async function securityCard(){
  const el=$('#seccard');if(!el)return;const bio=await bioAvailable();
  el.innerHTML=`<h2>Privacidade e segurança</h2>
  <div class="secrow"><div><b>Esconder valores</b><div class="small muted">Embaça saldos e valores na tela, para abrir o app em público. Também no olho ao lado do mês.</div></div><button class="btn sm ${HIDE?'':'ghost'}" data-act="hide">${HIDE?'Mostrar':'Esconder'}</button></div>
  <div class="secrow"><div><b>Digital ou rosto ao abrir</b><div class="small muted">${store.kind==='claude'?'Disponível no site instalado no celular.':bio?'Pede a biometria do celular ao abrir o app e depois de 2 minutos fora dele.':'Este aparelho ou navegador não oferece biometria para sites.'}</div></div>${bio?(lockId()?'<button class="btn sm ghost" data-act="lock-off">Desligar</button>':'<button class="btn sm" data-act="lock-on">Ligar</button>'):''}</div>`;
}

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
    if(r.status===402){store.aiLeft=0;upgradeSheet('ia');const e=new Error('upgrade');e.code='upgrade';throw e}
    if(!r.ok){const e=new Error('http');e.code=r.status===429?'rate_limited':r.status===401||r.status===403?'not_granted':'error';throw e}
    const m=await r.json();if(m.ai_left!=null)store.aiLeft=m.ai_left;msgs.push({role:'assistant',content:m.content});
    const text=m.content.filter(b=>b.type==='text').map(b=>b.text).join('\n\n');if(text&&onText)onText(text);
    const uses=m.content.filter(b=>b.type==='tool_use');
    if(m.stop_reason!=='tool_use'||!uses.length)return text;
    const results=[];for(const u of uses){const t=tools.find(t=>t.name===u.name);let out,err=false;try{if(!t)throw new Error('ferramenta desconhecida');out=await t.execute(u.input||{})}catch(e){out='Erro: '+e.message;err=true}results.push({type:'tool_result',tool_use_id:u.id,content:typeof out==='string'?out:JSON.stringify(out).slice(0,30000),is_error:err})}
    msgs.push({role:'user',content:results});
  }
  return '';
}
function quickAdd(text){return assess(text)}
function sanitizeDraft(r){return C.sanitizeDraft(S,r,TODAY)}
function monthReport(m){return C.monthReport(S,m)}
function txBrief(t){return C.txBrief(S,t)}
function aiTools(drafts){return C.TOOL_DEFS.map(t=>({name:t.name,description:t.description,inputSchema:t.input_schema,execute:i=>C.runTool(S,TODAY,t.name,i,drafts)}))}
async function ask(q,pushed){
  q=q.trim();if(!q||V.busy)return;
  if(!pushed)V.chat.push({role:'user',content:q});V.busy=true;render();
  if(store.kind==='site'){
    const drafts=[];const msg={role:'assistant',content:'',drafts};V.api=V.api||[];V.api.push({role:'user',content:q});
    if(!aiReady()){msg.content='O assistente ainda não está configurado neste site.';V.chat.push(msg);V.busy=false;return render()}
    V.chat.push(msg);render();
    try{const text=await siteLoop(V.api,drafts,t=>{msg.content=t});msg.content=text||(drafts.length?'Preparei o rascunho abaixo. Ainda não gravei: confere e confirma.':'Pronto.')}
    catch(e){V.api.pop();msg.content=e.code==='upgrade'?'Suas perguntas grátis deste mês acabaram. Com o Premium o assistente não tem limite.':e.code==='rate_limited'?'Muitas perguntas seguidas. Tente de novo em instantes.':e.code==='not_granted'?'Sua sessão expirou. Entre de novo.':'Não consegui responder agora. Tente de novo.'}
    if(V.api.length>40)V.api=V.api.slice(-30).filter((m,i,a)=>!(i===0&&m.role!=='user'));
    V.busy=false;return render();
  }
  const sample=await getSample();
  if(!sample){V.chat.push({role:'assistant',content:'O assistente só funciona com o app aberto dentro do Claude por enquanto.'});V.busy=false;return render()}
  const lim=await (sample.limits?sample.limits().catch(()=>({})):{});
  const drafts=[];const msg={role:'assistant',content:'',drafts};
  const sys=`${C.SYSTEM}\n${ctx()} Mês aberto na tela: ${V.month}.`;
  const hist=V.chat.slice(0,-1).slice(-8).map(c=>({role:c.role,content:c.content||'(rascunho)'}));
  const useTools=!!lim.tools;
  const extra=useTools?'':`\nDados: ${JSON.stringify({mes:monthReport(V.month),anterior:monthReport(addM(V.month,-1)),saldos:C.runTool(S,TODAY,'saldos',{})})}`;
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

/* ---------- assessor: conversa que não erra ----------
   1) A frase vira rascunho aqui mesmo (sem IA, sem custo); a IA só entra quando precisa.
   2) Nada grava sem o toque em Confirmar.
   3) Depois de gravar, o app relê os dados salvos e só então mostra "Gravado e conferido",
      com o saldo ou a fatura como ficaram, e o botão Desfazer. */
const STRONG=/\b(gastei|paguei|comprei|recebi|ganhei|transferi|guardei|saquei|apliquei)\b/;
function pendingDraft(){for(let i=V.chat.length-1;i>=0;i--){const c=V.chat[i];if(c.role!=='assistant')continue;const j=(c.drafts||[]).findIndex(d=>!d.saved&&!d.dropped&&!d.moved);return j>=0?{i,j,d:c.drafts[j]}:null}return null}
function say(content,drafts){const m={role:'assistant',content,drafts:drafts||[]};V.chat.push(m);return m}
function assess(text,{go}={}){
  text=String(text||'').trim();if(!text||V.busy)return;
  if(go!==false&&V.tab!=='ia'){V.tab='ia';scrollTo(0,0)}
  V.chat.push({role:'user',content:text});
  const p=pendingDraft();const n=C.norm(text);
  // corrigir o rascunho que está esperando ("foi 52", "no inter", "ontem", "em 3x")
  if(p&&!STRONG.test(n)){const f=C.applyFix(S,p.d,text,TODAY);if(f){const nd={...p.d,...f.d};p.d.moved=true;say(`Corrigi: ${f.changes.join(', ')}. Confere?`,[nd]);return render()}
    if(/^(nao|cancela|cancelar|esquece|descarta|apaga)\b/.test(n)){p.d.dropped=true;say('Descartei o rascunho. Nada foi gravado.');return render()}
    if(/^(sim|ok|confirma|confirmar|isso|pode|pode gravar|certo|beleza|blz|s)\b/.test(n)&&n.split(' ').length<=3){render();return commitDraft(p.i,p.j)}}
  const drafts=C.parseText(S,text,TODAY);
  if(drafts.length){say(drafts.length>1?`Entendi ${drafts.length} lançamentos. Confira e confirme cada um:`:drafts[0].missing.length?`Quase lá: ${drafts[0].missing[0]}?`:'Entendi assim. Confere e confirma:',drafts);return render()}
  const a=C.answer(S,text,TODAY);
  if(a){say(a);return render()}
  if(aiReady())return ask(text,true);
  say('Não entendi como lançamento. Tente assim: “gastei 45 no mercado no Nubank”, “recebi 2.500 de salário” ou “paguei a fatura do cartão”. Também respondo “qual a fatura?”, “o que vence?” e “quanto gastei com mercado?”.');render();
}
function draftCard(d,i,j){
  const id=`${i}:${j}`;
  if(d.moved)return `<div class="draft small muted">Corrigido logo abaixo.</div>`;
  if(d.undone)return `<div class="draft small muted"><b>Desfeito.</b> ${esc(d.desc)} · ${fmt(d.amount)} não está mais nos seus lançamentos.</div>`;
  if(d.dropped)return `<div class="draft small muted">Rascunho descartado: ${esc(d.desc)} · ${fmt(d.amount)}</div>`;
  if(d.saved)return `<div class="draft ok"><div class="okh">${ic.check}<b>${d.verified?'Gravado e conferido':'Gravado'}</b><span class="sync ${d.sync==='cloud'?'on':''}">${d.sync==='cloud'?'na nuvem':d.sync==='err'?'só neste aparelho, tentando enviar':d.sync==='local'?'neste aparelho':'enviando…'}</span></div>
    ${(d.receipt||[]).map((l,k)=>`<div class="${k?'route':'ttl'}">${esc(l)}</div>`).join('')}
    <div class="acts" style="justify-content:flex-start"><button class="btn sm ghost" data-dundo="${id}">Desfazer</button>${d.ids?.[0]?`<button class="btn sm ghost" data-edit="${esc(d.ids[0])}">Editar</button>`:''}</div></div>`;
  const a=d.type!=='receita'?C.acct(S,d.from):C.acct(S,d.to);const card=d.type==='despesa'&&a?.type==='cartao';
  let inv='';if(card){const k=C.invoiceKey(a,d.date);const dt=C.invoiceDates(a,k);inv=`<div class="route">Fatura de ${C.mesNome(k)} (fecha ${C.brDate(dt.close)}, vence ${C.brDate(dt.due)})${C.cardDays(a).estimated?' · fechamento estimado':''}</div>`}
  const miss=d.missing&&d.missing.length;const need=d.type!=='receita'&&!d.from?'from':d.type!=='despesa'&&!d.to?'to':'';
  const pick=need?S.accounts.filter(x=>need==='to'||d.type!=='transferencia'||x.id!==d.to).filter(x=>need==='from'||x.type!=='cartao'||d.type==='transferencia'):[];
  const f=(k,v,warn)=>`<div class="kv"><span>${k}</span><b class="${warn?'warn':''}">${v}</b></div>`;
  return `<div class="draft"><div class="ttl">${esc(TYPES[d.type])}: ${esc(d.desc||'')} <span class="num">${fmt(d.amount)}</span>${d.parcelas>1?` <span class="tag pend">${d.parcelas}x de ${fmt(Math.floor(d.amount*100/d.parcelas)/100)}</span>`:''}</div>
  <div class="kvs">${f(d.type==='receita'?'Entra em':'Sai de',d.type==='receita'?(acct(d.to)?esc(acctName(d.to)):'?'):(acct(d.from)?esc(acctName(d.from)):'?'),!a||(d.guessed||[]).includes('conta'))}${d.type==='transferencia'?f('Vai para',acct(d.to)?esc(acctName(d.to)):'?',!d.to):''}${d.type!=='transferencia'?f('Categoria',esc(cat(d.cat)?.name||'—')):''}${f('Data',esc(brDate(d.date)))}</div>${inv}${d.rec&&S.recurring.find(r=>r.id===d.rec)?`<div class="route">Marca o fixo ${esc(S.recurring.find(r=>r.id===d.rec).desc)} de ${C.mesNome(d.date.slice(0,7))} como pago</div>`:''}
  ${(d.guessed||[]).includes('conta')&&!miss?`<div class="small muted">Usei sua conta principal. Se foi outra, escreva “no Inter”, “no cartão” ou “em dinheiro”.</div>`:''}
  ${need?`<div class="small" style="margin-top:6px"><b>${need==='from'?'De qual conta ou cartão saiu?':'Em qual conta entrou?'}</b></div><div class="chips" style="margin:6px 0 0">${pick.map(x=>`<button class="chip" data-dpick="${id}:${need}:${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>`:''}
  <div class="acts" style="justify-content:flex-start"><button class="btn sm" data-dok="${id}" ${miss?'disabled':''}>Confirmar</button><button class="btn sm ghost" data-draft="${id}">Corrigir</button><button class="btn sm ghost" data-ddrop="${id}">Descartar</button></div></div>`;
}
// Relê do armazenamento do aparelho para provar que gravou (e não só que "deveria" ter gravado).
function storedIds(){try{const d=JSON.parse(localStorage.getItem(LS)||'null');return new Set((d?.tx||[]).map(t=>t.id))}catch(e){return null}}
async function commitDraft(i,j,fromForm){
  const d=V.chat[i]?.drafts?.[j];if(!d||d.saved)return;
  let txs;
  if(fromForm)txs=fromForm;
  else{const err=C.checkDraft(S,d);if(err){toast(err);return}
    txs=C.draftToTx(S,{...d,via:'assessor'},uid);S.tx.push(...txs);touch([...new Set(txs.map(t=>ym(t.date)))])}
  const ok=txs.every(t=>S.tx.some(x=>x.id===t.id));const ls=storedIds();
  Object.assign(d,{saved:true,ids:txs.map(t=>t.id),verified:ok&&(!ls||txs.every(t=>ls.has(t.id))),receipt:C.receipt(S,txs,TODAY),sync:store.backend?'pending':'local'});
  if(!d.verified){d.saved=false;say('Algo deu errado e o lançamento não ficou gravado. Toque em Confirmar de novo.');return render()}
  render();
  if(store.backend){clearTimeout(store.timer);await flush();d.sync=store.dirty.size||store.cfgDirty?'err':'cloud';render()}
}
function undoDraft(i,j){
  const d=V.chat[i]?.drafts?.[j];if(!d||!d.saved)return;
  const ids=new Set(d.ids||[]);const months=S.tx.filter(t=>ids.has(t.id)).map(t=>ym(t.date));
  S.tx=S.tx.filter(t=>!ids.has(t.id));touch(months);
  const gone=!S.tx.some(t=>ids.has(t.id));d.undone=gone;if(!gone)toast('Não consegui desfazer');render();
}
/* ---------- faturas do cartão ---------- */
const INV_TAG={aberta:'<span class="tag pend">aberta</span>',fechada:'<span class="tag pend">fechada</span>',atrasada:'<span class="tag late">atrasada</span>',paga:'<span class="tag ok">paga</span>',futura:'<span class="tag">próxima</span>'};
function invoicesSheet(a,openKey){
  const c=C.cardState(S,a.id,TODAY);const L=c.list.filter(v=>v.key>=addM(CUR,-3)).slice(0,10);
  sheet(`<h2>Faturas do ${esc(a.name)}</h2>
  <p class="small muted" style="margin-top:0">Fecha dia ${c.days.close}, vence dia ${c.days.due}${c.days.estimated?' (fechamento estimado: <button class="lnk" data-editacct="'+esc(a.id)+'">informar o dia certo</button>)':''}. Compras a partir do dia ${c.days.close} vão para a fatura seguinte.${a.limit?` Limite livre: <b class="num">${fmt(c.free)}</b> de ${fmt(a.limit)}.`:''}</p>
  ${L.map(v=>`<details class="inv" ${v.key===(openKey||(c.toPay[0]||c.open)?.key)?'open':''}><summary><div><b>${esc(v.name)}</b> ${INV_TAG[v.status]||''}<div class="route">fecha ${C.brDate(v.close)} · vence ${C.brDate(v.due)}${v.paid?` · pago ${fmt(v.paid)}`:''}</div></div><b class="num">${fmt(v.status==='paga'?v.total:v.left||v.total)}</b></summary>
  ${v.items.length?v.items.slice().sort((x,y)=>x.date<y.date?-1:1).map(t=>`<div class="row click" data-edit="${esc(t.id)}"><div class="small muted num">${C.brDate(t.date)}</div><div class="ttl">${esc(t.desc||cat(t.cat)?.name||'')}</div><div class="num ${t.from===a.id?'out':'in'}">${t.from===a.id?'':'− '}${fmt(t.amount)}</div></div>`).join(''):'<div class="empty">Nenhuma compra nesta fatura.</div>'}
  ${(v.status==='fechada'||v.status==='atrasada'||(v.status==='aberta'&&v.left>0))?`<div class="acts"><span class="small muted">${v.status==='aberta'?'Ainda aberta: pode pagar antes de fechar.':''}</span><button class="btn sm" data-payinv="${esc(a.id)}" data-inv="${v.key}">Pagar ${fmt(v.left)}</button></div>`:''}</details>`).join('')}
  <div class="acts"><span></span><button type="button" class="btn ghost" data-act="close">Fechar</button></div>`);
}
function payInvoice(id,key){
  const a=acct(id);const v=key?C.invoices(S,id,TODAY).find(x=>x.key===key):C.invoiceToPay(S,id,TODAY);
  txForm({type:'transferencia',amount:v?v.left:Math.max(0,-balance(id)),desc:v?`Pagamento da ${v.name.toLowerCase()} do ${a.name}`:'Pagamento da fatura',to:id,from:(S.settings?.defaultAccount&&acct(S.settings.defaultAccount)?S.settings.defaultAccount:S.accounts.find(x=>x.type==='corrente')?.id),inv:v?.key});
}
/* ---------- WhatsApp: conectar o número ---------- */
async function waCard(){
  const el=$('#wacard');if(!el)return;
  if(store.kind!=='site'||!store.uid||!store.wa){el.remove();return}
  let st=null;try{const r=await fetch('/api/wa-link',{headers:await authHeader()});if(r.ok)st=await r.json()}catch(e){}
  el.innerHTML=`<h2>Assessor no WhatsApp</h2>${st?.phone?`<p class="small">Conectado ao número terminado em <b>${esc(String(st.phone).slice(-4))}</b>. Mande “gastei 45 no mercado” para o Rumo no WhatsApp: ele mostra o rascunho, você confirma e recebe o comprovante com o saldo.</p>
  <label class="field" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="waremind" ${S.settings?.waRemind!==false?'checked':''}> <span>Lembretes no WhatsApp (contas que vencem, fatura que fecha)</span></label>
  <div class="acts" style="justify-content:flex-start"><a class="btn sm ghost" href="${esc(st.link||'#')}" target="_blank" rel="noopener">Abrir conversa</a><button class="btn sm danger" data-act="wa-off">Desconectar</button></div>`
  :`<p class="small muted">Anote gastos e pergunte sobre suas contas pelo WhatsApp, com a mesma conferência do app: nada entra sem você confirmar.</p><div class="acts" style="justify-content:flex-start"><button class="btn sm" data-act="wa-on">Conectar WhatsApp</button></div>`}`;
}
async function waConnect(){
  try{const r=await fetch('/api/wa-link',{method:'POST',headers:await authHeader()});const j=await r.json();if(!r.ok)throw 0;
    sheet(`<h2>Conectar WhatsApp</h2><p>Envie esta mensagem para o número do ${BRAND} no WhatsApp, do celular que você vai usar:</p><div class="code">Conectar ${esc(j.code)}</div><p class="small muted">O código vale por 15 minutos. Se o WhatsApp abrir com a mensagem pronta, é só enviar.</p><div class="acts"><button type="button" class="btn ghost" data-act="close">Fechar</button><a class="btn" href="${esc(j.link)}" target="_blank" rel="noopener">Abrir o WhatsApp</a></div>`);
  }catch(e){toast('Não consegui gerar o código agora')}
}
async function waOff(){try{await fetch('/api/wa-link',{method:'DELETE',headers:await authHeader()});toast('WhatsApp desconectado')}catch(e){}render()}
/* Lançamentos feitos pelo WhatsApp chegam numa "caixa de entrada" e entram aqui sem apagar nada do que está no aparelho. */
async function pullInbox(){
  if(store.kind!=='site'||!store.sb||!store.uid||!S)return;
  try{
    const {data,error}=await store.sb.from('user_data').select('value,updated_at').eq('user_id',store.uid).eq('key','inbox').maybeSingle();
    if(error||!data)return;const v=data.value||{};const have=new Set(S.tx.map(t=>t.id));const months=new Set();let n=0;
    for(const t of v.items||[])if(!have.has(t.id)){S.tx.push(t);months.add(ym(t.date));n++}
    const del=new Set(v.del||[]);if(del.size){for(const t of S.tx)if(del.has(t.id))months.add(ym(t.date));S.tx=S.tx.filter(t=>!del.has(t.id))}
    if(months.size){touch([...months]);await flush()}
    if(store.dirty.size)return; // só limpa a caixa depois de salvar nos meses
    await store.sb.from('user_data').delete().eq('user_id',store.uid).eq('key','inbox').eq('updated_at',data.updated_at);
    if(n){toast(n>1?`${n} lançamentos chegaram pelo WhatsApp`:'1 lançamento chegou pelo WhatsApp');render()}
  }catch(e){}
}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const b=e.target.closest('button,[data-edit],[data-editrec],[data-editacct],[data-editcat]');if(!b)return;const d=b.dataset;
  if(d.wz&&W)return wzClick(d,b);
  if(d.check){const a=acct(d.check);if(a)checkSheet(a);return}
  if(d.editgoal){const g=goal(d.editgoal);if(g)goalForm(g);return}
  if(d.savegoal){const g=goal(d.savegoal);if(g)saveGoalSheet(g);return}
  if(d.imp&&IMP){if(d.imp==='flip'){IMP.flip=!IMP.flip;IMP.rows.forEach(r=>r.cat=undefined);prepImport()}else IMP.rows.forEach(r=>r.on=d.imp==='all');return showImport()}
  if(d.tab){V.tab=d.tab;render();scrollTo(0,0);return}
  if(d.pay){e.stopPropagation();const r=S.recurring.find(x=>x.id===d.pay);const s=recStatus(r,d.m);return txForm({type:r.type,amount:r.amount,desc:r.desc,cat:r.cat,from:r.from,to:r.to,payee:r.payee,date:s.due>TODAY?TODAY:s.due,rec:r.id,paid:true})}
  if(d.payinv){e.stopPropagation();return payInvoice(d.payinv,d.inv)}
  if(d.invs){const a=acct(d.invs);if(a)invoicesSheet(a);return}
  if(d.dok){const [i,j]=d.dok.split(':').map(Number);return commitDraft(i,j)}
  if(d.ddrop){const [i,j]=d.ddrop.split(':').map(Number);const dr=V.chat[i]?.drafts?.[j];if(dr){dr.dropped=true;render()}return}
  if(d.dundo){const [i,j]=d.dundo.split(':').map(Number);return undoDraft(i,j)}
  if(d.dpick){const [i,j,k,id]=d.dpick.split(':');const dr=V.chat[+i]?.drafts?.[+j];if(dr&&acct(id)){dr[k]=id;dr.guessed=[];dr.missing=dr.missing.filter(x=>!(k==='from'?/saiu/:/entrou/).test(x));if(k==='from'&&acct(id).type==='cartao'&&dr.type==='despesa'){}if(dr.type==='transferencia'&&dr.to&&/fatura/i.test(dr.desc)){const v=C.invoiceToPay(S,dr.to,TODAY);if(v)dr.inv=v.key}render()}return}
  if(d.ttype){const f=$('#txf');const {o,g}=readTx(f);const base={...o,amount:o.amount||'',type:d.ttype,date:g('date')||TODAY,paid:!!g('paid')||!f.querySelector('[name=paid]'),rec:g('rec'),parcelas:g('parcelas'),day:g('day'),start:g('start'),active:!!g('active')||!f.dataset.rec};if(o.type!==d.ttype){base.cat='';if(d.ttype==='receita'&&!base.to)base.to=o.from}const draft=f.dataset.draft;txForm(base,!!f.dataset.rec);if(draft)$('#txf').dataset.draft=draft;return}
  if(d.filter){V.filter=d.filter;return render()}
  if(d.ask){return assess(d.ask,{go:false})}
  if(d.draft){const [i,j]=d.draft.split(':').map(Number);const dr=V.chat[i]?.drafts?.[j];if(dr){txForm(dr);$('#txf').dataset.draft=d.draft}return}
  if(d.del){const id=d.id;const tt=d.del==='tx'&&S.tx.find(x=>x.id===id);const what={tx:tt?.inst?`a compra inteira (as ${tt.inst.of} parcelas)`:'este lançamento',goal:'esta meta (o dinheiro e as transferências continuam nas contas)',rec:'este gasto fixo (os lançamentos já pagos continuam)',acct:'esta conta e todos os lançamentos dela',cat:'esta categoria'}[d.del];
    return confirmSheet('Excluir?',`Tem certeza que quer excluir ${what}?`,'Excluir',()=>{
      if(d.del==='tx'){const t=S.tx.find(x=>x.id===id);const gone=S.tx.filter(x=>x.id===id||(t?.inst&&x.inst?.g===t.inst.g));S.tx=S.tx.filter(x=>!gone.includes(x));touch(gone.map(x=>ym(x.date)))}
      if(d.del==='goal'){S.goals=(S.goals||[]).filter(x=>x.id!==id);const ms=new Set();S.tx.forEach(t=>{if(t.goal===id){delete t.goal;ms.add(ym(t.date))}});touch([...ms],true)}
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
    case 'quick':return quickSheet();
    case 'q-type':return txForm({});
    case 'q-voice':closeSheet();return voiceSheet();
    case 'q-photo':{const inp=$('#photoin');if(inp){inp.value='';inp.click()}return}
    case 'q-paste':return pasteSheet();
    case 'v-cancel':return closeVoice();
    case 'v-done':return voiceDone();
    case 'check-see':V.acct=d.id;V.tab='lanc';closeSheet();render();return scrollTo(0,0);
    case 'check-missing':{const df=Number(d.diff);const a=acct(d.id);const card=a.type==='cartao';closeSheet();return txForm(df<0?{type:'despesa',amount:Math.abs(df),from:a.id}:card?{type:'transferencia',amount:df,to:a.id,from:S.accounts.find(x=>x.type==='corrente')?.id}:{type:'receita',amount:df,to:a.id})}
    case 'check-adjust':return adjustBalance(d.id,d.diff);
    case 'weekly-ai':return weeklyAI(false);
    case 'start-wizard':return startWizard();
    case 'hide':return toggleHide();
    case 'lock-on':return enableLock();
    case 'lock-off':return disableLock();
    case 'unlock':return unlock();
    case 'lock-reset':try{localStorage.removeItem(LKEY)}catch(e){}store.locked=false;S=null;try{localStorage.removeItem(LS)}catch(e){}store.sb?.auth.signOut();store.needLogin=!!store.sb;return render();
    case 'newgoal':if(needPremium('metas'))return;return goalForm({});
    case 'newgoal-emerg':if(needPremium('metas'))return;return goalForm({name:'Reserva de emergência',target:Math.round(avgMonthlyExp()*6/100)*100||'',deadline:addM(CUR,11)});
    case 'alertcfg':return alertCfgSheet();
    case 'ics':{const {n,text}=icsFile();if(!n)return toast('Cadastre gastos fixos ou o vencimento do cartão primeiro');saveFile('contas-a-pagar.ics',text,'text/calendar;charset=utf-8');return toast('Abra o arquivo baixado para adicionar à agenda')}
    case 'import':if(needPremium('importar'))return;return importSheet();
    case 'export':if(needPremium('relatorio'))return;return exportSheet();
    case 'upgrade':return upgradeSheet(null);
    case 'cancel-sub':return cancelSub();
    case 'checkout':return checkout(d.period);
    case 'close':return closeSheet();
    case 'wa-on':return waConnect();
    case 'wa-off':return confirmSheet('Desconectar o WhatsApp?','O assessor deixa de responder e de mandar lembretes nesse número. Seus lançamentos continuam aqui.','Desconectar',waOff);
    case 'clearchat':V.chat=[];V.api=[];return render();
    case 'logout':S=null;try{localStorage.removeItem(LS)}catch(e){}store.sb?.auth.signOut();return;
    case 'install':installEvt?.prompt();installEvt=null;return render();
    case 'backup':{const s=JSON.stringify(S);navigator.clipboard?.writeText(s).then(()=>toast('Backup copiado. Cole num lugar seguro.'),()=>sheet(`<h2>Backup</h2><p class="small muted">Copie o texto abaixo.</p><textarea readonly style="min-height:200px">${esc(s)}</textarea><div class="acts"><span></span><button class="btn" data-act="close">Fechar</button></div>`));return}
    case 'restore':return sheet(`<h2>Restaurar backup</h2><form id="restf"><textarea name="j" placeholder="Cole aqui o backup" style="min-height:200px" required></textarea><p class="small muted">Isso substitui todos os dados atuais.</p><div class="acts"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Restaurar</button></div></div></form>`);
    case 'reset':return confirmSheet('Zerar dados?','Apaga contas, lançamentos e fixos. Não dá para desfazer.','Zerar tudo',()=>{const ms=[...new Set(S.tx.map(t=>ym(t.date)))];S.tx=[];touch(ms);S=null;try{localStorage.removeItem(LS)}catch(e){}if(store.backend)store.backend.del('config').catch(()=>{});})
  }
});
document.addEventListener('submit',e=>{
  e.preventDefault();const f=e.target;const fid=f.getAttribute('id'); // f.id pode ser o campo name="id"
  if(fid==='txf')return saveTx(f);
  if(fid==='goalf')return saveGoalForm(f);
  if(fid==='pastef'){const t=String(new FormData(f).get('t')||'').trim();if(t)aiRead(t,null);return}
  if(fid==='checkf')return doCheck(f);
  if(fid==='savegf')return doSaveGoal(f);
  if(fid==='alertf'){S.settings=S.settings||{};S.settings.alertDays=Number(new FormData(f).get('days'));touch([],true);closeSheet();render();return toast('Avisos ajustados')}
  if(fid==='impf'){readImport(f).catch(()=>toast('Não consegui ler esse arquivo'));return}
  if(fid==='impok')return doImport();
  if(fid==='expf'){const p=new FormData(f).get('p');const kind=e.submitter?.value||'rel';doExport(p,kind);return}
  if(fid==='loginf'){const email=String(new FormData(f).get('email')||'').trim();const msg=$('#loginmsg');msg.textContent='Enviando…';store.sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+'/app'}}).then(({error})=>{msg.textContent=error?'Não deu certo: '+error.message:'Pronto. Abra o link que chegou no seu e-mail neste aparelho.'});return}
  if(fid==='quick'){const v=$('#quickin').value.trim();if(v)assess(v);else txForm({});return}
  if(fid==='chatf'){const v=$('#chatq').value;return assess(v,{go:false})}
  if(fid==='acctf'){const g=k=>new FormData(f).get(k)??'';const type=g('type');let ini=parseBR(g('initial')||0)||0;if(type==='cartao')ini=-Math.abs(ini);const a={id:g('id')||uid(),name:String(g('name')).trim()||'Conta',type,initial:ini,limit:type==='cartao'?parseBR(g('limit'))||0:undefined,dueDay:type==='cartao'?Number(g('dueDay'))||undefined:undefined,closeDay:type==='cartao'?Number(g('closeDay'))||undefined:undefined};const i=S.accounts.findIndex(x=>x.id===a.id);a.color=i>=0?S.accounts[i].color:PALETTE[S.accounts.length%PALETTE.length];a.since=i>=0?S.accounts[i].since:TODAY;if(i>=0&&S.accounts[i].checked)a.checked=S.accounts[i].checked;if(i>=0)S.accounts[i]=a;else S.accounts.push(a);touch([],true);closeSheet();render();return}
  if(fid==='catf'){const g=k=>new FormData(f).get(k)??'';const c={id:g('id')||uid(),name:String(g('name')).trim()||'Categoria',kind:g('kind'),budget:parseBR(g('budget'))||0};const i=S.categories.findIndex(x=>x.id===c.id);c.color=i>=0?S.categories[i].color:PALETTE[S.categories.length%PALETTE.length];if(i>=0)S.categories[i]=c;else S.categories.push(c);touch([],true);closeSheet();render();return}
  if(fid==='restf'){try{const d=JSON.parse(new FormData(f).get('j'));if(!Array.isArray(d.accounts)||!Array.isArray(d.tx))throw 0;const old=S?[...new Set(S.tx.map(t=>ym(t.date)))]:[];S={accounts:d.accounts,categories:d.categories||mkCats(),recurring:d.recurring||[],goals:d.goals||[],settings:d.settings||{},tx:d.tx};touch([...old,...S.tx.map(t=>ym(t.date))],true);closeSheet();render();toast('Backup restaurado')}catch(err){toast('Backup inválido')}}
});
document.addEventListener('change',e=>{const d=e.target.dataset;if(e.target.id==='waremind'){S.settings=S.settings||{};S.settings.waRemind=e.target.checked;touch([],true);toast(e.target.checked?'Lembretes ligados':'Lembretes desligados');return}if(e.target.id==='facct'){V.acct=e.target.value;render()}
  if(IMP&&d.impon!==undefined){const r=IMP.rows[Number(d.impon)];r.on=e.target.checked;e.target.closest('.irow').classList.toggle('off',!r.on);updImp()}
  if(IMP&&d.impcat!==undefined){IMP.rows[Number(d.impcat)].cat=e.target.value}
  if(e.target.id==='photoin'&&e.target.files?.[0]){const file=e.target.files[0];shrinkImage(file).then(b=>aiRead('',b)).catch(()=>toast('Não consegui abrir a foto'))}});
document.addEventListener('input',e=>{const k=e.target.dataset?.wzv;if(!k||!W)return;if(k==='cashv'){W.cashv=e.target.value;return}const [grp,name,fld]=k.split('|');if(W[grp]?.[name])W[grp][name][fld]=e.target.value});
document.addEventListener('input',e=>{if(e.target.id==='fq'){V.q=e.target.value;const pos=e.target.selectionStart;render();const n=$('#fq');n.focus();n.setSelectionRange(pos,pos)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});

/* ---------- boot ---------- */
let installEvt=null;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e});
S=lsGet();applyHide();if(lockId()&&!window.claude)store.locked=true;render();initCloud();
if(/[?&]acao=lancar/.test(location.search)){history.replaceState(null,'',location.pathname);if(S&&!store.locked)quickSheet()}
}
