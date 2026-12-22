/* PoE2 PoB Studio Frontend */

const state = {
  data: null,
  graph: null,
  nodeById: new Map(),
  heatById: new Map(),
  searchQuery: "",
  cam: { x: 0, y: 0, scale: 0.04 },
  dragging: false,
  dragMoved: false,
  dragStart: { x: 0, y: 0, cx: 0, cy: 0 },
  hoveredNode: null,
  activeSupportGroup: null,
  weaponSet: 1,
  selectedSlot: "Weapon 1",
};

const $ = (id) => document.getElementById(id);

function fmtNum(v, decimals = 0) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "0";
  return Number(v).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function toast(msg, isError = false) {
  const el = $("toast");
  el.textContent = msg;
  el.style.borderColor = isError ? "#e05252" : "#dfb86b";
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 3500);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

/* ======================== RENDER SIDEBAR ======================== */
function renderState() {
  const { stats, skills, items, config } = state.data;
  const s = stats.summary;
  const o = stats.offence;
  const d = stats.defence;
  const r = stats.resources;
  const res = stats.resistances;
  const a = stats.attributes;

  $("engineMeta").textContent = `PoB v${s.pob_version} • Tree ${s.tree_version}`;
  $("charName").textContent = s.build_name || "Untitled Build";
  $("charMeta").textContent = `Level ${s.level} ${s.class_name}${
    s.ascendancy_name && s.ascendancy_name !== "None" ? " — " + s.ascendancy_name : ""
  }`;
  $("treePoints").textContent = `${s.passive_points_used} passives • ${s.ascendancy_points_used} ascendancy`;

  // Main skill select
  const sel = $("mainSkillSelect");
  sel.innerHTML = "";
  for (const g of skills.socket_groups) {
    const activeGem = g.gems.find((x) => !x.is_support && x.name) || g.gems[0];
    const lbl = `#${g.index} ${(activeGem && activeGem.name) || g.label || g.source || "Group"}`;
    const opt = document.createElement("option");
    opt.value = g.index;
    opt.textContent = lbl;
    if (g.is_main) opt.selected = true;
    sel.appendChild(opt);
  }

  // Hero DPS
  const useFull = o.full_dps > 0;
  $("dpsLabel").textContent = useFull ? `Full DPS (${s.main_skill || "Main"})` : `Combined DPS (${s.main_skill || "Main"})`;
  $("dpsValue").textContent = fmtNum(useFull ? o.full_dps : o.combined_dps || o.total_dps, 1);
  $("offenceMini").innerHTML = [
    ["Avg Damage", fmtNum(o.average_damage || o.average_hit, 0)],
    ["Speed", `${fmtNum(o.speed, 2)}/s`],
    ["Crit Chance", `${fmtNum(o.crit_chance, 1)}%`],
    ["Crit Multi", `${fmtNum(o.crit_multiplier, 0)}%`],
    ["Hit Chance", `${fmtNum(o.hit_chance, 0)}%`],
    ["Cost", o.life_cost > 0 ? `${fmtNum(o.life_cost)} Life` : `${fmtNum(o.mana_cost)} Mana`],
  ]
    .map(([k, v]) => `<div class="mini-item"><span>${k}</span><span>${v}</span></div>`)
    .join("");

  // Resources
  const spiritPct = r.spirit > 0 ? Math.max(0, Math.min(100, (r.spirit_unreserved / r.spirit) * 100)) : 0;
  $("resourceBars").innerHTML = [
    { label: "Life", val: `${fmtNum(r.life_unreserved)} / ${fmtNum(r.life)}`, pct: r.life ? (r.life_unreserved / r.life) * 100 : 0, color: "var(--life)" },
    { label: "Energy Shield", val: fmtNum(r.energy_shield), pct: r.energy_shield > 0 ? 100 : 0, color: "var(--es)" },
    { label: "Mana", val: `${fmtNum(r.mana_unreserved)} / ${fmtNum(r.mana)}`, pct: r.mana ? (r.mana_unreserved / r.mana) * 100 : 0, color: "var(--mana)" },
    { label: "Spirit (Unreserved)", val: `${fmtNum(r.spirit_unreserved)} / ${fmtNum(r.spirit)}`, pct: spiritPct, color: "var(--spirit)" },
  ]
    .map(
      (b) => `
    <div class="res-bar-row">
      <div class="res-bar-head"><span>${b.label}</span><strong style="color:${b.color}">${b.val}</strong></div>
      <div class="bar-track"><div class="bar-fill" style="width:${b.pct}%;background:${b.color}"></div></div>
    </div>`
    )
    .join("");

  // Resistances
  const resItems = [
    { name: "Fire", val: res.fire, max: res.fire_max, over: res.fire_overcap, col: "var(--fire)" },
    { name: "Cold", val: res.cold, max: res.cold_max, over: res.cold_overcap, col: "var(--cold)" },
    { name: "Light", val: res.lightning, max: res.lightning_max, over: res.lightning_overcap, col: "var(--lightning)" },
    { name: "Chaos", val: res.chaos_inoculation ? "CI" : res.chaos, max: res.chaos_max, over: res.chaos_overcap, col: "var(--chaos)", isChaos: true },
  ];
  $("resGrid").innerHTML = resItems
    .map((x) => {
      const uncapped = !x.isChaos && typeof x.val === "number" && x.val < x.max;
      return `<div class="res-pill ${uncapped ? "uncapped" : ""}">
        <div class="r-lbl" style="color:${x.col}">${x.name}</div>
        <div class="r-val" style="color:${x.col}">${x.val === "CI" ? "CI" : x.val + "%"}</div>
        <div class="r-cap">${x.val === "CI" ? "Immune" : x.over > 0 ? `+${x.over}%` : `cap ${x.max}%`}</div>
      </div>`;
    })
    .join("");

  // Defences & Max Hits
  $("defenceList").innerHTML = [
    ["Effective Hit Pool", fmtNum(d.total_ehp)],
    ["Armour / PDR", `${fmtNum(d.armour)} (${fmtNum(d.phys_damage_reduction)}%)`],
    ["Evasion / Evade", `${fmtNum(d.evasion)} (${fmtNum(d.evade_chance)}%)`],
    ["Deflect Chance", `${fmtNum(d.deflect_chance)}%`],
    ["Block / Spell Block", `${fmtNum(d.block_chance)}% / ${fmtNum(d.spell_block_chance)}%`],
    ["Movement Speed", `${d.movement_speed_mod_pct >= 0 ? "+" : ""}${fmtNum(d.movement_speed_mod_pct, 1)}%`],
  ]
    .map(([k, v]) => `<div class="kv-row"><span>${k}</span><span>${v}</span></div>`)
    .join("");

  $("maxHitGrid").innerHTML = [
    ["Phys", d.phys_max_hit, "#ccc"],
    ["Fire", d.fire_max_hit, "var(--fire)"],
    ["Cold", d.cold_max_hit, "var(--cold)"],
    ["Light", d.lightning_max_hit, "var(--lightning)"],
    ["Chaos", d.chaos_max_hit, "var(--chaos)"],
  ]
    .map(
      ([lbl, val, col]) => `<div class="mh-pill">
        <div class="m-lbl" style="color:${col}">${lbl}</div>
        <div class="m-val">${fmtNum(val)}</div>
      </div>`
    )
    .join("");

  // Attributes
  $("attrRow").innerHTML = [
    ["STR", a.str, a.req_str, "#e87070"],
    ["DEX", a.dex, a.req_dex, "#6bd488"],
    ["INT", a.int, a.req_int, "#6db0f7"],
  ]
    .map(
      ([lbl, val, req, col]) => `<div class="attr-box">
        <div class="a-val" style="color:${col}">${fmtNum(val)}</div>
        <div class="a-req">${lbl} (req ${fmtNum(req)})</div>
      </div>`
    )
    .join("");

  // Warnings
  if (stats.warnings && stats.warnings.length > 0) {
    $("warningsCard").classList.remove("hidden");
    $("warningsList").innerHTML = stats.warnings.map((w) => `<li>${w}</li>`).join("");
  } else {
    $("warningsCard").classList.add("hidden");
  }

  renderSkills(skills);
  renderItems(items);
  renderConfig(config);
}

/* ======================== SKILLS TAB ======================== */
function renderSkills(skills) {
  const el = $("skillsList");
  el.innerHTML = "";
  for (const g of skills.socket_groups) {
    const active = g.gems.find((x) => !x.is_support && x.name) || g.gems[0];
    const title = (active && active.name) || g.label || g.source || `Group #${g.index}`;
    const card = document.createElement("div");
    card.className = `skill-card ${g.is_main ? "is-main" : ""}`;
    card.innerHTML = `
      <div class="skill-card-head">
        <div>
          <span class="skill-title">#${g.index} ${title}</span>
          ${g.slot ? `<span class="muted small"> • ${g.slot}</span>` : ""}
          ${g.source ? `<span class="muted small"> (${g.source})</span>` : ""}
        </div>
        <div class="form-actions">
          ${g.is_main ? `<span class="btn btn-sm btn-gold">Main</span>` : `<button class="btn btn-sm" data-setmain="${g.index}">Set Main</button>`}
          <button class="btn btn-sm" data-rank="${g.index}">Rank Supports</button>
        </div>
      </div>
      <div class="gem-chips">
        ${g.gems
          .map(
            (gem) => `<span class="gem-chip ${gem.is_support ? "support-gem" : "active-gem"}">
              ${gem.name || gem.skill_id} <span class="muted">${gem.level}/${gem.quality}%</span>
            </span>`
          )
          .join("")}
      </div>
    `;
    el.appendChild(card);
  }

  el.querySelectorAll("[data-setmain]").forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api("/api/character", { method: "POST", body: JSON.stringify({ main_socket_group: Number(btn.dataset.setmain) }) });
        await refreshState();
      } catch (e) { toast(e.message, true); }
    };
  });

  el.querySelectorAll("[data-rank]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = Number(btn.dataset.rank);
      state.activeSupportGroup = idx;
      $("supportPanelSub").textContent = `Testing all compatible PoE2 supports for Group #${idx}...`;
      $("supportResults").innerHTML = `<div class="muted">Calculating...</div>`;
      try {
        const res = await api("/api/skills/rank-supports", {
          method: "POST",
          body: JSON.stringify({ group_index: idx, limit: 15 }),
        });
        $("supportPanelSub").textContent = `${res.skill}: tested ${res.compatible_supports_tested} compatible supports (metric: ${res.stat})`;
        $("supportResults").innerHTML = res.top_supports
          .map(
            (s) => `<div class="sup-row">
              <div>
                <strong>${s.name}</strong>
                <div class="small muted">Base ${fmtNum(s.base_val, 1)} → ${fmtNum(s.new_val, 1)}</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <span class="${s.delta >= 0 ? "delta-pos" : "delta-neg"}">${s.delta >= 0 ? "+" : ""}${fmtNum(s.delta, 1)} (${s.pct >= 0 ? "+" : ""}${fmtNum(s.pct, 1)}%)</span>
                <button class="btn btn-sm btn-gold" data-addsup="${s.name}">+ Add</button>
              </div>
            </div>`
          )
          .join("");
        $("supportResults").querySelectorAll("[data-addsup]").forEach((b) => {
          b.onclick = async () => {
            try {
              await api("/api/skills/modify", {
                method: "POST",
                body: JSON.stringify({ action: "update", group_index: idx, add_gems: [b.dataset.addsup] }),
              });
              toast(`Added ${b.dataset.addsup} to Group #${idx}`);
              await refreshState();
            } catch (e) { toast(e.message, true); }
          };
        });
      } catch (e) {
        $("supportResults").innerHTML = `<div class="delta-neg">${e.message}</div>`;
      }
    };
  });
}

/* ======================== ITEMS TAB (POE2 PAPER-DOLL) ======================== */
function itemHeadlineMetric(it) {
  if (!it) return "";
  if (it.weapon && it.weapon.total_dps > 0) {
    return `${fmtNum(it.weapon.total_dps, 1)} DPS • ${fmtNum(it.weapon.attack_rate, 2)} APS`;
  }
  if (it.armour) {
    const parts = [];
    if (it.armour.armour > 0) parts.push(`${fmtNum(it.armour.armour)} AR`);
    if (it.armour.evasion > 0) parts.push(`${fmtNum(it.armour.evasion)} EV`);
    if (it.armour.energy_shield > 0) parts.push(`${fmtNum(it.armour.energy_shield)} ES`);
    if (it.armour.block_chance > 0) parts.push(`${fmtNum(it.armour.block_chance)}% Block`);
    return parts.join(" • ");
  }
  return it.quality > 0 ? `Quality +${it.quality}%` : "";
}

function renderGearSlotBox(slotName, displayLabel, areaClass, itemBySlot) {
  const it = itemBySlot.get(slotName);
  const selected = state.selectedSlot === slotName;
  if (!it) {
    return `<div class="gear-slot empty ${areaClass} ${selected ? "selected" : ""}" data-slot="${slotName}">
      <div class="gs-head"><span class="gs-slot">${displayLabel}</span></div>
      <div class="gs-base">Empty</div>
    </div>`;
  }
  const shortName = it.title || it.name.split(",")[0] || it.base_name;
  const metric = itemHeadlineMetric(it);
  const runesHtml = (it.runes || []).length
    ? `<div class="gs-runes">${it.runes.map((r) => `<span class="rune-pip">${r.replace(" Rune", "")}</span>`).join("")}</div>`
    : "";
  return `<div class="gear-slot rarity-${it.rarity || "NORMAL"} ${areaClass} ${selected ? "selected" : ""}" data-slot="${slotName}">
    <div>
      <div class="gs-head">
        <span class="gs-slot">${displayLabel}</span>
        ${it.corrupted ? `<span style="color:#e05252;font-size:9px;font-weight:700">CORR</span>` : ""}
      </div>
      <div class="gs-name">${shortName}</div>
      ${it.base_name && it.base_name !== shortName ? `<div class="gs-base">${it.base_name}</div>` : ""}
    </div>
    <div>
      ${metric ? `<div class="gs-metric">${metric}</div>` : ""}
      ${runesHtml}
    </div>
  </div>`;
}

function renderItemInspector(itemBySlot) {
  const el = $("itemInspector");
  const it = itemBySlot.get(state.selectedSlot);
  if (!it) {
    el.className = "inspector-card";
    el.innerHTML = `<div class="insp-header"><div class="insp-slot-tag">${state.selectedSlot}</div><div class="insp-base">Empty Slot</div></div>
      <div class="muted small" style="text-align:center">Paste an item below to equip or compare into ${state.selectedSlot}.</div>`;
    return;
  }
  const props = [];
  if (it.quality > 0) props.push(`<span>Quality: <strong>+${it.quality}%</strong></span>`);
  if (it.item_level) props.push(`<span>iLvl: <strong>${it.item_level}</strong></span>`);
  if (it.weapon && it.weapon.total_dps > 0) {
    props.push(`<span>Total DPS: <strong>${fmtNum(it.weapon.total_dps, 1)}</strong></span>`);
    if (it.weapon.phys_dps > 0) props.push(`<span>Phys: <strong>${fmtNum(it.weapon.phys_dps, 1)}</strong></span>`);
    if (it.weapon.ele_dps > 0) props.push(`<span>Ele: <strong>${fmtNum(it.weapon.ele_dps, 1)}</strong></span>`);
    props.push(`<span>APS: <strong>${fmtNum(it.weapon.attack_rate, 2)}</strong></span>`);
    props.push(`<span>Crit: <strong>${fmtNum(it.weapon.crit_chance, 2)}%</strong></span>`);
  }
  if (it.armour) {
    if (it.armour.armour > 0) props.push(`<span>Armour: <strong>${fmtNum(it.armour.armour)}</strong></span>`);
    if (it.armour.evasion > 0) props.push(`<span>Evasion: <strong>${fmtNum(it.armour.evasion)}</strong></span>`);
    if (it.armour.energy_shield > 0) props.push(`<span>ES: <strong>${fmtNum(it.armour.energy_shield)}</strong></span>`);
    if (it.armour.block_chance > 0) props.push(`<span>Block: <strong>${fmtNum(it.armour.block_chance)}%</strong></span>`);
  }
  if (it.requirements && (it.requirements.level || it.requirements.str || it.requirements.dex || it.requirements.int)) {
    const reqs = [];
    if (it.requirements.level) reqs.push(`Lvl ${it.requirements.level}`);
    if (it.requirements.str) reqs.push(`${it.requirements.str} Str`);
    if (it.requirements.dex) reqs.push(`${it.requirements.dex} Dex`);
    if (it.requirements.int) reqs.push(`${it.requirements.int} Int`);
    props.push(`<span>Req: <strong>${reqs.join(", ")}</strong></span>`);
  }
  const runesBlock = (it.runes || []).length
    ? `<div class="gs-runes" style="justify-content:center;margin-bottom:7px">${it.runes.map((r) => `<span class="rune-pip">${r}</span>`).join("")}</div>`
    : "";
  const modsHtml = (it.mods || [])
    .map((m) => `<div class="mod-${m.kind}">${m.line}</div>`)
    .join("");

  el.className = `inspector-card rarity-${it.rarity || "NORMAL"}`;
  el.innerHTML = `
    <div class="insp-header">
      <div class="insp-slot-tag">${it.slot} • ${it.rarity || "NORMAL"}${it.corrupted ? " • CORRUPTED" : ""}</div>
      <div class="insp-title">${it.title || it.name.split(",")[0]}</div>
      ${it.base_name ? `<div class="insp-base">${it.base_name}</div>` : ""}
    </div>
    ${props.length ? `<div class="insp-props">${props.join("")}</div>` : ""}
    ${runesBlock}
    <div class="insp-mods">${modsHtml || '<span class="muted">No modifiers</span>'}</div>
    <div class="insp-actions">
      <button class="btn btn-sm" id="btnCopyItemRaw">Copy Item Text</button>
      <button class="btn btn-sm btn-gold" id="btnTargetCompareSlot">Compare Against Slot</button>
    </div>
  `;
  $("btnCopyItemRaw").onclick = async () => {
    await navigator.clipboard.writeText(it.raw || "");
    toast(`Copied ${it.name} text!`);
  };
  $("btnTargetCompareSlot").onclick = () => {
    const sel = $("cmpSlot");
    if ([...sel.options].some((o) => o.value === it.slot)) sel.value = it.slot;
    $("cmpRawText").focus();
    toast(`Compare target set to ${it.slot}`);
  };
}

function renderItems(items) {
  const itemBySlot = new Map();
  for (const it of items.equipped || []) {
    itemBySlot.set(it.slot, it);
  }
  if (!itemBySlot.has(state.selectedSlot) && items.equipped && items.equipped.length > 0) {
    state.selectedSlot = items.equipped[0].slot;
  }

  // Update Weapon Set buttons
  document.querySelectorAll("#wsetSwitcher [data-wset]").forEach((btn) => {
    const ws = Number(btn.dataset.wset);
    btn.classList.toggle("btn-gold", ws === state.weaponSet);
    btn.onclick = () => {
      state.weaponSet = ws;
      const w1 = ws === 1 ? "Weapon 1" : ws === 2 ? "Weapon 1 Swap" : "Weapon 1 Set 3";
      if (itemBySlot.has(w1)) state.selectedSlot = w1;
      renderItems(state.data.items);
    };
  });

  const w1Slot = state.weaponSet === 1 ? "Weapon 1" : state.weaponSet === 2 ? "Weapon 1 Swap" : "Weapon 1 Set 3";
  const w2Slot = state.weaponSet === 1 ? "Weapon 2" : state.weaponSet === 2 ? "Weapon 2 Swap" : "Weapon 2 Set 3";

  const slots = [
    [w1Slot, `Weapon 1 (Set ${state.weaponSet})`, "slot-w1"],
    [w2Slot, `Weapon 2 (Set ${state.weaponSet})`, "slot-w2"],
    ["Helmet", "Helmet", "slot-helm"],
    ["Body Armour", "Body Armour", "slot-body"],
    ["Amulet", "Amulet", "slot-amu"],
    ["Ring 1", "Ring 1", "slot-ring1"],
    ["Ring 2", "Ring 2", "slot-ring2"],
    ["Gloves", "Gloves", "slot-glv"],
    ["Belt", "Belt", "slot-belt"],
    ["Boots", "Boots", "slot-bts"],
  ];

  $("paperdollGrid").innerHTML = slots
    .map(([slot, lbl, cls]) => renderGearSlotBox(slot, lbl, cls, itemBySlot))
    .join("");

  // Flasks & Charms + optional Ring 3
  const traySlots = [];
  if (itemBySlot.has("Ring 3")) traySlots.push(["Ring 3", "Ring 3"]);
  for (const s of ["Flask 1", "Flask 2", "Charm 1", "Charm 2", "Charm 3", "Charm 4", "Charm 5", "Charm 6"]) {
    if (itemBySlot.has(s) || s.startsWith("Flask") || s === "Charm 1") {
      traySlots.push([s, s]);
    }
  }
  $("flaskCharmTray").innerHTML = traySlots
    .map(([slot, lbl]) => renderGearSlotBox(slot, lbl, "", itemBySlot))
    .join("");

  // Jewels
  const jewels = (items.equipped || []).filter((it) => it.jewel_node_id || (it.slot || "").startsWith("Jewel"));
  $("jewelTray").innerHTML = jewels.length
    ? jewels.map((it) => renderGearSlotBox(it.slot, it.slot, "", itemBySlot)).join("")
    : `<div class="muted small">No socketed passive jewels.</div>`;

  // Bind click handlers across all gear slots
  document.querySelectorAll("#tab-items .gear-slot").forEach((el) => {
    el.onclick = () => {
      state.selectedSlot = el.dataset.slot;
      renderItems(state.data.items);
    };
  });

  renderItemInspector(itemBySlot);
}

/* ======================== CONFIG TAB ======================== */
function renderConfig(config) {
  const inp = config.active_inputs || {};
  $("cfgBoss").value = inp.enemyIsBoss || "None";
  $("cfgRage").value = inp.multiplierRage ?? "";
  $("cfgDistance").value = inp.enemyDistance ?? "";
  $("cfgScavenged").value = inp.scavengedPlatingStacks ?? "";
  $("cfgWindDancer").value = inp.windDancerStacks ?? "";
  $("cfgArmourBroken").checked = !!inp.conditionEnemyArmourBroken;
  $("cfgMomentum").checked = !!inp.momentumDamage;
  $("cfgEmpowered").checked = !!inp.conditionEmpowered;
  $("cfgLeechingLife").checked = !!inp.conditionLeechingLife;
  $("cfgMaimed").checked = !!inp.conditionEnemyMaimed;
  $("cfgOnslaught").checked = !!inp.buffOnslaught;
  $("cfgIntimidated").checked = !!inp.conditionEnemyIntimidated;
  $("cfgBleeding").checked = !!inp.conditionEnemyBleeding;
  $("cfgShocked").checked = !!inp.conditionEnemyShocked;
  $("cfgIgnited").checked = !!inp.conditionEnemyIgnited;
  $("cfgPowerCharges").checked = !!inp.usePowerCharges;
  $("cfgFrenzyCharges").checked = !!inp.useFrenzyCharges;
  $("cfgEnduranceCharges").checked = !!inp.useEnduranceCharges;
  $("cfgKilledRecently").checked = !!inp.conditionKilledRecently;
  $("cfgCustomMods").value = config.custom_mods || "";
}

/* ======================== PASSIVE TREE CANVAS ======================== */
function worldToScreen(wx, wy, canvas) {
  return {
    x: (wx - state.cam.x) * state.cam.scale + canvas.width / 2,
    y: (wy - state.cam.y) * state.cam.scale + canvas.height / 2,
  };
}

function screenToWorld(sx, sy, canvas) {
  return {
    x: (sx - canvas.width / 2) / state.cam.scale + state.cam.x,
    y: (sy - canvas.height / 2) / state.cam.scale + state.cam.y,
  };
}

function fitTree(allocatedOnly = true) {
  if (!state.graph) return;
  const canvas = $("treeCanvas");
  const nodes = allocatedOnly ? state.graph.nodes.filter((n) => n.alloc) : state.graph.nodes;
  const list = nodes.length > 0 ? nodes : state.graph.nodes;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const n of list) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.y > maxY) maxY = n.y;
  }
  const pad = allocatedOnly ? 1600 : 800;
  const w = Math.max(1000, maxX - minX + pad * 2);
  const h = Math.max(1000, maxY - minY + pad * 2);
  state.cam.x = (minX + maxX) / 2;
  state.cam.y = (minY + maxY) / 2;
  state.cam.scale = Math.min(canvas.width / w, canvas.height / h);
  drawTree();
}

function drawTree() {
  const canvas = $("treeCanvas");
  if (!state.graph || !canvas.width) return;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const q = state.searchQuery.trim().toLowerCase();
  const s = state.cam.scale;

  // Draw edges
  ctx.lineWidth = Math.max(1, s * 22);
  for (const [idA, idB] of state.graph.edges) {
    const a = state.nodeById.get(idA);
    const b = state.nodeById.get(idB);
    if (!a || !b) continue;
    const pA = worldToScreen(a.x, a.y, canvas);
    const pB = worldToScreen(b.x, b.y, canvas);
    if (
      (pA.x < -50 && pB.x < -50) || (pA.x > canvas.width + 50 && pB.x > canvas.width + 50) ||
      (pA.y < -50 && pB.y < -50) || (pA.y > canvas.height + 50 && pB.y > canvas.height + 50)
    ) continue;

    if (a.alloc && b.alloc) {
      ctx.strokeStyle = (a.ws || b.ws) ? "#43d1be" : "#dfb86b";
      ctx.lineWidth = Math.max(2, s * 42);
    } else {
      ctx.strokeStyle = "#263047";
      ctx.lineWidth = Math.max(0.8, s * 16);
    }
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.stroke();
  }

  // Draw nodes
  for (const n of state.graph.nodes) {
    const p = worldToScreen(n.x, n.y, canvas);
    if (p.x < -30 || p.x > canvas.width + 30 || p.y < -30 || p.y > canvas.height + 30) continue;

    let baseR = 45;
    if (n.t === "K") baseR = 115;
    else if (n.t === "N") baseR = 82;
    else if (n.t === "J") baseR = 90;
    else if (n.t === "C" || n.t === "A") baseR = 120;
    const r = Math.max(2.2, baseR * s);

    const matched = q && (n.dn.toLowerCase().includes(q) || (n.sd || []).some((l) => l.toLowerCase().includes(q)));
    const heat = state.heatById.get(n.id);

    ctx.beginPath();
    if (n.t === "K") {
      ctx.moveTo(p.x, p.y - r * 1.15);
      ctx.lineTo(p.x + r * 1.15, p.y);
      ctx.lineTo(p.x, p.y + r * 1.15);
      ctx.lineTo(p.x - r * 1.15, p.y);
      ctx.closePath();
    } else {
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    }

    if (n.alloc) {
      ctx.fillStyle = n.ws ? "#43d1be" : n.t === "K" ? "#ff9b42" : "#f2c45a";
    } else if (heat) {
      ctx.fillStyle = "#49d17d";
    } else if (n.t === "K") {
      ctx.fillStyle = "#5c3420";
    } else if (n.t === "N") {
      ctx.fillStyle = "#2b3752";
    } else if (n.t === "J") {
      ctx.fillStyle = "#1c4352";
    } else {
      ctx.fillStyle = "#1a2233";
    }
    ctx.fill();

    ctx.lineWidth = n.alloc ? Math.max(1.5, r * 0.25) : 1;
    ctx.strokeStyle = n.alloc ? "#fff2c6" : n.t === "K" ? "#e87a3d" : n.t === "N" ? "#7b8fb8" : "#384666";
    ctx.stroke();

    if (matched || heat || (state.hoveredNode && state.hoveredNode.id === n.id)) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = matched ? "#38e8ff" : heat ? "#49d17d" : "#ffffff";
      ctx.stroke();
    }
  }
}

function setupTreeCanvas() {
  const canvas = $("treeCanvas");
  const resize = () => {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = Math.max(300, Math.floor(rect.width));
    canvas.height = Math.max(300, Math.floor(rect.height));
    drawTree();
  };
  new ResizeObserver(resize).observe(canvas.parentElement);

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const before = screenToWorld(mx, my, canvas);
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    state.cam.scale = Math.max(0.012, Math.min(0.35, state.cam.scale * factor));
    const after = screenToWorld(mx, my, canvas);
    state.cam.x += before.x - after.x;
    state.cam.y += before.y - after.y;
    drawTree();
  }, { passive: false });

  canvas.addEventListener("mousedown", (e) => {
    state.dragging = true;
    state.dragMoved = false;
    state.dragStart = { x: e.clientX, y: e.clientY, cx: state.cam.x, cy: state.cam.y };
  });

  window.addEventListener("mouseup", () => { state.dragging = false; });

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (state.dragging) {
      const dx = e.clientX - state.dragStart.x;
      const dy = e.clientY - state.dragStart.y;
      if (Math.hypot(dx, dy) > 4) state.dragMoved = true;
      state.cam.x = state.dragStart.cx - dx / state.cam.scale;
      state.cam.y = state.dragStart.cy - dy / state.cam.scale;
      drawTree();
      return;
    }

    if (!state.graph) return;
    const w = screenToWorld(mx, my, canvas);
    const hitR = 130 / Math.max(0.5, state.cam.scale * 20);
    let closest = null, bestD = hitR * hitR;
    for (const n of state.graph.nodes) {
      const dx = n.x - w.x, dy = n.y - w.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) { bestD = d2; closest = n; }
    }
    state.hoveredNode = closest;
    const tt = $("treeTooltip");
    if (closest) {
      const heat = state.heatById.get(closest.id);
      const typeName = { K: "Keystone", N: "Notable", S: "Passive", J: "Jewel Socket", C: "Class Start", A: "Ascendancy Start" }[closest.t] || "Passive";
      tt.innerHTML = `
        <div class="tt-name">${closest.dn || "Node " + closest.id}</div>
        <div class="tt-sub">${typeName}${closest.asc ? " • " + closest.asc : ""} • ${closest.alloc ? "Allocated" : `Path: ${closest.pd ?? "?"} pts`}</div>
        <div class="tt-stats">${(closest.sd || []).join("<br/>") || "<em>No stats</em>"}</div>
        ${heat ? `<div class="tt-heat">${heat.stat}: ${heat.delta >= 0 ? "+" : ""}${fmtNum(heat.delta, 1)} (${heat.per_point_pct >= 0 ? "+" : ""}${fmtNum(heat.per_point_pct, 2)}%/pt over ${heat.point_cost} pts)</div>` : ""}
      `;
      tt.style.left = `${Math.min(canvas.width - 320, mx + 14)}px`;
      tt.style.top = `${Math.min(canvas.height - 140, my + 14)}px`;
      tt.classList.remove("hidden");
    } else {
      tt.classList.add("hidden");
    }
    drawTree();
  });

  canvas.addEventListener("click", async () => {
    if (state.dragMoved || !state.hoveredNode) return;
    const n = state.hoveredNode;
    if (n.t === "C" || n.t === "A") return;
    try {
      const payload = n.alloc ? { deallocate: [n.id] } : { allocate: [n.id] };
      const res = await api("/api/tree/modify", { method: "POST", body: JSON.stringify(payload) });
      state.data.stats = res.stats;
      loadGraphData(res.graph, false);
      renderState();
      toast(`${n.alloc ? "Deallocated" : "Allocated"} ${n.dn}`);
    } catch (e) { toast(e.message, true); }
  });
}

function loadGraphData(graph, recenter = true) {
  state.graph = graph;
  state.nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  if (recenter) fitTree(true);
  else drawTree();
}

async function runNodeEval(stat) {
  $("evalPanel").classList.remove("hidden");
  $("evalPanelTitle").textContent = `Evaluating ${stat || "DPS"}...`;
  $("evalList").innerHTML = `<div class="muted small" style="padding:8px">Simulating nearby notables &amp; keystones...</div>`;
  try {
    const res = await api("/api/tree/evaluate", {
      method: "POST",
      body: JSON.stringify({ stat, max_distance: 8, limit: 15 }),
    });
    state.heatById = new Map(res.results.map((r) => [r.id, r]));
    const prettyStat = { CombinedDPS: "Combined DPS", FullDPS: "Full DPS", TotalDPS: "Hit DPS", TotalEHP: "Total EHP", Life: "Life" }[res.stat] || res.stat;
    $("evalPanelTitle").textContent = `Top ${prettyStat} Nodes / pt`;
    $("evalList").innerHTML = res.results
      .map(
        (r) => `<div class="eval-row" data-focusnode="${r.id}">
          <div class="eval-row-top">
            <span>${r.name}</span>
            <span class="${r.delta >= 0 ? "delta-pos" : "delta-neg"}">${r.per_point_pct >= 0 ? "+" : ""}${fmtNum(r.per_point_pct, 2)}%/pt</span>
          </div>
          <div class="eval-row-sub">${r.point_cost} pts • Total: ${r.delta >= 0 ? "+" : ""}${fmtNum(r.delta, 1)} (${r.pct >= 0 ? "+" : ""}${fmtNum(r.pct, 1)}%)</div>
        </div>`
      )
      .join("");
    $("evalList").querySelectorAll("[data-focusnode]").forEach((row) => {
      row.onclick = () => {
        const node = state.nodeById.get(Number(row.dataset.focusnode));
        if (node) {
          state.cam.x = node.x;
          state.cam.y = node.y;
          state.cam.scale = Math.max(state.cam.scale, 0.09);
          drawTree();
        }
      };
    });
    drawTree();
  } catch (e) {
    $("evalList").innerHTML = `<div class="delta-neg">${e.message}</div>`;
  }
}

/* ======================== AUTH & MODALS ======================== */
async function openCharImportModal() {
  $("charImportModal").classList.remove("hidden");
  await refreshAuthModal();
}

async function refreshAuthModal() {
  const st = await api("/api/auth/status");
  if (st.authenticated) {
    $("authStatusBar").innerHTML = `Signed in as <strong style="color:var(--pos)">${st.username || "Path of Exile Account"}</strong> • Refresh token saved locally.`;
    $("authActions").innerHTML = `
      <button class="btn btn-gold" id="btnLoadCharList">Refresh Characters</button>
      <button class="btn" id="btnAuthLogout">Sign Out</button>
    `;
    $("charListSection").classList.remove("hidden");
    $("btnLoadCharList").onclick = loadCharacters;
    $("btnAuthLogout").onclick = async () => {
      await api("/api/auth/logout", { method: "POST" });
      await refreshAuthModal();
    };
    await loadCharacters();
  } else {
    $("authStatusBar").innerHTML = `Not signed in to Path of Exile yet. Click below for one-time PKCE OAuth authorization (localhost:49082).`;
    $("authActions").innerHTML = `<button class="btn btn-gold" id="btnStartOAuth">Authorize with Path of Exile</button>`;
    $("charListSection").classList.add("hidden");
    $("btnStartOAuth").onclick = async () => {
      try {
        const res = await api("/api/auth/start", { method: "POST", body: JSON.stringify({ open_browser: true }) });
        $("authStatusBar").innerHTML = `Waiting for browser authorization... <a href="${res.auth_url}" target="_blank" style="color:var(--gold)">Open Auth Link</a>`;
        const poll = setInterval(async () => {
          const cur = await api("/api/auth/status");
          if (cur.authenticated) {
            clearInterval(poll);
            toast("Path of Exile authorization complete!");
            await refreshAuthModal();
          } else if (cur.pending_flow_state === "error") {
            clearInterval(poll);
            toast(cur.pending_flow_error || "Auth failed", true);
          }
        }, 1500);
      } catch (e) { toast(e.message, true); }
    };
  }
}

async function loadCharacters() {
  $("charList").innerHTML = `<div class="muted small">Fetching PoE2 characters...</div>`;
  try {
    const res = await api("/api/auth/characters?realm=poe2");
    $("charList").innerHTML = (res.characters || [])
      .map(
        (c) => `<div class="char-row">
          <div>
            <strong>${c.name}</strong>
            <div class="small muted">Lvl ${c.level} ${c.class} • ${c.league}</div>
          </div>
          <button class="btn btn-sm btn-gold" data-impchar="${c.name}">Import</button>
        </div>`
      )
      .join("") || `<div class="muted small">No PoE2 characters returned.</div>`;
    $("charList").querySelectorAll("[data-impchar]").forEach((btn) => {
      btn.onclick = () => doImportCharacter(btn.dataset.impchar);
    });
  } catch (e) {
    $("charList").innerHTML = `<div class="delta-neg small">${e.message}</div>`;
  }
}

async function doImportCharacter(charName) {
  toast(`Importing ${charName} from PoE2 API...`);
  try {
    await api("/api/auth/import-character", {
      method: "POST",
      body: JSON.stringify({ character_name: charName, realm: "poe2" }),
    });
    $("charImportModal").classList.add("hidden");
    await refreshAll();
    toast(`Loaded ${charName}!`);
  } catch (e) { toast(e.message, true); }
}

/* ======================== BOOTSTRAP & EVENTS ======================== */
async function refreshState() {
  state.data = await api("/api/state");
  renderState();
}

async function refreshAll() {
  const [st, graph] = await Promise.all([api("/api/state"), api("/api/tree/graph")]);
  state.data = st;
  renderState();
  loadGraphData(graph, true);
}

document.addEventListener("DOMContentLoaded", () => {
  // Tabs
  document.querySelectorAll(".tab").forEach((t) => {
    t.onclick = () => {
      document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((x) => x.classList.remove("active"));
      t.classList.add("active");
      $("tab-" + t.dataset.tab).classList.add("active");
      if (t.dataset.tab === "tree") drawTree();
    };
  });

  // Modal close buttons
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.onclick = () => $(btn.dataset.close).classList.add("hidden");
  });

  $("mainSkillSelect").onchange = async (e) => {
    await api("/api/character", { method: "POST", body: JSON.stringify({ main_socket_group: Number(e.target.value) }) });
    await refreshState();
  };

  $("btnOpenCharImport").onclick = openCharImportModal;
  $("btnImportManualChar").onclick = () => {
    const name = $("manualCharName").value.trim();
    if (name) doImportCharacter(name);
  };

  $("btnOpenCodeModal").onclick = () => {
    $("codeModalTitle").textContent = "Import PoB Code or pobb.in / poe.ninja URL";
    $("importUrlInput").classList.remove("hidden");
    $("importUrlInput").value = "";
    $("codeTextarea").value = "";
    $("codeModal").classList.remove("hidden");
  };

  $("btnExportCode").onclick = async () => {
    try {
      const res = await api("/api/build/export");
      $("codeModalTitle").textContent = `Exported PoB Share Code — ${res.build_name}`;
      $("importUrlInput").classList.add("hidden");
      $("codeTextarea").value = res.pob_code;
      $("codeModal").classList.remove("hidden");
    } catch (e) { toast(e.message, true); }
  };

  $("btnCopyCode").onclick = async () => {
    await navigator.clipboard.writeText($("codeTextarea").value);
    toast("Copied PoB share code to clipboard!");
  };

  $("btnDoImportCode").onclick = async () => {
    try {
      await api("/api/build/import", {
        method: "POST",
        body: JSON.stringify({
          url: $("importUrlInput").value.trim() || null,
          pob_code: $("codeTextarea").value.trim() || null,
        }),
      });
      $("codeModal").classList.add("hidden");
      await refreshAll();
      toast("Imported build!");
    } catch (e) { toast(e.message, true); }
  };

  // Tree controls
  setupTreeCanvas();
  $("treeSearch").oninput = (e) => { state.searchQuery = e.target.value; drawTree(); };
  $("btnFitAlloc").onclick = () => fitTree(true);
  $("btnFitAll").onclick = () => fitTree(false);
  $("btnEvalDPS").onclick = () => runNodeEval(null);
  $("btnEvalEHP").onclick = () => runNodeEval("TotalEHP");
  $("btnEvalLife").onclick = () => runNodeEval("Life");
  $("btnClearEval").onclick = () => { state.heatById.clear(); $("evalPanel").classList.add("hidden"); drawTree(); };
  $("btnCloseEval").onclick = () => $("evalPanel").classList.add("hidden");

  // Item compare / add
  $("btnCompareItem").onclick = async () => {
    $("compareResult").innerHTML = `<div class="muted small">Comparing...</div>`;
    try {
      const res = await api("/api/items/compare", {
        method: "POST",
        body: JSON.stringify({
          raw_text: $("cmpRawText").value.trim() || null,
          unique_name: $("cmpUniqueName").value.trim() || null,
          slot_name: $("cmpSlot").value || null,
        }),
      });
      const c = res.comparison;
      const row = (lbl, obj) => {
        if (!obj || (obj.delta === 0 && lbl !== "DPS")) return "";
        const cls = obj.delta > 0 ? "delta-pos" : obj.delta < 0 ? "delta-neg" : "muted";
        return `<div class="kv-row"><span>${lbl}</span><span class="${cls}">${obj.delta >= 0 ? "+" : ""}${fmtNum(obj.delta, 1)} (${obj.pct >= 0 ? "+" : ""}${fmtNum(obj.pct, 1)}%)</span></div>`;
      };
      $("compareResult").innerHTML = `
        <div class="small muted">Slot: <strong>${res.slot}</strong> (${res.current_item} → ${res.candidate_item})</div>
        ${row("DPS", c.dps)}
        ${row("Total EHP", c.total_ehp)}
        ${row("Life", c.life)}
        ${row("Energy Shield", c.energy_shield)}
        ${row("Spirit", c.spirit)}
        ${row("Fire Res", c.fire_res)}
        ${row("Cold Res", c.cold_res)}
        ${row("Lightning Res", c.lightning_res)}
        ${row("Chaos Res", c.chaos_res)}
      `;
    } catch (e) { $("compareResult").innerHTML = `<div class="delta-neg small">${e.message}</div>`; }
  };

  $("btnEquipNewItem").onclick = async () => {
    try {
      await api("/api/items/add", {
        method: "POST",
        body: JSON.stringify({
          raw_text: $("cmpRawText").value.trim() || null,
          unique_name: $("cmpUniqueName").value.trim() || null,
          slot_name: $("cmpSlot").value || null,
          equip: true,
        }),
      });
      await refreshState();
      toast("Equipped item and recalculated!");
    } catch (e) { toast(e.message, true); }
  };

  // Config
  $("btnApplyConfig").onclick = async () => {
    const numOrNull = (id) => ($(id).value !== "" ? Number($(id).value) : null);
    try {
      await api("/api/config", {
        method: "POST",
        body: JSON.stringify({
          inputs: {
            enemyIsBoss: $("cfgBoss").value === "None" ? "" : $("cfgBoss").value,
            multiplierRage: numOrNull("cfgRage"),
            enemyDistance: numOrNull("cfgDistance"),
            scavengedPlatingStacks: numOrNull("cfgScavenged"),
            windDancerStacks: numOrNull("cfgWindDancer"),
            conditionEnemyArmourBroken: $("cfgArmourBroken").checked,
            momentumDamage: $("cfgMomentum").checked,
            conditionEmpowered: $("cfgEmpowered").checked,
            conditionLeechingLife: $("cfgLeechingLife").checked,
            conditionEnemyMaimed: $("cfgMaimed").checked,
            buffOnslaught: $("cfgOnslaught").checked,
            conditionEnemyIntimidated: $("cfgIntimidated").checked,
            conditionEnemyBleeding: $("cfgBleeding").checked,
            conditionEnemyShocked: $("cfgShocked").checked,
            conditionEnemyIgnited: $("cfgIgnited").checked,
            usePowerCharges: $("cfgPowerCharges").checked,
            useFrenzyCharges: $("cfgFrenzyCharges").checked,
            useEnduranceCharges: $("cfgEnduranceCharges").checked,
            conditionKilledRecently: $("cfgKilledRecently").checked,
          },
          custom_mods: $("cfgCustomMods").value,
        }),
      });
      await refreshState();
      toast("Configuration applied!");
    } catch (e) { toast(e.message, true); }
  };

  refreshAll().catch((e) => toast(e.message, true));
});
