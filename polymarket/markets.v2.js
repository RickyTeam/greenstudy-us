import {SPORTS,NAMES,scan,schedule,verify} from './quotes.v1.js';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const icon=n=>'<svg class="icon" aria-hidden="true"><use href="#i-'+n+'"/></svg>';
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const num=(x,k=2)=>Number.isFinite(x)?x.toFixed(k):'—', percent=(x,k=2)=>Number.isFinite(x)?(x>0?'+':'')+(x*100).toFixed(k)+'%':'—';
const cl=x=>x>0?'good':x<0?'bad':'muted';
const local=t=>new Date(t+28800000).toISOString();
const date=t=>local(t).slice(5,10).replace('-','/'),timer=t=>local(t).slice(11,16),second=t=>local(t).slice(11,19);
const label=s=>'<span class="type '+(s==='CS2'?'cs':s==='LoL'?'lol':'')+'">'+esc(s)+'</span>';
const key='greenstudy.matches.v1', per=8;
let saved={},page='market',sport='全部',pn=1,chosen='',side=0,updating=false,last=0,next=0;
let checks=new Map(),seen=new Set(),data=new Map(),issues=new Map(),active=[],announcements=[];
try{const j=JSON.parse(localStorage.getItem(key)||'{}');if(j&&typeof j==='object'&&!Array.isArray(j))saved=j}catch{}
for(const [id,v]of Object.entries(saved)){
  if(!/^[a-z0-9-]+-\d{4}-\d\d-\d\d$/.test(id)||!v?.start||v.start<Date.now()-24*3600000)delete saved[id];
}
const live=()=>Array.from(data.values()).flat().filter(g=>g.when>Date.now());
function expire(){
  let changed=false;
  const now=Date.now();
  for(const g of live()){
    if(g.stale)continue;
    if(now>=g.expiry||now<g.at-10000||((g.good||g.best)&&g.stop-now<600000)){
      g.stale=true;g.confirmed=false;changed=true;
    }
  }
  return changed||active.some(g=>g.when<=now);
}
function persistent(){
  try{localStorage.setItem(key,JSON.stringify(saved));return true}
  catch{toast('浏览器没有允许本地存储，关注只在这一页保留。');return false}
}
let toastTimer;
function toast(text,important=false){
  const node=$('#toast');node.textContent=text;node.hidden=false;clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>node.hidden=true,important?24000:4000);
}
function line(k,v,style=''){return '<div class="line-info"><span>'+k+'</span><b class="'+style+'">'+v+'</b></div>'}
function favorite(g){
  const is=!!saved[g.id];
  return '<button class="star '+(is?'on':'')+'" data-star="'+g.id+'" aria-label="'+(is?'取消关注':'加入关注')+' '+esc(g.title)+'" aria-pressed="'+is+'">'+icon('star')+'</button>'
}
function toggle(id){
  const g=live().find(x=>x.id===id);
  if(saved[id]){delete saved[id];checks.delete('limit/'+id);toast('已取消关注和关联的到价提醒')}
  else if(g){saved[id]={start:g.when,title:g.title};toast('已加入关注列表')}
  persistent();render();
}
function drawStats(games){
  const fresh=games.filter(g=>!g.stale&&Date.now()-g.at<150000);
  $('#games').textContent=games.length||(!updating&&data.size?'0':'—');
  $('#combinations').textContent=fresh.length?fresh.reduce((s,r)=>s+r.combos.length,0).toLocaleString('en-US'):'—';
  $('#pass').textContent=fresh.length?fresh.filter(r=>r.confirmed).length:'—';
  $('#count').textContent=Object.keys(saved).length;
  const flags=[...issues.values()];
  if(announcements.length)flags.push(...announcements.slice(-3));
  $('#warning').hidden=!flags.length;$('#warning').textContent=flags.join('　·　');
}
function highest(g){
  if(!g||g.stale||!(g.peak>0))return -1;
  return g.quotes.findIndex(q=>q.ok&&q.ratio===g.peak);
}
function initialSide(g){
  if(!g)return 0;
  if($('#sort').value==='ratio')return Math.max(0,highest(g));
  if(page==='follow'&&saved[g.id]?.target)return Math.max(0,g.quotes.findIndex(q=>q.token===saved[g.id].token));
  return 0;
}
function row(g){
  const b=g.best,st=g.stale,ratioMode=$('#sort').value==='ratio',bestSide=highest(g);
  const peak=bestSide>=0?g.quotes[bestSide]:null;
  const hint=st?'旧快照':g.stop-Date.now()<600000?'临近开赛':g.confirmed?'已复核':b?.ready?'待复核':b?.edge>=.01?'余量不足':b?'未达标':g.good?'无可比组合':'盘口未过筛';
  const rankText=ratioMode?(peak?num(peak.ratio)+'×':'—'):(st?'—':percent(b?.edge));
  const caption=ratioMode?(peak?peak.name:st?'旧快照':'暂无合格项'):hint;
  const rankStyle=ratioMode?'':cl(st?null:b?.edge);
  return '<div class="match row '+(chosen===g.id?'selected':'')+'" tabindex="0" data-id="'+g.id+'" aria-label="查看 '+esc(g.title)+'">'+favorite(g)+
   '<div class="at"><time>'+timer(g.when)+'</time><small>'+date(g.when)+'</small></div>'+
   '<div class="event"><strong title="'+esc(g.title)+'">'+esc(g.title)+'</strong><div class="league">'+label(g.sport)+'<span>'+esc(g.league)+'</span></div></div>'+
   '<div class="strip">'+g.quotes.map(q=>'<span class="'+(q.name==='平局'?'draw':'')+'" title="'+esc(q.name)+' · '+esc(q.why)+'">'+(st||q.why==='盘口过期'?'—':num(q.ask,3))+'</span>').join('')+'</div>'+
   '<div class="edge '+rankStyle+'">'+rankText+'<small style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block" title="'+esc(caption)+'">'+esc(caption)+'</small></div></div>';
}
function render(){
  expire();const games=live();
  drawStats(games);$('#board').hidden=page==='research';$('#research').hidden=page!=='research';
  for(const btn of $$('nav button')){btn.classList.toggle('current',btn.dataset.page===page);btn.setAttribute('aria-pressed',btn.dataset.page===page)}
  if(page==='research')return;
  const rows=games.filter(g=>page==='market'||saved[g.id]);
  for(const btn of $$('#sports button')){
    const s=btn.dataset.sport;
    btn.querySelector('b').textContent=rows.filter(g=>s==='全部'||s===g.sport).length;
    btn.classList.toggle('active',s===sport);btn.setAttribute('aria-pressed',s===sport);
  }
  const search=$('#query').value.trim().toLowerCase(),sort=$('#sort').value;
  $('.grid-head span:last-child').textContent=sort==='ratio'?'最高净盈亏比':'组合净收益率';
  active=rows.filter(g=>(sport==='全部'||sport===g.sport)&&
      (g.title+' '+g.league+' '+g.sport+' '+g.sides.map(s=>s.name).join(' ')).toLowerCase().includes(search)&&
      (sort!=='valid'||(!g.stale&&g.good))&&(sort!=='passed'||g.confirmed&&!g.stale));
  const rank=g=>g.stale?-1000:sort==='margin'?(g.best?.edge??-100):sort==='ratio'?g.peak:0;
  active.sort((a,b)=>rank(b)-rank(a)||a.when-b.when||a.id.localeCompare(b.id));
  const end=Math.max(1,Math.ceil(active.length/per));pn=Math.min(end,Math.max(1,pn));
  const subset=active.slice((pn-1)*per,pn*per);
  if(!subset.some(g=>g.id===chosen)){chosen=subset[0]?.id||'';side=initialSide(subset[0])}
  $('#rows').innerHTML=subset.map(row).join('');
  $('#empty').hidden=!!subset.length;$('#prev').disabled=pn<=1;$('#next').disabled=pn>=end;
  $('#index').textContent=pn+' / '+end;
  $('#range').textContent='共 '+active.length+' 场　·　每页 '+per+' 场';
  if(!subset.length){
    const noData=updating&&!games.length?'<span class="loader"></span>正在读取公开赛程与订单簿…':
      page==='follow'?'这里还没有符合条件的关注。点击比赛旁的星标即可加入。':
      sort==='passed'?'目前没有通过两轮复核的组合。':
      !games.length&&issues.size?'暂时无法读取公开行情。可以稍后重试，或先看<a href="#research">策略研究</a>。':'没有符合当前筛选条件的赛事。';
    $('#empty').innerHTML=noData;
    if(page==='follow'){
      const missing=Object.keys(saved).filter(id=>!games.some(g=>g.id===id));
      if(missing.length)$('#empty').innerHTML='<p>以下赛事已开赛或本轮未能读取</p>'+missing.map(id=>'<p>'+esc(saved[id].title)+'　<button data-star="'+id+'">取消关注</button></p>').join('');
    }
  }
  showDetails();
}
function showDetails(){
  const g=active.find(g=>g.id===chosen), el=$('#detail');
  if(!g){
    el.innerHTML='<div class="placeholder"><small>合约详情</small><h2>选择一场比赛</h2><p>查看报价、盈亏比、交易成本和不利变价测试。</p></div>';return
  }
  if(!g.quotes[side])side=0;
  const q=g.quotes[side], b=g.best, entry=saved[g.id], st=g.stale, watch=entry?.target;
  const explanation=b?(g.confirmed?'两轮核价及复核通过，实际成交仍需自行核实。':b.ready?'初筛符合，等待下一轮独立观察。':b.edge<.01?'费后估算未达到 1% 门槛。':b.stress<=0?'不利变价后没有正余量。':'首档深度余量不足。'):'没有同时符合盘口要求的组合。';
  let audit='';
  if(b&&!st){
    audit=line('正常回收 / 模拟成本',b.units+' / '+num(b.cost,5))+
      line('费后估算净收益率',percent(b.edge),cl(b.edge))+
      line('各项再涨 0.005 后',percent(b.stress),cl(b.stress))+
      '<details><summary>核对组合的 '+b.legs.length+' 项报价</summary><ul>'+b.legs.map(p=>'<li>'+esc(p.name)+'　'+num(p.ask,3)+' × '+p.n+' 份</li>').join('')+'</ul><p class="explain">每组合计回收 '+b.units+'，要求每一项按同一规则结算并足额成交。首档最小深度为模拟数量的 '+num(b.depth,1)+' 倍。</p></details>';
  }
  const state=watch?(entry.triggered?'已到价 · '+second(entry.triggered):'提醒上限 '+num(watch,4))+'　'+esc(entry.name):'';
  el.innerHTML='<div class="heading"><span>'+label(g.sport)+'　'+date(g.when)+' '+timer(g.when)+'</span>'+favorite(g)+'</div><h2>'+esc(g.title)+'</h2>'+
    '<p class="sub">'+esc(g.league)+'　·　'+(g.sport==='足球'?'常规时间，含补时':'整场胜负')+'</p>'+
    '<div class="picks">'+g.quotes.map((option,i)=>'<button data-side="'+i+'" title="'+esc(option.name)+'" class="pick '+(i===side?'selected':'')+'" aria-pressed="'+(i===side)+'"><span>'+esc(option.name)+'</span><b>'+(st||option.why==='盘口过期'?'—':num(option.ask,3))+'</b></button>').join('')+'</div>'+
    '<div class="spread"><strong>'+esc(q.name)+'</strong><span class="'+(st||!q.ok?'amber':'good')+'">'+(st?'行情已过期':esc(q.why))+'</span></div>'+
    (st||q.why==='盘口过期'?'<p class="explain">本轮未能确认行情，暂停显示价格和提醒。</p>':
    '<div class="numbers"><div><small>每份含费成本</small><b>'+num(q.cost,4)+'</b></div><div><small>净盈亏比</small><b>'+num(q.ratio,2)+(q.ratio?'×':'')+'</b></div></div>'+
    (q.ok?line('模拟保本胜率',num(q.cost*100,2)+'%'):'')+
    line('买一 / 卖一',num(q.bid,3)+' / '+num(q.ask,3))+line('卖一深度',num(q.depth,1)+' 份')+
    line('每份费用 / 预留滑点',num(q.fee,5)+' / 0.005')+
    '<p class="explain">单项按 20 份测算。命中时每份回收 1，落空时回收 0。保本胜率等于含费成本，实际胜率未知。</p>')+
    '<div class="audit"><div class="item-head"><h3>最佳组合</h3><span class="sub">'+(!st&&b?NAMES[b.kind]:'—')+'</span></div>'+audit+
    '<p class="explain">'+(st?'等待下次刷新。':explanation)+'</p></div>'+
    (state?'<div class="spread"><span class="good">'+state+'</span><button data-remove>取消提醒</button></div>':'')+
    '<div class="buttons"><button class="solid" data-alert '+(!Number.isFinite(q.cost)||q.why==='盘口过期'||st||g.stop-Date.now()<600000||g.changed?'disabled':'')+'>'+(watch?'编辑提醒':'到价提醒')+'</button>'+
    '<a href="https://polymarket.com/event/'+g.id+'" target="_blank" rel="noopener noreferrer">查看市场 '+icon('arrow')+'</a></div>'+
    '<p class="sub">采集于 '+second(g.at)+'　·　价格和深度可能变化</p>';
}
function navigate(){
  page=location.hash==='#follow'?'follow':location.hash==='#research'?'research':'market';
  sport='全部';pn=1;chosen='';$('#query').value='';$('#sort').value='time';render();
}
for(const el of $$('nav button'))el.onclick=()=>location.hash=el.dataset.page;
window.addEventListener('hashchange',navigate);
$('#sports').onclick=e=>{const target=e.target.closest('[data-sport]');if(target){sport=target.dataset.sport;pn=1;chosen='';render()}};
$('#query').oninput=$('#sort').onchange=()=>{pn=1;chosen='';render()};
$('#prev').onclick=()=>{pn--;render()};$('#next').onclick=()=>{pn++;render()};
$('#rows').onkeydown=e=>{if(e.target.matches('.row')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}};
let editing=null;
$('#board').addEventListener('click',e=>{
  const star=e.target.closest('[data-star]'),row=e.target.closest('[data-id]'),pick=e.target.closest('[data-side]');
  if(star){toggle(star.dataset.star);return}
  if(row){
    chosen=row.dataset.id;side=initialSide(active.find(g=>g.id===chosen));render();
    if(matchMedia('(max-width:945px)').matches)$('#detail').scrollIntoView({block:'start'});
    return;
  }
  if(pick){side=Number(pick.dataset.side);showDetails();return}
  if(e.target.closest('[data-remove]')&&saved[chosen]){
    const g=active.find(x=>x.id===chosen);
    saved[chosen]={title:g.title,start:g.when};checks.delete('limit/'+chosen);persistent();render();return;
  }
  if(!e.target.closest('[data-alert]'))return;
  const g=active.find(x=>x.id===chosen),q=g.quotes[side];
  editing={id:g.id,title:g.title,start:g.when,name:q.name,token:q.token,market:q.market};
  $('#alert-side').textContent=g.title+' · '+q.name+'　当前成本 '+num(q.cost,4);
  $('#threshold').value=num(saved[g.id]?.token===q.token?saved[g.id].target:Math.min(.9999,Math.max(.0001,q.cost-.01)),4);
  $('#alert-editor').showModal();
});
$('#cancel').onclick=()=>$('#alert-editor').close();
$('#save').onclick=()=>{
  const inp=$('#threshold');
  if(!editing||!inp.reportValidity())return;
  if(!live().some(g=>g.id===editing.id&&!g.stale&&g.when===editing.start&&g.stop-Date.now()>=600000&&Date.now()<g.expiry)){
    $('#alert-editor').close();toast('本场临近开赛或行情已过期，提醒未保存。');return
  }
  saved[editing.id]={...editing,target:inp.valueAsNumber};
  checks.delete('limit/'+editing.id);
  if(persistent())toast('已保存本场单项提醒，页面打开时生效。');
  $('#alert-editor').close();render();
};


async function doubleCheck(rows){
  const pending=new Map();let allowed=0;
  const ready=(k,t)=>{
    const age=t-(checks.get(k)||0);
    pending.set(k,age>=0&&age<20000?checks.get(k):t);
    return age>=20000&&age<=255000;
  };
  for(const g of rows){
    if(g.stale||Date.now()>=g.expiry||Date.now()-g.at>30000||g.stop-Date.now()<600000)continue;
    const note=saved[g.id], target=note?.target;
    const match=q=>q.ok&&q.name===note.name&&q.token===note.token&&q.market===note.market&&q.cost<=target;
    const costOk=target&&!note.triggered&&note.start===g.when&&g.quotes.some(match)&&ready('limit/'+g.id,g.at);
    const check=g.best?.ready&&ready(g.best.key,g.at);
    if((!costOk&&!check)||allowed++>=8)continue;
    try{
      const fresh=await verify(g);
      if(!fresh||document.hidden||!navigator.onLine||g.stale||Date.now()>=Math.min(g.expiry,fresh.expiry)||Date.now()-fresh.at>15000||fresh.stop-Date.now()<600000)continue;
      if(check&&fresh.best?.ready&&g.best.key===fresh.best.key&&fresh.best.legs.every((p,i)=>p.ask<=g.best.legs[i].ask+.0050001)){
        Object.assign(g,fresh,{confirmed:true});
        if(!seen.has(g.id)){seen.add(g.id);announcements.push(g.title+' 的组合已通过复核，请自行检查最新行情。')}
      }
      if(costOk&&note===saved[g.id]&&fresh.quotes.some(match)){
        note.triggered=Date.now();persistent();
        announcements.push(note.name+' 达到自定成本上限 '+num(target,4)+'。');checks.delete('limit/'+g.id);
      }
    }catch{ /* A failed independent check cannot confirm a signal. */ }
  }
  checks=pending;
  if(announcements.length&&navigator.onLine)toast(announcements.join('　'),true);
}
function status(){
  const text=$('#status'),alert=issues.size>0||last&&Date.now()-last>150000;
  text.classList.toggle('warn',!!alert);
  text.textContent=updating?'读取中':!last?'未连接':alert?'部分行情缺失':'已更新 '+second(last);
  $('#refresh').disabled=updating;$('#refresh').classList.toggle('spinning',updating);
  $('#subtitle').textContent=page==='research'?'历史模拟　·　公开数据　·　不代表未来收益':
    '未来 48 小时　·　北京时间　·　'+(updating?'核对盘口中':last?Math.max(0,Math.ceil((next-Date.now())/1000))+' 秒后更新':'未读取行情');
}
async function refresh(){
  if(updating)return;
  updating=true;announcements=[];issues.clear();status();
  let ok=0;
  try{
    await Promise.all(Object.keys(SPORTS).map(async s=>{
      try{
        const games=await schedule(s), {rows,missing}=await scan(games);
        data.set(s,rows);ok++;
        if(missing)issues.set(s,s+' 缺少 '+missing+' 个订单簿');
      }catch{
        issues.set(s,s+' 读取失败，等待重试');
        data.set(s,(data.get(s)||[]).map(x=>({...x,stale:true,confirmed:false})));
      }
      render();
    }));
    if(ok){
      await doubleCheck(live().filter(g=>!issues.has(g.sport)));
      last=Date.now();
    }else checks.clear();
  }finally{
    next=Date.now()+90000;updating=false;status();render();
  }
}
setInterval(()=>{
  if(document.hidden)return;
  const now=Date.now();
  if(!updating&&now>=next)refresh();
  if(expire())render();
  status();
},1000);
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden){expire();if(Date.now()>=next)refresh();render()}
});
window.addEventListener('offline',()=>{
  for(const g of live()){g.stale=true;g.confirmed=false}
  issues.set('network','网络已断开，暂停提醒');checks.clear();announcements=[];render();status();
});
window.addEventListener('online',refresh);
$('#refresh').onclick=refresh;
import {study} from './study.js';
function historical(){
  const benchmarks=study.baseline.map(x=>'<tr><td>'+x.label+'</td><td>'+x.n.toLocaleString('en-US')+'</td><td>'+num(x.hit*100,1)+'%</td><td><span class="result-bar"><i style="width:'+Math.min(100,Math.abs(x.cold)*500)+'%"></i></span><b class="'+cl(x.cold)+'">'+percent(x.cold)+'</b></td><td class="'+cl(x.favorite)+'">'+percent(x.favorite)+'</td></tr>').join('');
  $('#findings').innerHTML='<div class="heading"><span>历史对照　/　2026.09.13 — 12.11</span><span>90 个 UTC 日</span></div><h2>高盈亏比能带来更高收益吗？</h2>'+
    '<p>按赛前一小时的公开历史价格，每场等额模拟 1 单位。选最高净盈亏比的一方，样本平均回报为 <b class="bad">'+percent(study.baseline[0].cold)+'</b>。仅按价格排名没有显示稳定收益。</p>'+
    '<div class="research-table"><table><thead><tr><th>范围</th><th>有效场次</th><th>最高倍数命中率</th><th>选最高净盈亏比</th><th>选热门</th></tr></thead><tbody>'+benchmarks+'</tbody></table></div>'+
    '<p>足球样本只覆盖欧洲五大联赛。模拟买价在公开历史价格上加 0.01，另计费用及 0.005 滑点。实际深度、执行延迟、取消与改期可能改变结果。</p>'+
    '<h2>按公布时间逐场检验</h2><p>用此前已经结算的 '+study.form.initial.toLocaleString('en-US')+' 场比赛初始化队伍评分。最后 30 天有 '+study.form.n+' 场可评分，其中单用队伍评分达到模拟条件的 '+study.form.picks+' 笔，平均净回报为 <b class="bad">'+percent(study.form.roi)+'</b>。按比赛日重采样的 95% 区间为 '+percent(study.form.lo)+' 至 '+percent(study.form.hi)+'。评分模型只用于研究，不触发提醒。</p><h2>足球三项 NO 的历史报价</h2><p>在 326 场比赛的 6,350 个有效观察时点中，按 1 减去 YES 历史价格、另加 0.01 来近似 NO 买价。扣除费用和预留滑点后，仅用 Polymarket 的最高估算净收益率为 -2.18%，没有达到正收益的样本。历史价格无法还原当时的真实可成交深度。</p>';
}
historical();navigate();refresh();
