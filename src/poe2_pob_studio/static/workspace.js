const workspace = $("tab-workspace");
workspace.innerHTML = `
<nav class="form-actions" aria-label="Workspace sections">
  <button class="btn" data-tool="journal">Farming log</button>
  <button class="btn" data-tool="guides">Build guides</button>
  <button class="btn" data-tool="upgrades">Find upgrades</button>
  <button class="btn" data-tool="recovery">Recovery & sync</button>
</nav>
<article id="journal">
  <h2>Farming log</h2>
  <form id="runForm">
    <label>Strategy<input name="strategy" id="runStrategy" list="strategies" required maxlength="100"></label>
    <datalist id="strategies"></datalist>
    <label>Maps<input name="maps" type="number" min="1" value="1" required></label>
    <label>Total spent<input name="cost" type="number" min="0" step="any" required></label>
    <label>Total loot<input name="loot" type="number" min="0" step="any" required></label>
    <label>Currency<select name="currency"><option>Div</option><option>Ex</option></select></label>
    <label>Minutes<input id="runMinutes" name="minutes" type="number" min=".01" step="any" required></label>
    <button class="btn" id="runClock" type="button">Start timer</button>
    <button class="btn btn-gold">Log session</button>
  </form>
  <div id="runSummary"></div><div id="runRows"></div>
</article>
<article id="guides" hidden>
  <h2>Build guides</h2>
  <form id="guideForm">
    <label>Title<input name="name" required maxlength="100"></label>
    <label>Guide link<input type="url" name="url" placeholder="https://"></label>
    <label>Reference build<select name="build" id="guideBuild"></select></label>
    <label class="wide">Leveling, gems and gear priorities<textarea name="notes" rows="5"></textarea></label>
    <button class="btn btn-gold">Save guide</button>
  </form>
  <div id="guideRows"></div>
</article>
<article id="upgrades" hidden>
  <h2>Find upgrades</h2>
  <p>Compare up to ten low-priced rare listings for your equipped base in PoB. Each search evaluates one slot.</p>
  <form id="upgradeForm">
    <label>League<input id="upgradeLeague" name="league" required></label>
    <label>Equipped slot<select id="upgradeSlot" name="slot" required></select></label>
    <label>Budget · Ex<input name="budget" type="number" min="0" step="any" required></label>
    <label>Maximize<select name="metric"><option value="dps">DPS</option><option value="total_ehp">EHP</option><option value="life">Life</option><option value="energy_shield">Energy shield</option></select></label>
    <label>Minimum EHP<input type="number" min="0" name="min_ehp" value="0" required></label>
    <label>Minimum elemental resistance %<input name="min_res" type="number" min="-200" value="75" required></label>
    <label>Require modifier<select id="upgradeMod" name="group"></select></label>
    <label>Minimum roll<input name="minimum" type="number" min="0" value="0" required></label>
    <button class="btn btn-gold">Search Trade2</button>
  </form>
  <div id="upgradeRows" aria-live="polite"></div>
</article>
<article id="recovery" hidden>
  <h2>Recovery & sync</h2>
  <p>Restore one of the last 20 edits, imports or history steps. Save the recovered build to keep a permanent copy.</p>
  <button id="synchronize" class="btn">Sync saved builds</button>
  <div id="checkpoints"></div>
</article>`;

function selectTool(name) {
  workspace.querySelectorAll("article").forEach(panel=>panel.hidden=panel.id!==name);
  workspace.querySelectorAll("[data-tool]").forEach(b=>b.classList.toggle("btn-gold",b.dataset.tool===name));
}
workspace.querySelectorAll("[data-tool]").forEach(b=>b.onclick=()=>selectTool(b.dataset.tool));
selectTool("journal");
$("logStrategy").onclick=()=>{
  document.querySelector('[data-tab="workspace"]').click();
  selectTool("journal");
  $("runStrategy").value=state.farming?.strategies.find(s=>s.id===state.selectedStratId)?.name || "";
};

function workspaceLink(text,url) {
  const link=element("a",text,"btn btn-sm");
  link.href=url;
  link.target="_blank";
  link.rel="noopener noreferrer";
  return link;
}

function removeRecord(table,id) {
  return button("Delete",async()=>{
    if(confirm("Delete this record?")) await loadWorkspace({action:"remove",table,id});
  });
}

function renderJournal(runs) {
  const summaries=new Map();
  $("runRows").replaceChildren();
  $("runSummary").replaceChildren();
  for(const r of runs) {
    const net=r.loot-r.cost;
    const total=summaries.get(r.strategy) || {net:0,minutes:0,maps:0};
    total.net+=net;
    total.minutes+=r.minutes;
    total.maps+=r.maps;
    summaries.set(r.strategy,total);
    const row=element("div",null,"ws-row");
    row.append(element("time",new Date(r.created*1000).toLocaleString()),
      element("b",r.strategy),element("span",r.maps+" maps · "+r.minutes+" min"),
      element("span",r.cost+" → "+r.loot+" div"),
      element("strong",fmtNum(net*60/r.minutes,2)+" div/hr",net>=0?"delta-pos":"delta-neg"),
      removeRecord("runs",r.id));
    $("runRows").append(row);
  }
  const max=Math.max(1,...[...summaries.values()].map(s=>Math.abs(s.net*60/s.minutes)));
  for(const [name,total] of summaries) {
    const rate=total.net*60/total.minutes;
    const estimate=state.farming?.strategies.find(s=>s.name===name)?.div_per_hour;
    const row=element("div",null,"ws-row");
    const bar=element("div",null,"ws-bar");
    bar.style.width=100*Math.abs(rate)/max+"%";
    bar.style.background=rate>=0?"var(--pos)":"var(--neg)";
    row.append(element("b",name),element("span",total.maps+" maps"),
      element("strong",fmtNum(rate,2)+" div/hr"),element("span",fmtNum(total.net,2)+" div total"),
      element("span",estimate==null?"":"Estimated "+fmtNum(estimate,2)+" div/hr"),bar);
    $("runSummary").append(row);
  }
}

async function restoreWorkspace(build,point) {
  if(session.dirty && !confirm("Replace unsaved changes?")) return;
  if(point) await send("workspace",{action:"restore",id:point.id});
  else await send("library/"+build.id+"/load");
  await loadedBuild(build);
  document.querySelector('[data-tab="tree"]').click();
}

async function loadWorkspace(body={}) {
  const data=await send("workspace",body);
  renderJournal(data.runs);
  $("strategies").replaceChildren(...(state.farming?.strategies || []).map(s=>new Option(s.name,s.name)));
  $("guideBuild").replaceChildren(new Option("No reference",""),...data.builds.map(b=>new Option(b.name,b.id)));
  $("guideRows").replaceChildren();
  for(const guide of data.guides) {
    const row=element("div",null,"ws-row");
    row.append(element("strong",guide.name));
    if(guide.url) row.append(workspaceLink("Open guide ↗",guide.url));
    const build=data.builds.find(b=>b.id===guide.build);
    if(build) {
      row.append(button("Load "+build.name,()=>restoreWorkspace(build)));
      row.append(button("Compare",async()=>{
        document.querySelector('[data-tab="compare"]').click();
        await refreshLibrary();
        $("compareSaved").value=build.id;
        $("compareSaved").dispatchEvent(new Event("change"));
        await compareBuild();
      }));
    }
    row.append(removeRecord("guides",guide.id),element("p",guide.notes,"wide"));
    $("guideRows").append(row);
  }
  $("synchronize").hidden=data.hosted;
  workspace.querySelector('[data-tool="upgrades"]').hidden=data.hosted;
  $("checkpoints").replaceChildren();
  for(const point of data.recovery) {
    const row=element("div",null,"ws-row");
    row.append(element("time",new Date(point.at).toLocaleString()),element("b",point.name),
      element("span",point.label),button("Restore",()=>restoreWorkspace(null,point)));
    $("checkpoints").append(row);
  }
}
let timerStart=0;
$("runClock").onclick=()=>{
  if(timerStart) {
    $("runMinutes").value=Math.max(.01,(Date.now()-timerStart)/60000).toFixed(2);
    timerStart=0;
    $("runClock").textContent="Start timer";
  } else {
    timerStart=Date.now();
    $("runClock").textContent="Stop timer";
  }
};
$("runForm").onsubmit=e=>{
  e.preventDefault();
  runAction(async()=>{
    const values=Object.fromEntries(new FormData(e.target));
    const rates=state.farming?.rates;
    const rate=values.currency==="Ex"?rates?.div_to_exalt:1;
    if(!rate || (values.currency==="Ex" && !state.farming?.status?.ninja_count)) throw Error("Load Farming for the exchange rate or enter Divine totals.");
    await loadWorkspace({action:"run",strategy:values.strategy,maps:+values.maps,
      minutes:+values.minutes,cost:values.cost/rate,loot:values.loot/rate});
    e.target.reset();
  });
};
$("guideForm").onsubmit=e=>{
  e.preventDefault();
  runAction(async()=>{
    await loadWorkspace({action:"guide",...Object.fromEntries(new FormData(e.target))});
    e.target.reset();
  });
};
$("synchronize").onclick=()=>runAction(async()=>{
  const counts=await send("sync");
  await refreshLibrary();
  await loadWorkspace();
  toast(counts.uploaded+" uploaded · "+counts.downloaded+" downloaded");
});
async function updateSlot() {
  $("upgradeRows").replaceChildren();
  const base=$("upgradeSlot").selectedOptions[0]?.dataset.base;
  $("upgradeMod").replaceChildren(new Option("Any",""));
  if(!base) return;
  const data=await craftCall({base,level:100});
  if(base!==$("upgradeSlot").selectedOptions[0]?.dataset.base) return;
  for(const name of new Set(data.mods.filter(m=>m.trade_id).map(m=>m.group))) {
    $("upgradeMod").add(new Option(name,name));
  }
}
$("upgradeSlot").onchange=()=>runAction(updateSlot);
$("upgradeForm").onsubmit=e=>{
  e.preventDefault();
  runAction(async()=>{
    const body=Object.fromEntries(new FormData(e.target));
    for(const input of e.target.querySelectorAll("input[type=number]")) body[input.name]=input.valueAsNumber;
    body.base=$("upgradeSlot").selectedOptions[0].dataset.base;
    const output=$("upgradeRows");
    output.textContent="Comparing listings in PoB…";
    let data;
    try { data=await send("upgrades",body); }
    catch(error) { output.textContent=error.message; return; }
    Object.assign(state.data.icons,data.icons);
    renderItems(state.data.items);
    output.replaceChildren(element("p",data.results.length+" improvements · "+data.inspected+" offers · "+data.failed+" unreadable"),
      workspaceLink("Trade results ↗",data.url));
    for(const offer of data.results) {
      const row=element("div",null,"ws-row");
      const preview=element("span");
      preview.innerHTML=studioArt(body.base,body.slot,offer.name);
      row.append(preview,element("b",offer.name),element("strong","+"+fmtNum(offer.gain,1)+" "+body.metric,"delta-pos"),
        element("span",offer.ex+" Ex"),button("Review in equipment",()=>{
          $("cmpSlot").value=body.slot;
          $("cmpUniqueName").value="";
          $("cmpRawText").value=offer.raw;
          document.querySelector('[data-tab="items"]').click();
          $("cmpRawText").focus();
        }),element("pre",offer.raw,"wide"));
      output.append(row);
    }
  });
};
document.querySelector('[data-tab="workspace"]').addEventListener("click",()=>runAction(async()=>{
  await loadWorkspace();
  if(!state.data.hosted) {
    const slots=state.data.items.equipped.filter(it=>it.base_name && !/Jewel|Flask|Charm/.test(it.slot));
    $("upgradeSlot").replaceChildren(...slots.map(it=>{
      const option=new Option(it.slot+" · "+it.base_name,it.slot);
      option.dataset.base=it.base_name;
      return option;
    }));
    if(!$("upgradeLeague").value) $("upgradeLeague").value=$("tradeLeague").value || state.farming?.league || "";
    await updateSlot();
  }
}));

