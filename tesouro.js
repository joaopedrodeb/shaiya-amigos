(() => {
  'use strict';
  const $=id=>document.getElementById(id),api=(window.SHAIYA_PORTAL_CONFIG?.apiUrl||'').replace(/\/+$/,''),fmt=new Intl.NumberFormat('pt-BR'),ns='http://www.w3.org/2000/svg';
  const names=['Aliança da Luz','União da Fúria'];
  const labels={porteiro:'Guardiões de portal',loja_npc:'Lojas NPC',compra_npc:'Compras de NPCs',mercenario:'Mercenários',encantamento:'Encantamento',link_lapis:'Ligação de Lapis',extracao_lapis:'Extração de Lapis',emblema:'Emblemas',armazem:'Armazém pessoal',armazem_guilda:'Armazém de guilda',criacao_guilda:'Criação de guilda',casa_guilda:'Casa de guilda',venda_chat:'Comércio no chat',venda_leilao:'Vendas públicas no leilão',compra_leilao:'Compras públicas no leilão',tarifa_venda_leilao:'Comissão do leilão',tarifa_anuncio_leilao:'Tarifa de anúncio'};
  let report=null,loading=false;
  const gold=v=>{if(!/^-?\d+$/.test(String(v)))throw new Error('Valor monetário inválido.');return BigInt(v);},money=v=>fmt.format(gold(v))+' ouro';
  const date=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)?d.split('-').reverse().join('/'):'—',selected=r=>$('faction').value==='all'||String(r.faction)===$('faction').value;
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
  const factor=v=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:4}).format(v/10000)+'×';
  function row(id,values){const tr=node('tr');values.forEach(v=>tr.append(node('td',v)));$(id).append(tr);}
  function estimate(){
    $('estimate').replaceChildren();if(!report)return;const raw=$('base').value.trim();
    if(!/^\d{1,15}$/.test(raw)){$('estimate').textContent='Informe um valor inteiro em ouro.';return;}
    const b=BigInt(raw),price=v=>v>4000000000n?'acima do limite por operação':money(v);
    report.accounts.filter(selected).forEach(a=>$('estimate').append(node('p',`${names[a.faction]} · Serviço: ${price((b*BigInt(a.services)+9999n)/10000n)} · Referência de compra pública: ${price(b*BigInt(a.purchases)/10000n)}`)));
  }
  function chart(){
    const svg=$('chart');[...svg.children].forEach(e=>{if(!['title','desc'].includes(e.tagName))e.remove();});
    const rows=report.history.filter(selected),days=[...new Set(rows.map(r=>r.day))].sort();
    if(!days.length){$('chart-detail').textContent='O histórico aparecerá após o primeiro balanço.';return;}
    const maximum=Math.max(1,...rows.map(r=>Number(gold(r.closing)))),colors=['#e4c575','#80b8d5'];
    const element=(tag,attrs)=>{const e=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,String(v)));return e;};
    for(let f=0;f<2;f++){
      const points=[],dots=[];
      rows.filter(r=>r.faction===f).sort((a,b)=>a.day.localeCompare(b.day)).forEach(r=>{
        const x=35+750*days.indexOf(r.day)/Math.max(1,days.length-1),y=210-175*Number(gold(r.closing))/maximum;points.push(`${x},${y}`);
        const dot=element('circle',{cx:x,cy:y,r:6,fill:colors[f],tabindex:0,role:'button'}),text=`${date(r.day)} · ${names[f]}: ${money(r.closing)} (${r.closed?'fechado':'parcial'}).`;
        dot.setAttribute('aria-label',text);const title=element('title',{});title.textContent=text;dot.append(title);
        const show=()=>{$('chart-detail').textContent=text;};dot.addEventListener('click',show);dot.addEventListener('focus',show);dot.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show();}});dots.push(dot);
      });
      if(points.length)svg.append(element('polyline',{points:points.join(' '),stroke:colors[f]}));svg.append(...dots);
    }
    for(const i of new Set([0,Math.floor((days.length-1)/2),days.length-1])){const t=element('text',{x:35+750*i/Math.max(1,days.length-1),y:242,'text-anchor':i===days.length-1?'end':'start'});t.textContent=date(days[i]);svg.append(t);}
  }
  function render(){
    if(!report)return;const accounts=report.accounts.filter(selected),services=report.services.filter(selected);$('accounts').replaceChildren();
    accounts.forEach(a=>{const e=node('article');e.append(node('h2',names[a.faction]),node('strong',money(a.balance)),node('p',`Tarifa de serviços: ${factor(a.services)}`),node('p',`Incentivo de compra: ${factor(a.purchases)}`));$('accounts').append(e);});
    $('totals').replaceChildren();const sums=[['Saldo disponível',money(accounts.reduce((s,a)=>s+gold(a.balance),0n))],['Arrecadado',money(services.reduce((s,r)=>s+gold(r.income),0n))],['Compras e despesas',money(services.reduce((s,r)=>s+gold(r.expense),0n))],['Serviços e transações',fmt.format(services.reduce((s,r)=>s+r.transactions,0))]];
    sums.forEach(([label,value])=>{const e=node('div');e.append(node('span',label),node('strong',value));$('totals').append(e);});
    $('services').replaceChildren();services.forEach(r=>row('services',[names[r.faction],labels[r.service]||r.service,fmt.format(r.transactions),fmt.format(r.quantity),money(r.income),money(r.expense)]));$('empty').hidden=services.length>0;
    $('history').replaceChildren();report.history.filter(selected).forEach(r=>row('history',[date(r.day),names[r.faction],money(r.opening),money(r.income),money(r.expense),money(r.closing),r.closed?'Fechado':'Parcial']));estimate();chart();$('report').hidden=false;
  }
  async function refresh(){
    if(loading||document.hidden)return;loading=true;$('refresh').disabled=true;
    try{
      const response=await fetch(`${api}/economy`,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error('Falha na consulta. Tentaremos novamente em um minuto.');
      const payload=await response.json(),value=payload.economy?.treasury;
      if(!value?.available)throw new Error('O Tesouro público ainda não foi ativado. As contas aparecerão após a atualização do servidor.');
      if(!Array.isArray(value.accounts)||value.accounts.length!==2||!Array.isArray(value.services)||!Array.isArray(value.history))throw new Error('Relatório incompleto. Aguarde a próxima atualização.');
      const factions=new Set();value.accounts.forEach(a=>{if(![0,1].includes(a.faction)||factions.has(a.faction)||!Number.isInteger(a.services)||a.services<5000||a.services>30000||!Number.isInteger(a.purchases)||a.purchases<2500||a.purchases>20000)throw new Error('Tarifa inválida no relatório.');factions.add(a.faction);gold(a.balance);});
      report=value;render();const stamp=new Date(payload.updatedAt||value.generatedAt*1000);$('status').textContent=`Contas atualizadas em ${stamp.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} (São Paulo).${Date.now()-stamp.getTime()>300000?' Relatório com mais de cinco minutos; confirme os preços no jogo.':''}`;
    }catch(e){report=null;$('report').hidden=true;$('status').textContent=e.message||'Falha ao consultar as contas públicas.';}finally{loading=false;$('refresh').disabled=false;}
  }
  $('faction').addEventListener('change',render);$('base').addEventListener('input',estimate);$('refresh').addEventListener('click',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});refresh();setInterval(refresh,60000);
})();
