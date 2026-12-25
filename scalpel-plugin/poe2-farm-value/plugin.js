// PoE2 Farm Value — Native Scalpel Plugin
// Uses Scalpel's built-in live economy (ctx.prices) + optional PoE2 PoB Studio
// localhost sync (http://127.0.0.1:8787/api/farming) for GGG Trade2 rolled tablet
// medians and live PoB Build-Fit scoring.

const STUDIO_BASE = "http://127.0.0.1:8787";
const STUDIO_SYNC_INTERVAL_MS = 5 * 60 * 1000;

const ICON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/><path d="M4 21h16"/></svg>`;

/* __CATALOG_START__ */
const CATALOG = {
  "schema_version": 1,
  "league_default": "Conquerors of Wraeclast",
  "patch": "1.0.1",
  "source_note": "Curated from Maxroll PoE2 Conquerors of Wraeclast (1.0/1.0.1) currency guides; all inputs, outputs, and tablet floors priced dynamically from live poe.ninja PoE2 Exchange + cached GGG Trade2.",
  "trade2_tablet_queries": {
    "Irradiated Tablet": {
      "label": "Irradiated Tablet (base)",
      "type": "Irradiated Tablet",
      "rarity": "nonunique",
      "min_uses": 3,
      "fallback_div": 0.04
    },
    "Overseer Tablet": {
      "label": "Overseer Tablet (boss)",
      "type": "Overseer Tablet",
      "rarity": "nonunique",
      "min_uses": 3,
      "fallback_div": 0.08
    },
    "Ritual Tablet": {
      "label": "Ritual Tablet (rolled)",
      "type": "Ritual Tablet",
      "rarity": "nonunique",
      "min_uses": 3,
      "fallback_div": 0.15
    },
    "Breach Tablet": {
      "label": "Breach Tablet (rolled)",
      "type": "Breach Tablet",
      "rarity": "nonunique",
      "min_uses": 3,
      "fallback_div": 0.18
    },
    "Delirium Tablet": {
      "label": "Delirium Tablet (rolled)",
      "type": "Delirium Tablet",
      "rarity": "nonunique",
      "min_uses": 3,
      "fallback_div": 0.12
    },
    "Expedition Tablet": {
      "label": "Expedition Tablet (rolled)",
      "type": "Expedition Tablet",
      "rarity": "nonunique",
      "min_uses": 3,
      "fallback_div": 0.06
    },
    "Temple Tablet": {
      "label": "Temple Tablet (rolled)",
      "type": "Temple Tablet",
      "rarity": "nonunique",
      "min_uses": 3,
      "fallback_div": 0.25
    },
    "Wraeclast Besieged": {
      "label": "Wraeclast Besieged (Unique Breach Tablet)",
      "type": "Breach Tablet",
      "name": "Wraeclast Besieged",
      "fallback_div": 1.2
    }
  },
  "strategies": [
    {
      "id": "citadel-halls-rush",
      "name": "Citadel & Matriarch/Patriarch Halls Rush",
      "source": "Maxroll 1.0",
      "category": "Boss & Fragments",
      "guide_url": "https://maxroll.gg/poe2/currency/citadel-farming-strategy",
      "summary": "Fast T15 map rushing and Atlas pathing to locate Citadels and Matriarch/Patriarch Halls. Farms guaranteed Crisis Fragments, Origin Cores/Sparks, and Arbiter Keys with zero Item Rarity requirement.",
      "default_maps_per_hour": 14,
      "difficulty": 3,
      "investment": 1,
      "requirements": {
        "min_dps": 500000,
        "min_ehp": 35000,
        "min_chaos_res": 15,
        "recommended_iir": 0,
        "prefers_boss_dps": true,
        "prefers_ms": true
      },
      "setup": {
        "waystone": "T15 Waystones with high Waystone Drop Chance (kill map boss fast, ignore low-density corners).",
        "tablets": "1x Overseer Tablet + Irradiated Tablets on pathing towers for extra boss loot & fast completion.",
        "tips": [
          "Crisis Fragments (Ancient/Faded/Weathered) and Origin Cores sell instantly on the Currency Exchange.",
          "Zero Item Rarity % required — pure boss DPS and movement speed scaling.",
          "Ideal for high burst melee bossers like Eviscerate."
        ]
      },
      "regexes": [],
      "inputs": [
        {
          "name": "Overseer Tablet",
          "source": "trade2",
          "qty_per_map": 0.1,
          "note": "1x Overseer Tablet (10 uses)"
        },
        {
          "name": "Irradiated Tablet",
          "source": "trade2",
          "qty_per_map": 0.2,
          "note": "2x Irradiated Tablets (10 uses)"
        }
      ],
      "outputs": [
        {
          "name": "Faded Crisis Fragment",
          "source": "ninja",
          "qty_per_map": 0.055,
          "note": "~1 per 18 maps"
        },
        {
          "name": "Ancient Crisis Fragment",
          "source": "ninja",
          "qty_per_map": 0.055,
          "note": "~1 per 18 maps"
        },
        {
          "name": "Weathered Crisis Fragment",
          "source": "ninja",
          "qty_per_map": 0.055,
          "note": "~1 per 18 maps"
        },
        {
          "name": "Origin Core",
          "source": "ninja",
          "qty_per_map": 0.08,
          "note": "Halls completion"
        },
        {
          "name": "Origin Spark",
          "source": "ninja",
          "qty_per_map": 0.14,
          "note": "Hall boss drops"
        },
        {
          "name": "The Arbiter's Reliquary Key",
          "source": "ninja",
          "qty_per_map": 0.004,
          "note": "Rare jackpot drop"
        },
        {
          "name": "Divine Orb",
          "source": "ninja",
          "qty_per_map": 0.05,
          "note": "Raw currency baseline"
        }
      ]
    },
    {
      "id": "castle-sevira-rush",
      "name": "Conqueror Castles & Sevira Boss Rush",
      "source": "Maxroll 1.0 (1.0.1 Buffed)",
      "category": "Conquerors League",
      "guide_url": "https://maxroll.gg/poe2/currency/conqueror-castles-farming-strategy",
      "summary": "Gather supplies across T15+ maps, siege Conqueror Castles, beckon Warlords, and cycle Sevira, Sovereign of Silas (buffed in 1.0.1 to drop full Pinnacle loot) for Signets, Forgemarks, and Bloodvials.",
      "default_maps_per_hour": 12,
      "difficulty": 4,
      "investment": 2,
      "requirements": {
        "min_dps": 800000,
        "min_ehp": 45000,
        "min_chaos_res": 25,
        "recommended_iir": 80,
        "prefers_boss_dps": true,
        "prefers_ms": false
      },
      "setup": {
        "waystone": "T15+ rare Waystones (Warlords require T15+ in 1.0.1).",
        "tablets": "Irradiated + Overseer Tablets for pack density and quick supply/warlord cycles.",
        "tips": [
          "1.0.1 buffed Sevira to full Pinnacle Boss loot quantity/quality (+50% Life, watch for Corrupted Blood!).",
          "Eternal Gold, Sovereign Iron, Undying Hide, and Auric Gold are liquid endgame crafting staples.",
          "Maxroll recommends ~80–100% IIR on gear when possible, though Signets and Forgemarks still carry steady profit."
        ]
      },
      "regexes": [],
      "inputs": [
        {
          "name": "Irradiated Tablet",
          "source": "trade2",
          "qty_per_map": 0.2,
          "note": "2x Irradiated Tablets (10 uses)"
        },
        {
          "name": "Overseer Tablet",
          "source": "trade2",
          "qty_per_map": 0.1,
          "note": "1x Overseer Tablet (10 uses)"
        }
      ],
      "outputs": [
        {
          "name": "Sevira's Second Signet",
          "source": "ninja",
          "qty_per_map": 0.045,
          "note": "Castle Warlords"
        },
        {
          "name": "Sevira's Third Signet",
          "source": "ninja",
          "qty_per_map": 0.045,
          "note": "Castle Warlords"
        },
        {
          "name": "Sevira's First Signet",
          "source": "ninja",
          "qty_per_map": 0.045,
          "note": "Castle Warlords"
        },
        {
          "name": "Sovereign Iron",
          "source": "ninja",
          "qty_per_map": 0.025,
          "note": "High-tier Forgemark"
        },
        {
          "name": "Eternal Gold",
          "source": "ninja",
          "qty_per_map": 0.02,
          "note": "Perfect jewellery Forgemark"
        },
        {
          "name": "Auric Gold",
          "source": "ninja",
          "qty_per_map": 0.075,
          "note": "Greater jewellery Forgemark"
        },
        {
          "name": "Bloodvial of Eldra",
          "source": "ninja",
          "qty_per_map": 0.08,
          "note": "1.0.1 Shield/Focus pool"
        },
        {
          "name": "Bloodvial of Sevira",
          "source": "ninja",
          "qty_per_map": 0.09,
          "note": "Sevira / Sanguar drop"
        },
        {
          "name": "Divine Orb",
          "source": "ninja",
          "qty_per_map": 0.06,
          "note": "Raw drops & chase share"
        }
      ]
    },
    {
      "id": "tablet-farming",
      "name": "Irradiated Tablet Farming & Crafting",
      "source": "Maxroll 1.0",
      "category": "Tablets & Crafting",
      "guide_url": "https://maxroll.gg/poe2/currency/tablet-farming-strategy",
      "summary": "Budget-friendly strategy using Irradiated Tablets to spawn multiple league mechanics with increased tablet drop rates, then regex-filtering and crafting high-value Temple, Ritual, and Breach Tablets.",
      "default_maps_per_hour": 14,
      "difficulty": 2,
      "investment": 1,
      "requirements": {
        "min_dps": 300000,
        "min_ehp": 30000,
        "min_chaos_res": 10,
        "recommended_iir": 0,
        "prefers_boss_dps": false,
        "prefers_ms": true
      },
      "setup": {
        "waystone": "T15 rare Waystones; prioritize fast full clears and extra league mechanics.",
        "tablets": "3x Irradiated Tablets rolled with '% increased Tablets found in Area' + extra mechanics.",
        "tips": [
          "Dump all dropped tablets into a quad tab and use the Jackpot / Good Mods regexes below to spot multi-div rolls.",
          "Very low entry cost — almost impossible to lose currency per map.",
          "Great solo farm when you want consistent sales without high-variance jackpots."
        ]
      },
      "regexes": [
        {
          "label": "Jackpot Tablet Regex",
          "pattern": "\"wne|o g|tac|ant$|mes|wh\""
        },
        {
          "label": "Good Mods Tablet Regex",
          "pattern": "\"wne|a v|ap t|h m|on m|eb|ts f|t,|rri|nco|fra|har|lled|four|iced|^rer|l fa|ier$|^ve\""
        }
      ],
      "inputs": [
        {
          "name": "Irradiated Tablet",
          "source": "trade2",
          "qty_per_map": 0.3,
          "note": "3x Irradiated Tablets (10 uses)"
        }
      ],
      "outputs": [
        {
          "name": "Temple Tablet",
          "source": "trade2",
          "qty_per_map": 0.35,
          "note": "High-demand boss-rush tablets"
        },
        {
          "name": "Breach Tablet",
          "source": "trade2",
          "qty_per_map": 0.45,
          "note": "Core juicing supply"
        },
        {
          "name": "Ritual Tablet",
          "source": "trade2",
          "qty_per_map": 0.35,
          "note": "Omen farmer demand"
        },
        {
          "name": "Delirium Tablet",
          "source": "trade2",
          "qty_per_map": 0.25,
          "note": "High-value Delirium tablets"
        },
        {
          "name": "Overseer Tablet",
          "source": "trade2",
          "qty_per_map": 0.4,
          "note": "Boss-rush supply"
        },
        {
          "name": "Origin Spark",
          "source": "ninja",
          "qty_per_map": 0.06,
          "note": "Side loot"
        },
        {
          "name": "Divine Orb",
          "source": "ninja",
          "qty_per_map": 0.12,
          "note": "Raw currency + Jackpot regex tablet sales"
        }
      ]
    },
    {
      "id": "ritual-omen-jackpot",
      "name": "Ritual Altars & Omen Jackpot",
      "source": "Maxroll 1.0",
      "category": "Ritual & Omens",
      "guide_url": "https://maxroll.gg/poe2/currency/ritual-farming-guide",
      "summary": "Stack Ritual Tablets with extra Rerolls and reduced Deferral cost to hunt mega-ticket Omens (Chaotic Monsters/Rarity/Quantity, Omen of Light, Annulment/Erasure, Whittling) and Audience with the King.",
      "default_maps_per_hour": 11,
      "difficulty": 4,
      "investment": 3,
      "requirements": {
        "min_dps": 600000,
        "min_ehp": 48000,
        "min_chaos_res": 40,
        "recommended_iir": 0,
        "prefers_boss_dps": false,
        "prefers_ms": false
      },
      "setup": {
        "waystone": "T15 high-pack-size Waystones (more monsters in circle = more Tribute for rerolls).",
        "tablets": "3x Ritual Tablets with +1 Reroll / reduced Tribute cost / increased Omen chance.",
        "tips": [
          "High variance — steady income comes from Whittling, Annulment/Erasure Omens & Audience with the King, with 13–30 div spikes from Omen of Light / Chaotic Omens.",
          "Zero Item Rarity required; Ritual favour windows ignore player IIR.",
          "Tight ritual circles punish low Chaos Res — aim for 40%+ Chaos Res before pushing heavily."
        ]
      },
      "regexes": [],
      "inputs": [
        {
          "name": "Ritual Tablet",
          "source": "trade2",
          "qty_per_map": 0.3,
          "note": "3x Ritual Tablets (10 uses each)"
        }
      ],
      "outputs": [
        {
          "name": "Omen of Chaotic Monsters",
          "source": "ninja",
          "qty_per_map": 0.004,
          "note": "~1 per 250 maps"
        },
        {
          "name": "Omen of Chaotic Rarity",
          "source": "ninja",
          "qty_per_map": 0.004,
          "note": "~1 per 250 maps"
        },
        {
          "name": "Omen of Light",
          "source": "ninja",
          "qty_per_map": 0.008,
          "note": "~1 per 125 maps"
        },
        {
          "name": "Omen of Sinistral Annulment",
          "source": "ninja",
          "qty_per_map": 0.015,
          "note": "High-value crafting omen"
        },
        {
          "name": "Omen of Dextral Annulment",
          "source": "ninja",
          "qty_per_map": 0.018,
          "note": "High-value crafting omen"
        },
        {
          "name": "Omen of Whittling",
          "source": "ninja",
          "qty_per_map": 0.03,
          "note": "Bread-and-butter omen"
        },
        {
          "name": "An Audience with the King",
          "source": "ninja",
          "qty_per_map": 0.14,
          "note": "Steady fragment drop"
        },
        {
          "name": "Head of the King",
          "source": "ninja",
          "qty_per_map": 0.04,
          "note": "Boss reward"
        }
      ]
    },
    {
      "id": "breach-deli-juiced",
      "name": "Juiced Breach + Delirium Rares",
      "source": "Maxroll 1.0",
      "category": "Juiced Mapping",
      "guide_url": "https://maxroll.gg/poe2/currency/breach-farming-strategy",
      "summary": "High-investment mapping pairing Breach Tablets + Wraeclast Besieged with Delirium fog to flood maps with Rare monsters for Breachstones, Refined Catalysts, Liquid Emotions, Gold, and raw Divine drops.",
      "default_maps_per_hour": 9,
      "difficulty": 5,
      "investment": 5,
      "requirements": {
        "min_dps": 900000,
        "min_ehp": 55000,
        "min_chaos_res": 50,
        "recommended_iir": 100,
        "prefers_boss_dps": false,
        "prefers_ms": true
      },
      "setup": {
        "waystone": "6-mod T15 Waystones distilled with Liquid Emotions (Paranoia/Ire/Guilt).",
        "tablets": "2x Breach Tablets (+rare monsters / density) + Wraeclast Besieged + Delirium Tablet.",
        "tips": [
          "Highest ceiling for raw currency + Gold/hr, but scales heavily with 100%+ Item Rarity on gear.",
          "Requires strong Chaos Res (50%+) and recovery to survive overlapping Breach + Delirium rare packs.",
          "Convert Breach Splinters and Catalysts in bulk via the Currency Exchange."
        ]
      },
      "regexes": [],
      "inputs": [
        {
          "name": "Breach Tablet",
          "source": "trade2",
          "qty_per_map": 0.2,
          "note": "2x Breach Tablets (10 uses)"
        },
        {
          "name": "Wraeclast Besieged",
          "source": "trade2",
          "qty_per_map": 0.1,
          "note": "1x Unique Breach Tablet"
        },
        {
          "name": "Delirium Tablet",
          "source": "trade2",
          "qty_per_map": 0.1,
          "note": "1x Delirium Tablet (10 uses)"
        }
      ],
      "outputs": [
        {
          "name": "Breachstone",
          "source": "ninja",
          "qty_per_map": 0.22,
          "note": "Splinter completion rate"
        },
        {
          "name": "Refined Necrotic Catalyst",
          "source": "ninja",
          "qty_per_map": 0.14,
          "note": "High-demand catalyst"
        },
        {
          "name": "Reaver Catalyst",
          "source": "ninja",
          "qty_per_map": 0.35,
          "note": "Attack catalyst"
        },
        {
          "name": "Concentrated Liquid Isolation",
          "source": "ninja",
          "qty_per_map": 0.015,
          "note": "Rare top-tier emotion"
        },
        {
          "name": "Concentrated Liquid Suffering",
          "source": "ninja",
          "qty_per_map": 0.045,
          "note": "High-tier emotion"
        },
        {
          "name": "Concentrated Liquid Fear",
          "source": "ninja",
          "qty_per_map": 0.12,
          "note": "Steady emotion"
        },
        {
          "name": "Divine Orb",
          "source": "ninja",
          "qty_per_map": 0.25,
          "note": "Raw currency + t0/gear drops"
        }
      ]
    },
    {
      "id": "delirium-simulacrum",
      "name": "Delirium Emotions & Simulacrum Farm",
      "source": "Maxroll 1.0",
      "category": "Delirium",
      "guide_url": "https://maxroll.gg/poe2/currency/delirium-farming-strategy",
      "summary": "Focused Delirium mirror & splinter farming to print Simulacrums (9+ div!) and Concentrated Liquid Emotions (Isolation, Suffering, Ferocity, Fear) with consistent Currency Exchange liquidity.",
      "default_maps_per_hour": 11,
      "difficulty": 4,
      "investment": 2,
      "requirements": {
        "min_dps": 650000,
        "min_ehp": 48000,
        "min_chaos_res": 35,
        "recommended_iir": 0,
        "prefers_boss_dps": false,
        "prefers_ms": true
      },
      "setup": {
        "waystone": "T15 linear/open layout Waystones with high pack size.",
        "tablets": "3x Delirium Tablets with increased Simulacrum Splinters & Liquid Emotion drop chance.",
        "tips": [
          "Simulacrum prices are massive (~9 div) — splinter scaling is super consistent profit.",
          "Emotion rewards and Simulacrum splinters do not require player Item Rarity %.",
          "Watch out for Delirium on-death explosions in tight corridors."
        ]
      },
      "regexes": [],
      "inputs": [
        {
          "name": "Delirium Tablet",
          "source": "trade2",
          "qty_per_map": 0.3,
          "note": "3x Delirium Tablets (10 uses each)"
        }
      ],
      "outputs": [
        {
          "name": "Simulacrum",
          "source": "ninja",
          "qty_per_map": 0.045,
          "note": "~1 full Simulacrum per 22 maps"
        },
        {
          "name": "Concentrated Liquid Isolation",
          "source": "ninja",
          "qty_per_map": 0.012,
          "note": "Chase anoint emotion"
        },
        {
          "name": "Concentrated Liquid Suffering",
          "source": "ninja",
          "qty_per_map": 0.04,
          "note": "High-tier emotion"
        },
        {
          "name": "Potent Liquid Ferocity",
          "source": "ninja",
          "qty_per_map": 0.035,
          "note": "High-demand emotion"
        },
        {
          "name": "Concentrated Liquid Fear",
          "source": "ninja",
          "qty_per_map": 0.14,
          "note": "Used in Fervour/Bestial Rage"
        },
        {
          "name": "Liquid Despair",
          "source": "ninja",
          "qty_per_map": 0.25,
          "note": "Steady mid-tier drops"
        }
      ]
    },
    {
      "id": "sanguar-essences",
      "name": "Sanguar Essences & Crimson Wildwood",
      "source": "1.0.1 Buffed Meta",
      "category": "Essences & Sanguar",
      "guide_url": "https://maxroll.gg/poe2/currency/essence-farming-strategy",
      "summary": "Low-investment farm targeting the newly added 1.0.1 Sanguar Essences (Bloodbound Essence, Essence of the Sanguar), corrupted Essences (Horror/Battle/Hysteria), and Crimson Wildwood Forgemarks.",
      "default_maps_per_hour": 14,
      "difficulty": 3,
      "investment": 1,
      "requirements": {
        "min_dps": 450000,
        "min_ehp": 38000,
        "min_chaos_res": 20,
        "recommended_iir": 0,
        "prefers_boss_dps": true,
        "prefers_ms": true
      },
      "setup": {
        "waystone": "Fast T15 Waystones (essence monsters scale with map mods — avoid lethal combo mods).",
        "tablets": "Irradiated Tablets + Essence Atlas nodes + Vaal Orbs for corrupting high-tier Essences.",
        "tips": [
          "Patch 1.0.1 buffed Sanguar Essence rewards and introduced Bloodbound Essence (~4+ div) & Essence of the Sanguar (~1+ div).",
          "Zero Item Rarity required — single-target burst DPS deletes essence rares instantly.",
          "Very low entry cost and super consistent Div/hr."
        ]
      },
      "regexes": [],
      "inputs": [
        {
          "name": "Irradiated Tablet",
          "source": "trade2",
          "qty_per_map": 0.2,
          "note": "2x Irradiated Tablets (10 uses)"
        }
      ],
      "outputs": [
        {
          "name": "Bloodbound Essence",
          "source": "ninja",
          "qty_per_map": 0.045,
          "note": "New 1.0.1 chase Sanguar essence"
        },
        {
          "name": "Essence of the Sanguar",
          "source": "ninja",
          "qty_per_map": 0.14,
          "note": "New 1.0.1 Sanguar essence"
        },
        {
          "name": "Essence of Horror",
          "source": "ninja",
          "qty_per_map": 0.08,
          "note": "Corrupted essence hit"
        },
        {
          "name": "Essence of Battle",
          "source": "ninja",
          "qty_per_map": 0.07,
          "note": "Attack crafting essence"
        },
        {
          "name": "Essence of Hysteria",
          "source": "ninja",
          "qty_per_map": 0.06,
          "note": "Corrupted essence hit"
        },
        {
          "name": "Auric Gold",
          "source": "ninja",
          "qty_per_map": 0.04,
          "note": "Wildwood / Sanguar drops"
        },
        {
          "name": "Divine Orb",
          "source": "ninja",
          "qty_per_map": 0.04,
          "note": "Raw currency baseline"
        }
      ]
    },
    {
      "id": "expedition-flux",
      "name": "Expedition Logbooks, Flux & Olroth",
      "source": "Maxroll 1.0",
      "category": "Expedition",
      "guide_url": "https://maxroll.gg/poe2/currency/expedition-farming-strategy",
      "summary": "Farm Expedition Tablets and Logbooks for Perfect Flux (~25 div jackpot!), Olroth's Reliquary Keys, Sagas, and Verisium Alloys.",
      "default_maps_per_hour": 10,
      "difficulty": 3,
      "investment": 1,
      "requirements": {
        "min_dps": 400000,
        "min_ehp": 40000,
        "min_chaos_res": 20,
        "recommended_iir": 0,
        "prefers_boss_dps": true,
        "prefers_ms": false
      },
      "setup": {
        "waystone": "T15 Waystones or chain ilvl 79+ Expedition Logbooks directly.",
        "tablets": "Expedition Tablets with increased Logbooks & Runic Monsters.",
        "tips": [
          "Watch out for 'Immune to Physical Damage' or 'Cannot Leech' remnants on melee builds!",
          "Zero Item Rarity required — chest & remnant scaling drives loot.",
          "Perfect Flux (~25 div) provides huge upside alongside steady Logbook/Alloy sales."
        ]
      },
      "regexes": [],
      "inputs": [
        {
          "name": "Expedition Tablet",
          "source": "trade2",
          "qty_per_map": 0.2,
          "note": "2x Expedition Tablets (10 uses)"
        },
        {
          "name": "Expedition Logbook",
          "source": "ninja",
          "qty_per_map": 0.25,
          "note": "Optional logbook chain share"
        }
      ],
      "outputs": [
        {
          "name": "Perfect Flux",
          "source": "ninja",
          "qty_per_map": 0.012,
          "note": "Mega jackpot (~1 per 80 runs)"
        },
        {
          "name": "Olroth's Reliquary Key",
          "source": "ninja",
          "qty_per_map": 0.035,
          "note": "Olroth boss drop"
        },
        {
          "name": "Uhtred's Saga",
          "source": "ninja",
          "qty_per_map": 0.08,
          "note": "Expedition drop"
        },
        {
          "name": "Celestial Alloy",
          "source": "ninja",
          "qty_per_map": 0.14,
          "note": "Verisium crafting alloy"
        },
        {
          "name": "Void Flux",
          "source": "ninja",
          "qty_per_map": 0.22,
          "note": "Steady flux drops"
        },
        {
          "name": "Expedition Logbook",
          "source": "ninja",
          "qty_per_map": 0.35,
          "note": "Logbook sustain + surplus"
        }
      ]
    }
  ]
};
/* __CATALOG_END__ */

const STYLES = `
.pfv-root {
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  background: var(--bg, #0d1017);
  color: var(--text, #e6edf7);
  font-family: inherit;
  font-size: 12px;
  overflow: hidden;
}
.pfv-root * {
  box-sizing: border-box;
  scrollbar-width: thin;
  scrollbar-color: #2d3748 transparent;
}
.pfv-root ::-webkit-scrollbar { width: 6px; height: 6px; }
.pfv-root ::-webkit-scrollbar-track { background: transparent; }
.pfv-root ::-webkit-scrollbar-thumb { background: #2d3748; border-radius: 999px; }

.pfv-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: var(--bg-card, #141925);
  border: 1px solid var(--border, #252f42);
  border-radius: var(--radius, 8px);
}
.pfv-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.pfv-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(255,255,255,0.04);
  border: 1px solid var(--border, #252f42);
  color: var(--text-dim, #97a5bd);
  font-size: 11px;
  white-space: nowrap;
}
.pfv-pill strong { color: var(--text, #e6edf7); font-weight: 600; }
.pfv-pill.ok { border-color: rgba(74, 222, 128, 0.35); color: #86efac; }
.pfv-pill.warn { border-color: rgba(251, 191, 36, 0.35); color: #fcd34d; }

.pfv-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pfv-select, .pfv-btn {
  background: rgba(255,255,255,0.05);
  color: var(--text, #e6edf7);
  border: 1px solid var(--border, #252f42);
  border-radius: 6px;
  padding: 4px 9px;
  font-size: 11.5px;
  font-family: inherit;
  cursor: pointer;
}
.pfv-btn:hover, .pfv-select:hover {
  background: var(--bg-hover, rgba(255,255,255,0.09));
  border-color: var(--accent-dim, #a78246);
}
.pfv-btn.primary {
  background: rgba(212, 168, 83, 0.16);
  border-color: rgba(212, 168, 83, 0.55);
  color: #f6d58c;
  font-weight: 600;
}
.pfv-btn:disabled { opacity: 0.5; cursor: wait; }

.pfv-movers {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  padding: 4px 2px;
  flex-shrink: 0;
}
.pfv-movers-label {
  font-size: 11px;
  color: var(--text-dim, #97a5bd);
  white-space: nowrap;
  font-weight: 600;
}
.pfv-mover-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--bg-card, #141925);
  border: 1px solid var(--border, #252f42);
  font-size: 11px;
  white-space: nowrap;
}
.pfv-up { color: #4ade80; }
.pfv-down { color: #f87171; }
.pfv-dim { color: var(--text-dim, #97a5bd); }

.pfv-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(300px, 1fr) minmax(350px, 1.15fr);
  gap: 10px;
}
@media (max-width: 780px) {
  .pfv-grid { grid-template-columns: 1fr; }
}

.pfv-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  overflow-y: auto;
  padding-right: 4px;
  min-height: 0;
}
.pfv-card {
  background: var(--bg-card, #141925);
  border: 1px solid var(--border, #252f42);
  border-radius: var(--radius, 8px);
  padding: 9px 11px;
  cursor: pointer;
  transition: border-color 120ms ease, background 120ms ease;
}
.pfv-card:hover {
  background: var(--bg-hover, #192131);
  border-color: rgba(212, 168, 83, 0.45);
}
.pfv-card.active {
  border-color: var(--accent, #d4a853);
  background: rgba(212, 168, 83, 0.08);
}
.pfv-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}
.pfv-rank {
  display: inline-block;
  font-family: var(--font-mono, monospace);
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(212, 168, 83, 0.16);
  color: #f6d58c;
  margin-right: 5px;
}
.pfv-name {
  font-weight: 600;
  font-size: 13px;
  color: var(--text, #e6edf7);
}
.pfv-meta {
  font-size: 11px;
  color: var(--text-dim, #97a5bd);
  margin-top: 2px;
}
.pfv-divhr {
  text-align: right;
  white-space: nowrap;
}
.pfv-divhr-val {
  font-family: var(--font-mono, monospace);
  font-size: 14px;
  font-weight: 700;
  color: #f6d58c;
}
.pfv-card-metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-top: 8px;
  padding-top: 7px;
  border-top: 1px solid rgba(255,255,255,0.06);
  font-size: 11px;
}
.pfv-metric-lbl {
  color: var(--text-dim, #97a5bd);
  font-size: 10px;
}
.pfv-metric-val {
  font-family: var(--font-mono, monospace);
  font-weight: 600;
  margin-top: 1px;
}

.pfv-fit {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 4px;
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  font-weight: 700;
}
.pfv-fit-S { background: rgba(74, 222, 128, 0.18); color: #86efac; border: 1px solid rgba(74, 222, 128, 0.4); }
.pfv-fit-A { background: rgba(96, 165, 250, 0.18); color: #93c5fd; border: 1px solid rgba(96, 165, 250, 0.4); }
.pfv-fit-B { background: rgba(251, 191, 36, 0.18); color: #fcd34d; border: 1px solid rgba(251, 191, 36, 0.4); }
.pfv-fit-C { background: rgba(248, 113, 113, 0.18); color: #fca5a5; border: 1px solid rgba(248, 113, 113, 0.4); }
.pfv-fit-none { background: rgba(255,255,255,0.06); color: var(--text-dim, #97a5bd); }

.pfv-detail {
  background: var(--bg-card, #141925);
  border: 1px solid var(--border, #252f42);
  border-radius: var(--radius, 8px);
  padding: 12px 14px;
  overflow-y: auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.pfv-detail-title {
  font-size: 15px;
  font-weight: 700;
  color: #f6d58c;
  margin: 0;
}
.pfv-detail-summary {
  margin: 4px 0 0;
  color: var(--text-dim, #a7b4ca);
  line-height: 1.45;
  font-size: 12px;
}
.pfv-kpis {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 7px;
}
.pfv-kpi {
  background: rgba(0,0,0,0.22);
  border: 1px solid var(--border, #252f42);
  border-radius: 6px;
  padding: 7px 8px;
}
.pfv-kpi-lbl {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-dim, #97a5bd);
}
.pfv-kpi-val {
  font-family: var(--font-mono, monospace);
  font-size: 13.5px;
  font-weight: 700;
  margin-top: 3px;
}

.pfv-pace {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  background: rgba(0,0,0,0.2);
  border: 1px solid var(--border, #252f42);
  border-radius: 6px;
}
.pfv-pace input[type="range"] {
  flex: 1;
  accent-color: var(--accent, #d4a853);
}

.pfv-section-title {
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-dim, #97a5bd);
  margin: 0 0 5px;
}
.pfv-notes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.pfv-note-chip {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--border, #252f42);
  background: rgba(255,255,255,0.03);
}
.pfv-note-pos { border-color: rgba(74, 222, 128, 0.35); color: #86efac; }
.pfv-note-warn { border-color: rgba(251, 191, 36, 0.4); color: #fcd34d; }
.pfv-note-neg { border-color: rgba(248, 113, 113, 0.45); color: #fca5a5; }

.pfv-regex-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 5px 7px;
  border: 1px solid var(--border, #252f42);
  border-radius: 6px;
  background: rgba(0,0,0,0.22);
  margin-bottom: 5px;
}
.pfv-regex-lbl {
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  color: #f6d58c;
}
.pfv-regex-code {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  white-space: nowrap;
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  color: #cbd5e1;
  padding: 2px 4px;
}

.pfv-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11.5px;
}
.pfv-table th {
  text-align: left;
  font-size: 10px;
  text-transform: uppercase;
  color: var(--text-dim, #97a5bd);
  padding: 4px 5px;
  border-bottom: 1px solid var(--border, #252f42);
}
.pfv-table td {
  padding: 5px 5px;
  border-bottom: 1px solid rgba(255,255,255,0.04);
  vertical-align: middle;
}
.pfv-table .num {
  text-align: right;
  font-family: var(--font-mono, monospace);
  white-space: nowrap;
}
.pfv-link {
  color: #93c5fd;
  text-decoration: none;
  cursor: pointer;
  background: none;
  border: none;
  padding: 0;
  font: inherit;
}
.pfv-link:hover { text-decoration: underline; color: #bfdbfe; }

.pfv-tips {
  margin: 0;
  padding-left: 16px;
  color: var(--text-dim, #b4c0d4);
  line-height: 1.5;
}
.pfv-tips li { margin-bottom: 3px; }
.pfv-setup-box {
  background: rgba(0,0,0,0.18);
  border: 1px solid var(--border, #252f42);
  border-radius: 6px;
  padding: 8px 10px;
  font-size: 11.5px;
  line-height: 1.45;
}
.pfv-setup-box strong { color: var(--text, #e6edf7); }
`;

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDiv(divVal, divToEx) {
  const v = Number(divVal || 0);
  if (Math.abs(v) >= 0.2) return `${v.toFixed(2)} div`;
  if (Math.abs(v) >= 0.0005 && divToEx > 0) {
    const ex = v * divToEx;
    return `${ex >= 10 ? ex.toFixed(1) : ex.toFixed(2)} ex`;
  }
  return "0";
}

function fmtSignedDiv(divVal) {
  const v = Number(divVal || 0);
  const sign = v >= 0 ? "+" : "";
  return `${sign}${v.toFixed(2)} div`;
}

function fmtAge(tsMs) {
  if (!tsMs) return "never";
  const mins = Math.max(0, Math.floor((Date.now() - tsMs) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m ago`;
}

function stars(count, max = 5, char = "★") {
  const n = Math.max(0, Math.min(max, Number(count || 0)));
  return char.repeat(n) + "☆".repeat(max - n);
}

function lastFinite(arr) {
  if (!Array.isArray(arr)) return null;
  for (let i = arr.length - 1; i >= 0; i--) {
    if (typeof arr[i] === "number" && Number.isFinite(arr[i])) return arr[i];
  }
  return null;
}

function buildScalpelPriceIndex(rawPrices) {
  const byName = new Map();
  let divInEx = 0;
  let chaosInEx = 0;

  if (Array.isArray(rawPrices)) {
    for (const p of rawPrices) {
      if (!p || typeof p.name !== "string") continue;
      if (p.name === "Divine Orb" && p.chaosValue > 0) divInEx = Number(p.chaosValue);
      if (p.name === "Chaos Orb" && p.chaosValue > 0) chaosInEx = Number(p.chaosValue);
    }
    for (const p of rawPrices) {
      if (!p || typeof p.name !== "string") continue;
      let divVal = null;
      if (p.name === "Divine Orb") {
        divVal = 1.0;
      } else if (typeof p.divineValue === "number" && Number.isFinite(p.divineValue) && p.divineValue > 0) {
        divVal = p.divineValue;
      } else if (typeof p.chaosValue === "number" && Number.isFinite(p.chaosValue) && p.chaosValue > 0 && divInEx > 0) {
        divVal = p.chaosValue / divInEx;
      }
      if (divVal == null) continue;
      const existing = byName.get(p.name);
      if (!existing || divVal < existing.div) {
        byName.set(p.name, {
          div: divVal,
          trend_7d: lastFinite(p.graph),
          category: p.category || "",
        });
      }
    }
  }

  return {
    byName,
    count: byName.size,
    divToEx: divInEx > 0 ? divInEx : 250,
    divToChaos: divInEx > 0 && chaosInEx > 0 ? divInEx / chaosInEx : 25,
  };
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (_) {
    return false;
  }
}

async function fetchJsonWithTimeout(url, opts = {}, timeoutMs = 2500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function mountPluginView(ctx, container) {
  let destroyed = false;
  let state = {
    league: ctx.getLeague?.() || CATALOG.league_default || "Conquerors of Wraeclast",
    scalpelIndex: buildScalpelPriceIndex([]),
    scalpelUpdatedAt: null,
    studioData: null,
    studioConnected: false,
    studioCheckedAt: null,
    sortBy: "div_per_hour",
    selectedId: null,
    paceOverrides: {},
    refreshingScalpel: false,
    refreshingTrade2: false,
    copiedKey: null,
  };

  container.style.cssText = "height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;";

  const root = document.createElement("div");
  root.className = "pfv-root";
  const styleEl = document.createElement("style");
  styleEl.textContent = STYLES;
  root.appendChild(styleEl);

  const contentEl = document.createElement("div");
  contentEl.style.cssText = "display:flex;flex-direction:column;gap:8px;height:100%;min-height:0;";
  root.appendChild(contentEl);
  container.appendChild(root);

  function computeStrategies() {
    const studioById = new Map();
    if (state.studioConnected && Array.isArray(state.studioData?.strategies)) {
      for (const s of state.studioData.strategies) studioById.set(s.id, s);
    }
    const studioTablets = state.studioData?.tablets || {};
    const tabletDefs = CATALOG.trade2_tablet_queries || {};
    const divToEx =
      (state.studioConnected && state.studioData?.rates?.div_to_exalt) ||
      state.scalpelIndex.divToEx ||
      250;

    function resolveItem(item, studioRow) {
      if (item.source === "trade2") {
        const liveT = studioTablets[item.name];
        if (liveT && typeof liveT.div === "number") {
          return {
            div: liveT.div,
            trend_7d: null,
            source: liveT.is_fallback ? "Trade2 Fallback" : "Trade2 Live",
            trade_url: liveT.trade_url || null,
          };
        }
        if (studioRow && studioRow.unit_div > 0) {
          return {
            div: studioRow.unit_div,
            trend_7d: null,
            source: studioRow.source || "Trade2 Live",
            trade_url: studioRow.trade_url || null,
          };
        }
        const fb = Number(tabletDefs[item.name]?.fallback_div || 0.1);
        return {
          div: fb,
          trend_7d: null,
          source: "Tablet Est.",
          trade_url: null,
        };
      }

      // Prefer Scalpel's native live prices; fall back to PoB Studio's poe.ninja snapshot
      const sp = state.scalpelIndex.byName.get(item.name);
      if (sp && sp.div > 0) {
        return {
          div: sp.div,
          trend_7d: sp.trend_7d,
          source: "Scalpel Live",
          trade_url: null,
        };
      }
      if (studioRow && studioRow.unit_div > 0) {
        return {
          div: studioRow.unit_div,
          trend_7d: studioRow.trend_7d ?? null,
          source: "poe.ninja (Studio)",
          trade_url: null,
        };
      }
      return { div: 0, trend_7d: null, source: "Missing", trade_url: null };
    }

    const evaluated = (CATALOG.strategies || []).map((strat) => {
      const st = studioById.get(strat.id) || null;
      const stInMap = new Map((st?.inputs || []).map((r) => [r.name, r]));
      const stOutMap = new Map((st?.outputs || []).map((r) => [r.name, r]));
      const mph = Number(state.paceOverrides[strat.id] || strat.default_maps_per_hour || 12);

      let inCost = 0;
      const inputs = (strat.inputs || []).map((it) => {
        const p = resolveItem(it, stInMap.get(it.name));
        const qty = Number(it.qty_per_map || 0);
        const perMap = qty * p.div;
        inCost += perMap;
        return { ...it, unit_div: p.div, per_map_div: perMap, trend_7d: p.trend_7d, source_lbl: p.source, trade_url: p.trade_url };
      });

      let grossOut = 0;
      let trendNum = 0;
      let trendDen = 0;
      const outputs = (strat.outputs || []).map((it) => {
        const p = resolveItem(it, stOutMap.get(it.name));
        const qty = Number(it.qty_per_map || 0);
        const perMap = qty * p.div;
        grossOut += perMap;
        if (typeof p.trend_7d === "number" && Number.isFinite(p.trend_7d) && perMap > 0) {
          trendNum += perMap * p.trend_7d;
          trendDen += perMap;
        }
        return { ...it, unit_div: p.div, per_map_div: perMap, trend_7d: p.trend_7d, source_lbl: p.source, trade_url: p.trade_url };
      });
      outputs.sort((a, b) => b.per_map_div - a.per_map_div);

      const missing = [...inputs,...outputs].some(row => row.source_lbl === "Missing" && row.qty_per_map > 0);
      const netMap = grossOut - inCost;
      const divHr = netMap * mph;
      const roiPct = inCost > 0.0001 ? (netMap / inCost) * 100 : 0;
      const trend7d = trendDen > 0 ? trendNum / trendDen : (st?.market_trend_7d ?? 0);

      return {
        ...strat,
        maps_per_hour: mph,
        input_cost_div: inCost,
        gross_output_div: grossOut,
        missing,
        net_profit_div: netMap,
        div_per_hour: divHr,
        roi_pct: roiPct,
        market_trend_7d: trend7d,
        build_fit: st?.build_fit || { score: null, grade: "—", notes: [] },
        inputs,
        outputs,
      };
    });

    evaluated.sort((a, b) => {
      if (a.missing || b.missing) return Number(a.missing) - Number(b.missing);
      if (state.sortBy === "build_fit") {
        return (b.build_fit.score ?? -1) - (a.build_fit.score ?? -1) || b.div_per_hour - a.div_per_hour;
      }
      if (state.sortBy === "net_profit_div") return b.net_profit_div - a.net_profit_div;
      if (state.sortBy === "market_trend_7d") return b.market_trend_7d - a.market_trend_7d;
      if (state.sortBy === "investment") return a.investment - b.investment || b.div_per_hour - a.div_per_hour;
      return b.div_per_hour - a.div_per_hour;
    });

    // Compute 7d movers across tracked outputs
    const moverMap = new Map();
    if (state.studioConnected && Array.isArray(state.studioData?.movers) && state.studioData.movers.length) {
      for (const m of state.studioData.movers) moverMap.set(m.name, m);
    } else {
      for (const s of evaluated) {
        for (const o of s.outputs) {
          if (o.source === "ninja" && o.unit_div >= 0.2 && typeof o.trend_7d === "number") {
            moverMap.set(o.name, { name: o.name, div: o.unit_div, trend_7d: o.trend_7d });
          }
        }
      }
    }
    const movers = [...moverMap.values()]
      .sort((a, b) => Math.abs(b.trend_7d || 0) - Math.abs(a.trend_7d || 0))
      .slice(0, 7);

    return { evaluated, movers, divToEx };
  }

  function render() {
    if (destroyed) return;
    const { evaluated, movers, divToEx } = computeStrategies();
    if (!state.selectedId && evaluated.length) state.selectedId = evaluated[0].id;
    const selected = evaluated.find((s) => s.id === state.selectedId) || evaluated[0] || null;
    const divToChaos =
      (state.studioConnected && state.studioData?.rates?.div_to_chaos) ||
      state.scalpelIndex.divToChaos ||
      24;

    const buildCtx = state.studioData?.build_context;
    const tabletCount = Object.keys(state.studioData?.tablets || {}).length;
    const studioPill = state.studioConnected
      ? `<span class="pfv-pill ok">PoB Studio: <strong>Synced</strong> • ${tabletCount} Trade2 tablets${buildCtx?.dps ? ` • ${(buildCtx.dps / 1000).toFixed(0)}k DPS` : ""}</span>`
      : `<span class="pfv-pill warn">PoB Studio: offline (using Scalpel prices + tablet est.)</span>`;

    const moversHtml = movers.length
      ? `<div class="pfv-movers">
          <span class="pfv-movers-label">7d Movers:</span>
          ${movers
            .map((m) => {
              const t = Number(m.trend_7d || 0);
              const cls = t >= 0 ? "pfv-up" : "pfv-down";
              const arrow = t >= 0 ? "▲" : "▼";
              return `<span class="pfv-mover-chip"><span>${esc(m.name)}</span><strong>${Number(m.div).toFixed(2)}d</strong><span class="${cls}">${arrow} ${Math.abs(t).toFixed(1)}%</span></span>`;
            })
            .join("")}
        </div>`
      : "";

    const listHtml = evaluated
      .map((s, idx) => {
        const active = selected && s.id === selected.id ? " active" : "";
        const trendCls = s.market_trend_7d >= 0 ? "pfv-up" : "pfv-down";
        const trendArrow = s.market_trend_7d >= 0 ? "▲" : "▼";
        const fitGrade = s.build_fit?.grade || "—";
        const fitCls = fitGrade === "—" ? "pfv-fit-none" : `pfv-fit-${fitGrade}`;
        const fitText = s.build_fit?.score != null ? `${fitGrade} ${s.build_fit.score}` : "—";
        return `
          <div class="pfv-card${active}" data-strat-id="${esc(s.id)}">
            <div class="pfv-card-head">
              <div>
                <div><span class="pfv-rank">#${idx + 1}</span><span class="pfv-name">${esc(s.name)}</span></div>
                <div class="pfv-meta">${esc(s.source)} • ${esc(s.category)} • Diff ${stars(s.difficulty)}</div>
              </div>
              <div class="pfv-divhr">
                <div class="pfv-divhr-val">${s.missing ? "Missing prices" : s.div_per_hour.toFixed(1)+" div/hr"}</div>
                <div class="pfv-dim" style="font-size:10.5px;">@ ${s.maps_per_hour} maps/hr</div>
              </div>
            </div>
            <div class="pfv-card-metrics">
              <div>
                <div class="pfv-metric-lbl">Net / Map</div>
                <div class="pfv-metric-val ${s.net_profit_div >= 0 ? "pfv-up" : "pfv-down"}">${s.missing ? "—" : fmtSignedDiv(s.net_profit_div)}</div>
              </div>
              <div>
                <div class="pfv-metric-lbl">Cost / Map</div>
                <div class="pfv-metric-val">${fmtDiv(s.input_cost_div, divToEx)}</div>
              </div>
              <div>
                <div class="pfv-metric-lbl">7d Basket</div>
                <div class="pfv-metric-val ${trendCls}">${trendArrow} ${Math.abs(s.market_trend_7d).toFixed(1)}%</div>
              </div>
              <div>
                <div class="pfv-metric-lbl">Build Fit</div>
                <div><span class="pfv-fit ${fitCls}">${esc(fitText)}</span></div>
              </div>
            </div>
          </div>`;
      })
      .join("");

    let detailHtml = `<div class="pfv-dim">Select a strategy to inspect live breakdown.</div>`;
    if (selected) {
      const fit = selected.build_fit || {};
      const fitGrade = fit.grade || "—";
      const fitCls = fitGrade === "—" ? "pfv-fit-none" : `pfv-fit-${fitGrade}`;
      const fitVal = fit.score != null ? `${fitGrade} (${fit.score}/100)` : "Start PoB Studio";
      const trendCls = selected.market_trend_7d >= 0 ? "pfv-up" : "pfv-down";
      const trendArrow = selected.market_trend_7d >= 0 ? "▲" : "▼";

      const notesHtml = Array.isArray(fit.notes) && fit.notes.length
        ? `<div>
            <div class="pfv-section-title">PoB Build-Fit Analysis</div>
            <div class="pfv-notes">
              ${fit.notes
                .map((n) => {
                  const txt = typeof n === "string" ? n : n.text;
                  const tone = typeof n === "object" && n.tone ? ` pfv-note-${n.tone}` : "";
                  return `<span class="pfv-note-chip${tone}">${esc(txt)}</span>`;
                })
                .join("")}
            </div>
          </div>`
        : "";

      const regexHtml = selected.regexes?.length
        ? `<div>
            <div class="pfv-section-title">Stash Regexes (1-Click Copy)</div>
            ${selected.regexes
              .map((rx, rIdx) => {
                const key = `${selected.id}:${rIdx}`;
                const copied = state.copiedKey === key;
                return `<div class="pfv-regex-row">
                  <span class="pfv-regex-lbl">${esc(rx.label)}</span>
                  <code class="pfv-regex-code">${esc(rx.pattern)}</code>
                  <button type="button" class="pfv-btn${copied ? " primary" : ""}" data-copy-regex="${esc(rx.pattern)}" data-copy-key="${esc(key)}">${copied ? "Copied!" : "Copy"}</button>
                </div>`;
              })
              .join("")}
          </div>`
        : "";

      const renderRow = (r) => {
        const nameCell = r.trade_url
          ? `<button type="button" class="pfv-link" data-open-url="${esc(r.trade_url)}">${esc(r.name)} ↗</button>`
          : esc(r.name);
        const tr =
          typeof r.trend_7d === "number" && Number.isFinite(r.trend_7d)
            ? `<span class="${r.trend_7d >= 0 ? "pfv-up" : "pfv-down"}">${r.trend_7d >= 0 ? "▲" : "▼"}${Math.abs(r.trend_7d).toFixed(0)}%</span>`
            : `<span class="pfv-dim">—</span>`;
        return `<tr>
          <td>${nameCell}<div class="pfv-dim" style="font-size:10px;">${esc(r.source_lbl)}${r.note ? ` • ${esc(r.note)}` : ""}</div></td>
          <td class="num">${r.qty_per_map}</td>
          <td class="num">${fmtDiv(r.unit_div, divToEx)}</td>
          <td class="num">${tr}</td>
          <td class="num"><strong>${fmtDiv(r.per_map_div, divToEx)}</strong></td>
        </tr>`;
      };

      const setup = selected.setup || {};
      detailHtml = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <h2 class="pfv-detail-title">${esc(selected.name)}</h2>
            <div class="pfv-meta">${esc(selected.source)} • ${esc(selected.category)} • Diff ${stars(selected.difficulty)} • Inv ${stars(selected.investment, 5, "◆")}</div>
            <p class="pfv-detail-summary">${esc(selected.summary)}</p>
          </div>
          ${selected.guide_url ? `<button type="button" class="pfv-btn primary" data-open-url="${esc(selected.guide_url)}" style="white-space:nowrap;">Maxroll Guide ↗</button>` : ""}
        </div>

        <div class="pfv-kpis">
          <div class="pfv-kpi">
            <div class="pfv-kpi-lbl">Est. Profit / Hr</div>
            <div class="pfv-kpi-val" style="color:#f6d58c;">${selected.missing ? "Missing prices" : selected.div_per_hour.toFixed(2)+" div"}</div>
          </div>
          <div class="pfv-kpi">
            <div class="pfv-kpi-lbl">Net / Map</div>
            <div class="pfv-kpi-val ${selected.net_profit_div >= 0 ? "pfv-up" : "pfv-down"}">${selected.missing ? "—" : fmtSignedDiv(selected.net_profit_div)}</div>
          </div>
          <div class="pfv-kpi">
            <div class="pfv-kpi-lbl">ROI / 7d Trend</div>
            <div class="pfv-kpi-val">${selected.missing ? "—" : Math.round(selected.roi_pct).toLocaleString()+"%"} <span class="${trendCls}" style="font-size:11px;">${trendArrow}${Math.abs(selected.market_trend_7d).toFixed(1)}%</span></div>
          </div>
          <div class="pfv-kpi">
            <div class="pfv-kpi-lbl">Build Fit</div>
            <div class="pfv-kpi-val"><span class="pfv-fit ${fitCls}">${esc(fitVal)}</span></div>
          </div>
        </div>

        <div class="pfv-pace">
          <span class="pfv-dim" style="white-space:nowrap;">Your Pace:</span>
          <input type="range" min="4" max="30" step="1" value="${selected.maps_per_hour}" data-pace-slider="${esc(selected.id)}" />
          <strong style="font-family:var(--font-mono,monospace);min-width:74px;text-align:right;">${selected.maps_per_hour} maps/hr</strong>
          <button type="button" class="pfv-btn" data-pace-reset="${esc(selected.id)}">Reset (${selected.default_maps_per_hour})</button>
        </div>

        ${notesHtml}
        ${regexHtml}

        <div>
          <div class="pfv-section-title">Live Input Costs (${fmtDiv(selected.input_cost_div, divToEx)} / map)</div>
          <table class="pfv-table">
            <thead><tr><th>Item</th><th class="num">Qty/Map</th><th class="num">Unit</th><th class="num">7d</th><th class="num">Cost/Map</th></tr></thead>
            <tbody>${selected.inputs.map(renderRow).join("")}</tbody>
          </table>
        </div>

        <div>
          <div class="pfv-section-title">Live Expected Outputs (${fmtDiv(selected.gross_output_div, divToEx)} / map)</div>
          <table class="pfv-table">
            <thead><tr><th>Item</th><th class="num">Qty/Map</th><th class="num">Unit</th><th class="num">7d</th><th class="num">Rev/Map</th></tr></thead>
            <tbody>${selected.outputs.map(renderRow).join("")}</tbody>
          </table>
        </div>

        <div class="pfv-setup-box">
          <div class="pfv-section-title">Setup & Atlas Notes</div>
          ${setup.waystone ? `<div><strong>Waystones:</strong> ${esc(setup.waystone)}</div>` : ""}
          ${setup.tablets ? `<div style="margin-top:3px;"><strong>Tablets:</strong> ${esc(setup.tablets)}</div>` : ""}
          ${
            Array.isArray(setup.tips) && setup.tips.length
              ? `<ul class="pfv-tips" style="margin-top:6px;">${setup.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`
              : ""
          }
        </div>
      `;
    }

    contentEl.innerHTML = `
      <div class="pfv-topbar">
        <div class="pfv-pills">
          <span class="pfv-pill"><strong>${esc(state.league)}</strong> • Patch ${esc(CATALOG.patch || "1.0.1")}</span>
          <span class="pfv-pill">1 Div = <strong>${Math.round(divToEx)} Ex</strong> / ${Math.round(divToChaos)} C</span>
          <span class="pfv-pill ok">Scalpel Prices: <strong>${state.scalpelIndex.count}</strong> • ${fmtAge(state.scalpelUpdatedAt)}</span>
          ${studioPill}
        </div>
        <div class="pfv-controls">
          <select class="pfv-select" data-sort-select>
            <option value="div_per_hour"${state.sortBy === "div_per_hour" ? " selected" : ""}>Sort: Est. Div / Hr</option>
            <option value="build_fit"${state.sortBy === "build_fit" ? " selected" : ""}>Sort: PoB Build Fit</option>
            <option value="net_profit_div"${state.sortBy === "net_profit_div" ? " selected" : ""}>Sort: Net / Map</option>
            <option value="market_trend_7d"${state.sortBy === "market_trend_7d" ? " selected" : ""}>Sort: 7d Trend</option>
            <option value="investment"${state.sortBy === "investment" ? " selected" : ""}>Sort: Low Investment</option>
          </select>
          <button type="button" class="pfv-btn primary" data-refresh-all${state.refreshingScalpel ? " disabled" : ""}>${state.refreshingScalpel ? "Refreshing..." : "Refresh Prices"}</button>
          ${
            state.studioConnected
              ? `<button type="button" class="pfv-btn" data-refresh-trade2${state.refreshingTrade2 ? " disabled" : ""}>${state.refreshingTrade2 ? "Checking Trade2..." : "Check Trade2"}</button>`
              : ""
          }
        </div>
      </div>
      ${moversHtml}
      <div class="pfv-grid">
        <div class="pfv-list">${listHtml}</div>
        <div class="pfv-detail">${detailHtml}</div>
      </div>
    `;
  }

  // Event delegation so re-renders stay crisp and leak-free
  contentEl.addEventListener("click", async (ev) => {
    const target = ev.target.closest("[data-strat-id], [data-open-url], [data-copy-regex], [data-pace-reset], [data-refresh-all], [data-refresh-trade2]");
    if (!target) return;

    if (target.hasAttribute("data-open-url")) {
      ev.stopPropagation();
      const url = target.getAttribute("data-open-url");
      if (url && ctx.openExternal) ctx.openExternal(url);
      else if (url) window.open(url, "_blank", "noopener");
      return;
    }

    if (target.hasAttribute("data-copy-regex")) {
      ev.stopPropagation();
      const pattern = target.getAttribute("data-copy-regex") || "";
      const key = target.getAttribute("data-copy-key") || "";
      const ok = await copyText(pattern);
      if (ok) {
        state.copiedKey = key;
        render();
        setTimeout(() => {
          if (!destroyed && state.copiedKey === key) {
            state.copiedKey = null;
            render();
          }
        }, 1500);
      }
      return;
    }

    if (target.hasAttribute("data-pace-reset")) {
      ev.stopPropagation();
      const sid = target.getAttribute("data-pace-reset");
      if (sid) {
        delete state.paceOverrides[sid];
        ctx.storage?.set?.("paceOverrides", state.paceOverrides);
        render();
      }
      return;
    }

    if (target.hasAttribute("data-refresh-all")) {
      state.refreshingScalpel = true;
      render();
      try {
        await Promise.allSettled([
          ctx.prices?.refresh?.(),
          syncStudio(true),
        ]);
        await loadScalpelPrices();
      } finally {
        state.refreshingScalpel = false;
        render();
      }
      return;
    }

    if (target.hasAttribute("data-refresh-trade2")) {
      state.refreshingTrade2 = true;
      render();
      try {
        await fetchJsonWithTimeout(
          `${STUDIO_BASE}/api/farming/refresh`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scope: "trade2" }),
          },
          4000
        );
        // Poll Studio briefly until Trade2 pass completes
        for (let i = 0; i < 16 && !destroyed; i++) {
          await new Promise((r) => setTimeout(r, 2500));
          await syncStudio(false);
          if (!state.studioData?.status?.trade2_refreshing) break;
        }
      } catch (_) {
      } finally {
        state.refreshingTrade2 = false;
        render();
      }
      return;
    }

    if (target.hasAttribute("data-strat-id")) {
      const sid = target.getAttribute("data-strat-id");
      if (sid && sid !== state.selectedId) {
        state.selectedId = sid;
        ctx.storage?.set?.("selectedId", sid);
        render();
      }
    }
  });

  contentEl.addEventListener("change", (ev) => {
    const sel = ev.target.closest("[data-sort-select]");
    if (sel) {
      state.sortBy = sel.value;
      ctx.storage?.set?.("sortBy", state.sortBy);
      render();
      return;
    }
    const slider = ev.target.closest("[data-pace-slider]");
    if (slider) {
      const sid = slider.getAttribute("data-pace-slider");
      state.paceOverrides[sid] = Number(slider.value);
      ctx.storage?.set?.("paceOverrides", state.paceOverrides);
      render();
    }
  });

  async function loadScalpelPrices() {
    try {
      const res = await ctx.prices?.getPrices?.();
      if (destroyed) return;
      if (res && Array.isArray(res.prices)) {
        state.scalpelIndex = buildScalpelPriceIndex(res.prices);
        state.scalpelUpdatedAt = res.updatedAt || Date.now();
      }
    } catch (_) {}
    render();
  }

  async function syncStudio(triggerNinjaRefresh = false) {
    try {
      if (triggerNinjaRefresh) {
        await fetchJsonWithTimeout(
          `${STUDIO_BASE}/api/farming/refresh`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scope: "ninja" }),
          },
          2500
        ).catch(() => {});
      }
      const data = await fetchJsonWithTimeout(`${STUDIO_BASE}/api/farming`, {}, 2500);
      if (destroyed) return;
      state.studioData = data;
      state.studioConnected = true;
      state.studioCheckedAt = Date.now();
    } catch (_) {
      if (destroyed) return;
      state.studioConnected = false;
      state.studioCheckedAt = Date.now();
    }
    render();
  }

  // Restore saved preferences and kick off initial data loads
  (async () => {
    try {
      const [savedPace, savedSort, savedSel] = await Promise.all([
        ctx.storage?.get?.("paceOverrides"),
        ctx.storage?.get?.("sortBy"),
        ctx.storage?.get?.("selectedId"),
      ]);
      if (!destroyed) {
        if (savedPace && typeof savedPace === "object") state.paceOverrides = savedPace;
        if (typeof savedSort === "string") state.sortBy = savedSort;
        if (typeof savedSel === "string") state.selectedId = savedSel;
      }
    } catch (_) {}
    render();
    await Promise.allSettled([loadScalpelPrices(), syncStudio(false)]);
  })();

  const unsubPrices = ctx.prices?.onChange?.(() => void loadScalpelPrices());
  const unsubLeague = ctx.onLeagueChange?.((lg) => {
    state.league = lg || state.league;
    void loadScalpelPrices();
    void syncStudio(false);
  });
  const studioTimer = setInterval(() => void syncStudio(false), STUDIO_SYNC_INTERVAL_MS);

  return () => {
    destroyed = true;
    clearInterval(studioTimer);
    if (typeof unsubPrices === "function") unsubPrices();
    if (typeof unsubLeague === "function") unsubLeague();
    root.remove();
  };
}

export default function init(ctx) {
  if (ctx.getPoeVersion && ctx.getPoeVersion() !== 2) return;

  ctx.registerTab({
    label: "Farm Value",
    icon: ICON_SVG,
    render: (container) => mountPluginView(ctx, container),
  });

  ctx.registerOverlay(
    {
      title: "PoE2 Farm Value",
      icon: ICON_SVG,
      hotkeyLabel: "Toggle PoE2 Farm Value",
      defaultSize: { width: 1020, height: 760 },
    },
    (container) => mountPluginView(ctx, container)
  );

  ctx.registerHotkey({ label: "Open PoE2 Farm Value" }, () => {
    ctx.openOverlay?.();
  });
}
