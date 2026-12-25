let craftRarity = "Normal";
let craftHistory = [];
let availableEssences = [];
let craftCheckpoint = null;
let corrupted = false;

function initializeBench(data) {
  availableEssences = data.essences;
  rolls = [];
  craftRarity = "Normal";
  craftHistory = [];
  craftCheckpoint = null;
  corrupted = false;
  const panel = $("cAdvanced");
  panel.innerHTML = `<div class="forgeRow">
    <label>Omen direction<select id="omen"><option value="">Unrestricted</option><option>Prefix</option><option>Suffix</option></select></label>
    <label>Omen cost in Ex<input id="omenCost" type="number" min="0" step="any" value="0"></label>
    </div>
    <label>Essence<select id="essence"></select></label>
    <p id="essenceMod"></p>
    <details><summary>Record a revealed outcome</summary>
      <p>Enter the modifier shown in game after desecration or paste a corrupted result. These outcomes use your roll.</p>
      <textarea id="outcome" rows="3" placeholder="Revealed modifier or corrupted item text"></textarea>
      <select id="revealSide"><option>Prefix</option><option>Suffix</option></select>
    </details>
    <div id="craftLog"></div>`;
  $("essence").replaceChildren(...availableEssences.map((e,i)=>new Option(e.name,i)));
  for (const id of ["omen","essence","omenCost","outcome","revealSide"]) $(id).oninput = drawBench;
}

function randomEntry(list) {
  return list[Math.floor(Math.random()*list.length)];
}

function eligibleMods(list, cap, side="") {
  const blocked = new Set(list.map(m=>m.group));
  const prefixes = list.filter(m=>m.side==="Prefix").length;
  return craftMods.filter(m=>!blocked.has(m.group) && (!side || side===m.side) &&
    (m.side==="Prefix" ? prefixes : list.length-prefixes)<cap);
}

function rolled(mod, action) {
  const line = mod.text.replace(/\((\d+)-(\d+)\)/g,(_,a,b)=>+a+Math.floor(Math.random()*(b-a+1)));
  return {...mod,action,line};
}

function craftSnapshot() {
  return structuredClone({rolls,craftRarity,corrupted});
}

function restoreBench(snapshot) {
  ({rolls,craftRarity,corrupted}=structuredClone(snapshot));
}

function drawBench() {
  const {base,level,prices,budget} = craftInput();
  const spent = craftHistory.reduce((total,h)=>total+h.cost,prices.Base);
  const fmt = n=>Number(n.toFixed(5));
  const direction = $("omen").value;
  const essence = availableEssences[$("essence").value];
  const outcome = $("outcome").value.trim();
  const magic = craftRarity==="Magic";
  const rare = craftRarity==="Rare";
  $("essenceMod").textContent=essence?.mod.text || "No eligible essence";
  $("cItem").innerHTML=studioArt(base,"")+"<h3>"+craftRarity+" · "+escapeHTML(base)+" · i"+level+"</h3>"+
    rolls.map(m=>"<p>"+escapeHTML(m.action)+" · "+m.side+(m.fixed?" · Fractured":"")+"<br><b>"+escapeHTML(m.line)+"</b></p>").join("")+
    "<strong>"+fmt(spent)+" Ex spent"+(budget===null?"":" · "+fmt(budget-spent)+" left")+"</strong>";
  $("craftLog").textContent=craftHistory.map(h=>h.action).join(" → ");
  $("cActions").replaceChildren();
  function add(label,disabled,fn) {
    const control=button(label,()=>{fn();drawBench();});
    control.disabled=Boolean(disabled);
    $("cActions").append(control);
  }
  function apply(action,allowed,fn,useOmen=false) {
    const directed = useOmen && direction;
    const cost=prices[action]+(directed ? $("omenCost").valueAsNumber : 0);
    const label=action+(directed?" "+direction:"");
    add(label+" · "+fmt(cost),corrupted || !allowed || !Number.isFinite(cost) || cost<0 || $("omenCost").valueAsNumber<0 ||
      Object.values(prices).some(p=>p<0) || (budget!==null && fmt(spent+cost)>budget),()=>{
        const before=craftSnapshot();
        try {
          fn();
          craftHistory.push({before,cost,action:label});
          if(directed) $("omen").value="";
        } catch(error) {
          restoreBench(before);
          throw error;
        }
    });
  }
  if (!rare && !magic) {
    apply("Transmute",craftMods.length,()=>{
      rolls=[rolled(randomEntry(craftMods),"Transmute")];
      craftRarity="Magic";
    });
    apply("Alchemy",craftMods.length,()=>{
      for(let i=0;i<4;i++) rolls.push(rolled(randomEntry(eligibleMods(rolls,3)),"Alchemy"));
      craftRarity="Rare";
    });
  }
  if (magic || rare) {
    if(magic) {
      const augment=eligibleMods(rolls,1);
      apply("Augment",augment.length,()=>rolls.push(rolled(randomEntry(augment),"Augment")));
    }
    const action=rare?"Exalt":"Regal";
    const choices=eligibleMods(rolls,3,direction);
    apply(action,choices.length,()=>{
      rolls.push(rolled(randomEntry(choices),action));
      craftRarity="Rare";
    },true);
    const removable=rolls.filter(m=>!m.fixed && (!direction || m.side===direction));
    apply("Annul",removable.length,()=>rolls.splice(rolls.indexOf(randomEntry(removable)),1),true);
    if(essence) {
      const perfect=essence.name.startsWith("Perfect");
      const canAdd = list=>!list.some(m=>m.group===essence.mod.group) &&
        list.filter(m=>m.side===essence.mod.side).length<3;
      const victims=rolls.filter(m=>!m.fixed && canAdd(rolls.filter(x=>x!==m)));
      const allowed=perfect ? rare && victims.length && victims.length===rolls.filter(m=>!m.fixed).length :
        magic && canAdd(rolls);
      apply("Essence",allowed,()=>{
        if(perfect) rolls.splice(rolls.indexOf(randomEntry(victims)),1);
        rolls.push(rolled(essence.mod,essence.name));
        craftRarity="Rare";
      });
    }
  }
  if(rare) {
    const movable=rolls.filter(m=>!m.fixed);
    apply("Chaos",movable.length,()=>{
      rolls.splice(rolls.indexOf(randomEntry(movable)),1);
      rolls.push(rolled(randomEntry(eligibleMods(rolls,3)),"Chaos"));
    });
    apply("Fracture",rolls.length>=4 && movable.length===rolls.length,()=>{randomEntry(movable).fixed=true;});
    const side=$("revealSide").value;
    apply("Desecrate",outcome && !outcome.includes("\n") && !rolls.some(m=>m.action==="Desecrate") &&
      rolls.filter(m=>m.side===side).length<3,()=>{
        rolls.push({side,action:"Desecrate",group:"Desecrated",line:outcome});
    });
    apply("Corrupt",/^Corrupted\s*$/im.test(outcome) && outcome.includes(base),()=>{corrupted=outcome;});
  }
  if(corrupted) $("cItem").append(element("pre",corrupted));
  add("Undo",!craftHistory.length,()=>restoreBench(craftHistory.pop().before));
  add("Checkpoint",false,()=>{craftCheckpoint={before:craftSnapshot(),history:structuredClone(craftHistory)};});
  add("Restore",!craftCheckpoint,()=>{
    restoreBench(craftCheckpoint.before);
    craftHistory=structuredClone(craftCheckpoint.history);
  });
  add("Reset",!craftHistory.length,()=>{
    restoreBench(craftHistory[0].before);
    craftHistory=[];
  });
  add("Compare",!rolls.length,()=>{
    $("cmpRawText").value=corrupted || ["Rarity: "+craftRarity.toUpperCase(),...(rare?["Studio Trial"]:[]),
      base,"Item Level: "+level,...rolls.flatMap(r=>r.line.split(" / "))].join("\n");
    $("cmpUniqueName").value="";
    document.querySelector('[data-tab="items"]').click();
    $("cmpRawText").focus();
  });
  $("trialPanel").hidden=Boolean(corrupted) || (!magic && !rare);
  $("rollOdds").textContent="";
  if($("trialPanel").hidden) return;
  const target=$("cOddsTarget");
  const mods=eligibleMods(rolls,3,direction);
  const chosen=target.value;
  target.replaceChildren(...mods.map(m=>new Option(m.text,m.mod_id)));
  if(mods.some(m=>m.mod_id===chosen)) target.value=chosen;
  $("estimateRoll").disabled=!mods.length || Boolean(corrupted);
  target.onchange=()=>{ $("rollOdds").textContent=""; };
  $("estimateRoll").onclick=()=>{
    let hits=0;
    for(let i=0;i<10000;i++) if(randomEntry(mods).mod_id===target.value) hits++;
    $("rollOdds").textContent=hits+" hits / 10,000 independent "+(magic?"Regal":"Exalt")+
      " trials · "+(100/mods.length).toFixed(3)+"% equal-tier model";
  };
}

