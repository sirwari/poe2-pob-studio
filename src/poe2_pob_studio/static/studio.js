/* Library, timeline, comparison and keyboard controls for the local web session. */
const session = {
  loaded: null, savedAt: null, dirty: false, builds: [],
  history: { entries: [], cursor: -1 },
};

const send = (path, body = {}, method = "POST") => api("/api/" + path, { method, body: JSON.stringify(body) });
const show = id => $(id).classList.remove("hidden");
const hide = id => $(id).classList.add("hidden");
const onClick = (id, action) => { $(id).onclick = () => runAction(action); };

async function runAction(action) {
  try { await action(); }
  catch (error) { toast(error.message, true); }
}

function element(tag, text, cls = "") {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function button(label, action, cls = "btn btn-sm") {
  const node = element("button", label, cls);
  node.onclick = () => runAction(action);
  return node;
}

function describeBuild(b) {
  return [b.name, b.level && "Lv " + b.level, b.class_name,
    b.ascendancy_name !== "None" && b.ascendancy_name, b.main_skill].filter(Boolean).join(" · ");
}

function renderBuildName() {
  const name = session.loaded?.name || state.data?.stats.summary.build_name || "Untitled Build";
  $("charName").textContent = name + (session.dirty ? " • Unsaved" : "");
  $("charName").classList.toggle("unsaved", session.dirty);
  $("libraryCurrent").textContent = "Current · " + $("charName").textContent;
}

async function refreshLibrary() {
  const { builds } = await api("/api/library");
  session.builds = builds;
  const select = $("compareSaved");
  const previous = select.value;
  select.replaceChildren(new Option("Choose a saved build…", ""));
  for (const b of builds) select.add(new Option(describeBuild(b), b.id));
  if (builds.some(b => b.id === previous)) select.value = previous;
  renderLibrary();
}

function requestBuildName(initial) {
  const dialog = $("saveDialog");
  const input = $("saveName");
  dialog.returnValue = "";
  input.value = initial;
  $("cancelSave").onclick = () => dialog.close("cancel");
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      resolve(dialog.returnValue === "save" ? input.value.trim() : null);
    }, { once: true });
    dialog.showModal();
    input.select();
  });
}

let saving = false;
async function saveBuild(asNew = false) {
  if (saving) return;
  saving = true;
  try { await persistBuild(asNew); }
  finally { saving = false; }
}

async function persistBuild(asNew) {
  let response;
  if (session.loaded && !asNew) {
    response = await send("library/" + session.loaded.id, { save_current: true }, "PUT");
  } else {
    const name = await requestBuildName(session.loaded?.name || state.data?.stats.summary.build_name || "");
    if (name === null) return;
    response = await send("library", { name });
  }
  session.loaded = response.build;
  session.savedAt = session.history.entries[session.history.cursor]?.at || null;
  session.dirty = false;
  renderBuildName();
  await refreshLibrary();
  toast("Saved " + session.loaded.name);
}

async function loadedBuild(build) {
  session.loaded = build;
  session.dirty = !build;
  session.savedAt = null;
  $("configQuery").value = "";
  searchConfig();
  clearCompare();
  await refreshAll();
  await syncHistory(false);
  if (build) session.savedAt = session.history.entries[0]?.at;
}

function renderLibrary() {
  const list = $("libraryList");
  const query = $("libraryQuery").value.toLowerCase().trim();
  const builds = session.builds.filter(b => (describeBuild(b) + " " + b.notes).toLowerCase().includes(query));
  if ($("librarySort").value === "name") builds.sort((a, b) => a.name.localeCompare(b.name));
  list.replaceChildren();
  if (!builds.length) list.append(element("p", query ? "No matching builds." : "Save your first build above.", "muted"));
  for (const b of builds) {
    const path = "library/" + b.id;
    const current = session.loaded?.id === b.id;
    const card = element("article", null, "stat-card stack" + (current ? " selected" : ""));
    const details = [describeBuild({ ...b, name: "" }), b.passive_points_used + " passives",
      new Date(b.updated_at).toLocaleString()].join(" · ");
    card.append(element("strong", b.name), element("div", details, "muted small"));
    if (b.notes) card.append(element("div", b.notes, "build-notes"));
    const actions = element("div", null, "toolbar");
    const editor = element("div", null, "stack hidden");
    const name = element("input");
    name.type = "text";
    name.maxLength = 100;
    name.value = b.name;
    name.placeholder = "Build name";
    const notes = element("textarea");
    notes.rows = 3;
    notes.placeholder = "Build notes";
    notes.value = b.notes;
    editor.append(name, notes, button("Save name and notes", async () => {
      const result = await send(path, { name: name.value, notes: notes.value }, "PUT");
      if (current) session.loaded = result.build;
      renderBuildName();
      await refreshLibrary();
    }));
    actions.append(
      button("Load", async () => {
        if (session.dirty && !confirm("Replace the unsaved build with " + b.name + "?")) return;
        await send(path + "/load");
        hide("libraryModal");
        await loadedBuild(b);
        toast("Loaded " + b.name);
      }, "btn btn-sm btn-gold"),
      button("Rename / notes", () => { editor.classList.toggle("hidden"); name.focus(); }),
      button("Duplicate", async () => { await send(path + "/duplicate"); await refreshLibrary(); }),
      button("Delete", async () => {
        if (!confirm("Delete “" + b.name + "” from the library?")) return;
        await send(path, {}, "DELETE");
        if (current) {
          session.loaded = null;
          session.dirty = true;
          renderBuildName();
        }
        await refreshLibrary();
      }, "btn btn-sm delta-neg")
    );
    card.append(actions, editor);
    list.append(card);
  }
}

function delta(value) {
  if (value == null) return element("span", "—", "muted");
  const amount = Number(value);
  return element("span", (amount > 0 ? "+" : "") + fmtNum(amount, Number.isInteger(amount) ? 0 : 1),
    amount > 0 ? "delta-pos" : amount < 0 ? "delta-neg" : "muted");
}

async function syncHistory(edited, timeline = null) {
  const prev = session.history.entries[session.history.cursor];
  const { entries, cursor } = timeline || await api("/api/history");
  session.history = { entries, cursor };
  $("btnUndo").disabled = $("btnReset").disabled = cursor <= 0;
  $("btnRedo").disabled = cursor >= entries.length - 1;
  const list = $("historyList");
  list.replaceChildren();
  if (!entries.length) list.append(element("p", "Edits will appear here.", "muted small"));
  for (const entry of [...entries].reverse()) {
    const row = button("", () => moveHistory("jump", entry.index), "history-row");
    row.classList.toggle("selected", cursor === entry.index);
    row.title = new Date(entry.at).toLocaleString();
    row.append(element("div", entry.label));
    if (entry.index) {
      const line = element("div", null, "history-values");
      line.append("DPS ", delta(entry.deltas.dps), " EHP ", delta(entry.deltas.total_ehp), " Life ", delta(entry.deltas.life));
      row.append(line);
    }
    list.append(row);
  }
  const selected = list.querySelector(".selected");
  if (selected) list.scrollTop = selected.offsetTop - list.clientHeight / 2;
  if (edited) {
    if (session.loaded && !session.savedAt) session.savedAt = entries[0]?.at;
    session.dirty = !session.loaded || session.savedAt !== entries[cursor]?.at;
    const before = prev?.stats || entries[0]?.stats;
    if (before && entries[cursor]) flashChanges(before, entries[cursor].stats);
    renderBuildName();
    $("compareOutput").replaceChildren();
  }
  clearHover();
  state.heatById.clear();
  hide("evalPanel");
  drawTree();
  $("supportResults").replaceChildren();
  $("compareResult").replaceChildren();
}

async function moveHistory(action, index) {
  if ((action === "undo" && $("btnUndo").disabled) || (action === "redo" && $("btnRedo").disabled)) return;
  const timeline = await send("history/" + action, { index });
  await refreshAll(false);
  await syncHistory(true, timeline);
  if ($("configQuery").value) searchConfig();
}

function detail(title) {
  $("detailTitle").textContent = title;
  $("detailBody").replaceChildren();
  show("detailModal");
  return $("detailBody");
}

function bindStats() {
  const o = state.data.stats.offence;
  function bind(node, key, metric) {
    node.dataset.stat = key;
    if (metric) node.dataset.metric = metric;
    node.title = "View " + key + " breakdown";
    node.tabIndex = 0;
    node.setAttribute("role", "button");
    node.onclick = () => runAction(() => breakdown(key));
    node.onkeydown = e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); node.click(); }
    };
  }
  bind($("dpsValue"), o.full_dps > 0 ? "FullDPS" : o.combined_dps ? "CombinedDPS" : "TotalDPS",
    o.full_dps > 0 ? "full_dps" : "dps");
  const rows = [
    ["#resourceBars strong", [["Life", "life"], ["EnergyShield", "energy_shield"]]],
    ["#defenceList .kv-row span:last-child", [["TotalEHP", "total_ehp"], ["Armour", "armour"], ["Evasion", "evasion"]]],
    ["#resGrid .r-val", ["Fire", "Cold", "Lightning", "Chaos"].map(k => [k + "Resist", k.toLowerCase() + "_res"])],
    ["#attrRow .a-val", [["Str"], ["Dex"], ["Int"]]],
  ];
  for (const [selector, keys] of rows) {
    const nodes = document.querySelectorAll(selector);
    keys.forEach((args, i) => bind(nodes[i], ...args));
  }
}

function flashChanges(before, after) {
  document.querySelectorAll(".stat-change").forEach(node => node.remove());
  for (const node of document.querySelectorAll("[data-metric]")) {
    const key = node.dataset.metric;
    const diff = after[key] - before[key];
    if (!Number.isFinite(diff) || !diff) continue;
    const badge = delta(diff);
    badge.classList.add("stat-change");
    node.append(badge);
    setTimeout(() => badge.remove(), 3500);
  }
}

function display(value) {
  if (value == null) return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

async function breakdown(key) {
  const data = await api("/api/stat/breakdown?stat=" + encodeURIComponent(key));
  const body = detail(key + " · " + display(data.value));
  const list = element("ul");
  const lines = data.breakdown;
  if (Array.isArray(lines)) {
    for (const line of lines) list.append(element("li", display(line)));
  } else if (lines && typeof lines === "object") {
    for (const [label, value] of Object.entries(lines)) list.append(element("li", label + " · " + display(value)));
  } else if (lines) list.append(element("li", lines));
  if (list.childElementCount) body.append(list);
  if (data.modifiers?.length) {
    body.append(element("strong", "Modifiers", "section-title"));
    for (const m of data.modifiers) {
      const row = element("div", null, "stat-card");
      row.append(element("strong", [m.name, m.type, display(m.value)].join(" · ")), element("div", m.source, "muted"));
      body.append(row);
    }
  }
  if (!body.childElementCount) body.append(element("p", "No breakdown or modifiers available for this stat.", "muted"));
}

// Import, preview and local fragment links
let inspected = "";

async function codeModal(exporting) {
  const code = exporting ? (await api("/api/build/export")).pob_code : "";
  inspected = "";
  $("codeModalTitle").textContent = exporting ? "Export PoB build" : "Import PoE2 build";
  $("codeTextarea").value = code;
  $("codeTextarea").readOnly = exporting;
  $("buildPreview").textContent = exporting ? "Share links open in a local Studio at this address." :
    "Supports pobb.in, poe.ninja, Pastebin, PoEDB, PoE2DB and Maxroll.";
  $("btnDoImportCode").textContent = "Preview Build";
  $("btnDoImportCode").classList.toggle("hidden", exporting);
  for (const id of ["btnCopyCode", "btnCopyLink"]) $(id).classList.toggle("hidden", !exporting);
  show("codeModal");
  $("codeTextarea").focus();
}

async function importBuild(input) {
  await send("build/import", { input });
  hide("codeModal");
  await loadedBuild(null);
  toast("Imported build");
}

async function previewOrImport() {
  const input = $("codeTextarea").value.trim();
  if (input && inspected === input) return importBuild(input);
  const preview = await send("build/inspect", { input });
  if ($("codeTextarea").value.trim() !== input) return;
  inspected = input;
  $("buildPreview").textContent = describeBuild(preview);
  $("btnDoImportCode").textContent = "Import Build";
}

async function copyBuild(link, code) {
  code ||= (await api("/api/build/export")).pob_code;
  await navigator.clipboard.writeText(link ? location.origin + "/#build=" + encodeURIComponent(code) : code);
  toast(link ? "Copied share link" : "Copied PoB code");
}

async function startSession() {
  const code = new URLSearchParams(location.hash.slice(1)).get("build");
  if (code) {
    try {
      if (!/^[a-zA-Z0-9_+\/-]+=*$/.test(code)) throw new Error("Invalid PoB share link");
      await importBuild(code);
      return;
    } catch (error) {
      toast(error.message, true);
    } finally {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  }
  await refreshAll();
  await syncHistory(false);
  session.dirty = session.history.cursor > 0;
  renderBuildName();
}

// Comparison
const metrics = {
  dps: "DPS", full_dps: "Full DPS", total_ehp: "Effective hit pool", life: "Life",
  energy_shield: "Energy shield", armour: "Armour", evasion: "Evasion", fire_res: "Fire res",
  cold_res: "Cold res", lightning_res: "Lightning res", chaos_res: "Chaos res",
};

function clearCompare() {
  $("compareSaved").value = "";
  $("compareInput").value = "";
  $("compareOutput").replaceChildren();
}

function describeItem(item) {
  if (!item) return "Empty";
  return [item.title || item.name, item.base_name, item.quality && "+" + item.quality + "%",
    item.corrupted && "Corrupted", ...(item.runes || []), ...(item.mods || []).map(m => m.line)]
    .filter(Boolean).join(" · ");
}

async function compareBuild() {
  const library_id = $("compareSaved").value;
  const input = $("compareInput").value.trim();
  if (!input && !library_id) throw new Error("Choose a saved build or paste a target first.");
  const out = $("compareOutput");
  out.replaceChildren();
  const diff = await send("compare", library_id ? { library_id } : { input });
  if ($("compareSaved").value !== library_id || $("compareInput").value.trim() !== input) return;
  const stats = element("div", null, "config-card stack");
  stats.append(element("strong", describeBuild(diff.target)));
  function line(...values) {
    const row = element("div", null, "diff-row");
    row.append(...values.map(v => v instanceof Node ? v : element("span", v)));
    stats.append(row);
  }
  line("Stat", "Current", "Target", "Change");
  for (const [key, label] of Object.entries(metrics)) {
    if (key in diff.deltas) line(label, fmtNum(diff.current_stats[key]), fmtNum(diff.target_stats[key]), delta(diff.deltas[key]));
  }
  out.append(stats);
  function section(title, rows) {
    const block = element("div", null, "config-card stack");
    block.append(element("strong", title, "section-title"));
    if (!rows.length) block.append(element("div", "No changes", "muted"));
    else block.append(...rows);
    out.append(block);
  }
  section("Passive tree", [
    ...diff.tree.added.map(n => element("div", "+ " + n.name + " (#" + n.id + ")", "delta-pos")),
    ...diff.tree.removed.map(n => element("div", "− " + n.name + " (#" + n.id + ")", "delta-neg")),
  ]);
  function change(label, lines) {
    const row = element("div", null, "stack");
    row.append(element("strong", label), ...lines.map(text => element("div", text, "small muted")));
    return row;
  }
  section("Gear", diff.items.map(it => change(it.slot, ["Current: " + describeItem(it.current), "Target: " + describeItem(it.target)])));
  section("Skills", diff.skills.map(g => change(g.label, g.changes)));
}

// Configuration search
let configTimer;
function searchConfig() {
  clearTimeout(configTimer);
  const query = $("configQuery").value.trim();
  $("quickConfig").classList.toggle("hidden", !!query);
  $("configMatches").classList.toggle("hidden", !query);
  if (!query) return;
  $("configMatches").textContent = "Searching…";
  configTimer = setTimeout(() => runAction(async () => {
    const result = await api("/api/config/options?limit=100&search=" + encodeURIComponent(query));
    if (query !== $("configQuery").value.trim()) return;
    const matches = $("configMatches");
    matches.replaceChildren();
    if (!result.matching_options.length) matches.textContent = "No matching options.";
    for (const option of result.matching_options) {
      const row = element("div", null, "toolbar stat-card");
      const label = element("label", option.label || option.var);
      if (option.label) label.append(element("div", option.var, "muted small"));
      const value = option.current_value ?? result.active_inputs[option.var];
      const choices = typeof value === "boolean" && !option.options?.length ? [true, false] : option.options;
      const control = element(choices?.length ? "select" : "input");
      control.id = "option-" + option.var;
      label.htmlFor = control.id;
      if (choices?.length) {
        control.add(new Option("Default", ""));
        for (const choice of choices) {
          const object = choice !== null && typeof choice === "object";
          const val = object ? choice.val : choice;
          const item = new Option((object && choice.label) || display(val), JSON.stringify(val));
          item.selected = val === value;
          control.add(item);
        }
      } else {
        control.type = typeof value === "number" ? "number" : "text";
        control.step = "any";
        control.placeholder = "Default";
        control.value = value ?? "";
      }
      row.append(label, control, button("Apply", async () => {
        let next = control.value;
        if (next && choices?.length) next = JSON.parse(next);
        else if (next && (control.type === "number" || (value == null && /^-?\d+(\.\d+)?$/.test(next)))) next = Number(next);
        else if (value == null && ["true", "false"].includes(next)) next = next === "true";
        await send("config", { inputs: { [option.var]: next } });
        await refreshState();
        searchConfig();
        toast("Configuration applied");
      }, "btn btn-gold"));
      matches.append(row);
    }
  }), 220);
}

// Tree previews. The bridge computes life with either metric, but only calculates
// EHP when TotalEHP is explicitly selected.
let hoverTimer, hoverRequest;
function clearHover() {
  state.hoveredNode = null;
  previewNode(null);
  hide("treeTooltip");
}

function previewNode(node) {
  clearTimeout(hoverTimer);
  hoverRequest?.abort();
  if (!node || node.alloc || ["A", "C"].includes(node.t)) return;
  hoverTimer = setTimeout(async () => {
    const request = hoverRequest = new AbortController();
    const evaluate = stat => api("/api/tree/evaluate", {
      method: "POST", signal: request.signal, body: JSON.stringify({ nodes: [node.id], stat, limit: 1, include_path: true }),
    });
    try {
      const [dps, ehp] = await Promise.all([evaluate(undefined), evaluate("TotalEHP")]);
      if (request.signal.aborted || state.hoveredNode !== node) return;
      const a = dps.results[0], b = ehp.results[0];
      if (!a || !b) return;
      const preview = element("div", null, "history-values");
      preview.append("DPS ", delta(a.delta), " EHP ", delta(b.delta), " Life ", delta(a.life_delta));
      $("treeTooltip").append(preview);
    } catch { /* An unavailable calculator should never interrupt tree navigation. */ }
  }, 150);
}

function setFullscreen(enabled) {
  if (enabled) {
    document.body.classList.remove("show-stats");
    document.querySelector('[data-tab="tree"]').click();
  }
  $("tab-tree").classList.toggle("fullscreen", enabled);
  $("btnFullscreen").textContent = enabled ? "Exit fullscreen" : "Fullscreen";
  clearHover();
  requestAnimationFrame(drawTree);
}

// Keyboard controls and palette share the same actions.
const shortcuts = [
  ["Ctrl / ⌘ K", "Command palette"], ["Ctrl / ⌘ S", "Save build"],
  ["Ctrl / ⌘ Z", "Undo"], ["Ctrl / ⌘ Shift Z", "Redo"],
  ["Alt 1–6", "Tree, skills, items, config, farming, compare"],
  ["I", "Import build"], ["C", "Copy PoB code"], ["F", "Toggle fullscreen tree"],
  ["?", "Keyboard shortcuts"], ["Escape", "Close overlay or exit fullscreen"],
];

function help() {
  const panel = detail("Keyboard shortcuts");
  for (const [key, label] of shortcuts) {
    const row = element("div", null, "toolbar");
    row.append(element("kbd", key), label);
    panel.append(row);
  }
  panel.append(element("p", "Editing a field keeps its normal typing shortcuts.", "muted"));
}

const toggleTree = () => setFullscreen(!$("tab-tree").classList.contains("fullscreen"));
const tabs = [...document.querySelectorAll(".tab")];
const actions = [
  ...tabs.map((tab, i) => [["Passive tree", "Skills & supports", "Items & equipment", "Configuration", "Farming strategies", "Compare builds"][i], () => tab.click()]),
  ["Import build", () => codeModal(false)], ["Import PoE2 character", openCharImportModal],
  ["Export PoB code", () => codeModal(true)], ["Copy PoB code", () => copyBuild(false)],
  ["Copy share link", () => copyBuild(true)], ["Save build", saveBuild],
  ["Open build library", openLibrary], ["Undo", () => moveHistory("undo")],
  ["Redo", () => moveHistory("redo")], ["Toggle fullscreen tree", toggleTree],
  ["Refresh farming", () => triggerFarmingRefresh(false)],
  ["AI / MCP · Connect AI agents", openMcpModal],
  ["AI / MCP · View AI Agent Runbook", viewMcpRunbook],
  ["Help · shortcuts", help],
];

let selectedCommand = 0;
function filterCommands() {
  const query = $("paletteQuery").value.toLowerCase().trim();
  const list = $("paletteList");
  list.replaceChildren();
  selectedCommand = 0;
  for (const [title, action] of actions) {
    if (!title.toLowerCase().includes(query)) continue;
    const row = button(title, () => {
      hide("paletteModal");
      $("paletteQuery").blur();
      return action();
    }, "history-row");
    if (!list.childElementCount) row.classList.add("selected");
    list.append(row);
  }
  if (!list.childElementCount) list.textContent = "No matching commands.";
}

function openPalette() {
  $("paletteQuery").value = "";
  filterCommands();
  show("paletteModal");
  $("paletteQuery").focus();
}

function paletteKeys(e) {
  const rows = $("paletteList").children;
  if (!rows.length) return;
  if (e.key === "Enter") rows[selectedCommand].click();
  if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  rows[selectedCommand].classList.remove("selected");
  selectedCommand = (selectedCommand + (e.key === "ArrowUp" ? -1 : 1) + rows.length) % rows.length;
  rows[selectedCommand].classList.add("selected");
  rows[selectedCommand].scrollIntoView({ block: "nearest" });
}

function shortcutKeys(e) {
  if ($("saveDialog").open) return;
  const overlay = document.querySelector(".modal-backdrop:not(.hidden)");
  if (e.key === "Escape") {
    if (overlay) overlay.classList.add("hidden");
    else if (document.body.classList.contains("show-stats")) document.body.classList.remove("show-stats");
    else if ($("tab-tree").classList.contains("fullscreen")) setFullscreen(false);
    else hide("evalPanel");
    return;
  }
  if (e.target.closest("input, textarea, select, [contenteditable]") || e.isComposing) return;
  if (overlay && overlay.id !== "libraryModal") return;
  const key = e.key.toLowerCase();
  if (overlay && !((e.ctrlKey || e.metaKey) && key === "s")) return;
  let action;
  if (e.ctrlKey || e.metaKey) {
    if (key === "k") action = openPalette;
    if (key === "s") action = saveBuild;
    if (key === "z") action = () => moveHistory(e.shiftKey ? "redo" : "undo");
  } else if (e.altKey) {
    const tab = tabs[Number(e.code?.replace("Digit", "") || key) - 1];
    if (tab) action = () => tab.click();
  } else {
    action = { i: () => codeModal(false), c: () => copyBuild(false), f: toggleTree, "?": help }[key];
  }
  if (action) {
    e.preventDefault();
    if (!e.repeat) runAction(action);
  }
}

async function openLibrary() {
  $("libraryQuery").value = "";
  show("libraryModal");
  $("libraryQuery").focus();
  await refreshLibrary();
}

let mcpCache = null;

function renderMcpStatus(status) {
  mcpCache = status;
  const banner = $("mcpStatusBanner");
  banner.replaceChildren();
  const doc = status.doctor || {};
  const modeLabel = status.mode === "standalone" ? "Standalone Bundled Binary" : "Local Python Virtualenv (.venv)";
  const badgeCls = doc.healthy ? "delta-pos" : "delta-neg";
  const head = element("div", null, "toolbar");
  head.append(
    element("strong", doc.healthy ? "Engine Ready · 33 MCP Tools Active" : "Engine Setup Incomplete", badgeCls),
    element("span", modeLabel, "muted small")
  );
  const cmdLine = element("div", status.command + " " + (status.args || []).join(" "), "muted small");
  cmdLine.style.wordBreak = "break-all";
  const desc = element(
    "div",
    "One-click connect registers pob-poe2 so AI assistants run real Path of Building (PoE2) math and share your saved Builds library.",
    "small"
  );
  banner.append(head, cmdLine, desc);

  const list = $("mcpClientsList");
  list.replaceChildren();
  for (const c of status.clients || []) {
    const card = element("article", null, "stat-card stack" + (c.registered ? " selected" : ""));
    const top = element("div", null, "toolbar");
    const badgeText = c.registered ? "Connected" : (c.detected ? "Detected" : "Not detected");
    const stateCls = c.registered ? "delta-pos small" : "muted small";
    top.append(element("strong", c.name), element("span", badgeText, stateCls));
    const cfgPath = element("div", c.config_path, "muted small");
    cfgPath.style.wordBreak = "break-all";
    const notes = element("div", c.notes || "", "muted small");
    const row = element("div", null, "toolbar");
    row.append(
      button(
        c.registered ? "Update Config" : "Connect",
        async () => {
          const res = await send("mcp/register", { client: c.id });
          renderMcpStatus(res.status);
          toast("Connected " + c.name + " to pob-poe2");
        },
        c.registered ? "btn btn-sm" : "btn btn-sm btn-gold"
      ),
      button("Copy Snippet", async () => {
        await navigator.clipboard.writeText(c.snippet);
        toast("Copied " + c.name + " MCP config");
      })
    );
    if (c.registered) {
      row.append(
        button(
          "Disconnect",
          async () => {
            const res = await send("mcp/unregister", { client: c.id });
            renderMcpStatus(res.status);
            toast("Disconnected " + c.name);
          },
          "btn btn-sm delta-neg"
        )
      );
    }
    card.append(top, cfgPath, notes, row);
    list.append(card);
  }
}

async function openMcpModal() {
  show("mcpModal");
  const status = await api("/api/mcp/status");
  renderMcpStatus(status);
}

async function viewMcpRunbook() {
  const { markdown } = await api("/api/mcp/runbook");
  hide("mcpModal");
  $("detailTitle").textContent = "AI Agent MCP Runbook & Tool Registry";
  const body = $("detailBody");
  body.replaceChildren();
  const bar = element("div", null, "toolbar");
  bar.append(
    button("Copy Full Runbook", async () => {
      await navigator.clipboard.writeText(markdown);
      toast("Copied AI Agent Runbook to clipboard");
    }, "btn btn-sm btn-gold"),
    button("Back to AI / MCP", () => {
      hide("detailModal");
      openMcpModal();
    })
  );
  const pre = element("pre", markdown, "small");
  pre.style.whiteSpace = "pre-wrap";
  pre.style.maxHeight = "62vh";
  pre.style.overflow = "auto";
  body.append(bar, pre);
  show("detailModal");
}

window.openMcpModal = openMcpModal;
window.viewMcpRunbook = viewMcpRunbook;

function setupStudio() {
  onClick("btnLibrary", openLibrary);
  onClick("btnSave", saveBuild);
  onClick("btnSaveCurrent", saveBuild);
  onClick("btnSaveAs", () => saveBuild(true));
  $("libraryQuery").oninput = $("librarySort").onchange = renderLibrary;
  onClick("btnUndo", () => moveHistory("undo"));
  onClick("btnRedo", () => moveHistory("redo"));
  onClick("btnReset", () => moveHistory("reset"));
  onClick("btnHistory", () => {
    const collapsed = $("historyList").classList.toggle("hidden");
    $("btnHistory").textContent = collapsed ? "History ▸" : "History ▾";
    $("btnHistory").setAttribute("aria-expanded", String(!collapsed));
  });
  onClick("btnOpenCodeModal", () => codeModal(false));
  onClick("btnExportCode", () => codeModal(true));
  if ($("btnMcpModal")) {
    onClick("btnMcpModal", openMcpModal);
    onClick("btnMcpRegisterAll", async () => {
      const res = await send("mcp/register", { client: "all" });
      renderMcpStatus(res.status);
      toast("Registered pob-poe2 in " + res.updated.length + " AI client(s)");
    });
    onClick("btnMcpCopyJson", async () => {
      const st = mcpCache || (await api("/api/mcp/status"));
      await navigator.clipboard.writeText(st.standard_json);
      toast("Copied mcpServers JSON to clipboard");
    });
    onClick("btnMcpCopyPrompt", async () => {
      const st = mcpCache || (await api("/api/mcp/status"));
      await navigator.clipboard.writeText(st.agent_prompt);
      toast("Copied AI Agent prompt instructions");
    });
    onClick("btnMcpRunbook", viewMcpRunbook);
  }
  onClick("btnDoImportCode", previewOrImport);
  onClick("btnCopyCode", () => copyBuild(false, $("codeTextarea").value));
  onClick("btnCopyLink", () => copyBuild(true, $("codeTextarea").value));
  $("codeTextarea").oninput = () => {
    inspected = "";
    $("buildPreview").textContent = "";
    $("btnDoImportCode").textContent = "Preview Build";
  };
  $("configQuery").oninput = searchConfig;
  onClick("btnClearConfig", () => { $("configQuery").value = ""; searchConfig(); });
  $("compareSaved").onchange = () => { $("compareInput").value = ""; $("compareOutput").replaceChildren(); };
  $("compareInput").oninput = () => { $("compareSaved").value = ""; $("compareOutput").replaceChildren(); };
  onClick("btnCompareBuild", compareBuild);
  onClick("btnClearCompare", clearCompare);
  onClick("btnFullscreen", toggleTree);
  onClick("btnHelp", help);
  onClick("btnPalette", openPalette);
  $("paletteQuery").oninput = filterCommands;
  $("paletteQuery").onkeydown = paletteKeys;
  document.addEventListener("keydown", shortcutKeys);
  onClick("btnStats", () => document.body.classList.add("show-stats"));
  for (const id of ["btnCloseStats", "sidebarShade"]) onClick(id, () => document.body.classList.remove("show-stats"));
  for (const backdrop of document.querySelectorAll(".modal-backdrop")) {
    backdrop.addEventListener("click", e => {
      if (e.target === backdrop) backdrop.classList.add("hidden");
    });
  }
  runAction(startSession);
}
