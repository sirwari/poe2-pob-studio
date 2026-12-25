-- Path of Building (PoE2) Headless MCP Bridge
-- Speaks newline-delimited JSON-RPC over stdin/stdout so an MCP server
-- can drive the real Path of Building calculation engine on Linux.

local real_stdout = io.stdout
local real_stderr = io.stderr

-- Keep stdout strictly reserved for JSON-RPC frames.
local function logErr(...)
	local parts = {}
	for i = 1, select("#", ...) do
		parts[i] = tostring(select(i, ...))
	end
	real_stderr:write(table.concat(parts, "\t") .. "\n")
	real_stderr:flush()
end

print = logErr

-- Load headless SimpleGraphic definitions
dofile("_SimpleGraphic.def.lua")

-- Override ConPrintf to stderr so PoB console messages never pollute stdout
function ConPrintf(fmt, ...)
	local ok, msg = pcall(string.format, fmt, ...)
	if ok then
		real_stderr:write("[PoB] " .. msg .. "\n")
	else
		real_stderr:write("[PoB] " .. tostring(fmt) .. "\n")
	end
	real_stderr:flush()
end

function GetVirtualScreenSize()
	return 1920, 1080
end

-- Real zlib Deflate / Inflate via LuaJIT FFI (libz.so.1 / zlib1.dll)
do
	local ok_ffi, ffi = pcall(require, "ffi")
	if ok_ffi then
		local ok_z, zlib
		for _, libname in ipairs({ "z", "zlib1", "zlib", "zlibwapi" }) do
			ok_z, zlib = pcall(ffi.load, libname)
			if ok_z and zlib then
				break
			end
		end
		if ok_z and zlib then
			ffi.cdef[[
				unsigned long compressBound(unsigned long sourceLen);
				int compress2(uint8_t *dest, unsigned long *destLen,
				              const uint8_t *source, unsigned long sourceLen, int level);
				int uncompress(uint8_t *dest, unsigned long *destLen,
				               const uint8_t *source, unsigned long sourceLen);
			]]
			function Deflate(data)
				if not data or #data == 0 then return "" end
				local bound = zlib.compressBound(#data)
				local buf = ffi.new("uint8_t[?]", bound)
				local buflen = ffi.new("unsigned long[1]", bound)
				local res = zlib.compress2(buf, buflen, data, #data, 9)
				if res ~= 0 then
					return nil, "zlib compress2 failed: " .. tostring(res)
				end
				return ffi.string(buf, buflen[0])
			end
			function Inflate(data)
				if not data or #data == 0 then return "" end
				local cap = math.max(#data * 8, 65536)
				for _ = 1, 10 do
					local buf = ffi.new("uint8_t[?]", cap)
					local buflen = ffi.new("unsigned long[1]", cap)
					local res = zlib.uncompress(buf, buflen, data, #data)
					if res == 0 then
						return ffi.string(buf, buflen[0])
					elseif res == -5 then -- Z_BUF_ERROR
						cap = cap * 4
					else
						return nil, "zlib uncompress failed: " .. tostring(res)
					end
				end
				return nil, "zlib uncompress buffer exceeded limit"
			end
		end
	end
end

-- Callbacks expected by Launch.lua / Main.lua
__callbackTable__ = {}

function runCallback(name, ...)
	if __callbackTable__[name] then
		return __callbackTable__[name](...)
	elseif __mainObject__ and __mainObject__[name] then
		return __mainObject__[name](__mainObject__, ...)
	end
end

local l_require = require
function require(name)
	if name == "lcurl.safe" then
		return nil
	end
	return l_require(name)
end

-- Boot Path of Building
dofile("Launch.lua")
__mainObject__.continuousIntegrationMode = false

runCallback("OnInit")
runCallback("OnFrame")

if __mainObject__.promptMsg then
	logErr("PoB startup promptMsg:", __mainObject__.promptMsg)
	os.exit(1)
end

local dkjson = require("dkjson")
build = __mainObject__.main.modes["BUILD"]

-- Utility helpers
local function stripColors(s)
	if type(s) ~= "string" then return s end
	return (s:gsub("%^%d", ""):gsub("%^x%x%x%x%x%x%x", ""))
end

local function sanitize(v, depth, seen)
	depth = depth or 0
	if depth > 12 then return nil end
	local t = type(v)
	if t == "number" then
		if v ~= v then return nil end -- NaN
		if v == math.huge then return "Infinity" end
		if v == -math.huge then return "-Infinity" end
		return v
	elseif t == "string" or t == "boolean" then
		return v
	elseif t == "table" then
		seen = seen or {}
		if seen[v] then return nil end
		seen[v] = true
		local out = {}
		for k, val in pairs(v) do
			if type(k) == "string" or type(k) == "number" then
				local sv = sanitize(val, depth + 1, seen)
				if sv ~= nil then
					out[k] = sv
				end
			end
		end
		seen[v] = nil
		return out
	end
	return nil
end

local function recalc()
	build.buildFlag = true
	runCallback("OnFrame")
	if build.buildFlag then
		runCallback("OnFrame")
	end
end

local function ensureBuild()
	if not build or not build.spec then
		if GlobalCache and GlobalCache.cachedData then
			wipeGlobalCache()
		end
		__mainObject__.main:SetMode("BUILD", false, "Untitled PoE2 Build")
		runCallback("OnFrame")
		build = __mainObject__.main.modes["BUILD"]
	end
end

local function newBlankBuild(name)
	if GlobalCache and GlobalCache.cachedData then
		wipeGlobalCache()
	end
	__mainObject__.main:SetMode("BUILD", false, name or "Untitled PoE2 Build")
	runCallback("OnFrame")
	build = __mainObject__.main.modes["BUILD"]
	recalc()
end

local function loadXMLBuild(xmlText, name)
	if GlobalCache and GlobalCache.cachedData then
		wipeGlobalCache()
	end
	__mainObject__.main:SetMode("BUILD", false, name or "Imported Build", xmlText)
	runCallback("OnFrame")
	build = __mainObject__.main.modes["BUILD"]
	if build and build.spec then
		recalc()
	else
		error("Failed to load build XML (PoB returned to build list)")
	end
end

local function getPoBVersion()
	if launch and launch.versionNumber then
		return tostring(launch.versionNumber)
	end
	return "unknown"
end

local function findClassId(className)
	if not className then return nil end
	local lower = className:lower()
	for name, id in pairs(build.spec.tree.classNameMap) do
		if name:lower() == lower then
			return id, name
		end
	end
	return nil
end

local function findAscendancy(ascName, classId)
	if not ascName then return nil end
	local lower = ascName:lower()
	if lower == "none" or lower == "" then
		return 0, "None", classId or build.spec.curClassId
	end
	for name, info in pairs(build.spec.tree.ascendNameMap) do
		if name:lower() == lower then
			if not classId or info.classId == classId then
				return info.ascendClassId, name, info.classId
			end
		end
	end
	return nil
end

local function getMainSkillName()
	local env = build.calcsTab and build.calcsTab.mainEnv
	if env and env.player and env.player.mainSkill and env.player.mainSkill.activeEffect then
		local ge = env.player.mainSkill.activeEffect.grantedEffect
		if ge and ge.name then
			return ge.name
		end
	end
	local group = build.skillsTab and build.skillsTab.socketGroupList and build.skillsTab.socketGroupList[build.mainSocketGroup]
	if group and group.displayLabel then
		return stripColors(group.displayLabel)
	end
	return nil
end

local function getBuildSummary()
	ensureBuild()
	local used, ascUsed, secAscUsed = build.spec:CountAllocNodes()
	local out = build.calcsTab and build.calcsTab.mainOutput or {}
	return {
		pob_version = getPoBVersion(),
		tree_version = build.spec.treeVersion,
		build_name = build.buildName,
		class_name = build.spec.curClassName,
		class_id = build.spec.curClassId,
		ascendancy_name = build.spec.curAscendClassName,
		ascendancy_id = build.spec.curAscendClassId,
		secondary_ascendancy_name = build.spec.curSecondaryAscendClassName,
		level = build.characterLevel,
		main_socket_group = build.mainSocketGroup,
		main_skill = getMainSkillName(),
		passive_points_used = used,
		ascendancy_points_used = ascUsed,
		secondary_ascendancy_points_used = secAscUsed or 0,
		quick_stats = {
			combined_dps = out.CombinedDPS or out.TotalDPS or 0,
			full_dps = out.FullDPS or 0,
			life = out.Life or 0,
			energy_shield = out.EnergyShield or 0,
			mana = out.Mana or 0,
			spirit = out.Spirit or 0,
			spirit_unreserved = out.SpiritUnreserved or out.Spirit or 0,
			total_ehp = out.TotalEHP or 0,
			fire_res = out.FireResist or 0,
			cold_res = out.ColdResist or 0,
			lightning_res = out.LightningResist or 0,
			chaos_res = out.ChaosResist or 0,
		},
	}
end

local function extractStats(out, includeAllRaw)
	local warnings = {}
	if build.displayStats then
		for _, statData in ipairs(build.displayStats) do
			if statData.stat and statData.warnFunc then
				local val = out[statData.stat]
				if statData.childStat and type(val) == "table" then
					val = val[statData.childStat]
				end
				if val ~= nil then
					local shown = true
					if statData.condFunc then
						local okc, c = pcall(statData.condFunc, val, out)
						shown = okc and (c and true or false)
					end
					if shown then
						local ok, w = pcall(statData.warnFunc, val, out)
						if ok and type(w) == "string" and #w > 0 then
							table.insert(warnings, stripColors(w))
						end
					end
				end
			end
		end
	end

	local skillDPS = {}
	if type(out.SkillDPS) == "table" then
		for _, s in ipairs(out.SkillDPS) do
			table.insert(skillDPS, {
				name = stripColors(s.name or ""),
				dps = s.dps or 0,
				count = s.count or 1,
				trigger = s.trigger,
			})
		end
	end

	local res = {
		summary = getBuildSummary(),
		offence = {
			combined_dps = out.CombinedDPS or 0,
			total_dps = out.TotalDPS or 0,
			full_dps = out.FullDPS or 0,
			full_dot_dps = out.FullDotDPS or 0,
			total_dot_dps = out.TotalDotDPS or out.TotalDot or 0,
			average_hit = out.AverageHit or 0,
			average_damage = out.AverageDamage or 0,
			speed = out.Speed or 0,
			hit_speed = out.HitSpeed or 0,
			crit_chance = out.CritChance or 0,
			pre_effective_crit_chance = out.PreEffectiveCritChance or 0,
			crit_multiplier = out.CritMultiplier and (out.CritMultiplier * 100) or 0,
			hit_chance = out.HitChance or 0,
			bleed_dps = out.BleedDPS or 0,
			ignite_dps = out.IgniteDPS or 0,
			poison_dps = out.PoisonDPS or 0,
			impale_dps = out.ImpaleDPS or 0,
			culling_dps = out.CullingDPS or 0,
			cooldown = out.Cooldown or 0,
			aoe_radius_metres = out.AreaOfEffectRadiusMetres or 0,
			mana_cost = out.ManaCost or 0,
			life_cost = out.LifeCost or 0,
			mana_per_second_cost = out.ManaPerSecondCost or 0,
		},
		defence = {
			total_ehp = out.TotalEHP or 0,
			phys_max_hit = out.PhysicalMaximumHitTaken or 0,
			fire_max_hit = out.FireMaximumHitTaken or 0,
			cold_max_hit = out.ColdMaximumHitTaken or 0,
			lightning_max_hit = out.LightningMaximumHitTaken or 0,
			chaos_max_hit = out.ChaosMaximumHitTaken or 0,
			armour = out.Armour or 0,
			phys_damage_reduction = out.PhysicalDamageReduction or 0,
			evasion = out.Evasion or 0,
			evade_chance = out.EvadeChance or 0,
			melee_evade_chance = out.MeleeEvadeChance or 0,
			projectile_evade_chance = out.ProjectileEvadeChance or 0,
			deflection_rating = out.DeflectionRating or 0,
			deflect_chance = out.DeflectChance or 0,
			block_chance = out.EffectiveBlockChance or 0,
			spell_block_chance = out.EffectiveSpellBlockChance or 0,
			spell_suppression_chance = out.EffectiveSpellSuppressionChance or 0,
			ward = out.Ward or 0,
			movement_speed_mod_pct = out.EffectiveMovementSpeedMod and ((out.EffectiveMovementSpeedMod - 1) * 100) or 0,
		},
		resources = {
			life = out.Life or 0,
			life_unreserved = out.LifeUnreserved or out.Life or 0,
			life_regen = out.LifeRegenRecovery or 0,
			net_life_regen = out.NetLifeRegen or 0,
			life_leech_rate = out.LifeLeechGainRate or 0,
			mana = out.Mana or 0,
			mana_unreserved = out.ManaUnreserved or out.Mana or 0,
			mana_regen = out.ManaRegenRecovery or 0,
			net_mana_regen = out.NetManaRegen or 0,
			energy_shield = out.EnergyShield or 0,
			es_regen = out.EnergyShieldRegenRecovery or 0,
			net_es_regen = out.NetEnergyShieldRegen or 0,
			es_recharge = out.EnergyShieldRecharge or 0,
			spirit = out.Spirit or 0,
			spirit_unreserved = out.SpiritUnreserved or out.Spirit or 0,
			spirit_reserved = (out.Spirit or 0) - (out.SpiritUnreserved or out.Spirit or 0),
			rage = out.Rage or 0,
		},
		attributes = {
			str = out.Str or 0,
			req_str = out.ReqStr or 0,
			dex = out.Dex or 0,
			req_dex = out.ReqDex or 0,
			int = out.Int or 0,
			req_int = out.ReqInt or 0,
		},
		resistances = {
			fire = out.FireResist or 0,
			fire_max = out.FireResistMax or 75,
			fire_overcap = out.FireResistOverCap or 0,
			cold = out.ColdResist or 0,
			cold_max = out.ColdResistMax or 75,
			cold_overcap = out.ColdResistOverCap or 0,
			lightning = out.LightningResist or 0,
			lightning_max = out.LightningResistMax or 75,
			lightning_overcap = out.LightningResistOverCap or 0,
			chaos = out.ChaosResist or 0,
			chaos_max = out.ChaosResistMax or 75,
			chaos_overcap = out.ChaosResistOverCap or 0,
			chaos_inoculation = out.ChaosInoculation and true or false,
		},
		skill_dps = skillDPS,
		warnings = warnings,
	}

	if out.Minion then
		local m = out.Minion
		res.minion = {
			active_minion_limit = out.ActiveMinionLimit or 0,
			combined_dps = m.CombinedDPS or 0,
			total_dps = m.TotalDPS or 0,
			average_damage = m.AverageDamage or 0,
			speed = m.Speed or 0,
			life = m.Life or 0,
			energy_shield = m.EnergyShield or 0,
			fire_res = m.FireResist or 0,
			cold_res = m.ColdResist or 0,
			lightning_res = m.LightningResist or 0,
			chaos_res = m.ChaosResist or 0,
		}
	end

	if includeAllRaw then
		local raw = {}
		for k, v in pairs(out) do
			if type(k) == "string" and (type(v) == "number" or type(v) == "boolean" or type(v) == "string") then
				raw[k] = sanitize(v)
			end
		end
		res.all_raw = raw
	end

	return res
end

local function resolveUniqueRaw(uniqueName)
	local lower = uniqueName:lower()
	local partialMatch = nil
	for _, list in pairs(data.uniques) do
		for _, raw in ipairs(list) do
			local firstLine = raw:match("^([^\r\n]+)") or ""
			local fl = firstLine:lower()
			if fl == lower then
				return raw, firstLine
			elseif not partialMatch and fl:find(lower, 1, true) then
				partialMatch = { raw = raw, name = firstLine }
			end
		end
	end
	if partialMatch then
		return partialMatch.raw, partialMatch.name
	end
	return nil
end

local function resolveNode(spec, ref)
	if type(ref) == "number" then
		return spec.nodes[ref]
	end
	local asNum = tonumber(ref)
	if asNum and spec.nodes[asNum] then
		return spec.nodes[asNum]
	end
	local lower = tostring(ref):lower()
	local best = nil
	local bestDist = 999999
	for _, node in pairs(spec.nodes) do
		local dn = (node.dn or node.name or ""):lower()
		if dn == lower then
			local d = node.pathDist or 99999
			if d < bestDist then
				best = node
				bestDist = d
			end
		end
	end
	return best
end

local function formatNode(node)
	local stats = {}
	if node.sd then
		for _, line in ipairs(node.sd) do
			table.insert(stats, stripColors(line))
		end
	end
	return {
		id = node.id,
		name = stripColors(node.dn or node.name or ""),
		type = node.type,
		ascendancy = node.ascendancyName,
		allocated = node.alloc and true or false,
		path_dist = node.pathDist,
		is_jewel_socket = node.isJewelSocket and true or false,
		is_attribute = node.isAttribute and true or false,
		stats = stats,
	}
end

local function findGemByName(nameSpec)
	if not nameSpec or nameSpec == "" then return nil, "Empty gem name" end
	local lower = nameSpec:lower()
	-- 1. Exact case-insensitive match across data.gems
	for gid, gd in pairs(data.gems) do
		if gd.name and gd.name:lower() == lower then
			return gd, nil
		end
	end
	-- 2. PoB's built-in FindSkillGem
	local err, gd = build.skillsTab:FindSkillGem(nameSpec)
	if gd then
		return gd, nil
	end
	-- 3. Fallback substring match
	local matches = {}
	for _, gd in pairs(data.gems) do
		if gd.name and gd.name:lower():find(lower, 1, true) then
			table.insert(matches, gd)
		end
	end
	if #matches == 1 then
		return matches[1], nil
	elseif #matches > 1 then
		table.sort(matches, function(a, b) return #a.name < #b.name end)
		local names = {}
		for i = 1, math.min(5, #matches) do
			table.insert(names, matches[i].name)
		end
		return nil, "Ambiguous gem '" .. nameSpec .. "'. Matches: " .. table.concat(names, ", ")
	end
	return nil, err or ("Gem not found: " .. nameSpec)
end

local function serializeItem(item)
	local mods = {}
	if item.implicitModLines then
		for _, m in ipairs(item.implicitModLines) do
			table.insert(mods, { kind = "implicit", line = stripColors(m.line or "") })
		end
	end
	if item.explicitModLines then
		for _, m in ipairs(item.explicitModLines) do
			table.insert(mods, { kind = m.crafted and "crafted" or "explicit", line = stripColors(m.line or "") })
		end
	end
	if item.enchantModLines then
		for _, m in ipairs(item.enchantModLines) do
			table.insert(mods, { kind = "enchant", line = stripColors(m.line or "") })
		end
	end
	if item.runeModLines then
		for _, m in ipairs(item.runeModLines) do
			table.insert(mods, { kind = "rune", line = stripColors(m.line or "") })
		end
	end
	local weaponInfo = nil
	if item.weaponData and item.weaponData[1] and item.weaponData[1].type then
		local wd = item.weaponData[1]
		weaponInfo = {
			type = wd.type,
			total_dps = wd.TotalDPS or 0,
			phys_dps = wd.PhysicalDPS or 0,
			ele_dps = wd.ElementalDPS or 0,
			chaos_dps = wd.ChaosDPS or 0,
			attack_rate = wd.AttackRate or 0,
			crit_chance = wd.CritChance or 0,
			phys_min = wd.PhysicalMin or 0,
			phys_max = wd.PhysicalMax or 0,
			fire_min = wd.FireMin or 0,
			fire_max = wd.FireMax or 0,
			cold_min = wd.ColdMin or 0,
			cold_max = wd.ColdMax or 0,
			lightning_min = wd.LightningMin or 0,
			lightning_max = wd.LightningMax or 0,
			chaos_min = wd.ChaosMin or 0,
			chaos_max = wd.ChaosMax or 0,
		}
	end
	local armourInfo = nil
	if item.armourData then
		local ad = item.armourData
		if (ad.Armour or 0) > 0 or (ad.Evasion or 0) > 0 or (ad.EnergyShield or 0) > 0 or (ad.Ward or 0) > 0 or (ad.BlockChance or 0) > 0 then
			armourInfo = {
				armour = ad.Armour or 0,
				evasion = ad.Evasion or 0,
				energy_shield = ad.EnergyShield or 0,
				ward = ad.Ward or 0,
				block_chance = ad.BlockChance or 0,
			}
		end
	end
	local runes = {}
	if item.runes then
		for _, rname in ipairs(item.runes) do
			if rname and rname ~= "" and rname ~= "None" then
				table.insert(runes, stripColors(rname))
			end
		end
	end
	local req = nil
	if item.requirements then
		req = {
			level = item.requirements.level or 0,
			str = item.requirements.strMod or item.requirements.str or 0,
			dex = item.requirements.dexMod or item.requirements.dex or 0,
			int = item.requirements.intMod or item.requirements.int or 0,
		}
	end
	return {
		id = item.id,
		name = stripColors(item.name or ""),
		title = stripColors(item.title or ""),
		base_name = stripColors(item.baseName or ""),
		type = item.type,
		rarity = item.rarity,
		quality = item.quality or 0,
		item_level = item.itemLevel,
		corrupted = item.corrupted and true or false,
		socket_count = item.itemSocketCount or 0,
		runes = runes,
		weapon = weaponInfo,
		armour = armourInfo,
		requirements = req,
		mods = mods,
		raw = item.raw,
	}
end

local function isFinite(v)
	return type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge
end

local function statDeltaSummary(baseOut, newOut, targetStat)
	local function num(tbl, key)
		local v = tbl and tbl[key]
		return isFinite(v) and v or 0
	end
	local function delta(key)
		local b = num(baseOut, key)
		local n = num(newOut, key)
		local d = n - b
		local pct = (b ~= 0) and (d / math.abs(b) * 100) or (d ~= 0 and 100 or 0)
		return { base = b, new = n, delta = d, pct = pct }
	end
	local baseDPS = num(baseOut, "FullDPS") > 0 and "FullDPS" or (num(baseOut, "CombinedDPS") > 0 and "CombinedDPS" or "TotalDPS")
	local statKey = targetStat or baseDPS
	return {
		primary_stat = statKey,
		primary = delta(statKey),
		dps = delta(baseDPS),
		total_ehp = delta("TotalEHP"),
		life = delta("Life"),
		energy_shield = delta("EnergyShield"),
		mana = delta("Mana"),
		spirit = delta("Spirit"),
		spirit_unreserved = delta("SpiritUnreserved"),
		armour = delta("Armour"),
		evasion = delta("Evasion"),
		fire_res = delta("FireResist"),
		cold_res = delta("ColdResist"),
		lightning_res = delta("LightningResist"),
		chaos_res = delta("ChaosResist"),
	}
end

-- ============================================================================
-- RPC Method Handlers
-- ============================================================================
local handlers = {}

function handlers.ping()
	ensureBuild()
	return { ok = true, pob_version = getPoBVersion(), tree_version = build.spec.treeVersion }
end

function handlers.get_status()
	ensureBuild()
	return getBuildSummary()
end

function handlers.new_build(params)
	params = params or {}
	newBlankBuild(params.name or "New PoE2 Build")
	if params.class_name then
		local cid = findClassId(params.class_name)
		if not cid then error("Unknown class: " .. tostring(params.class_name)) end
		build.spec:SelectClass(cid)
	end
	if params.ascendancy_name then
		local aid, _, cid = findAscendancy(params.ascendancy_name, params.class_name and build.spec.curClassId or nil)
		if not aid then error("Unknown ascendancy: " .. tostring(params.ascendancy_name)) end
		if cid and cid ~= build.spec.curClassId then
			build.spec:SelectClass(cid)
		end
		build.spec:SelectAscendClass(aid)
	end
	if params.level then
		build.characterLevel = math.max(1, math.min(100, math.floor(tonumber(params.level))))
		build.characterLevelAutoMode = false
	end
	recalc()
	return getBuildSummary()
end

function handlers.load_build_xml(params)
	if not params or not params.xml then error("Missing xml parameter") end
	loadXMLBuild(params.xml, params.name or "Imported Build")
	return extractStats(build.calcsTab.mainOutput, false)
end

function handlers.import_character_json(params)
	if not params or not params.character_json then error("Missing character_json parameter") end
	local decoded = params.character_json
	if type(decoded) == "string" then
		local obj, _, err = dkjson.decode(decoded)
		if not obj then error("Failed to parse character JSON: " .. tostring(err)) end
		decoded = obj
	end
	local charData = decoded.character or decoded
	if type(charData) ~= "table" then error("Invalid character JSON structure") end

	-- Normalize optional tables expected by ImportTab
	charData.jewels = charData.jewels or {}
	charData.equipment = charData.equipment or {}
	charData.skills = charData.skills or {}
	charData.passives = charData.passives or {}
	charData.passives.hashes = charData.passives.hashes or {}
	charData.passives.specialisations = charData.passives.specialisations or {}
	charData.passives.skill_overrides = charData.passives.skill_overrides or {}
	charData.passives.quest_stats = charData.passives.quest_stats or {}
	charData.passives.jewel_data = charData.passives.jewel_data or {}

	local buildName = params.name or charData.name or "Imported Character"
	newBlankBuild(buildName)
	-- Import passive tree FIRST so keystones like Giant's Blood (dual-wielding 2H weapons)
	-- and Ritualist's extra ring slot are active before equipping items!
	build.importTab:ImportPassiveTreeAndJewels(charData)
	recalc()
	build.importTab:ImportItemsAndSkills(charData)
	recalc()

	-- Auto-select the highest-link enabled skill group if current main skill produces 0 DPS
	local curDPS = build.calcsTab and build.calcsTab.mainOutput and (build.calcsTab.mainOutput.CombinedDPS or build.calcsTab.mainOutput.TotalDPS or 0) or 0
	if curDPS <= 0 and #build.skillsTab.socketGroupList > 0 then
		local bestIdx, bestScore = nil, -1
		for idx, sg in ipairs(build.skillsTab.socketGroupList) do
			if sg.enabled and sg.gemList and #sg.gemList > 0 and not sg.source then
				local score = #sg.gemList
				if score > bestScore then
					bestScore = score
					bestIdx = idx
				end
			end
		end
		if bestIdx then
			build.mainSocketGroup = bestIdx
			recalc()
		end
	end

	return {
		character = {
			name = charData.name,
			class = charData.class,
			league = charData.league,
			level = charData.level,
			realm = charData.realm,
		},
		stats = extractStats(build.calcsTab.mainOutput, false),
		skills = handlers.get_skills(),
	}
end

function handlers.export_build_xml(params)
	ensureBuild()
	recalc()
	local xmlText = build:SaveDB((params and params.name) or build.buildName or "build")
	if not xmlText then error("Failed to serialize build XML") end
	return { xml = xmlText, build_name = build.buildName }
end

function handlers.set_character(params)
	ensureBuild()
	params = params or {}
	if params.name then
		build.buildName = tostring(params.name)
	end
	if params.class_name then
		local cid = findClassId(params.class_name)
		if not cid then error("Unknown class: " .. tostring(params.class_name)) end
		build.spec:SelectClass(cid)
	end
	if params.ascendancy_name ~= nil then
		local aid, _, cid = findAscendancy(params.ascendancy_name, nil)
		if aid == nil then error("Unknown ascendancy: " .. tostring(params.ascendancy_name)) end
		if cid and cid ~= build.spec.curClassId then
			build.spec:SelectClass(cid)
		end
		build.spec:SelectAscendClass(aid)
	end
	if params.secondary_ascendancy_name ~= nil then
		local aid = findAscendancy(params.secondary_ascendancy_name, nil)
		if aid == nil then error("Unknown secondary ascendancy: " .. tostring(params.secondary_ascendancy_name)) end
		build.spec:SelectSecondaryAscendClass(aid)
	end
	if params.level then
		build.characterLevel = math.max(1, math.min(100, math.floor(tonumber(params.level))))
		build.characterLevelAutoMode = false
	end
	if params.main_socket_group then
		local idx = math.floor(tonumber(params.main_socket_group))
		if idx < 1 or idx > #build.skillsTab.socketGroupList then
			error("Invalid main_socket_group: " .. tostring(idx))
		end
		build.mainSocketGroup = idx
	end
	if params.main_active_skill then
		local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
		if group then
			group.mainActiveSkill = math.floor(tonumber(params.main_active_skill))
		end
	end
	if params.active_weapon_set then
		local ws = math.floor(tonumber(params.active_weapon_set))
		build.itemsTab.activeItemSet.useSecondWeaponSet = (ws == 2)
		if build.calcsTab and build.calcsTab.input then
			build.calcsTab.input.skill_weaponSet = ws
		end
	end
	recalc()
	return getBuildSummary()
end

function handlers.get_stats(params)
	ensureBuild()
	recalc()
	return extractStats(build.calcsTab.mainOutput, params and params.include_all_raw)
end

function handlers.get_stat_breakdown(params)
	ensureBuild()
	recalc()
	local stat = params and params.stat
	if not stat or stat == "" then error("Missing stat name") end
	local out = build.calcsTab.mainOutput
	local env = build.calcsTab.mainEnv
	local bd = build.calcsTab.mainEnv and build.calcsTab.mainEnv.player and build.calcsTab.mainEnv.player.breakdown
	local result = {
		stat = stat,
		value = sanitize(out[stat]),
		breakdown = nil,
		modifiers = {},
	}
	if bd and bd[stat] then
		result.breakdown = sanitize(bd[stat])
	end
	-- Also pull matching modifiers from player.modDB if present
	local modDB = env and env.player and env.player.modDB
	if modDB and modDB.mods and modDB.mods[stat] then
		for _, mod in ipairs(modDB.mods[stat]) do
			table.insert(result.modifiers, {
				name = mod.name,
				type = mod.type,
				value = sanitize(mod.value),
				source = mod.source,
			})
		end
	end
	return result
end

function handlers.get_tree(params)
	ensureBuild()
	recalc()
	local spec = build.spec
	local used, ascUsed, secAscUsed = spec:CountAllocNodes()
	local keystones, notables, ascendancies, jewels, allIds = {}, {}, {}, {}, {}
	for id, node in pairs(spec.allocNodes) do
		table.insert(allIds, id)
		if node.type == "Keystone" then
			table.insert(keystones, formatNode(node))
		elseif node.type == "Notable" then
			if node.ascendancyName then
				table.insert(ascendancies, formatNode(node))
			else
				table.insert(notables, formatNode(node))
			end
		elseif node.ascendancyName and node.type ~= "AscendClassStart" then
			table.insert(ascendancies, formatNode(node))
		elseif node.isJewelSocket then
			local entry = formatNode(node)
			local jId = spec.jewels[id]
			if jId and build.itemsTab.items[jId] then
				entry.socketed_jewel = serializeItem(build.itemsTab.items[jId])
			end
			table.insert(jewels, entry)
		end
	end
	table.sort(allIds)
	table.sort(keystones, function(a, b) return a.name < b.name end)
	table.sort(notables, function(a, b) return a.name < b.name end)
	table.sort(ascendancies, function(a, b) return a.name < b.name end)

	local res = {
		tree_version = spec.treeVersion,
		class_name = spec.curClassName,
		ascendancy_name = spec.curAscendClassName,
		points_used = used,
		ascendancy_points_used = ascUsed,
		secondary_ascendancy_points_used = secAscUsed or 0,
		keystones = keystones,
		notables = notables,
		ascendancy_nodes = ascendancies,
		jewel_sockets = jewels,
		total_allocated_count = #allIds,
	}
	if params and params.include_all_ids then
		res.allocated_node_ids = allIds
	end
	return res
end

function handlers.get_tree_graph()
	ensureBuild()
	recalc()
	local spec = build.spec
	local nodesOut = {}
	local edgesOut = {}
	local validIds = {}
	local minX, maxX, minY, maxY = 1e9, -1e9, 1e9, -1e9

	for id, node in pairs(spec.nodes) do
		if node.x and node.y and node.type ~= "OnlyImage" and node.type ~= "Mastery" then
			-- Only show ascendancy nodes belonging to the current ascendancy (if any) or non-ascendancy nodes
			local show = true
			if node.ascendancyName and node.ascendancyName ~= spec.curAscendClassName and node.ascendancyName ~= spec.curSecondaryAscendClassName then
				show = false
			end
			if show then
				validIds[id] = true
				if node.x < minX then minX = node.x end
				if node.x > maxX then maxX = node.x end
				if node.y < minY then minY = node.y end
				if node.y > maxY then maxY = node.y end
				local t = "S"
				if node.type == "Keystone" then t = "K"
				elseif node.type == "Notable" then t = "N"
				elseif node.isJewelSocket then t = "J"
				elseif node.type == "ClassStart" then t = "C"
				elseif node.type == "AscendClassStart" then t = "A"
				end
				local stats = {}
				if node.sd then
					for _, line in ipairs(node.sd) do
						table.insert(stats, stripColors(line))
					end
				end
				local ws = node.allocMode and node.allocMode > 0 and node.allocMode or nil
				table.insert(nodesOut, {
					id = id,
					x = math.floor(node.x + 0.5),
					y = math.floor(node.y + 0.5),
					dn = stripColors(node.dn or node.name or ""),
					t = t,
					asc = node.ascendancyName,
					alloc = node.alloc and true or false,
					ws = ws,
					pd = node.pathDist,
					sd = stats,
				})
			end
		end
	end

	for id, node in pairs(spec.nodes) do
		if validIds[id] and node.linked then
			for _, other in ipairs(node.linked) do
				local oid = other.id
				if oid and validIds[oid] and id < oid then
					table.insert(edgesOut, { id, oid })
				end
			end
		end
	end

	local used, ascUsed, secAscUsed = spec:CountAllocNodes()
	return {
		tree_version = spec.treeVersion,
		class_name = spec.curClassName,
		ascendancy_name = spec.curAscendClassName,
		points_used = used,
		ascendancy_points_used = ascUsed,
		secondary_ascendancy_points_used = secAscUsed or 0,
		bounds = { min_x = minX, max_x = maxX, min_y = minY, max_y = maxY },
		nodes = nodesOut,
		edges = edgesOut,
	}
end

function handlers.search_nodes(params)
	ensureBuild()
	recalc()
	params = params or {}
	local query = params.query and params.query:lower() or ""
	local nodeType = params.node_type and params.node_type:lower() or nil
	local onlyUnallocated = params.only_unallocated
	local onlyAllocated = params.only_allocated
	local ascendancy = params.ascendancy and params.ascendancy:lower() or nil
	local maxDist = params.max_distance
	local limit = params.limit or 25

	local results = {}
	for _, node in pairs(build.spec.nodes) do
		local ok = true
		if node.type == "ClassStart" or node.type == "AscendClassStart" or node.type == "OnlyImage" then
			ok = false
		end
		if ok and onlyUnallocated and node.alloc then ok = false end
		if ok and onlyAllocated and not node.alloc then ok = false end
		if ok and nodeType then
			if nodeType == "jewelsocket" or nodeType == "jewel" then
				if not node.isJewelSocket then ok = false end
			elseif nodeType == "ascendancy" then
				if not node.ascendancyName then ok = false end
			elseif (node.type or ""):lower() ~= nodeType then
				ok = false
			end
		end
		if ok and ascendancy then
			if not node.ascendancyName or node.ascendancyName:lower() ~= ascendancy then
				ok = false
			end
		end
		if ok and maxDist then
			if not node.pathDist or node.pathDist > maxDist then
				ok = false
			end
		end
		if ok and query ~= "" then
			local matched = false
			local dn = (node.dn or node.name or ""):lower()
			if dn:find(query, 1, true) then
				matched = true
			elseif node.sd then
				for _, line in ipairs(node.sd) do
					if line:lower():find(query, 1, true) then
						matched = true
						break
					end
				end
			end
			if not matched then ok = false end
		end
		if ok then
			table.insert(results, formatNode(node))
		end
	end

	table.sort(results, function(a, b)
		local da = a.path_dist or 999999
		local db = b.path_dist or 999999
		if da ~= db then return da < db end
		return a.name < b.name
	end)

	local total = #results
	if #results > limit then
		local trimmed = {}
		for i = 1, limit do trimmed[i] = results[i] end
		results = trimmed
	end
	return { total_matches = total, returned = #results, nodes = results }
end

function handlers.modify_tree(params)
	ensureBuild()
	params = params or {}
	local spec = build.spec
	local attrMap = { strength = 1, str = 1, dexterity = 2, dex = 2, intelligence = 3, int = 3 }
	if params.default_attribute then
		local idx = attrMap[tostring(params.default_attribute):lower()]
		if idx then spec.attributeIndex = idx end
	end
	if params.reset then
		spec:ResetNodes()
	end
	local allocated, deallocated, errors = {}, {}, {}
	if params.allocate then
		for _, ref in ipairs(params.allocate) do
			local node = resolveNode(spec, ref)
			if not node then
				table.insert(errors, "Node not found: " .. tostring(ref))
			else
				spec:AllocNode(node)
				table.insert(allocated, { id = node.id, name = stripColors(node.dn or "") })
			end
		end
	end
	if params.deallocate then
		for _, ref in ipairs(params.deallocate) do
			local node = resolveNode(spec, ref)
			if not node then
				table.insert(errors, "Node not found: " .. tostring(ref))
			else
				spec:DeallocNode(node)
				table.insert(deallocated, { id = node.id, name = stripColors(node.dn or "") })
			end
		end
	end
	if params.attribute_overrides then
		for nodeIdStr, attrName in pairs(params.attribute_overrides) do
			local nid = tonumber(nodeIdStr)
			local idx = attrMap[tostring(attrName):lower()] or tonumber(attrName)
			if nid and idx and spec.nodes[nid] then
				spec:SwitchAttributeNode(nid, idx)
			else
				table.insert(errors, "Invalid attribute override: " .. tostring(nodeIdStr) .. "=" .. tostring(attrName))
			end
		end
	end
	spec:BuildAllDependsAndPaths()
	recalc()
	local used, ascUsed = spec:CountAllocNodes()
	return {
		allocated = allocated,
		deallocated = deallocated,
		errors = errors,
		points_used = used,
		ascendancy_points_used = ascUsed,
		summary = getBuildSummary(),
	}
end

function handlers.evaluate_nodes(params)
	ensureBuild()
	recalc()
	params = params or {}
	local spec = build.spec
	local calcFunc, baseOutput = build.calcsTab:GetMiscCalculator()
	local useFullDPS = (baseOutput.FullDPS or 0) > 0
	local targetStat = params.stat
	local defaultStat = useFullDPS and "FullDPS" or ((baseOutput.CombinedDPS or 0) > 0 and "CombinedDPS" or "TotalDPS")
	local statKey = targetStat or defaultStat
	local skipEHP = (statKey ~= "TotalEHP" and not statKey:find("MaximumHitTaken"))
	local includePath = (params.include_path ~= false)
	local limit = params.limit or 15

	local candidates = {}
	if params.nodes and #params.nodes > 0 then
		for _, ref in ipairs(params.nodes) do
			local node = resolveNode(spec, ref)
			if node then table.insert(candidates, node) end
		end
	else
		local maxDist = params.max_distance or 8
		local includeKeystones = (params.include_keystones ~= false)
		for _, node in pairs(spec.nodes) do
			if not node.alloc and node.pathDist and node.pathDist > 0 and node.pathDist <= maxDist then
				if (node.type == "Notable") or (includeKeystones and node.type == "Keystone") then
					if not node.ascendancyName or node.ascendancyName == spec.curAscendClassName then
						table.insert(candidates, node)
					end
				end
			end
		end
	end

	local evaluated = {}
	for _, node in ipairs(candidates) do
		local override = {}
		local pointCost = 1
		if node.alloc then
			local rem = { [node] = true }
			if includePath and node.depends then
				for _, d in ipairs(node.depends) do rem[d] = true end
				pointCost = #node.depends
			end
			override.removeNodes = rem
		else
			local add = { [node] = true }
			if includePath and node.path then
				for _, p in ipairs(node.path) do add[p] = true end
				pointCost = math.max(1, #node.path)
			end
			override.addNodes = add
		end
		local ok, newOut = pcall(calcFunc, override, useFullDPS, nil, skipEHP)
		if ok and newOut then
			local bVal = isFinite(baseOutput[statKey]) and baseOutput[statKey] or 0
			local nVal = isFinite(newOut[statKey]) and newOut[statKey] or nil
			if nVal ~= nil then
				local delta = nVal - bVal
				local pct = (bVal ~= 0) and (delta / math.abs(bVal) * 100) or 0
				table.insert(evaluated, {
					id = node.id,
					name = stripColors(node.dn or ""),
					type = node.type,
					ascendancy = node.ascendancyName,
					allocated = node.alloc and true or false,
					point_cost = pointCost,
					stat = statKey,
					base_val = bVal,
					new_val = nVal,
					delta = delta,
					pct = pct,
					per_point_delta = delta / pointCost,
					per_point_pct = pct / pointCost,
					life_delta = (isFinite(newOut.Life) and newOut.Life or 0) - (isFinite(baseOutput.Life) and baseOutput.Life or 0),
					es_delta = (isFinite(newOut.EnergyShield) and newOut.EnergyShield or 0) - (isFinite(baseOutput.EnergyShield) and baseOutput.EnergyShield or 0),
					stats = formatNode(node).stats,
				})
			end
		end
	end

	local sortBy = params.sort_by or "per_point"
	table.sort(evaluated, function(a, b)
		if sortBy == "total" then
			return a.delta > b.delta
		else
			return a.per_point_delta > b.per_point_delta
		end
	end)

	local totalEval = #evaluated
	if #evaluated > limit then
		local trimmed = {}
		for i = 1, limit do trimmed[i] = evaluated[i] end
		evaluated = trimmed
	end
	return {
		stat = statKey,
		sort_by = sortBy,
		evaluated_count = totalEval,
		results = evaluated,
	}
end

function handlers.get_items(params)
	ensureBuild()
	recalc()
	local itemsTab = build.itemsTab
	local equipped = {}
	local equippedIds = {}
	for _, slot in ipairs(itemsTab.orderedSlots) do
		if slot.selItemId and slot.selItemId > 0 and itemsTab.items[slot.selItemId] then
			local it = itemsTab.items[slot.selItemId]
			equippedIds[it.id] = true
			local entry = serializeItem(it)
			entry.slot = slot.slotName
			if slot.active ~= nil then
				entry.active = slot.active and true or false
			end
			if slot.nodeId then
				entry.jewel_node_id = slot.nodeId
			end
			table.insert(equipped, entry)
		end
	end

	local unequipped = {}
	if not params or params.include_unequipped ~= false then
		for _, id in ipairs(itemsTab.itemOrderList) do
			if not equippedIds[id] and itemsTab.items[id] then
				table.insert(unequipped, serializeItem(itemsTab.items[id]))
			end
		end
	end

	return {
		active_item_set_id = itemsTab.activeItemSetId,
		equipped = equipped,
		unequipped = unequipped,
	}
end

function handlers.add_item(params)
	ensureBuild()
	params = params or {}
	local raw = params.raw_text
	if not raw and params.unique_name then
		raw = resolveUniqueRaw(params.unique_name)
		if not raw then
			error("Unique item not found: " .. tostring(params.unique_name))
		end
	end
	if not raw or raw == "" then
		error("Provide either raw_text or unique_name")
	end

	local item = new("Item"):Item(raw)
	if not item or not item.baseName then
		error("Failed to parse item text (check that the base item name exists in PoE2 via pob_search_data(category='bases'))")
	end

	local autoEquip = (params.equip ~= false) and not params.slot_name and not params.jewel_node_id
	build.itemsTab:AddItem(item, not autoEquip)

	local equippedSlot = nil
	if params.jewel_node_id then
		local nid = tonumber(params.jewel_node_id)
		build.spec.jewels[nid] = item.id
		if build.itemsTab.sockets[nid] then
			build.itemsTab.sockets[nid]:SetSelItemId(item.id)
		end
		equippedSlot = "Jewel " .. tostring(nid)
	elseif params.slot_name and params.equip ~= false then
		local slot = build.itemsTab.slots[params.slot_name]
		if not slot then
			error("Unknown item slot: " .. tostring(params.slot_name))
		end
		slot:SetSelItemId(item.id)
		if params.active ~= nil and slot.controls and slot.controls.activate then
			slot.controls.activate.changeFunc(params.active and true or false)
		end
		equippedSlot = params.slot_name
	elseif autoEquip then
		equippedSlot = build.itemsTab:GetEquippedSlotForItem(item)
	end

	build.itemsTab:PopulateSlots()
	recalc()
	return {
		item = serializeItem(item),
		equipped_slot = equippedSlot,
		summary = getBuildSummary(),
	}
end

function handlers.equip_item(params)
	ensureBuild()
	params = params or {}
	local itemsTab = build.itemsTab

	if params.delete and params.item_id then
		local it = itemsTab.items[tonumber(params.item_id)]
		if not it then error("Item not found: " .. tostring(params.item_id)) end
		itemsTab:DeleteItem(it)
		itemsTab:PopulateSlots()
		recalc()
		return { deleted_item_id = params.item_id, summary = getBuildSummary() }
	end

	if params.slot_name then
		local slot = itemsTab.slots[params.slot_name]
		if not slot then error("Unknown slot: " .. tostring(params.slot_name)) end
		if params.item_id ~= nil then
			slot:SetSelItemId(tonumber(params.item_id))
		end
		if params.active ~= nil then
			if slot.controls and slot.controls.activate then
				slot.controls.activate.changeFunc(params.active and true or false)
			else
				slot.active = params.active and true or false
			end
		end
		itemsTab:PopulateSlots()
		recalc()
		return {
			slot = params.slot_name,
			sel_item_id = slot.selItemId,
			active = slot.active,
			summary = getBuildSummary(),
		}
	end

	error("Provide slot_name (and item_id or active) or delete=true with item_id")
end

function handlers.compare_item(params)
	ensureBuild()
	recalc()
	params = params or {}
	local raw = params.raw_text
	if not raw and params.unique_name then
		raw = resolveUniqueRaw(params.unique_name)
		if not raw then error("Unique item not found: " .. tostring(params.unique_name)) end
	end
	if not raw then error("Provide raw_text or unique_name") end

	local item = new("Item"):Item(raw)
	if not item or not item.baseName then
		error("Failed to parse item text (check that the base item name exists in PoE2 via pob_search_data(category='bases'))")
	end

	local slotName = params.slot_name or item:GetPrimarySlot()
	if not slotName or not build.itemsTab.slots[slotName] then
		error("Could not determine valid slot for item (pass slot_name explicitly). Got: " .. tostring(slotName))
	end

	local calcFunc, baseOutput = build.calcsTab:GetMiscCalculator()
	local useFullDPS = (baseOutput.FullDPS or 0) > 0
	local newOut = calcFunc({ repSlotName = slotName, repItem = item }, useFullDPS, nil, false)
	local currentId = build.itemsTab.slots[slotName].selItemId
	local currentItem = currentId and currentId > 0 and build.itemsTab.items[currentId] or nil

	return {
		slot = slotName,
		current_item = currentItem and stripColors(currentItem.name) or "(empty)",
		candidate_item = stripColors(item.name),
		candidate_details = serializeItem(item),
		comparison = statDeltaSummary(baseOutput, newOut, params.stat),
	}
end

function handlers.get_skills()
	ensureBuild()
	recalc()
	local groups = {}
	for idx, sg in ipairs(build.skillsTab.socketGroupList) do
		local gems = {}
		for gidx, g in ipairs(sg.gemList or {}) do
			local ge = g.grantedEffect or (g.gemData and g.gemData.grantedEffect)
			table.insert(gems, {
				index = gidx,
				gem_color = ge and ge.color or 4,
				name = stripColors(g.nameSpec or (ge and ge.name) or ""),
				gem_id = g.gemId,
				skill_id = g.skillId,
				level = g.level,
				quality = g.quality or 0,
				enabled = g.enabled and true or false,
				count = g.count or 1,
				is_support = ge and ge.support and true or false,
				err_msg = g.errMsg,
			})
		end
		table.insert(groups, {
			index = idx,
			is_main = (idx == build.mainSocketGroup),
			label = stripColors(sg.label or sg.displayLabel or ""),
			slot = sg.slot,
			enabled = sg.enabled and true or false,
			include_in_full_dps = sg.includeInFullDPS and true or false,
			main_active_skill = sg.mainActiveSkill or 1,
			source = sg.source,
			gems = gems,
		})
	end
	return {
		main_socket_group = build.mainSocketGroup,
		active_skill_set_id = build.skillsTab.activeSkillSetId,
		socket_groups = groups,
	}
end

function handlers.modify_skill_group(params)
	ensureBuild()
	params = params or {}
	local action = params.action or "create"
	local list = build.skillsTab.socketGroupList

	local function makeGemInstance(g)
		if type(g) == "string" then
			g = { name = g }
		end
		local gd, err = findGemByName(g.name or g.nameSpec)
		if not gd then error(err) end
		local lvl = g.level or gd.naturalMaxLevel or 20
		if gd.grantedEffect and gd.grantedEffect.support then
			lvl = g.level or gd.naturalMaxLevel or 1
		end
		return {
			nameSpec = gd.name,
			gemId = gd.id,
			skillId = gd.grantedEffectId,
			level = lvl,
			quality = g.quality or 0,
			enabled = (g.enabled ~= false),
			count = g.count or 1,
		}
	end

	if action == "delete" then
		local idx = tonumber(params.group_index)
		if not idx or not list[idx] then error("Invalid group_index") end
		table.remove(list, idx)
		if build.mainSocketGroup > #list then
			build.mainSocketGroup = math.max(1, #list)
		end
	elseif action == "create" then
		local sg = {
			label = params.label or "",
			enabled = (params.enabled ~= false),
			includeInFullDPS = (params.include_in_full_dps == true),
			slot = params.slot,
			mainActiveSkill = params.main_active_skill or 1,
			mainActiveSkillCalcs = params.main_active_skill or 1,
			gemList = {},
		}
		if params.gems then
			for _, g in ipairs(params.gems) do
				table.insert(sg.gemList, makeGemInstance(g))
			end
		end
		table.insert(list, sg)
		build.skillsTab:ProcessSocketGroup(sg)
		if params.set_as_main or #list == 1 then
			build.mainSocketGroup = #list
		end
	elseif action == "update" then
		local idx = tonumber(params.group_index) or build.mainSocketGroup
		local sg = list[idx]
		if not sg then error("Invalid group_index: " .. tostring(idx)) end
		if params.label ~= nil then sg.label = params.label end
		if params.enabled ~= nil then sg.enabled = params.enabled and true or false end
		if params.include_in_full_dps ~= nil then sg.includeInFullDPS = params.include_in_full_dps and true or false end
		if params.slot ~= nil then sg.slot = params.slot ~= "" and params.slot or nil end
		if params.main_active_skill ~= nil then sg.mainActiveSkill = tonumber(params.main_active_skill) end
		if params.gems then
			sg.gemList = {}
			for _, g in ipairs(params.gems) do
				table.insert(sg.gemList, makeGemInstance(g))
			end
		end
		if params.add_gems then
			for _, g in ipairs(params.add_gems) do
				table.insert(sg.gemList, makeGemInstance(g))
			end
		end
		if params.remove_gems then
			local remSet = {}
			for _, name in ipairs(params.remove_gems) do
				remSet[tostring(name):lower()] = true
			end
			local kept = {}
			for _, gi in ipairs(sg.gemList) do
				if not remSet[(gi.nameSpec or ""):lower()] then
					table.insert(kept, gi)
				end
			end
			sg.gemList = kept
		end
		build.skillsTab:ProcessSocketGroup(sg)
		if params.set_as_main then
			build.mainSocketGroup = idx
		end
	else
		error("Unknown action: " .. tostring(action) .. " (use create, update, or delete)")
	end

	build.skillsTab:UpdateGlobalGemCountAssignments()
	recalc()
	return handlers.get_skills()
end

function handlers.rank_supports(params)
	ensureBuild()
	recalc()
	params = params or {}
	local groupIdx = tonumber(params.group_index) or build.mainSocketGroup
	local sg = build.skillsTab.socketGroupList[groupIdx]
	if not sg then error("Invalid group_index: " .. tostring(groupIdx)) end
	local limit = params.limit or 15

	local env = build.calcsTab.mainEnv
	local activeSkill = nil
	if groupIdx == build.mainSocketGroup and env and env.player and env.player.mainSkill then
		activeSkill = env.player.mainSkill
	elseif sg.displaySkillList and sg.displaySkillList[sg.mainActiveSkill or 1] then
		activeSkill = sg.displaySkillList[sg.mainActiveSkill or 1]
	end
	if not activeSkill then
		error("No active skill found in socket group " .. tostring(groupIdx))
	end

	-- Track already-socketed supports
	local existing = {}
	for _, gi in ipairs(sg.gemList) do
		if gi.gemId then existing[gi.gemId] = true end
		if gi.nameSpec then existing[gi.nameSpec:lower()] = true end
	end

	local prevMain = build.mainSocketGroup
	build.mainSocketGroup = groupIdx
	if prevMain ~= groupIdx then recalc() end

	local calcFunc, baseOutput = build.calcsTab:GetMiscCalculator()
	local useFullDPS = (baseOutput.FullDPS or 0) > 0
	local statKey = params.stat or (useFullDPS and "FullDPS" or ((baseOutput.CombinedDPS or 0) > 0 and "CombinedDPS" or "TotalDPS"))
	local baseVal = type(baseOutput[statKey]) == "number" and baseOutput[statKey] or 0

	local results = {}
	local tested = 0
	local dummyGem = {
		nameSpec = "",
		gemId = nil,
		skillId = nil,
		level = 1,
		quality = params.quality or 0,
		enabled = true,
		count = 1,
	}
	table.insert(sg.gemList, dummyGem)
	local dummyPos = #sg.gemList

	local okLoop, loopErr = pcall(function()
		for gid, gd in pairs(data.gems) do
			local ge = gd.grantedEffect
			if ge and ge.support and not ge.hidden and not ge.fromItem and not existing[gid] and not existing[(gd.name or ""):lower()] then
				local okCompat, compat = pcall(calcLib.canGrantedEffectSupportActiveSkill, ge, activeSkill)
				if okCompat and compat then
					tested = tested + 1
					dummyGem.nameSpec = gd.name
					dummyGem.gemId = gid
					dummyGem.skillId = gd.grantedEffectId
					dummyGem.gemData = gd
					dummyGem.grantedEffect = nil
					dummyGem.level = gd.naturalMaxLevel or 1
					local okCalc, newOut = pcall(calcFunc, {}, useFullDPS, nil, true)
					if okCalc and newOut and isFinite(newOut[statKey]) then
						local nVal = newOut[statKey]
						local delta = nVal - baseVal
						local pct = (baseVal ~= 0) and (delta / math.abs(baseVal) * 100) or 0
						if delta ~= 0 or params.include_zero then
							table.insert(results, {
								name = gd.name,
								gem_color = ge.color or 4,
								gem_id = gid,
								stat = statKey,
								base_val = baseVal,
								new_val = nVal,
								delta = delta,
								pct = pct,
								mana_cost_delta = (isFinite(newOut.ManaCost) and newOut.ManaCost or 0) - (isFinite(baseOutput.ManaCost) and baseOutput.ManaCost or 0),
								spirit_unreserved_delta = (isFinite(newOut.SpiritUnreserved) and newOut.SpiritUnreserved or 0) - (isFinite(baseOutput.SpiritUnreserved) and baseOutput.SpiritUnreserved or 0),
							})
						end
					end
				end
			end
		end
	end)

	-- Always clean up dummy gem and restore mainSocketGroup
	table.remove(sg.gemList, dummyPos)
	build.skillsTab:ProcessSocketGroup(sg)
	build.mainSocketGroup = prevMain
	recalc()

	if not okLoop then error(loopErr) end

	table.sort(results, function(a, b) return a.delta > b.delta end)
	if #results > limit then
		local trimmed = {}
		for i = 1, limit do trimmed[i] = results[i] end
		results = trimmed
	end

	return {
		skill = activeSkill.activeEffect and activeSkill.activeEffect.grantedEffect and activeSkill.activeEffect.grantedEffect.name or "",
		stat = statKey,
		base_value = baseVal,
		compatible_supports_tested = tested,
		top_supports = results,
	}
end

function handlers.get_config(params)
	ensureBuild()
	recalc()
	params = params or {}
	local activeInputs = {}
	for k, v in pairs(build.configTab.input or {}) do
		if k ~= "customMods" and v ~= nil and v ~= false and v ~= "" then
			activeInputs[k] = sanitize(v)
		end
	end

	local matchingOptions = nil
	if params.search and params.search ~= "" then
		local q = params.search:lower()
		matchingOptions = {}
		for var, ctrl in pairs(build.configTab.varControls or {}) do
			local label = stripColors(tostring(ctrl.label or ""))
			if var:lower():find(q, 1, true) or label:lower():find(q, 1, true) then
				local entry = {
					var = var,
					label = label,
					current_value = sanitize(build.configTab.input[var]),
				}
				if ctrl.list then
					local opts = {}
					for _, item in ipairs(ctrl.list) do
						if type(item) == "table" then
							table.insert(opts, { label = stripColors(item.label or ""), val = sanitize(item.val) })
						else
							table.insert(opts, sanitize(item))
						end
					end
					entry.options = opts
				end
				table.insert(matchingOptions, entry)
			end
		end
		table.sort(matchingOptions, function(a, b) return a.var < b.var end)
		local limit = params.limit or 30
		if #matchingOptions > limit then
			local trimmed = {}
			for i = 1, limit do trimmed[i] = matchingOptions[i] end
			matchingOptions = trimmed
		end
	end

	return {
		active_inputs = activeInputs,
		custom_mods = build.configTab.input.customMods or "",
		matching_options = matchingOptions,
	}
end

function handlers.set_config(params)
	ensureBuild()
	params = params or {}
	if params.inputs then
		for k, v in pairs(params.inputs) do
			if v == dkjson.null or v == "" then
				build.configTab.input[k] = nil
			else
				build.configTab.input[k] = v
			end
		end
	end
	if params.custom_mods ~= nil then
		if params.append_custom_mods and build.configTab.input.customMods and #build.configTab.input.customMods > 0 then
			build.configTab.input.customMods = build.configTab.input.customMods .. "\n" .. params.custom_mods
		else
			build.configTab.input.customMods = params.custom_mods
		end
	end
	build.configTab:BuildModList()
	recalc()
	return {
		active_inputs = handlers.get_config({}).active_inputs,
		custom_mods = build.configTab.input.customMods or "",
		summary = getBuildSummary(),
	}
end

function handlers.search_data(params)
	ensureBuild()
	params = params or {}
	local category = (params.category or "gems"):lower()
	local query = (params.query or ""):lower()
	local limit = params.limit or 20

	if category == "classes" then
		local classes = {}
		for cname, cid in pairs(build.spec.tree.classNameMap) do
			local ascs = {}
			for aname, ainfo in pairs(build.spec.tree.ascendNameMap) do
				if ainfo.classId == cid and ainfo.ascendClassId > 0 then
					table.insert(ascs, { id = ainfo.ascendClassId, name = aname })
				end
			end
			table.sort(ascs, function(a, b) return a.id < b.id end)
			table.insert(classes, { id = cid, name = cname, ascendancies = ascs })
		end
		table.sort(classes, function(a, b) return a.id < b.id end)
		return { category = "classes", results = classes }
	elseif category == "gems" then
		local gemType = params.gem_type and params.gem_type:lower() or nil -- "active" or "support"
		local matches = {}
		for gid, gd in pairs(data.gems) do
			local ge = gd.grantedEffect
			if ge and not ge.hidden then
				local isSup = ge.support and true or false
				local ok = true
				if gemType == "support" and not isSup then ok = false end
				if gemType == "active" and isSup then ok = false end
				if ok and query ~= "" then
					local hay = (gd.name or ""):lower() .. " " .. (ge.description or ""):lower()
					if not hay:find(query, 1, true) then ok = false end
				end
				if ok then
					local tags = {}
					if gd.tags then
						for t, v in pairs(gd.tags) do
							if v then table.insert(tags, t) end
						end
						table.sort(tags)
					end
					table.insert(matches, {
						name = gd.name,
						gem_id = gid,
						is_support = isSup,
						max_level = gd.naturalMaxLevel,
						tags = tags,
						description = stripColors(ge.description or ""),
					})
				end
			end
		end
		table.sort(matches, function(a, b)
			local aExact = (a.name:lower() == query) and 0 or 1
			local bExact = (b.name:lower() == query) and 0 or 1
			if aExact ~= bExact then return aExact < bExact end
			return a.name < b.name
		end)
		local total = #matches
		if #matches > limit then
			local trimmed = {}
			for i = 1, limit do trimmed[i] = matches[i] end
			matches = trimmed
		end
		return { category = "gems", total_matches = total, results = matches }
	elseif category == "uniques" then
		local matches = {}
		for cat, list in pairs(data.uniques) do
			for _, raw in ipairs(list) do
				if query == "" or raw:lower():find(query, 1, true) then
					local name = raw:match("^([^\r\n]+)") or ""
					local base = raw:match("^[^\r\n]+\r?\n([^\r\n]+)") or ""
					table.insert(matches, {
						name = name,
						base = base,
						category = cat,
						raw = raw,
					})
				end
			end
		end
		table.sort(matches, function(a, b)
			local aName = a.name:lower():find(query, 1, true) and 0 or 1
			local bName = b.name:lower():find(query, 1, true) and 0 or 1
			if aName ~= bName then return aName < bName end
			return a.name < b.name
		end)
		local total = #matches
		if #matches > limit then
			local trimmed = {}
			for i = 1, limit do trimmed[i] = matches[i] end
			matches = trimmed
		end
		return { category = "uniques", total_matches = total, results = matches }
	elseif category == "bases" then
		local matches = {}
		for bname, bdata in pairs(data.itemBases) do
			local hay = bname:lower() .. " " .. (bdata.type or ""):lower() .. " " .. (bdata.implicit or ""):lower()
			if query == "" or hay:find(query, 1, true) then
				table.insert(matches, {
					name = bname,
					type = bdata.type,
					sub_type = bdata.subType,
					implicit = bdata.implicit,
					req = sanitize(bdata.req),
					weapon = sanitize(bdata.weapon),
					armour = sanitize(bdata.armour),
				})
			end
		end
		table.sort(matches, function(a, b) return a.name < b.name end)
		local total = #matches
		if #matches > limit then
			local trimmed = {}
			for i = 1, limit do trimmed[i] = matches[i] end
			matches = trimmed
		end
		return { category = "bases", total_matches = total, results = matches }
	else
		error("Unknown category: " .. tostring(category) .. " (use gems, uniques, bases, or classes)")
	end
end

function handlers.run_lua(params)
	ensureBuild()
	local code = params and params.code
	if not code or code == "" then error("Missing code") end
	local chunk, err = loadstring("return " .. code)
	if not chunk then
		chunk, err = loadstring(code)
	end
	if not chunk then error("Lua compile error: " .. tostring(err)) end
	local results = { chunk() }
	if params.recalc then
		recalc()
	end
	if #results <= 1 then
		return { result = sanitize(results[1]) }
	end
	return { results = sanitize(results) }
end

-- Initialize a blank build immediately so the worker is warm and ready
newBlankBuild("Untitled PoE2 Build")

-- Signal readiness on stdout
real_stdout:write(dkjson.encode({ ready = true, pob_version = getPoBVersion(), tree_version = build.spec.treeVersion }) .. "\n")
real_stdout:flush()

-- Main JSON-RPC line loop
while true do
	local line = io.read("*l")
	if not line then
		break
	end
	line = line:gsub("\r$", "")
	if line ~= "" then
		local req, _, decErr = dkjson.decode(line)
		local resp
		if not req or type(req) ~= "table" then
			resp = { id = nil, error = "Invalid JSON request: " .. tostring(decErr) }
		else
			local handler = handlers[req.method]
			if not handler then
				resp = { id = req.id, error = "Unknown method: " .. tostring(req.method) }
			else
				local ok, res = xpcall(function() return handler(req.params) end, debug.traceback)
				if ok then
					resp = { id = req.id, result = sanitize(res) }
				else
					resp = { id = req.id, error = tostring(res) }
				end
			end
		end
		local encoded, encErr = dkjson.encode(resp)
		if not encoded then
			encoded = dkjson.encode({ id = req and req.id, error = "JSON encode error: " .. tostring(encErr) })
		end
		real_stdout:write(encoded .. "\n")
		real_stdout:flush()
	end
end
