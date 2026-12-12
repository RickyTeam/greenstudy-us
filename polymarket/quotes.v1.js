// Browser-only Polymarket reader. No credentials, wallet or trade endpoints.
export const SPORTS = { CS2: 100780, LoL: 65, '足球': 100350 };
export const NAMES = { binary: '同一合约双边', cover: '胜平负三项 YES', no_cover: '胜平负三项 NO' };
const LEAGUES = {epl:'英超',lal:'西甲',fl1:'法甲',sea:'意甲',bun:'德甲',ucl:'欧冠',uel:'欧联杯',por:'葡超',ere:'荷甲',
  sco:'苏超',aut:'奥甲',tur:'土超',elc:'英冠',bel1:'比甲',bl2:'德乙',es2:'西乙',fr2:'法乙',gre1:'希腊超',mls:'美职联',spl:'沙特联',egy1:'埃及超',mar1:'摩洛哥甲'};
const HOUR=3600000;
const sequence = a => Array.isArray(a) ? a : JSON.parse(a);
const stamp = value => {
  const s = String(value||'').replace(' ','T').replace(/([+-]\d\d)$/,'$1:00');
  return /(?:Z|[+-]\d\d:\d\d)$/.test(s) ? Date.parse(s) : NaN;
};
export function parse(ms,sport,now=Date.now()) {
  const result=[], groups=new Map(), soccer=sport==='足球';
  for (const m of ms) {
    const e=m.events?.[0], id=e?.slug||'', league=id.split('-')[0];
    if (m.sportsMarketType!=='moneyline'||m.events?.length!==1||!e||!(m.gameId||e.gameId)||
        !/^[a-z0-9-]+-\d{4}-\d\d-\d\d$/.test(id)||
        (league==='cs2'?'CS2':league==='lol'?'LoL':'足球')!==sport||
        e.live||e.ended||e.closed||m.closed||m.active!==true||!m.acceptingOrders||!m.enableOrderBook||m.tradingEligible===false)continue;
    if(!groups.has(id))groups.set(id,new Map());
    groups.get(id).set(String(m.id),m);
  }
  for (const [id,bundle] of groups) {
    if(bundle.size!==(soccer?3:1))continue;
    try {
      const market=[...bundle.values()], e=market[0].events[0], prefix=id.split('-')[0];
      const when=stamp(market[0].gameStartTime||e.startTime), scheduled=stamp(e.startTime);
      const original=stamp(e.eventMetadata?.originalStart);
      if(!when||!scheduled||!e.id||!e.title||when<=now||when-now>48*HOUR||Math.abs(when-scheduled)>60000)continue;
      if(market.some(m=>!m.id||m.events[0].id!==e.id||m.events[0].title!==e.title||
          String(m.gameId||m.events[0].gameId)!==String(market[0].gameId||e.gameId)||
          stamp(m.gameStartTime||m.events[0].startTime)!==when))continue;
      if(soccer&&(!e.negRisk||market.map(m=>String(m.groupItemThreshold)).sort().join()!=='0,1,2'))continue;
      const sides=[];
      for(const m of market){
        const names=sequence(m.outcomes), ids=sequence(m.version==='v2'?m.positionIds:m.clobTokenIds);
        if(names.length!==2||ids.length!==2||ids[0]===ids[1]||!ids.every(x=>typeof x==='string'&&/^\d{10,85}$/.test(x))||!m.conditionId)throw Error();
        const rate=m.feesEnabled===false?0:m.feesEnabled===true&&Number(m.feeSchedule?.exponent)===1&&m.feeSchedule?.rate!=null?Number(m.feeSchedule.rate):NaN;
        const side=(name,i)=>({name,token:ids[i],other:ids[1-i],condition:m.conditionId.toLowerCase(),market:String(m.id),index:i,rate});
        if(soccer){
          if(names.join()!=='Yes,No'||!m.negRisk||!m.groupItemTitle||!/90 minutes/i.test(m.description)||!/stoppage/i.test(m.description))throw Error();
          const draw=m.slug===id+'-draw'&&/^draw\s*\(/i.test(m.groupItemTitle);
          if(!m.slug.startsWith(id+'-')||draw!==(String(m.groupItemThreshold)==='1')||
             (!draw&&!e.title.toLowerCase().includes(m.groupItemTitle.trim().toLowerCase())))throw Error();
          sides.push(side(draw?'平局':m.groupItemTitle.trim(),0));
        }else{
          if(names.includes('Yes')||names.includes('No')||m.groupItemTitle&&!/^match winner$/i.test(m.groupItemTitle))throw Error();
          sides.push(side(names[0],0),side(names[1],1));
        }
      }
      if(soccer){
        if(sides.filter(s=>s.name==='平局').length!==1||new Set(sides.map(s=>s.condition)).size!==3||new Set(sides.flatMap(s=>[s.token,s.other])).size!==6)continue;
        const rank=s=>Number(market.find(m=>String(m.id)===s.market).groupItemThreshold);
        sides.sort((a,b)=>rank(a)-rank(b));
      }
      if(!sides.every(s=>typeof s.name==='string'&&s.name)||new Set(sides.map(s=>s.name)).size!==sides.length)continue;
      result.push({id,sport,when,stop:Math.min(when,original||when),changed:Math.abs(when-original)>1800000,
        title:soccer?e.title:sides.map(s=>s.name).join(' vs '),sides,
        league:LEAGUES[prefix]||e.eventMetadata?.league||prefix.toUpperCase()});
    } catch { /* Reject incomplete outcomes. */ }
  }
  return result.sort((a,b)=>a.when-b.when);
}
const ceil6 = x=>Math.ceil(x*1e6-1e-8)/1e6;
export function inspect(g,s,book,n,now) {
  const r={...s,n,ok:false,why:'无订单簿'};
  if(!book||!Array.isArray(book.asks)||!Array.isArray(book.bids))return r;
  const fail=why=>({...r,why});
  if(book.asset_id!==s.token||String(book.market).toLowerCase()!==s.condition)return fail('合约不符');
  const valid=x=>Number(x.price)>0&&Number(x.price)<1&&Number(x.size)>0&&Number.isFinite(Number(x.size));
  const asks=(book.asks||[]).filter(valid).sort((x,y)=>x.price-y.price);
  const bids=(book.bids||[]).filter(valid).sort((x,y)=>y.price-x.price);
  r.ask=Number(asks[0]?.price);r.bid=Number(bids[0]?.price);
  r.stamp=Number(book.timestamp);r.age=(now-r.stamp)/1000;
  if(!r.ask||!r.bid)return fail('盘口不完整');
  r.depth=Number(asks[0].size);
  if(!(s.rate>=0&&s.rate<=.2))return fail('费率不明');
  const debit=p=>ceil6(p*n)+ceil6(n*p*(1-p)*s.rate)+n*.005;
  r.fee=ceil6(n*r.ask*(1-r.ask)*s.rate)/n;
  r.cost=debit(r.ask)/n;
  r.stress=Math.max(debit(Math.min(1,r.ask+.005))/n,r.cost+.005);
  if(r.cost<1)r.ratio=1/r.cost-1;
  if(g.changed)return fail('赛程变动');
  if(g.stop-now<600000)return fail('临近开赛');
  if(!Number.isFinite(r.age)||r.age< -10||r.age>180)return fail('盘口过期');
  if(!(r.ask-r.bid>1e-9)||r.ask-r.bid>.03000001)return fail('价差异常');
  if(!(Number(book.min_order_size)>0&&n>=Number(book.min_order_size))||r.ask*n<1||r.cost>=1)return fail('金额不符');
  if(r.depth<n)return fail('深度不足');
  return {...r,ok:true,why:'盘口合格'};
}
export function price(g,books,now=Date.now()) {
  const read=(s,n=20)=>inspect(g,s,books.get(s.token),n,now);
  const quotes=g.sides.map(s=>read(s));
  const combos=[];
  function add(kind,legs,units=1){
    if(!legs.every(p=>p.ok)||new Set(legs.map(p=>p.token)).size!==legs.length)return;
    const cost=legs.reduce((a,q)=>a+q.cost,0),risk=legs.reduce((a,q)=>a+q.stress,0);
    const edge=units/cost-1, stress=units/risk-1;
    const depth=Math.min(...legs.map(p=>p.depth/p.n));
    const key=g.id+'/'+kind+'/'+legs.map(p=>p.token).join('-');
    combos.push({kind,key,legs,units,cost,edge,stress,depth,ready:edge>=.01&&stress>0&&depth>=1.25});
  }
  if(g.sport==='足球'){
    const opposite=(s,n)=>read({...s,token:s.other,index:1,name:'非「'+s.name+'」'},n);
    quotes.forEach((q,i)=>add('binary',[q,opposite(g.sides[i],20)]));
    add('cover',quotes);
    add('no_cover',g.sides.map(s=>opposite(s,10)),2);
  }else add('binary',quotes);
  combos.sort((a,b)=>Number(b.ready)-Number(a.ready)||b.edge-a.edge);
  const best=combos[0];
  const good=quotes.filter(q=>q.ok);
  const peak=good.length?Math.max(...good.map(q=>q.ratio)):-1;
  const expiry=Math.min(now+150000,...[...good,...combos.flatMap(c=>c.legs)].map(p=>p.stamp+180000));
  return {...g,quotes,good:good.length,peak,combos,best,at:now,expiry,confirmed:false};
}
const iso=n=>new Date(n).toISOString().replace(/\.\d+Z$/,'Z');
async function read(url,post=null,book=false){
  const init={credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(16000),cache:'no-store'};
  if(post)Object.assign(init,{method:'POST',body:JSON.stringify(post),headers:{'Content-Type':'application/json'}});
  const res=await fetch(url,init);
  if(!res.ok)throw Error('HTTP '+res.status);
  if(book&&res.headers.get('date')&&Math.abs(Date.parse(res.headers.get('date'))-Date.now())>35000)throw Error('行情过期');
  return res.json();
}
const cache=new Map();
export async function schedule(sport,time=Date.now()) {
  if(cache.has(sport)&&time>=cache.get(sport).at&&time-cache.get(sport).at<360000)return cache.get(sport).games.filter(g=>g.when>time);
  const q=new URLSearchParams({closed:'false',tag_id:SPORTS[sport],sports_market_types:'moneyline',limit:100,order:'endDate',ascending:'true',end_date_min:iso(time-HOUR),end_date_max:iso(time+60*HOUR)});
  const ms=[],seen=new Set();
  for(let i=0;i<45;i++){
    const data=await read('https://gamma-api.polymarket.com/markets/keyset?'+q);
    if(!Array.isArray(data.markets))throw Error('赛程格式异常');
    ms.push(...data.markets);
    if(!data.next_cursor){
      const games=parse(ms,sport,time);cache.set(sport,{games,at:time});return games;
    }
    if(seen.has(data.next_cursor))throw Error('分页异常');
    seen.add(data.next_cursor);q.set('after_cursor',data.next_cursor);
  }
  throw Error('赛程未完整加载');
}
export async function scan(games){
  const tokens=[...new Set(games.flatMap(g=>g.sides.flatMap(s=>[s.token,s.other])))];
  const books=new Map(), chunks=[];
  for(let i=0;i<tokens.length;i+=90)chunks.push(tokens.slice(i,i+90));
  let lost=0;
  const worker=async()=>{
    while(chunks.length){
      const chunk=chunks.shift(),before=Date.now();
      try{
        const data=await read('https://clob.polymarket.com/books',chunk.map(token_id=>({token_id})),true);
        if(!Array.isArray(data)||Date.now()-before>14000)throw Error();
        for(const item of data)if(chunk.includes(item.asset_id))books.set(item.asset_id,item);
      }catch{lost+=chunk.length}
    }
  };
  await Promise.all(Array.from({length:Math.min(4,chunks.length)},worker));
  if(tokens.length&&!books.size)throw Error('订单簿暂不可用');
  const now=Date.now();
  return {rows:games.map(g=>price(g,books,now)),missing:tokens.length-books.size,lost};
}
export async function verify(g){
  const e=await read('https://gamma-api.polymarket.com/events/slug/'+g.id);
  if(!e||e.closed||e.live||e.ended||e.slug!==g.id)return null;
  const {markets,...brief}=e;
  const gs=parse(markets.map(m=>({...m,events:[brief]})),g.sport);
  if(gs.length!==1||gs[0].when!==g.when||gs[0].changed||gs[0].sides.some((s,i)=>['name','token','other','condition','market','index','rate'].some(k=>s[k]!==g.sides[i][k])))return null;
  const {rows,missing}=await scan(gs);
  return missing?null:rows[0];
}
