const bench = $("tab-craft");
bench.innerHTML = `
<div class="forge">
 <article>
  <h2>Crafting bench</h2>
  <div class="forgeRow"><label>Base type<input id="cBase" list="cBases" value="Ruby Ring"></label>
   <datalist id="cBases"></datalist><label>Item level<input id="cLevel" type="number" min="1" max="100" value="82"></label></div>
  <label>Budget in Ex<input id="cBudget" type="number" min="0" placeholder="Unlimited"></label>
  <details><summary>Unit prices · illustrative Ex</summary><div id="cPrices"></div></details>
  <h3>Target item</h3>
  <textarea id="cTarget" rows="8" placeholder="Paste item text or list explicit mods in priority order, one per line"></textarea>
  <div class="forgeRow"><button class="btn btn-gold" id="cPlan">Plan craft</button><button class="btn" id="cAgent">Copy agent prompt</button></div>
  <p>Attach your screenshot to a vision agent with Studio MCP connected. Paste the prompt there. Review inferred tiers and remove implicit mods.</p>
  <div id="cResult" aria-live="polite"></div>
 </article>
 <article>
  <h2>Manual simulator</h2>
  <div id="cItem"></div>
  <div id="cActions" class="forgeRow"></div>
  <p>Practice rolls sample eligible tiers uniformly. Real game odds differ. Undo and reset refund simulated costs.</p>
  <div id="cAdvanced"></div>
  <details id="trialPanel" hidden><summary>Next roll probability</summary>
  <select id="cOddsTarget"></select><button class="btn" id="estimateRoll">Simulate 10,000</button>
  <p id="rollOdds"></p></details>
  <h3>Affix browser</h3>
  <input id="cFilter" placeholder="Search life, resistance, prefix…">
  <p>Click a tier to add it to your target.</p>
  <div id="cMods"></div>
 </article>
</div>`;
const craftCall = body => api("/api/craft",{method:"POST",body:JSON.stringify(body)});
let craftMods=[], craftNames=[], rolls=[], craftVersion=0;
function craftInput() {
  const prices = Object.fromEntries([...$("cPrices").querySelectorAll("input")].map(i=>[i.name,+i.value]));
  return {base:$("cBase").value.trim(), level:+$("cLevel").value,
    budget:$("cBudget").value === "" ? null : +$("cBudget").value, prices};
}
function showMods() {
  const query = $("cFilter").value.toLowerCase();
  $("cMods").replaceChildren();
  for (const mod of craftMods) {
    const label = mod.side+" · "+mod.text+" · i"+mod.level;
    if (!label.toLowerCase().includes(query)) continue;
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => {
      resetAppraisal();
      $("cTarget").value = [$("cTarget").value.trim(),...mod.text.split(" / ")].filter(Boolean).join("\n");
      $("cResult").replaceChildren();
    };
    $("cMods").append(b);
  }
}
async function loadBench() {
  const id=++craftVersion;
  rolls=[]; craftMods=[]; showMods();
  $("cActions").replaceChildren(); $("cItem").textContent="Loading affixes…";
  $("cResult").replaceChildren();
  try {
    const {base,level}=craftInput();
    const data=await craftCall({base,level});
    if(id!==craftVersion)return;
    craftMods=data.mods;
    initializeBench(data);
    if(!craftNames.length){
      craftNames=data.bases;
      $("cBases").replaceChildren(...craftNames.map(n=>new Option(n,n)));
      $("cPrices").innerHTML=Object.entries(data.prices).map(([k,v])=>
        `<label>${k}<input name="${k}" type="number" min="0" step="any" value="${v}"></label>`).join("");
    }
    showMods(); drawBench();
  } catch(e){if(id===craftVersion)$("cItem").textContent=e.message;}
}
function openCraft(it){
  resetAppraisal();
  document.querySelector('[data-tab="craft"]').click();
  $("cTarget").value=it.raw || "";
  $("cBase").value=it.base_name || "";
  $("cLevel").value=it.item_level || it.raw?.match(/Item Level: *(\d+)/i)?.[1] || 82;
  loadBench();
}
$("cFilter").oninput=showMods;
for(const id of ["cBase","cLevel"]) $(id).oninput=loadBench;
for(const id of ["cPrices","cBudget"]) $(id).oninput=()=>{
  $("cResult").replaceChildren(); if(craftMods.length)drawBench();
};
$("cTarget").oninput=()=>{
  $("cResult").replaceChildren();
  const lines=$("cTarget").value.split(/\r?\n/).map(s=>s.trim());
  const base=craftNames.find(n=>lines.includes(n));
  const lvl=$("cTarget").value.match(/Item Level: *(\d+)/i)?.[1];
  if(base || lvl){
    if(base)$("cBase").value=base;
    if(lvl)$("cLevel").value=lvl;
    loadBench();
  }
};
$("cAgent").onclick=async()=>{
  const {budget,prices}=craftInput();
  await navigator.clipboard.writeText("Read the attached PoE2 item screenshot. Confirm unclear rolls. Use pob_plan_craft with the pictured base, item level and ordinary explicit mods. Budget in Ex: "+(budget??"unlimited")+". Unit price assumptions: "+JSON.stringify(prices)+". Explain each conditional step, stop conditions, unmatched mods and affordable compromises. Target notes:\n"+$("cTarget").value);
  toast("Prompt copied. Attach the screenshot in your agent chat.");
};
$("cPlan").onclick=async()=>{
  const result=$("cResult");
  const input={...craftInput(),item_text:$("cTarget").value};
  result.textContent="Matching affixes…";
  try{
    const p=await craftCall(input);
    if(result.textContent!=="Matching affixes…")return;
    result.textContent=[p.budget!==null && p.prices.Base>p.budget?"Base exceeds budget":p.minimum+" Ex minimum · "+p.base,
      ...p.steps.map((s,i)=>(i+1)+". "+s.action+" → "+s.target.text+" ("+s.spent+" Ex total)"),
      ...p.deferred.map(s=>"Deferred · "+s),...p.unmatched.map(s=>"Unmatched · "+s),p.note].join("\n\n");
  }catch(e){result.textContent=e.message;}
};
document.querySelector('[data-tab="craft"]').addEventListener("click",()=>{if(!craftNames.length)loadBench();});


const dropPanel = document.createElement("details");
dropPanel.open = true;
dropPanel.innerHTML = `
  <summary>Sell or upgrade a drop</summary>
  <p>Paste a complete English item above. Use comparable listings from the same league. All prices are in Ex.</p>
  <div class="forgeRow">
    <button class="btn" id="inspectDrop">Inspect drop</button>
    <button class="btn" id="dropPrompt">Copy appraisal prompt</button>
  </div>
  <p id="dropInfo"></p>
  <form id="dropForm" hidden>
    <label>Sell as-is<input id="dropPrice" type="number" step="any" min="0" required></label>
    <div id="dropRoutes"></div>
    <p>Enter the chance of hitting your target tier or better. Use average sale prices for hits and all misses. Each scenario spends one orb.</p>
    <div class="forgeRow">
      <button type="button" class="btn" id="addRoute">Add scenario</button>
      <button class="btn btn-gold">Compare returns</button>
    </div>
  </form>
  <pre id="dropDecision" style="white-space:pre-wrap;overflow-wrap:anywhere" aria-live="polite"></pre>`;
$("cResult").after(dropPanel);
let inspectedText = "";
let dropCandidates = {};
let appraisalVersion = 0;
function clearDecision() {
  appraisalVersion++;
  $("dropDecision").textContent = "";
}
function resetAppraisal() {
  invalidateMarket();
  clearDecision();
  inspectedText = "";
  $("dropInfo").textContent = "";
  $("dropForm").hidden = true;
  $("dropRoutes").replaceChildren();
  $("dropPrice").value = "";
}
function addScenario() {
  clearDecision();
  const row = document.createElement("fieldset");
  row.innerHTML = `<label>Currency and target group<select required style="width:100%"></select></label>
    <div class="forgeRow">
    <label>Cost<input name="cost" type="number" step="any" min="0" required></label>
    <label>Hit %<input name="chance" type="number" step="any" min="0" max="100" required></label>
    <label>Hit sale<input name="hit" type="number" min="0" step="any" required></label>
    <label>Miss sale<input name="miss" type="number" min="0" step="any" required></label>
    </div><button type="button" class="btn">Remove</button>`;
  const select = row.querySelector("select");
  select.add(new Option("Choose a target", ""));
  for (const [action, groups] of Object.entries(dropCandidates)) {
    for (const target of groups) {
      select.add(new Option(action+" · "+target, JSON.stringify({action,target})));
    }
  }
  row.querySelector("button").onclick = () => {
    row.remove();
    clearDecision();
  };
  $("dropRoutes").append(row);
}
$("addRoute").onclick = addScenario;
$("dropForm").oninput = clearDecision;
$("cTarget").addEventListener("input", resetAppraisal);
$("cBudget").addEventListener("input", clearDecision);
$("inspectDrop").onclick = async () => {
  resetAppraisal();
  const version = appraisalVersion;
  const item_text = $("cTarget").value;
  try {
    const {item,decision} = await craftCall({dropped:true,item_text});
    if (version !== appraisalVersion) return;
    inspectedText = item_text;
    dropCandidates = item.candidates;
    $("dropInfo").textContent = [item.base, "i"+item.level, item.rarity,
      item.counts.Prefix+" prefixes", item.counts.Suffix+" suffixes",
      ...item.existing, ...item.unmatched.map(line=>"Verify "+line)].join(" · ");
    if (!Object.keys(dropCandidates).length) {
      $("dropDecision").textContent = decision;
      return;
    }
    $("dropForm").hidden = false;
    addScenario();
  } catch (error) {
    if (version === appraisalVersion) $("dropInfo").textContent = error.message;
  }
};
$("dropForm").onsubmit = async event => {
  event.preventDefault();
  clearDecision();
  const version = appraisalVersion;
  if (inspectedText !== $("cTarget").value) return resetAppraisal();
  const routes = [...$("dropRoutes").children].map(row => {
    const route = JSON.parse(row.querySelector("select").value);
    for (const input of row.querySelectorAll("input")) route[input.name] = input.valueAsNumber;
    return route;
  });
  try {
    const data = await craftCall({dropped:true,item_text:inspectedText,
      budget:craftInput().budget,sell_ex:$("dropPrice").valueAsNumber,routes});
    if (version !== appraisalVersion) return;
    $("dropDecision").textContent = [data.decision, "Sell now · "+data.sell_ex+" Ex",
      ...data.ranked.map(r => r.action+" · "+r.target+"\nExpected net "+r.net+" Ex · Gain "+r.gain+
        " Ex · Miss net "+r.miss_net+" Ex\nBreak-even "+(r.break_even_pct === null ? "independent of chance" :
          r.break_even_pct > 100 ? "unreachable" : Math.max(0,r.break_even_pct)+"%")),
      ...data.excluded.map(r=>r.action+" · "+r.target+" exceeds budget"),data.note].join("\n\n");
  } catch (error) {
    if (version === appraisalVersion) $("dropDecision").textContent = error.message;
  }
};
$("dropPrompt").onclick = async () => {
  const {budget,prices} = craftInput();
  const prompt = "Appraise this PoE2 drop. Transcribe the full item from the screenshot if needed. "+
    "Use pob_plan_craft with optimize_drop=true, league="+($("tradeLeague").value.trim() || "(ask me)")+
    ", miss_penalty_pct="+$("missPenalty").value+", depth="+$("tradeDepth").value+", budget="+JSON.stringify(budget)+", prices="+JSON.stringify(prices)+
    ". Check current comparable asks, pricing coverage and odds uncertainty. Report the best supported first action, "+
    "sell price, downside and conditions to stop. Reassess after each roll. Target groups: "+
    ($("tradeTargets").value || "auto")+".\n"+$("cTarget").value;
  await navigator.clipboard.writeText(prompt);
  toast("Appraisal prompt copied. Attach your screenshot or item text.");
};

const livePanel = document.createElement("section");
livePanel.innerHTML = `
  <h3>Live resale analysis</h3>
  <div class="forgeRow">
    <label>Trade league<input id="tradeLeague" placeholder="Exact league name" maxlength="80"></label>
    <label>Maximum steps<select id="tradeDepth"><option>1</option><option>2</option><option selected>3</option></select></label>
  </div>
  <label>Value lost per missed roll (%)<input type="number" id="missPenalty" min="0" max="100" step="1" value="0"></label>
  <label>Target groups · optional<input id="tradeTargets" placeholder="Auto or up to three comma-separated groups"></label>
  <p>Uses your PoE2 sign-in, budget and unit prices above. Each search sends the base and stat thresholds to Trade2. Prices are cached for five minutes.</p>
  <button class="btn btn-gold" id="tradeAnalyze">Compare live upgrades</button>
  <div id="tradeReport" aria-live="polite"></div>`;
$("dropInfo").before(livePanel);
const report = $("tradeReport");
let tradeVersion = 0;
function invalidateMarket() {
  tradeVersion++;
  report.replaceChildren();
}
for (const id of ["tradeLeague","tradeDepth","missPenalty","tradeTargets","cBudget","cPrices","cTarget"]) {
  $(id).addEventListener("input", invalidateMarket);
}
function reportLine(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  report.append(node);
  return node;
}
function displayAnalysis(data) {
  report.replaceChildren();
  const ex = value => value == null ? "Insufficient quotes" : Number(value.toFixed(3))+" Ex";
  const percent = value => (100*value).toFixed(2)+"%";
  reportLine("h3", data.decision);
  reportLine("p", data.league+" · "+data.item.base+" · Sell now "+ex(data.sell_ex));
  if (data.partial) reportLine("p", data.warning || "Partial coverage. Thin markets excluded.");
  reportLine("strong", data.odds);
  for (const result of data.ranked) {
    reportLine("h3",result.tier);
    reportLine("p",Object.entries(result.first_odds).map(([action,p])=>action+" "+percent(p)).join(" · "));
    const r = result.route;
    if (!r || r.action === "Sell") continue;
    reportLine("strong",r.action+" · Expected gain "+ex(r.net-data.sell_ex));
    reportLine("p","Expected net "+ex(r.net)+" · Expected spend "+ex(r.spend)+" · Hit within plan "+percent(r.chance));
    reportLine("p","Modeled loss risk "+percent(r.loss_chance)+" · Worst "+ex(r.worst_net)+" · Best "+ex(r.best_net));
    reportLine("p","After a miss, the model chooses "+Object.entries(r.after_miss)
      .map(([step,p])=>step+" "+percent(p)).join(" · ")+". Reinspect your roll before continuing.");
  }
  reportLine("p",data.note);
  for (const [label,q] of Object.entries(data.quotes)) {
    const link = reportLine("a",label+" · "+ex(q.ex)+" · "+q.asks.length+" sellers · "+(q.confidence || "unpriced")+" ↗");
    link.href=q.url;
    link.target="_blank";
    link.rel="noopener noreferrer";
    reportLine("p",new Date(q.timestamp*1000).toLocaleTimeString()+" · "+q.asks.join(", ")+" Ex");
  }
}
$("tradeAnalyze").onclick = async () => {
  invalidateMarket();
  const version = tradeVersion;
  const league = $("tradeLeague").value.trim();
  if (!league) return reportLine("p","Enter your exact trade league.");
  const {budget,prices} = craftInput();
  const targets = $("tradeTargets").value.split(",").map(s=>s.trim()).filter(Boolean);
  $("tradeAnalyze").disabled = true;
  reportLine("p","Checking Trade2 listings and evaluating each roll…");
  try {
    const data = await api("/api/craft/optimize",{method:"POST",body:JSON.stringify({
      item_text:$("cTarget").value, league, budget, prices, targets, miss_penalty_pct:+$("missPenalty").value, depth:+$("tradeDepth").value
    })});
    if (version === tradeVersion) displayAnalysis(data);
  } catch (error) {
    if (version === tradeVersion) report.textContent=error.message;
  } finally {
    $("tradeAnalyze").disabled=false;
  }
};
