// PoE2 Farm Value — Native Scalpel Plugin
// Uses Scalpel's built-in live economy (ctx.prices) + optional PoE2 PoB Studio
// localhost sync (http://127.0.0.1:8787/api/farming) for GGG Trade2 rolled tablet
// medians and live PoB Build-Fit scoring.

const STUDIO_BASE = "http://127.0.0.1:8787";
const STUDIO_SYNC_INTERVAL_MS = 5 * 60 * 1000;
const CLIPBOARD_POLL_MS = 650;

const DEFAULT_JACKPOT_REGEX = '"wne|o g|tac|ant$|mes|wh"';
const DEFAULT_GOOD_REGEX = '"wne|a v|ap t|h m|on m|eb|ts f|t,|rri|nco|fra|har|lled|four|iced|^rer|l fa|ier$|^ve"';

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

.pfv-mode-tabs {
  display: inline-flex;
  background: rgba(0,0,0,0.28);
  border: 1px solid var(--border, #252f42);
  border-radius: 7px;
  padding: 2px;
  gap: 2px;
}
.pfv-mode-btn {
  background: transparent;
  color: var(--text-dim, #97a5bd);
  border: none;
  border-radius: 5px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}
.pfv-mode-btn:hover { color: var(--text, #e6edf7); }
.pfv-mode-btn.active {
  background: rgba(212, 168, 83, 0.2);
  color: #f6d58c;
}

.pfv-scanner-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pfv-scanner-bar {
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
.pfv-verdict {
  border-radius: var(--radius, 8px);
  padding: 11px 13px;
  border: 1px solid var(--border, #252f42);
  background: rgba(0,0,0,0.22);
}
.pfv-verdict-JACKPOT {
  border-color: rgba(250, 204, 21, 0.7);
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.16), rgba(217, 119, 6, 0.08));
}
.pfv-verdict-GOOD_MULTI {
  border-color: rgba(74, 222, 128, 0.65);
  background: linear-gradient(135deg, rgba(74, 222, 128, 0.14), rgba(16, 185, 129, 0.06));
}
.pfv-verdict-GOOD {
  border-color: rgba(96, 165, 250, 0.55);
  background: rgba(96, 165, 250, 0.09);
}
.pfv-verdict-REROLL {
  border-color: rgba(248, 113, 113, 0.45);
  background: rgba(248, 113, 113, 0.07);
}
.pfv-verdict-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 2px 8px;
  border-radius: 999px;
  margin-bottom: 5px;
}
.pfv-badge-JACKPOT { background: rgba(250, 204, 21, 0.25); color: #fde047; }
.pfv-badge-GOOD_MULTI { background: rgba(74, 222, 128, 0.22); color: #86efac; }
.pfv-badge-GOOD { background: rgba(96, 165, 250, 0.22); color: #93c5fd; }
.pfv-badge-REROLL { background: rgba(248, 113, 113, 0.2); color: #fca5a5; }

.pfv-mod-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 8px;
}
.pfv-mod-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 5px;
  background: rgba(0,0,0,0.22);
  border: 1px solid rgba(255,255,255,0.06);
  font-size: 12px;
}
.pfv-mod-line.hit-jackpot {
  border-color: rgba(250, 204, 21, 0.55);
  background: rgba(250, 204, 21, 0.1);
  color: #fef08a;
  font-weight: 600;
}
.pfv-mod-line.hit-good {
  border-color: rgba(74, 222, 128, 0.45);
  background: rgba(74, 222, 128, 0.09);
  color: #bbf7d0;
}
.pfv-mod-tag {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
  background: rgba(0,0,0,0.35);
}
.pfv-hist-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 6px;
  background: var(--bg-card, #141925);
  border: 1px solid var(--border, #252f42);
  cursor: pointer;
}
.pfv-hist-item:hover { background: var(--bg-hover, #192131); }
.pfv-hist-item.active { border-color: var(--accent, #d4a853); }
.pfv-input {
  width: 100%;
  background: rgba(0,0,0,0.32);
  color: var(--text, #e6edf7);
  border: 1px solid var(--border, #252f42);
  border-radius: 6px;
  padding: 5px 8px;
  font-family: var(--font-mono, monospace);
  font-size: 11px;
}
.pfv-paste-box {
  width: 100%;
  min-height: 68px;
  resize: vertical;
  background: rgba(0,0,0,0.32);
  color: var(--text, #e6edf7);
  border: 1px solid var(--border, #252f42);
  border-radius: 6px;
  padding: 6px 8px;
  font-family: var(--font-mono, monospace);
  font-size: 11px;
}
.pfv-craft-card {
  margin-top: 9px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(96, 165, 250, 0.45);
  background: rgba(15, 23, 42, 0.65);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.pfv-craft-card.tone-sell {
  border-color: rgba(250, 204, 21, 0.55);
  background: rgba(250, 204, 21, 0.08);
}
.pfv-craft-card.tone-craft {
  border-color: rgba(74, 222, 128, 0.5);
  background: rgba(74, 222, 128, 0.08);
}
.pfv-craft-card.tone-reforge {
  border-color: rgba(248, 113, 113, 0.45);
  background: rgba(248, 113, 113, 0.08);
}
.pfv-cmd-banner {
  margin-top: 9px;
  padding: 10px 12px;
  border-radius: 7px;
  border: 1.5px solid rgba(96, 165, 250, 0.55);
  background: rgba(15, 23, 42, 0.78);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.pfv-cmd-banner.tone-sell {
  border-color: rgba(250, 204, 21, 0.85);
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.2), rgba(217, 119, 6, 0.1));
}
.pfv-cmd-banner.tone-craft {
  border-color: rgba(74, 222, 128, 0.75);
  background: linear-gradient(135deg, rgba(74, 222, 128, 0.16), rgba(16, 185, 129, 0.07));
}
.pfv-cmd-banner.tone-reforge {
  border-color: rgba(248, 113, 113, 0.7);
  background: linear-gradient(135deg, rgba(248, 113, 113, 0.15), rgba(185, 28, 28, 0.07));
}
.pfv-cmd-big {
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 0.04em;
  line-height: 1.1;
}
.pfv-cmd-banner.tone-sell .pfv-cmd-big { color: #fde047; }
.pfv-cmd-banner.tone-craft .pfv-cmd-big { color: #86efac; }
.pfv-cmd-banner.tone-reforge .pfv-cmd-big { color: #fca5a5; }

.pfv-slot-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
  margin-top: 8px;
}
.pfv-slot-pill {
  text-align: center;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.03em;
  padding: 4px 5px;
  border-radius: 5px;
  font-family: var(--font-mono, monospace);
  border: 1px solid var(--border, #252f42);
  background: rgba(0,0,0,0.28);
  color: var(--text-dim, #97a5bd);
}
.pfv-slot-pill.slot-jp {
  border-color: rgba(250, 204, 21, 0.7);
  background: rgba(250, 204, 21, 0.16);
  color: #fde047;
}
.pfv-slot-pill.slot-gd {
  border-color: rgba(74, 222, 128, 0.6);
  background: rgba(74, 222, 128, 0.14);
  color: #86efac;
}
.pfv-slot-pill.slot-dead {
  border-color: rgba(148, 163, 184, 0.35);
  background: rgba(148, 163, 184, 0.08);
  color: #94a3b8;
}
.pfv-slot-pill.slot-open {
  border: 1px dashed rgba(96, 165, 250, 0.65);
  background: rgba(96, 165, 250, 0.07);
  color: #93c5fd;
}

.pfv-step-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 6px;
}
.pfv-step-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 5px;
  background: rgba(0,0,0,0.2);
  border: 1px solid rgba(255,255,255,0.06);
  font-size: 11.5px;
}
.pfv-step-row.step-now {
  border-color: rgba(212, 168, 83, 0.65);
  background: rgba(212, 168, 83, 0.11);
  color: #fef3c7;
  font-weight: 600;
}
.pfv-step-row.step-warn {
  border-color: rgba(248, 113, 113, 0.45);
  background: rgba(248, 113, 113, 0.08);
  color: #fecaca;
}
.pfv-step-num {
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  font-weight: 800;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255,255,255,0.08);
  margin-right: 6px;
}
.pfv-step-row.step-now .pfv-step-num {
  background: rgba(212, 168, 83, 0.32);
  color: #fde047;
}
.pfv-learn-bar {
  margin-top: 9px;
  padding: 7px 9px;
  border-radius: 6px;
  background: rgba(0,0,0,0.24);
  border: 1px solid var(--border, #252f42);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.pfv-mini-btn {
  background: rgba(255,255,255,0.06);
  color: var(--text, #e6edf7);
  border: 1px solid var(--border, #252f42);
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 10.5px;
  cursor: pointer;
  white-space: nowrap;
}
.pfv-mini-btn:hover { background: rgba(255,255,255,0.13); }
.pfv-mini-btn.active-jp { border-color: rgba(250,204,21,0.7); background: rgba(250,204,21,0.2); color: #fde047; }
.pfv-mini-btn.active-gd { border-color: rgba(74,222,128,0.65); background: rgba(74,222,128,0.18); color: #86efac; }
.pfv-mini-btn.active-mute { border-color: rgba(248,113,113,0.65); background: rgba(248,113,113,0.18); color: #fca5a5; }
.pfv-mod-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.pfv-mod-line.hit-muted {
  opacity: 0.48;
  text-decoration: line-through;
}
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

async function readClipboardSafe() {
  try {
    if (navigator.clipboard && navigator.clipboard.readText) {
      const txt = await navigator.clipboard.readText();
      if (txt && txt.trim()) return txt;
    }
  } catch (_) {}
  return "";
}

function stripOuterQuotes(raw) {
  const s = String(raw || "").trim();
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1);
  return s;
}

function compilePoeRegex(raw) {
  const inner = stripOuterQuotes(raw);
  if (!inner) return { ok: true, regex: null, tokens: [] };
  try {
    const regex = new RegExp(inner, "i");
    const tokens = inner
      .split("|")
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => {
        try {
          return { raw: t, re: new RegExp(t, "i") };
        } catch (_) {
          return null;
        }
      })
      .filter(Boolean);
    return { ok: true, regex, tokens };
  } catch (err) {
    return { ok: false, error: err?.message || "Invalid regex", regex: null, tokens: [] };
  }
}

function cleanModLine(line) {
  return String(line || "")
    .replace(/\u00a0/g, " ")
    .replace(/\s*\((?:implicit|enchant|crafted|fractured|desecrated|augmented)\)\s*$/i, "")
    .replace(/\s*[—–-]+\s*Unscalable Value$/i, "")
    .trim();
}

function parseTabletFromClipboard(rawText) {
  if (!rawText || !rawText.includes("--------") || !rawText.includes("Item Class:")) return null;
  const blocks = rawText
    .split("--------")
    .map((b) => b.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))
    .filter((b) => b.length > 0);
  if (blocks.length < 2) return null;

  const header = blocks[0];
  const clsLine = header.find((l) => l.startsWith("Item Class:")) || "";
  const rarLine = header.find((l) => l.startsWith("Rarity:")) || "";
  const itemClass = clsLine.replace("Item Class:", "").trim();
  const rarity = rarLine.replace("Rarity:", "").trim() || "Magic";
  const rIdx = header.indexOf(rarLine);
  const nameLines = rIdx >= 0 ? header.slice(rIdx + 1).filter((l) => !l.startsWith("You cannot")) : [];
  const name = nameLines[0] || "";
  const baseType = rarity === "Rare" || rarity === "Unique" ? (nameLines[1] || name) : name;

  const isTablet = /tablet/i.test(itemClass) || /tablet/i.test(baseType) || /tablet/i.test(name);
  if (!isTablet) return null;

  let usesRemaining = null;
  let corrupted = false;
  const implicits = [];
  const modLines = [];
  const skipPrefixes = [
    "Item Class:",
    "Rarity:",
    "Item Level:",
    "Requires",
    "Uses Remaining:",
    "Corrupted",
    "Unidentified",
    "Mirrored",
    "Note:",
    "Place into",
    "Right click",
    "Can be used",
  ];
  const isUsesLine = (ln) => /^Uses Remaining:\s*(\d+)/i.test(ln) || /^(\d+)\s+uses?\s+remaining\b/i.test(ln);
  const parseUses = (ln) => {
    const m = ln.match(/^Uses Remaining:\s*(\d+)/i) || ln.match(/^(\d+)\s+uses?\s+remaining\b/i);
    return m ? Number(m[1]) : null;
  };
  const isImplicitLine = (ln) =>
    /\(implicit\)\s*$/i.test(ln) ||
    /^Adds\s+(?:an?\s+)?.*to\s+a\s+Map$/i.test(cleanModLine(ln)) ||
    /^Map\s+is\s+Irradiated$/i.test(cleanModLine(ln)) ||
    /^Area\s+is\s+Irradiated$/i.test(cleanModLine(ln));

  for (const blk of blocks.slice(1)) {
    const first = blk[0] || "";
    if (first.startsWith("Item Level:") || first.startsWith("Requires")) continue;
    if (blk.some((l) => /^Can be used in a personal Map Device/i.test(l))) continue;

    let blockHasUses = false;
    for (const ln of blk) {
      if (/^Corrupted$/i.test(ln)) corrupted = true;
      const u = parseUses(ln);
      if (u != null) {
        usesRemaining = u;
        blockHasUses = true;
      }
    }

    // In PoE2 tablets, the block containing "X uses remaining" is the Implicit block
    const blockIsImplicit = blockHasUses || blk.every((l) => isImplicitLine(l) || isUsesLine(l));

    for (const ln of blk) {
      if (isUsesLine(ln)) continue;
      if (skipPrefixes.some((p) => ln.startsWith(p))) continue;
      if (ln.startsWith("{") || ln.length < 4) continue;
      const cleaned = cleanModLine(ln);
      if (!cleaned) continue;
      if (blockIsImplicit || isImplicitLine(ln) || rarity.toLowerCase() === "normal") {
        implicits.push(cleaned);
      } else {
        modLines.push(cleaned);
      }
    }
  }

  return {
    source: "Ctrl+C",
    name: name || baseType,
    baseType: baseType || name,
    itemClass,
    rarity,
    corrupted,
    usesRemaining,
    implicits,
    mods: modLines,
    rawKey: `${name}|${baseType}|${rarity}|${corrupted}|${usesRemaining}|${modLines.join(";")}`,
  };
}

function parseTabletFromScalpelItem(item) {
  if (!item || typeof item !== "object") return null;
  const itemClass = String(item.itemClass || "");
  const baseType = String(item.baseType || "");
  const name = String(item.name || baseType || "");
  const isTablet = /tablet/i.test(itemClass) || /tablet/i.test(baseType) || /tablet/i.test(name);
  if (!isTablet) return null;

  let usesRemaining = item.usesRemaining ?? null;
  const implicits = [];
  for (const raw of [...(item.implicits || []), ...(item.enchants || [])]) {
    const ln = cleanModLine(raw);
    const m = ln.match(/^Uses Remaining:\s*(\d+)/i) || ln.match(/^(\d+)\s+uses?\s+remaining\b/i);
    if (m) usesRemaining = Number(m[1]);
    else if (ln) implicits.push(ln);
  }

  const mods = [
    ...(item.explicits || []),
    ...(item.fractured || []),
    ...(item.desecrated || []),
  ]
    .map(cleanModLine)
    .filter((ln) => ln && !/^Uses Remaining:\s*\d+/i.test(ln) && !/^\d+\s+uses?\s+remaining\b/i.test(ln));

  return {
    source: "Ctrl+D",
    name: name || baseType,
    baseType: baseType || name,
    itemClass,
    rarity: String(item.rarity || "Magic"),
    corrupted: Boolean(item.corrupted),
    usesRemaining,
    implicits,
    mods,
    rawKey: `${name}|${baseType}|${item.rarity || ""}|${Boolean(item.corrupted)}|${usesRemaining}|${mods.join(";")}`,
  };
}

function detectTabletKind(tablet) {
  const hay = `${tablet.baseType || ""} ${tablet.name || ""}`;
  const known = Object.keys(CATALOG.trade2_tablet_queries || {});
  for (const k of known) {
    if (hay.toLowerCase().includes(k.toLowerCase())) return k;
  }
  const m = hay.match(/(Irradiated|Overseer|Ritual|Breach|Delirium|Expedition|Temple|Abyss)\s+Tablet/i);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} Tablet` : tablet.baseType || "Precursor Tablet";
}

function normalizeModTemplate(line) {
  return cleanModLine(line)
    .replace(/(-?\d+(?:\.\d+)?)\([-+]?\d+(?:\.\d+)?(?:-[-+]?\d+(?:\.\d+)?)?\)/g, "$1")
    .replace(/[+-]?\d+(?:\.\d+)?/g, "#")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  "your", "maps", "map", "have", "area", "areas", "contain", "contains",
  "increased", "reduced", "chance", "additional", "extra", "monsters",
  "monster", "found", "dropped", "drop", "drops", "from", "with", "that",
  "more", "less", "items", "item", "gain", "grant", "grants", "in", "to",
  "of", "an", "the", "and", "for", "per", "by", "at", "on", "is", "are",
]);

function extractBestToken(template) {
  const words = String(template || "")
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  if (words.length >= 2) {
    // Pick the two most distinctive adjacent or longest words, capped to 10 chars
    const sorted = [...words].sort((a, b) => b.length - a.length);
    return sorted[0].slice(0, 10);
  }
  if (words.length === 1) return words[0].slice(0, 10);
  const fallback = String(template || "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .trim()
    .slice(0, 10)
    .trim();
  return fallback || "tablet";
}

function parsePriceInput(rawStr, divToEx, divToChaos) {
  const s = String(rawStr || "").trim().toLowerCase();
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(d|div|divine|divines|c|chaos|ex|exa|exalt|exalted)?$/i);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val < 0) return null;
  const unit = (m[2] || "d").toLowerCase();
  if (unit.startsWith("c")) return val / Math.max(1, divToChaos);
  if (unit.startsWith("e")) return val / Math.max(1, divToEx);
  return val;
}

function compileAdaptiveRegexes(baseJpRaw, baseGdRaw, modBook, thresholds) {
  const jpMin = Number(thresholds?.jackpotMinDiv ?? 1.0);
  const gdMin = Number(thresholds?.goodMinDiv ?? 0.15);

  const mutedTokens = new Set();
  const learnedJp = [];
  const learnedGd = [];

  for (const entry of Object.values(modBook || {})) {
    if (!entry || !entry.token) continue;
    const tok = entry.token.trim();
    if (!tok) continue;
    if (entry.tierOverride === "mute") {
      mutedTokens.add(tok.toLowerCase());
      continue;
    }
    const val = typeof entry.emaDiv === "number" ? entry.emaDiv : 0;
    const isJp = entry.tierOverride === "jackpot" || (entry.tierOverride == null && entry.samples > 0 && val >= jpMin);
    const isGd = entry.tierOverride === "good" || (entry.tierOverride == null && entry.samples > 0 && val >= gdMin);
    if (isJp) learnedJp.push({ tok, score: entry.tierOverride === "jackpot" ? 1000 + val : val });
    if (isJp || isGd) learnedGd.push({ tok, score: entry.tierOverride ? 500 + val : val });
  }

  function buildPacked(baseRaw, additions) {
    const baseTokens = stripOuterQuotes(baseRaw)
      .split("|")
      .map((t) => t.trim())
      .filter((t) => t && !mutedTokens.has(t.toLowerCase()));
    const seen = new Set(baseTokens.map((t) => t.toLowerCase()));
    const sortedAdd = [...additions].sort((a, b) => b.score - a.score);
    const out = [...baseTokens];

    for (const { tok } of sortedAdd) {
      const low = tok.toLowerCase();
      if (seen.has(low)) continue;
      // Skip if an existing token already matches this token text
      const alreadyCovered = out.some((existing) => {
        try {
          return new RegExp(existing, "i").test(tok);
        } catch (_) {
          return false;
        }
      });
      if (alreadyCovered) continue;
      const candidate = `"${[...out, tok].join("|")}"`;
      if (candidate.length <= 250) {
        out.push(tok);
        seen.add(low);
      }
    }
    return out.length ? `"${out.join("|")}"` : "";
  }

  const jackpotRegex = buildPacked(baseJpRaw, learnedJp);
  const goodRegex = buildPacked(baseGdRaw, learnedGd);
  return { jackpotRegex, goodRegex };
}

function getOrbPrices(scalpelIndex, studioData) {
  const sp = scalpelIndex?.byName;
  const get = (name, fallbackDiv) => {
    const v = sp?.get(name)?.div;
    if (typeof v === "number" && v > 0) return v;
    return fallbackDiv;
  };
  const exDiv = get("Exalted Orb", 1 / Math.max(1, scalpelIndex?.divToEx || 250));
  return {
    transmute: get("Orb of Transmutation", exDiv * 0.25),
    augment: get("Orb of Augmentation", exDiv * 0.25),
    alchemy: get("Orb of Alchemy", exDiv * 1.3),
    regal: get("Regal Orb", exDiv * 1.0),
    exalt: exDiv,
    chaos: get("Chaos Orb", 1 / Math.max(1, studioData?.rates?.div_to_chaos || scalpelIndex?.divToChaos || 24)),
    vaal: get("Vaal Orb", exDiv * 5.0),
  };
}

function recommendTabletCraft(scan, orbPrices, baseFloorDiv, divToEx) {
  const floor = Number(baseFloorDiv || 0.05);
  const modCount = (scan.mods || []).length;
  const openSlots = Math.max(0, 4 - modCount);
  const rarity = String(scan.rarity || "").toLowerCase();
  const isHighBase = floor >= 0.075; // Breach/Temple/Irradiated/Ritual/Delirium
  const isUltraBase = floor >= 0.45; // Delirium (~0.88d)
  const f = (d) => fmtDiv(d, divToEx);

  if (scan.corrupted) {
    const good = scan.jackpotHits > 0 || scan.goodHits >= 2;
    return {
      command: good ? "SELL IT!" : "RUN OR VENDOR",
      action: good ? "Corrupted Hit — Price Check (Ctrl+D) & List" : "Corrupted — Cannot Craft Further",
      costText: "0",
      totalFinishText: "0",
      openSlots: 0,
      tone: good ? "sell" : "reforge",
      reason: "Corrupted tablets cannot be modified.",
      steps: good
        ? [
            { tag: "NOW", text: "Press Ctrl+D to price-check & list for sale", cost: "0", kind: "now" },
            { tag: "TIP", text: "Log the Ctrl+D price above so Mod Book learns its value", cost: "", kind: "info" },
          ]
        : [{ tag: "NOW", text: "Run in filler maps or vendor (cannot craft or reforge)", cost: "0", kind: "now" }],
    };
  }

  if (rarity === "unique") {
    return {
      command: "PRICE CHECK",
      action: "Unique Tablet — Price Check (Ctrl+D)",
      costText: "0",
      totalFinishText: "0",
      openSlots: 0,
      tone: "sell",
      reason: "Unique tablets are priced by roll & uses remaining.",
      steps: [{ tag: "NOW", text: "Press Ctrl+D to check live Unique listing prices", cost: "0", kind: "now" }],
    };
  }

  // 0-mod Normal tablet (4 open slots)
  if (rarity === "normal" || modCount === 0) {
    const c = orbPrices.alchemy;
    return {
      command: "SLAM ALCH",
      action: "Use Orb of Alchemy → instant 4-mod Rare",
      costText: f(c),
      totalFinishText: f(c),
      openSlots: 4,
      tone: "craft",
      reason: `Half the cost & 4× faster than Transmute→Aug→Regal→Exalt (${f(orbPrices.transmute + orbPrices.augment + orbPrices.regal + orbPrices.exalt)}).`,
      steps: [
        { tag: "NOW", text: "Slam 1× Orb of Alchemy (fills all 4 slots immediately)", cost: f(c), kind: "now" },
        { tag: "NEXT", text: "Press Ctrl+C again to instantly grade all 4 rolled mods", cost: "0", kind: "info" },
      ],
    };
  }

  // 1-mod Magic tablet (3 open slots)
  if (rarity === "magic" && modCount === 1) {
    const fullCost = orbPrices.augment + orbPrices.regal + orbPrices.exalt;
    if (scan.jackpotHits > 0 || scan.goodHits > 0) {
      return {
        command: "SLAM AUG",
        action: `Keep going! Aug → Regal → Exalt (${openSlots} open slots)`,
        costText: f(orbPrices.augment),
        totalFinishText: f(fullCost),
        openSlots,
        tone: "craft",
        reason: `Already hit a ${scan.jackpotHits ? "JACKPOT" : "GOOD"} mod! Filling all 3 open slots for ${f(fullCost)} total can 5×–20× value.`,
        steps: [
          { tag: "NOW", text: "Slam 1× Orb of Augmentation (2nd Magic mod)", cost: f(orbPrices.augment), kind: "now" },
          { tag: "STEP 2", text: "Slam 1× Regal Orb (upgrade to 3-mod Rare)", cost: f(orbPrices.regal), kind: "info" },
          { tag: "STEP 3", text: "Slam 1× Exalted Orb (fill 4th slot)", cost: f(orbPrices.exalt), kind: "info" },
          { tag: "DONE", text: "Press Ctrl+C → check final hits & SELL IT!", cost: "0", kind: "info" },
        ],
      };
    }
    if (isHighBase) {
      return {
        command: "SLAM AUG",
        action: `Rescue ${f(floor)} base: Aug → Regal → Exalt`,
        costText: f(orbPrices.augment),
        totalFinishText: f(fullCost),
        openSlots,
        tone: "craft",
        reason: `High-value base (${f(floor)}). Spending ${f(fullCost)} for 3 fresh rolls beats destroying 3 bases in Reforge.`,
        steps: [
          { tag: "NOW", text: "Slam 1× Orb of Augmentation (roll slot 2)", cost: f(orbPrices.augment), kind: "now" },
          { tag: "STEP 2", text: "Slam 1× Regal Orb (roll slot 3)", cost: f(orbPrices.regal), kind: "info" },
          { tag: "STEP 3", text: "Slam 1× Exalted Orb (roll slot 4)", cost: f(orbPrices.exalt), kind: "info" },
          { tag: "DONE", text: isUltraBase ? "If 0/4 hits → Chaos Roll (NEVER Reforge Delirium!)" : "If 0/4 hits → 3-to-1 Reforge Bench", cost: "0", kind: "info" },
        ],
      };
    }
    return {
      command: "SLAM AUG",
      action: `Cheap check (${f(orbPrices.augment)}) → Reforge if miss`,
      costText: f(orbPrices.augment),
      totalFinishText: f(orbPrices.augment),
      openSlots,
      tone: "craft",
      reason: `Cheap base (${f(floor)}) with 0/1 hits. Spend 1 cheap Augment to fish; if 0/2, recycle via 3-to-1 Reforge.`,
      steps: [
        { tag: "NOW", text: "Slam 1× Orb of Augmentation (check 2nd mod)", cost: f(orbPrices.augment), kind: "now" },
        { tag: "IF HIT", text: "Regal + Exalt to 4 mods & sell", cost: f(orbPrices.regal + orbPrices.exalt), kind: "info" },
        { tag: "IF MISS", text: "Toss into 3-to-1 Reforge Bench (save Regals)", cost: "0", kind: "info" },
      ],
    };
  }

  // 2-mod Magic tablet (2 open slots)
  if (rarity === "magic" || modCount === 2) {
    const cost = orbPrices.regal + orbPrices.exalt;
    if (scan.jackpotHits > 0 || scan.goodHits > 0) {
      return {
        command: "SLAM REGAL",
        action: `Finish hit! Regal → Exalt (${openSlots} open slots)`,
        costText: f(orbPrices.regal),
        totalFinishText: f(cost),
        openSlots,
        tone: "craft",
        reason: `Already has ${scan.jackpotHits ? "Jackpot" : "Good"} hit(s). Filling slots 3–4 for ${f(cost)} never hurts resale and can multiply price!`,
        steps: [
          { tag: "NOW", text: "Slam 1× Regal Orb (upgrade to 3-mod Rare)", cost: f(orbPrices.regal), kind: "now" },
          { tag: "STEP 2", text: "Slam 1× Exalted Orb (fill final 4th slot)", cost: f(orbPrices.exalt), kind: "info" },
          { tag: "DONE", text: "Press Ctrl+C → Price Check (Ctrl+D) & SELL IT!", cost: "0", kind: "info" },
        ],
      };
    }
    if (isHighBase) {
      return {
        command: "SLAM REGAL",
        action: `Rescue ${f(floor)} base: Regal → Exalt`,
        costText: f(orbPrices.regal),
        totalFinishText: f(cost),
        openSlots,
        tone: "craft",
        reason: `0/2 so far, but base is worth ${f(floor)} — spending ${f(cost)} for 2 more rolls is still strongly +EV.`,
        steps: [
          { tag: "NOW", text: "Slam 1× Regal Orb (roll slot 3)", cost: f(orbPrices.regal), kind: "now" },
          { tag: "STEP 2", text: "Slam 1× Exalted Orb (roll slot 4)", cost: f(orbPrices.exalt), kind: "info" },
          { tag: "DONE", text: isUltraBase ? "If 0/4 hits → Chaos Roll (NEVER Reforge Delirium!)" : "If 0/4 hits → 3-to-1 Reforge Bench", cost: "0", kind: "info" },
        ],
      };
    }
    return {
      command: "3-TO-1 REFORGE",
      action: "Stop crafting — recycle 3 together at Reforge Bench",
      costText: "0",
      totalFinishText: "0",
      openSlots,
      tone: "reforge",
      reason: `0/2 hits on a cheap ${f(floor)} base — don't spend Regals/Exalts; Reforge 3 same-type tablets into a fresh roll.`,
      steps: [
        { tag: "NOW", text: `Dump into Reforge tab (combine 3× ${scan.tabletKind})`, cost: "0", kind: "now" },
        { tag: "NEXT", text: "Re-scan the fresh reforged tablet with Ctrl+C", cost: "0", kind: "info" },
      ],
    };
  }

  // 3-mod Rare tablet (1 open slot)
  if (modCount === 3) {
    const c = orbPrices.exalt;
    return {
      command: "SLAM EXALT",
      action: `Fill final open slot (${f(c)} for 4th mod!)`,
      costText: f(c),
      totalFinishText: f(c),
      openSlots: 1,
      tone: "craft",
      reason: `Always Exalt every 3-mod Rare tablet — ${f(c)} for a 4th chance at a Jackpot/Good synergy is pure +EV.`,
      steps: [
        { tag: "NOW", text: "Slam 1× Exalted Orb (fills 4th & final slot)", cost: f(c), kind: "now" },
        {
          tag: "NEXT",
          text:
            scan.jackpotHits > 0 || scan.goodHits > 0
              ? "Press Ctrl+C → Price Check (Ctrl+D) & SELL IT! (Do NOT Vaal Jackpots)"
              : isUltraBase
              ? "If 4th mod misses → Chaos Roll (NEVER Reforge Delirium!)"
              : "If 4th mod misses → 3-to-1 Reforge Bench",
          cost: "0",
          kind: "info",
        },
      ],
    };
  }

  // 4-mod Rare tablet (0 open slots — FULL)
  if (scan.jackpotHits > 0) {
    return {
      command: "SELL IT!",
      action: `Jackpot 4-mod Rare (${scan.jackpotHits} Jackpot, ${scan.goodHits} Good) — DO NOT VAAL`,
      costText: "0",
      totalFinishText: "0",
      openSlots: 0,
      tone: "sell",
      reason: "All 4 slots are full with a Jackpot mod. Price-check uncorrupted so you don't brick multi-div value.",
      steps: [
        { tag: "NOW", text: "Press Ctrl+D to price-check & list for sale!", cost: "0", kind: "now" },
        { tag: "WARN", text: "DO NOT VAAL — protect multi-div Jackpot value", cost: "", kind: "warn" },
        { tag: "LEARN", text: "Click a price button above (e.g. 1d / 3d) to train Mod Book", cost: "", kind: "info" },
      ],
    };
  }
  if (scan.goodHits >= 2) {
    return {
      command: "SELL IT!",
      action: `${scan.goodHits}× Good Mods stacked (4/4 full) — Price Check & List`,
      costText: "0",
      totalFinishText: "0",
      openSlots: 0,
      tone: "sell",
      reason: "Strong multi-mod synergy on a completed 4-mod Rare — sells cleanly uncorrupted.",
      steps: [
        { tag: "NOW", text: "Press Ctrl+D to price-check & list for sale!", cost: "0", kind: "now" },
        { tag: "LEARN", text: "Log the observed Ctrl+D price above to refine your Good/Jackpot regex", cost: "", kind: "info" },
      ],
    };
  }
  if (scan.goodHits === 1) {
    if (isUltraBase) {
      return {
        command: "SELL OR CHAOS",
        action: `1 Good Mod on ${f(floor)} base — Sell above floor or Chaos-roll`,
        costText: f(orbPrices.chaos),
        totalFinishText: f(orbPrices.chaos),
        openSlots: 0,
        tone: "craft",
        reason: `Expensive ${scan.tabletKind} base (${f(floor)}) — never 3-to-1 Reforge.`,
        steps: [
          { tag: "NOW", text: "Press Ctrl+D: if worth > base floor + 15c, SELL IT!", cost: "0", kind: "now" },
          { tag: "ALT", text: `Otherwise slam 1× Chaos Orb (${f(orbPrices.chaos)}) to fish for 2+ hits`, cost: f(orbPrices.chaos), kind: "info" },
          { tag: "WARN", text: `NEVER 3-to-1 Reforge ${scan.tabletKind} (destroys ${f(floor * 3)}!)`, cost: "", kind: "warn" },
        ],
      };
    }
    return {
      command: "SELL IT!",
      action: "1 Good Mod (4/4 full) — Sell for steady profit",
      costText: "0",
      totalFinishText: "0",
      openSlots: 0,
      tone: "sell",
      reason: "Completed 4-mod Rare with 1 Good Mod. List as-is, or optionally Vaal on cheap bases.",
      steps: [
        { tag: "NOW", text: "Press Ctrl+D and list for steady currency", cost: "0", kind: "now" },
        { tag: "OPT", text: `Optional gamble: slam 1× Vaal Orb (${f(orbPrices.vaal)}) on cheap bases only`, cost: f(orbPrices.vaal), kind: "info" },
      ],
    };
  }

  // 4-mod brick (0 hits)
  if (isUltraBase) {
    return {
      command: "CHAOS ROLL",
      action: `4-mod brick on ${f(floor)} base — NEVER 3-to-1 Reforge!`,
      costText: f(orbPrices.chaos),
      totalFinishText: f(orbPrices.chaos),
      openSlots: 0,
      tone: "craft",
      reason: `Reforging 3× ${scan.tabletKind} burns ${f(floor * 3)}! Chaos-rolling (${f(orbPrices.chaos)}) or selling bulk floor is massively better.`,
      steps: [
        { tag: "NOW", text: `Slam 1× Chaos Orb (${f(orbPrices.chaos)}) & press Ctrl+C again`, cost: f(orbPrices.chaos), kind: "now" },
        { tag: "ALT", text: `Or list at bulk floor (${f(floor)})`, cost: "0", kind: "info" },
        { tag: "WARN", text: `NEVER 3-to-1 Reforge ${scan.tabletKind} (loses ${f(floor * 3)}!)`, cost: "", kind: "warn" },
      ],
    };
  }
  return {
    command: "3-TO-1 REFORGE",
    action: "4-mod brick (0 hits) — recycle 3 at Reforge Bench",
    costText: "0",
    totalFinishText: "0",
    openSlots: 0,
    tone: "reforge",
    reason: `0/4 hits on a ${f(floor)} base — cheaper to 3-to-1 Reforge than spend a ${f(orbPrices.chaos)} Chaos Orb.`,
    steps: [
      { tag: "NOW", text: `Throw into Reforge tab (combine 3× ${scan.tabletKind})`, cost: "0", kind: "now" },
      { tag: "NEXT", text: "Re-scan the new reforged tablet with Ctrl+C", cost: "0", kind: "info" },
    ],
  };
}

async function syncPresetsToScalpel(jackpotRegex, goodRegex) {
  const api = window.api;
  if (!api || typeof api.getSettings !== "function" || typeof api.setSetting !== "function") {
    return { ok: false, error: "Scalpel settings API unavailable" };
  }
  try {
    const settings = await api.getSettings();
    const list = Array.isArray(settings?.regexPresetsPoe2) ? [...settings.regexPresetsPoe2] : [];
    const upsert = (id, name, color, pattern) => {
      const idx = list.findIndex((p) => p && (p.id === id || p.name === name));
      const base = idx >= 0 ? { ...list[idx] } : {
        id,
        name,
        color,
        generator: "custom",
        avoid: [],
        want: [],
        wantMode: "any",
        qualifiers: {},
        nightmare: false,
      };
      base.regex = pattern;
      base.customRegex = pattern;
      if (idx >= 0) list[idx] = base;
      else list.push(base);
    };
    upsert("a7f3c1e2-8b4d-4f10-9c2a-1d5e7f90b301", "Jackpot Tablet Regex", "#ffa726", jackpotRegex);
    upsert("b8e4d2f3-9c5e-4a21-8d3b-2e6f8a01c402", "Good Mods Tablet Regex", "#66bb6a", goodRegex);
    await api.setSetting("regexPresetsPoe2", list);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

function evaluateTablet(tablet, jackpotRaw, goodRaw, modBook, thresholds) {
  const jp = compilePoeRegex(jackpotRaw);
  const gd = compilePoeRegex(goodRaw);
  const jpMin = Number(thresholds?.jackpotMinDiv ?? 1.0);
  const gdMin = Number(thresholds?.goodMinDiv ?? 0.15);

  const modResults = (tablet.mods || []).map((line) => {
    const template = normalizeModTemplate(line);
    const learned = modBook?.[template] || null;
    const isMuted = learned?.tierOverride === "mute";
    const learnedVal = typeof learned?.emaDiv === "number" ? learned.emaDiv : null;
    const learnedJp = !isMuted && (learned?.tierOverride === "jackpot" || (learned?.tierOverride == null && learned?.samples > 0 && learnedVal != null && learnedVal >= jpMin));
    const learnedGd = !isMuted && (learned?.tierOverride === "good" || (learned?.tierOverride == null && learned?.samples > 0 && learnedVal != null && learnedVal >= gdMin));

    const jpTok = !isMuted ? jp.tokens.find((t) => t.re.test(line)) : null;
    const gdTok = !isMuted ? gd.tokens.find((t) => t.re.test(line)) : null;

    const isJackpot = Boolean(learnedJp || jpTok);
    const isGood = Boolean(!isMuted && (learnedGd || gdTok || isJackpot));
    return {
      line,
      template,
      isMuted,
      isJackpot,
      isGood,
      learnedVal,
      learnedSamples: learned?.samples || 0,
      tierOverride: learned?.tierOverride || null,
      matchedToken: jpTok?.raw || gdTok?.raw || learned?.token || null,
    };
  });

  // Also test header/name lines in case a regex hits a tablet name/implicit
  const headerHitJp = jp.tokens.find((t) => t.re.test(tablet.name) || t.re.test(tablet.baseType));
  const jackpotHits = modResults.filter((m) => m.isJackpot).length + (headerHitJp && !modResults.some((m) => m.isJackpot) ? 1 : 0);
  const goodHits = modResults.filter((m) => m.isGood || m.isJackpot).length;

  let tier = "REROLL";
  let headline = "Reroll / 3-to-1 Reforge";
  let advice = "No Jackpot or Good mods matched.";

  if (jackpotHits > 0) {
    tier = "JACKPOT";
    headline = jackpotHits >= 2 ? "MEGA JACKPOT — MULTI-HIT!" : "JACKPOT MOD HIT!";
    advice = goodHits >= 2
      ? `Hit ${jackpotHits} Jackpot + ${goodHits} total valuable mods — price-check with Ctrl+D!`
      : "Hit a Jackpot mod! Follow the Crafting Advisor below before listing.";
  } else if (goodHits >= 2) {
    tier = "GOOD_MULTI";
    headline = `${goodHits}× GOOD MODS — HIGH VALUE!`;
    advice = "Multiple Good Mods stacked on one tablet — check exact market value with Ctrl+D.";
  } else if (goodHits === 1) {
    tier = "GOOD";
    headline = "1× GOOD MOD HIT";
    advice = "Solid single mod hit — follow the Crafting Advisor below to maximize value.";
  }

  return {
    ...tablet,
    tabletKind: detectTabletKind(tablet),
    tier,
    headline,
    advice,
    jackpotHits,
    goodHits,
    modResults,
    scannedAt: Date.now(),
    regexErrors: [jp.ok ? null : `Jackpot regex: ${jp.error}`, gd.ok ? null : `Good regex: ${gd.error}`].filter(Boolean),
  };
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
    view: "strats", // "strats" | "scanner" | "modbook"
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
    // Live Tablet Scanner + Adaptive Learning state
    baseJackpotRegex: DEFAULT_JACKPOT_REGEX,
    baseGoodRegex: DEFAULT_GOOD_REGEX,
    jackpotRegex: DEFAULT_JACKPOT_REGEX,
    goodRegex: DEFAULT_GOOD_REGEX,
    modBook: {},
    thresholds: { jackpotMinDiv: 1.0, goodMinDiv: 0.15 },
    autoSwitchOnScan: true,
    autoSyncScalpel: false,
    syncStatus: "",
    showRegexEditor: false,
    showPasteBox: false,
    lastClipboardKey: "",
    activeScan: null,
    scanHistory: [],
  };

  function recomputeAdaptiveRegexes(pushToScalpel = false) {
    const compiled = compileAdaptiveRegexes(
      state.baseJackpotRegex,
      state.baseGoodRegex,
      state.modBook,
      state.thresholds
    );
    state.jackpotRegex = compiled.jackpotRegex;
    state.goodRegex = compiled.goodRegex;
    if (state.activeScan) {
      state.activeScan = evaluateTablet(
        state.activeScan,
        state.jackpotRegex,
        state.goodRegex,
        state.modBook,
        state.thresholds
      );
    }
    state.scanHistory = state.scanHistory.map((h) =>
      evaluateTablet(h, state.jackpotRegex, state.goodRegex, state.modBook, state.thresholds)
    );
    if (pushToScalpel || state.autoSyncScalpel) {
      void syncPresetsToScalpel(state.jackpotRegex, state.goodRegex).then((res) => {
        if (destroyed) return;
        state.syncStatus = res.ok ? "Synced to Scalpel!" : `Sync failed: ${res.error}`;
        render();
        setTimeout(() => {
          if (!destroyed && state.syncStatus) {
            state.syncStatus = "";
            render();
          }
        }, 2500);
      });
    }
  }

  function persistModBook() {
    ctx.storage?.set?.("modBook", state.modBook);
    ctx.storage?.set?.("thresholds", state.thresholds);
    ctx.storage?.set?.("baseJackpotRegex", state.baseJackpotRegex);
    ctx.storage?.set?.("baseGoodRegex", state.baseGoodRegex);
  }

  function setModOverride(template, tierOverride) {
    if (!template) return;
    const prev = state.modBook[template] || {
      template,
      token: extractBestToken(template),
      tierOverride: null,
      emaDiv: null,
      maxDiv: null,
      samples: 0,
      lastSeen: Date.now(),
    };
    const nextOverride = prev.tierOverride === tierOverride ? null : tierOverride;
    state.modBook[template] = {
      ...prev,
      tierOverride: nextOverride,
      lastSeen: Date.now(),
    };
    persistModBook();
    recomputeAdaptiveRegexes(false);
    render();
  }

  function learnTabletPrice(scan, observedDiv, baseFloorDiv) {
    if (!scan || !Number.isFinite(observedDiv) || observedDiv < 0) return;
    const mods = (scan.modResults || []).filter((m) => !m.isMuted);
    if (!mods.length) return;
    const floor = Number(baseFloorDiv || 0.05);
    const premium = Math.max(0, observedDiv - floor);
    // Attribute observed value across the tablet's active mods (favoring already-hit mods if premium is high)
    const activeHits = mods.filter((m) => m.isJackpot || m.isGood);
    const targets = premium >= 0.15 && activeHits.length > 0 && activeHits.length < mods.length ? activeHits : mods;
    const perModVal = observedDiv >= 0.15 ? Math.max(premium / targets.length, observedDiv / mods.length) : observedDiv / mods.length;

    for (const m of targets) {
      const tpl = m.template || normalizeModTemplate(m.line);
      const prev = state.modBook[tpl] || {
        template: tpl,
        token: extractBestToken(tpl),
        tierOverride: null,
        emaDiv: null,
        maxDiv: null,
        samples: 0,
        lastSeen: Date.now(),
      };
      const samples = (prev.samples || 0) + 1;
      const alpha = samples === 1 ? 1.0 : 0.38;
      const nextEma = prev.emaDiv == null ? perModVal : prev.emaDiv * (1 - alpha) + perModVal * alpha;
      state.modBook[tpl] = {
        ...prev,
        emaDiv: Number(nextEma.toFixed(3)),
        maxDiv: Number(Math.max(prev.maxDiv || 0, observedDiv).toFixed(3)),
        samples,
        lastSeen: Date.now(),
      };
    }
    persistModBook();
    recomputeAdaptiveRegexes(false);
    state.syncStatus = `Learned ${observedDiv.toFixed(2)}d across ${targets.length} mod${targets.length > 1 ? "s" : ""}!`;
    render();
    setTimeout(() => {
      if (!destroyed && state.syncStatus.startsWith("Learned ")) {
        state.syncStatus = "";
        render();
      }
    }, 2400);
  }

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

  function ingestTablet(parsed, forceSwitch = false) {
    if (!parsed) return;
    const evaluated = evaluateTablet(parsed, state.jackpotRegex, state.goodRegex, state.modBook, state.thresholds);
    state.activeScan = evaluated;
    // Deduplicate against top of history
    if (!state.scanHistory.length || state.scanHistory[0].rawKey !== evaluated.rawKey) {
      state.scanHistory = [evaluated, ...state.scanHistory].slice(0, 40);
    } else {
      state.scanHistory[0] = evaluated;
    }
    if (forceSwitch || state.autoSwitchOnScan) {
      state.view = "scanner";
    }
    render();
  }

  function renderScannerView(divToEx, divToChaos) {
    const studioTablets = state.studioData?.tablets || {};
    const tabletDefs = CATALOG.trade2_tablet_queries || {};
    const orbPrices = getOrbPrices(state.scalpelIndex, state.studioData);
    const scan = state.activeScan;
    const counts = { total: state.scanHistory.length, jackpot: 0, good: 0, reroll: 0 };
    for (const h of state.scanHistory) {
      if (h.tier === "JACKPOT") counts.jackpot++;
      else if (h.tier === "GOOD" || h.tier === "GOOD_MULTI") counts.good++;
      else counts.reroll++;
    }

    const jpCopied = state.copiedKey === "scanner:jp";
    const gdCopied = state.copiedKey === "scanner:gd";

    let mainHtml = `
      <div class="pfv-verdict" style="text-align:center;padding:22px 16px;">
        <div style="font-size:14px;font-weight:700;color:#f6d58c;margin-bottom:6px;">Adaptive Tablet Scanner &amp; Live Crafting Advisor</div>
        <div class="pfv-dim" style="max-width:480px;margin:0 auto;line-height:1.55;">
          1. Copy your <strong>Jackpot</strong> or <strong>Good Mods</strong> regex (or click <strong>Sync to Scalpel</strong>) and filter your Quad Stash.<br/>
          2. Hover any Tablet in PoE2 and press <strong><code>Ctrl+C</code></strong> or <strong><code>Ctrl+D</code></strong> — you get instant mod grading, exact <strong>Next-Click Crafting Advice</strong> (using live orb prices), and 1-click price learning that adapts your regex automatically!
        </div>
      </div>`;

    let dynamicStepsHtml = `
      <div class="pfv-setup-box">
        <div class="pfv-section-title">Dynamic Crafting Queue • Waiting for Tablet (Ctrl+C)</div>
        <div class="pfv-dim" style="margin-bottom:5px;">
          Live Orbs: Alch <strong>${fmtDiv(orbPrices.alchemy, divToEx)}</strong> · Aug <strong>${fmtDiv(orbPrices.augment, divToEx)}</strong> · Regal <strong>${fmtDiv(orbPrices.regal, divToEx)}</strong> · Exalt <strong>${fmtDiv(orbPrices.exalt, divToEx)}</strong> · Chaos <strong>${fmtDiv(orbPrices.chaos, divToEx)}</strong>
        </div>
        <div class="pfv-dim">Hover any 0, 1, 2, 3, or 4-mod tablet and press <strong><code>Ctrl+C</code></strong> — this box turns into your exact step-by-step orb checklist (e.g. <strong>SLAM ALCH</strong>, <strong>SLAM REGAL</strong>, <strong>SLAM EXALT</strong>, <strong>SELL IT!</strong>).</div>
      </div>`;

    if (scan) {
      const liveT = studioTablets[scan.tabletKind];
      const baseDiv = liveT?.div ?? tabletDefs[scan.tabletKind]?.fallback_div ?? 0.05;
      const baseUrl = liveT?.trade_url || null;
      const basePriceText = `${fmtDiv(baseDiv, divToEx)}${liveT ? " (Trade2 Live)" : " (est.)"}`;
      const craft = recommendTabletCraft(scan, orbPrices, baseDiv, divToEx);

      const badgeLabel =
        scan.tier === "JACKPOT"
          ? "🏆 JACKPOT"
          : scan.tier === "GOOD_MULTI"
          ? `🔥 ${scan.goodHits}× GOOD MODS`
          : scan.tier === "GOOD"
          ? "✅ GOOD MOD"
          : "🔁 REROLL";

      // Build 4-slot visual meter
      const slotPills = [];
      for (let i = 0; i < 4; i++) {
        const m = scan.modResults[i];
        if (!m) {
          slotPills.push(`<div class="pfv-slot-pill slot-open">SLOT ${i + 1}: OPEN</div>`);
        } else if (m.isJackpot && !m.isMuted) {
          slotPills.push(`<div class="pfv-slot-pill slot-jp">SLOT ${i + 1}: 🏆 JP</div>`);
        } else if (m.isGood && !m.isMuted) {
          slotPills.push(`<div class="pfv-slot-pill slot-gd">SLOT ${i + 1}: ✅ GOOD</div>`);
        } else {
          slotPills.push(`<div class="pfv-slot-pill slot-dead">SLOT ${i + 1}: DEAD</div>`);
        }
      }

      const modsHtml = scan.modResults.length
        ? scan.modResults
            .map((m) => {
              const cls = m.isMuted
                ? " hit-muted"
                : m.isJackpot
                ? " hit-jackpot"
                : m.isGood
                ? " hit-good"
                : "";
              const valTag =
                m.learnedVal != null
                  ? `<span class="pfv-mod-tag" style="color:#93c5fd;" title="${m.learnedSamples} learned samples">~${fmtDiv(m.learnedVal, divToEx)}</span>`
                  : "";
              const tag = m.isMuted
                ? `<span class="pfv-mod-tag" style="color:#fca5a5;">MUTED</span>`
                : m.isJackpot
                ? `<span class="pfv-mod-tag" style="color:#fde047;">JP: ${esc(m.matchedToken)}</span>`
                : m.isGood
                ? `<span class="pfv-mod-tag" style="color:#86efac;">GD: ${esc(m.matchedToken)}</span>`
                : `<span class="pfv-mod-tag pfv-dim">—</span>`;
              return `<div class="pfv-mod-line${cls}">
                <span style="min-width:0;flex:1;">${esc(m.line)}</span>
                <span class="pfv-mod-actions">
                  ${valTag}${tag}
                  <button type="button" class="pfv-mini-btn${m.tierOverride === "jackpot" ? " active-jp" : ""}" title="Promote mod to Jackpot & add to regex" data-mod-tier="jackpot" data-mod-tpl="${esc(m.template)}">🏆</button>
                  <button type="button" class="pfv-mini-btn${m.tierOverride === "good" ? " active-gd" : ""}" title="Mark mod as Good & add to regex" data-mod-tier="good" data-mod-tpl="${esc(m.template)}">✅</button>
                  <button type="button" class="pfv-mini-btn${m.tierOverride === "mute" ? " active-mute" : ""}" title="Mute mod (ignore / drop from regex)" data-mod-tier="mute" data-mod-tpl="${esc(m.template)}">×</button>
                </span>
              </div>`;
            })
            .join("")
        : `<div class="pfv-dim" style="padding:6px 0;">0-mod Normal tablet — all 4 slots open!</div>`;

      mainHtml = `
        <div class="pfv-verdict pfv-verdict-${scan.tier}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
            <div>
              <span class="pfv-verdict-badge pfv-badge-${scan.tier}">${esc(badgeLabel)}</span>
              <h2 class="pfv-detail-title" style="font-size:15px;">${esc(scan.name)}</h2>
              <div class="pfv-meta">${esc(scan.tabletKind)} • ${esc(scan.rarity)} (${scan.mods.length}/4 mods, ${craft.openSlots} open)${scan.corrupted ? " • Corrupted" : ""}${scan.usesRemaining != null ? ` • <strong>${scan.usesRemaining} uses</strong>` : ""} • via ${esc(scan.source)}</div>
            </div>
            <div style="text-align:right;">
              <div class="pfv-metric-lbl">Base Tablet Floor</div>
              <div style="font-family:var(--font-mono,monospace);font-weight:700;color:#f6d58c;font-size:13px;">${esc(basePriceText)}</div>
              ${baseUrl ? `<button type="button" class="pfv-link" style="font-size:11px;margin-top:2px;" data-open-url="${esc(baseUrl)}">Open Trade2 Base ↗</button>` : ""}
            </div>
          </div>

          <div class="pfv-cmd-banner tone-${craft.tone}">
            <div>
              <div class="pfv-cmd-big">${esc(craft.command)}</div>
              <div style="font-weight:600;font-size:12px;margin-top:3px;">${esc(craft.action)}</div>
              <div class="pfv-dim" style="font-size:11px;margin-top:2px;line-height:1.35;">${esc(craft.reason)}</div>
            </div>
            <div style="text-align:right;white-space:nowrap;">
              <div class="pfv-metric-lbl">Next Click</div>
              <div style="font-family:var(--font-mono,monospace);font-weight:800;font-size:14px;color:#f6d58c;">${esc(craft.costText)}</div>
              ${craft.totalFinishText && craft.totalFinishText !== craft.costText ? `<div class="pfv-dim" style="font-size:10px;">Full finish: ${esc(craft.totalFinishText)}</div>` : ""}
            </div>
          </div>

          <div class="pfv-slot-bar">${slotPills.join("")}</div>

          ${
            scan.regexErrors?.length
              ? `<div style="margin-top:6px;color:#fca5a5;font-size:11px;">${esc(scan.regexErrors.join(" • "))}</div>`
              : ""
          }

          <div class="pfv-mod-list">${modsHtml}</div>

          <div class="pfv-learn-bar">
            <span class="pfv-dim" style="font-size:11px;font-weight:600;">Learn Ctrl+D Price:</span>
            <button type="button" class="pfv-mini-btn" data-learn-price="5c">5c</button>
            <button type="button" class="pfv-mini-btn" data-learn-price="15c">15c</button>
            <button type="button" class="pfv-mini-btn" data-learn-price="0.5d">0.5d</button>
            <button type="button" class="pfv-mini-btn" data-learn-price="1d">1d</button>
            <button type="button" class="pfv-mini-btn active-jp" data-learn-price="3d">3d</button>
            <input class="pfv-input" data-custom-price-input placeholder="e.g. 2.5d or 20c" style="width:115px;padding:3px 6px;" />
            <button type="button" class="pfv-btn primary" data-learn-custom-price style="padding:3px 8px;">Learn</button>
          </div>
        </div>`;

      const stepRows = (craft.steps || [])
        .map((st) => {
          const cls = st.kind === "now" ? " step-now" : st.kind === "warn" ? " step-warn" : "";
          return `<div class="pfv-step-row${cls}">
            <span><span class="pfv-step-num">${esc(st.tag)}</span>${esc(st.text)}</span>
            ${st.cost ? `<span style="font-family:var(--font-mono,monospace);color:#f6d58c;white-space:nowrap;">${esc(st.cost)}</span>` : ""}
          </div>`;
        })
        .join("");

      dynamicStepsHtml = `
        <div class="pfv-setup-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div class="pfv-section-title" style="margin:0;">Step-by-Step Plan for This Tablet (${scan.mods.length}/4 mods • ${craft.openSlots} open)</div>
            <span class="pfv-dim" style="font-size:10.5px;">Alch ${fmtDiv(orbPrices.alchemy, divToEx)} · Regal ${fmtDiv(orbPrices.regal, divToEx)} · Ex ${fmtDiv(orbPrices.exalt, divToEx)} · C ${fmtDiv(orbPrices.chaos, divToEx)}</span>
          </div>
          <div class="pfv-step-list">${stepRows}</div>
        </div>`;
    }

    const histHtml = state.scanHistory.length
      ? state.scanHistory
          .map((h, idx) => {
            const active = scan && scan.rawKey === h.rawKey && scan.scannedAt === h.scannedAt ? " active" : "";
            const badge =
              h.tier === "JACKPOT"
                ? `<span class="pfv-verdict-badge pfv-badge-JACKPOT" style="margin:0;">JACKPOT</span>`
                : h.tier === "GOOD_MULTI"
                ? `<span class="pfv-verdict-badge pfv-badge-GOOD_MULTI" style="margin:0;">${h.goodHits}× GOOD</span>`
                : h.tier === "GOOD"
                ? `<span class="pfv-verdict-badge pfv-badge-GOOD" style="margin:0;">GOOD</span>`
                : `<span class="pfv-verdict-badge pfv-badge-REROLL" style="margin:0;">REROLL</span>`;
            return `<div class="pfv-hist-item${active}" data-hist-idx="${idx}">
              <div style="min-width:0;">
                <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(h.name)}</div>
                <div class="pfv-dim" style="font-size:10.5px;">${esc(h.tabletKind)} • ${h.mods.length}m • ${h.goodHits} good / ${h.jackpotHits} jp</div>
              </div>
              ${badge}
            </div>`;
          })
          .join("")
      : `<div class="pfv-dim" style="padding:10px;text-align:center;">No tablets scanned yet this session.<br/>Hover a tablet in-game &amp; press <strong>Ctrl+C</strong> or <strong>Ctrl+D</strong>.</div>`;

    const editorHtml = state.showRegexEditor
      ? `<div class="pfv-setup-box" style="display:flex;flex-direction:column;gap:7px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="pfv-section-title" style="margin:0;">Base Stash Regexes (Adaptive mods append automatically, max 250 chars)</span>
            <button type="button" class="pfv-btn" data-reset-regex>Reset Defaults</button>
          </div>
          <div>
            <div class="pfv-dim" style="font-size:10.5px;margin-bottom:3px;">Base Jackpot Regex (Compiled: ${state.jackpotRegex.length}/250 chars):</div>
            <input class="pfv-input" data-edit-jackpot value="${esc(state.baseJackpotRegex)}" />
          </div>
          <div>
            <div class="pfv-dim" style="font-size:10.5px;margin-bottom:3px;">Base Good Mods Regex (Compiled: ${state.goodRegex.length}/250 chars):</div>
            <input class="pfv-input" data-edit-good value="${esc(state.baseGoodRegex)}" />
          </div>
        </div>`
      : "";

    const pasteHtml = state.showPasteBox
      ? `<div class="pfv-setup-box" style="display:flex;flex-direction:column;gap:6px;">
          <div class="pfv-section-title" style="margin:0;">Manual Paste Fallback (Ctrl+C Tablet Text)</div>
          <textarea class="pfv-paste-box" data-paste-input placeholder="Paste full Ctrl+C tablet text here..."></textarea>
          <div style="display:flex;justify-content:flex-end;">
            <button type="button" class="pfv-btn primary" data-parse-paste>Scan Pasted Tablet</button>
          </div>
        </div>`
      : "";

    return `
      <div class="pfv-scanner-wrap">
        <div class="pfv-scanner-bar">
          <div class="pfv-pills">
            <button type="button" class="pfv-btn primary" data-copy-regex="${esc(state.jackpotRegex)}" data-copy-key="scanner:jp">${jpCopied ? "Copied Jackpot!" : `Copy Jackpot (${state.jackpotRegex.length}/250)`}</button>
            <button type="button" class="pfv-btn${gdCopied ? " primary" : ""}" data-copy-regex="${esc(state.goodRegex)}" data-copy-key="scanner:gd">${gdCopied ? "Copied Good!" : `Copy Good (${state.goodRegex.length}/250)`}</button>
            <button type="button" class="pfv-btn" data-sync-scalpel>Sync to Scalpel</button>
            <button type="button" class="pfv-btn" data-scan-clipboard>Scan Clipboard</button>
            ${state.syncStatus ? `<span class="pfv-pill ok">${esc(state.syncStatus)}</span>` : ""}
          </div>
          <div class="pfv-controls">
            <label class="pfv-pill" style="cursor:pointer;">
              <input type="checkbox" data-toggle-autoswitch${state.autoSwitchOnScan ? " checked" : ""} style="margin:0;" />
              <span>Auto-open</span>
            </label>
            <button type="button" class="pfv-btn" data-toggle-editor>${state.showRegexEditor ? "Hide Regexes" : "Edit Base"}</button>
            <button type="button" class="pfv-btn" data-toggle-paste>${state.showPasteBox ? "Hide Paste" : "Paste…"}</button>
          </div>
        </div>

        ${editorHtml}
        ${pasteHtml}

        <div class="pfv-grid" style="grid-template-columns: minmax(380px, 1.4fr) minmax(230px, 0.8fr);">
          <div class="pfv-detail" style="gap:10px;">
            ${mainHtml}
            ${dynamicStepsHtml}
          </div>

          <div class="pfv-detail" style="gap:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div class="pfv-section-title" style="margin:0;">Session Scans (${counts.total})</div>
              ${counts.total ? `<button type="button" class="pfv-btn" data-clear-history>Clear</button>` : ""}
            </div>
            <div class="pfv-pills">
              <span class="pfv-pill" style="border-color:rgba(250,204,21,0.4);color:#fde047;">🏆 ${counts.jackpot}</span>
              <span class="pfv-pill ok">✅ ${counts.good}</span>
              <span class="pfv-pill">🔁 ${counts.reroll}</span>
            </div>
            <div class="pfv-list" style="flex:1;">${histHtml}</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderModBookView(divToEx) {
    const entries = Object.values(state.modBook || {}).sort(
      (a, b) =>
        (b.tierOverride === "jackpot" ? 1000 : b.tierOverride === "good" ? 500 : 0) +
        (b.emaDiv || 0) -
        ((a.tierOverride === "jackpot" ? 1000 : a.tierOverride === "good" ? 500 : 0) + (a.emaDiv || 0))
    );
    const jpCopied = state.copiedKey === "book:jp";
    const gdCopied = state.copiedKey === "book:gd";

    const rowsHtml = entries.length
      ? entries
          .map((e) => {
            const isMuted = e.tierOverride === "mute";
            const isJp = !isMuted && (e.tierOverride === "jackpot" || (e.tierOverride == null && (e.emaDiv || 0) >= state.thresholds.jackpotMinDiv));
            const isGd = !isMuted && !isJp && (e.tierOverride === "good" || (e.tierOverride == null && (e.emaDiv || 0) >= state.thresholds.goodMinDiv));
            const badge = isMuted
              ? `<span class="pfv-verdict-badge pfv-badge-REROLL" style="margin:0;">MUTED</span>`
              : isJp
              ? `<span class="pfv-verdict-badge pfv-badge-JACKPOT" style="margin:0;">JACKPOT</span>`
              : isGd
              ? `<span class="pfv-verdict-badge pfv-badge-GOOD" style="margin:0;">GOOD</span>`
              : `<span class="pfv-dim">Below</span>`;
            return `<tr>
              <td style="${isMuted ? "opacity:0.5;text-decoration:line-through;" : ""}">${esc(e.template)}<div class="pfv-dim" style="font-size:10px;">Regex token: <code>${esc(e.token)}</code> • ${e.samples || 0} price sample${e.samples === 1 ? "" : "s"}</div></td>
              <td class="num">${e.emaDiv != null ? fmtDiv(e.emaDiv, divToEx) : "—"}</td>
              <td class="num">${e.maxDiv != null ? fmtDiv(e.maxDiv, divToEx) : "—"}</td>
              <td>${badge}</td>
              <td class="num">
                <button type="button" class="pfv-mini-btn${e.tierOverride === "jackpot" ? " active-jp" : ""}" data-mod-tier="jackpot" data-mod-tpl="${esc(e.template)}">🏆</button>
                <button type="button" class="pfv-mini-btn${e.tierOverride === "good" ? " active-gd" : ""}" data-mod-tier="good" data-mod-tpl="${esc(e.template)}">✅</button>
                <button type="button" class="pfv-mini-btn${e.tierOverride === "mute" ? " active-mute" : ""}" data-mod-tier="mute" data-mod-tpl="${esc(e.template)}">×</button>
                <button type="button" class="pfv-mini-btn" title="Delete entry" data-mod-delete="${esc(e.template)}">🗑</button>
              </td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="5" class="pfv-dim" style="text-align:center;padding:18px;">No learned tablet mods yet. Scan any tablet in <strong>Tablet Scanner</strong> and click <strong>🏆 / ✅ / ×</strong> or log its <strong>Ctrl+D</strong> price — your adaptive regex will grow automatically!</td></tr>`;

    return `
      <div class="pfv-scanner-wrap">
        <div class="pfv-scanner-bar">
          <div class="pfv-pills">
            <label class="pfv-pill">
              <span>Jackpot ≥</span>
              <input type="number" step="0.1" min="0.1" value="${state.thresholds.jackpotMinDiv}" data-thresh-jp style="width:54px;background:rgba(0,0,0,0.4);color:#fde047;border:1px solid var(--border);border-radius:4px;padding:1px 4px;font-family:var(--font-mono,monospace);" />
              <span>div</span>
            </label>
            <label class="pfv-pill">
              <span>Good ≥</span>
              <input type="number" step="0.05" min="0.02" value="${state.thresholds.goodMinDiv}" data-thresh-gd style="width:54px;background:rgba(0,0,0,0.4);color:#86efac;border:1px solid var(--border);border-radius:4px;padding:1px 4px;font-family:var(--font-mono,monospace);" />
              <span>div</span>
            </label>
            <label class="pfv-pill" style="cursor:pointer;">
              <input type="checkbox" data-toggle-autosync${state.autoSyncScalpel ? " checked" : ""} style="margin:0;" />
              <span>Auto-sync Scalpel presets</span>
            </label>
          </div>
          <div class="pfv-controls">
            <button type="button" class="pfv-btn primary" data-sync-scalpel>Sync to Scalpel Presets</button>
            ${entries.length ? `<button type="button" class="pfv-btn" data-clear-modbook>Reset Book</button>` : ""}
            ${state.syncStatus ? `<span class="pfv-pill ok">${esc(state.syncStatus)}</span>` : ""}
          </div>
        </div>

        <div class="pfv-setup-box">
          <div class="pfv-section-title">Compiled Adaptive Stash Regexes (Ready for PoE2 Ctrl+F)</div>
          <div class="pfv-regex-row">
            <span class="pfv-regex-lbl">Jackpot (${state.jackpotRegex.length}/250)</span>
            <code class="pfv-regex-code">${esc(state.jackpotRegex)}</code>
            <button type="button" class="pfv-btn${jpCopied ? " primary" : ""}" data-copy-regex="${esc(state.jackpotRegex)}" data-copy-key="book:jp">${jpCopied ? "Copied!" : "Copy"}</button>
          </div>
          <div class="pfv-regex-row" style="margin-bottom:0;">
            <span class="pfv-regex-lbl">Good Mods (${state.goodRegex.length}/250)</span>
            <code class="pfv-regex-code">${esc(state.goodRegex)}</code>
            <button type="button" class="pfv-btn${gdCopied ? " primary" : ""}" data-copy-regex="${esc(state.goodRegex)}" data-copy-key="book:gd">${gdCopied ? "Copied!" : "Copy"}</button>
          </div>
        </div>

        <div class="pfv-detail" style="flex:1;">
          <div class="pfv-section-title">Learned Mod Value Book (${entries.length} mods)</div>
          <table class="pfv-table">
            <thead><tr><th>Mod Template</th><th class="num">Avg Div</th><th class="num">Max Div</th><th>Tier</th><th class="num">Override</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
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

    const scannerCountBadge = state.scanHistory.length ? ` (${state.scanHistory.length})` : "";
    const bookCount = Object.keys(state.modBook || {}).length;
    const bookBadge = bookCount ? ` (${bookCount})` : "";
    const bodyHtml =
      state.view === "scanner"
        ? renderScannerView(divToEx, divToChaos)
        : state.view === "modbook"
        ? renderModBookView(divToEx)
        : `${moversHtml}
      <div class="pfv-grid">
        <div class="pfv-list">${listHtml}</div>
        <div class="pfv-detail">${detailHtml}</div>
      </div>`;

    contentEl.innerHTML = `
      <div class="pfv-topbar">
        <div class="pfv-pills">
          <div class="pfv-mode-tabs">
            <button type="button" class="pfv-mode-btn${state.view === "strats" ? " active" : ""}" data-view="strats">Farming Strats</button>
            <button type="button" class="pfv-mode-btn${state.view === "scanner" ? " active" : ""}" data-view="scanner">Tablet Scanner${scannerCountBadge}</button>
            <button type="button" class="pfv-mode-btn${state.view === "modbook" ? " active" : ""}" data-view="modbook">Mod Book${bookBadge}</button>
          </div>
          <span class="pfv-pill"><strong>${esc(state.league)}</strong> • ${esc(CATALOG.patch || "1.0.1")}</span>
          <span class="pfv-pill">1 Div = <strong>${Math.round(divToEx)} Ex</strong> / ${Math.round(divToChaos)} C</span>
          <span class="pfv-pill ok">Scalpel: <strong>${state.scalpelIndex.count}</strong> • ${fmtAge(state.scalpelUpdatedAt)}</span>
          ${studioPill}
        </div>
        <div class="pfv-controls">
          ${
            state.view === "strats"
              ? `<select class="pfv-select" data-sort-select>
            <option value="div_per_hour"${state.sortBy === "div_per_hour" ? " selected" : ""}>Sort: Est. Div / Hr</option>
            <option value="build_fit"${state.sortBy === "build_fit" ? " selected" : ""}>Sort: PoB Build Fit</option>
            <option value="net_profit_div"${state.sortBy === "net_profit_div" ? " selected" : ""}>Sort: Net / Map</option>
            <option value="market_trend_7d"${state.sortBy === "market_trend_7d" ? " selected" : ""}>Sort: 7d Trend</option>
            <option value="investment"${state.sortBy === "investment" ? " selected" : ""}>Sort: Low Investment</option>
          </select>`
              : ""
          }
          <button type="button" class="pfv-btn primary" data-refresh-all${state.refreshingScalpel ? " disabled" : ""}>${state.refreshingScalpel ? "Refreshing..." : "Refresh Prices"}</button>
          ${
            state.studioConnected
              ? `<button type="button" class="pfv-btn" data-refresh-trade2${state.refreshingTrade2 ? " disabled" : ""}>${state.refreshingTrade2 ? "Checking Trade2..." : "Check Trade2"}</button>`
              : ""
          }
        </div>
      </div>
      ${bodyHtml}
    `;
  }

  // Event delegation so re-renders stay crisp and leak-free
  contentEl.addEventListener("click", async (ev) => {
    const target = ev.target.closest("[data-view], [data-strat-id], [data-open-url], [data-copy-regex], [data-pace-reset], [data-refresh-all], [data-refresh-trade2], [data-scan-clipboard], [data-toggle-editor], [data-toggle-paste], [data-parse-paste], [data-reset-regex], [data-clear-history], [data-hist-idx], [data-mod-tier], [data-mod-delete], [data-learn-price], [data-learn-custom-price], [data-sync-scalpel], [data-clear-modbook]");
    if (!target) return;

    if (target.hasAttribute("data-mod-tier")) {
      ev.stopPropagation();
      setModOverride(target.getAttribute("data-mod-tpl"), target.getAttribute("data-mod-tier"));
      return;
    }

    if (target.hasAttribute("data-mod-delete")) {
      ev.stopPropagation();
      const tpl = target.getAttribute("data-mod-delete");
      if (tpl && state.modBook[tpl]) {
        delete state.modBook[tpl];
        persistModBook();
        recomputeAdaptiveRegexes(false);
        render();
      }
      return;
    }

    if (target.hasAttribute("data-clear-modbook")) {
      state.modBook = {};
      persistModBook();
      recomputeAdaptiveRegexes(false);
      render();
      return;
    }

    if (target.hasAttribute("data-sync-scalpel")) {
      recomputeAdaptiveRegexes(true);
      return;
    }

    if (target.hasAttribute("data-learn-price") || target.hasAttribute("data-learn-custom-price")) {
      if (!state.activeScan) return;
      const rawPrice = target.hasAttribute("data-learn-price")
        ? target.getAttribute("data-learn-price")
        : contentEl.querySelector("[data-custom-price-input]")?.value || "";
      const divToEx =
        (state.studioConnected && state.studioData?.rates?.div_to_exalt) ||
        state.scalpelIndex.divToEx ||
        250;
      const divToChaos =
        (state.studioConnected && state.studioData?.rates?.div_to_chaos) ||
        state.scalpelIndex.divToChaos ||
        24;
      const parsedDiv = parsePriceInput(rawPrice, divToEx, divToChaos);
      if (parsedDiv != null) {
        const liveT = state.studioData?.tablets?.[state.activeScan.tabletKind];
        const baseDiv = liveT?.div ?? CATALOG.trade2_tablet_queries?.[state.activeScan.tabletKind]?.fallback_div ?? 0.05;
        learnTabletPrice(state.activeScan, parsedDiv, baseDiv);
      }
      return;
    }

    if (target.hasAttribute("data-view")) {
      const nextView = target.getAttribute("data-view");
      if (nextView && nextView !== state.view) {
        state.view = nextView;
        ctx.storage?.set?.("activeView", state.view);
        render();
      }
      return;
    }

    if (target.hasAttribute("data-scan-clipboard")) {
      const raw = await readClipboardSafe();
      const parsed = parseTabletFromClipboard(raw);
      if (parsed) {
        state.lastClipboardKey = parsed.rawKey;
        ingestTablet(parsed, true);
      }
      return;
    }

    if (target.hasAttribute("data-toggle-editor")) {
      state.showRegexEditor = !state.showRegexEditor;
      render();
      return;
    }

    if (target.hasAttribute("data-toggle-paste")) {
      state.showPasteBox = !state.showPasteBox;
      render();
      return;
    }

    if (target.hasAttribute("data-parse-paste")) {
      const ta = contentEl.querySelector("[data-paste-input]");
      const parsed = parseTabletFromClipboard(ta?.value || "");
      if (parsed) {
        ingestTablet(parsed, true);
        state.showPasteBox = false;
        render();
      }
      return;
    }

    if (target.hasAttribute("data-reset-regex")) {
      state.baseJackpotRegex = DEFAULT_JACKPOT_REGEX;
      state.baseGoodRegex = DEFAULT_GOOD_REGEX;
      persistModBook();
      recomputeAdaptiveRegexes(false);
      render();
      return;
    }

    if (target.hasAttribute("data-clear-history")) {
      state.scanHistory = [];
      state.activeScan = null;
      state.lastClipboardKey = "";
      render();
      return;
    }

    if (target.hasAttribute("data-hist-idx")) {
      const idx = Number(target.getAttribute("data-hist-idx"));
      if (Number.isFinite(idx) && state.scanHistory[idx]) {
        state.activeScan = state.scanHistory[idx];
        render();
      }
      return;
    }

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
      return;
    }
    const autoSw = ev.target.closest("[data-toggle-autoswitch]");
    if (autoSw) {
      state.autoSwitchOnScan = Boolean(autoSw.checked);
      ctx.storage?.set?.("autoSwitchOnScan", state.autoSwitchOnScan);
      return;
    }
    const autoSync = ev.target.closest("[data-toggle-autosync]");
    if (autoSync) {
      state.autoSyncScalpel = Boolean(autoSync.checked);
      ctx.storage?.set?.("autoSyncScalpel", state.autoSyncScalpel);
      if (state.autoSyncScalpel) recomputeAdaptiveRegexes(true);
      return;
    }
    const thJp = ev.target.closest("[data-thresh-jp]");
    if (thJp) {
      const v = Number(thJp.value);
      if (Number.isFinite(v) && v > 0) {
        state.thresholds.jackpotMinDiv = v;
        persistModBook();
        recomputeAdaptiveRegexes(false);
        render();
      }
      return;
    }
    const thGd = ev.target.closest("[data-thresh-gd]");
    if (thGd) {
      const v = Number(thGd.value);
      if (Number.isFinite(v) && v > 0) {
        state.thresholds.goodMinDiv = v;
        persistModBook();
        recomputeAdaptiveRegexes(false);
        render();
      }
      return;
    }
    const jpIn = ev.target.closest("[data-edit-jackpot]");
    if (jpIn) {
      state.baseJackpotRegex = jpIn.value.trim();
      persistModBook();
      recomputeAdaptiveRegexes(false);
      render();
      return;
    }
    const gdIn = ev.target.closest("[data-edit-good]");
    if (gdIn) {
      state.baseGoodRegex = gdIn.value.trim();
      persistModBook();
      recomputeAdaptiveRegexes(false);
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
      const [savedPace, savedSort, savedSel, savedView, savedJp, savedGd, savedAuto, savedBook, savedThresh, savedSync] = await Promise.all([
        ctx.storage?.get?.("paceOverrides"),
        ctx.storage?.get?.("sortBy"),
        ctx.storage?.get?.("selectedId"),
        ctx.storage?.get?.("activeView"),
        ctx.storage?.get?.("baseJackpotRegex"),
        ctx.storage?.get?.("baseGoodRegex"),
        ctx.storage?.get?.("autoSwitchOnScan"),
        ctx.storage?.get?.("modBook"),
        ctx.storage?.get?.("thresholds"),
        ctx.storage?.get?.("autoSyncScalpel"),
      ]);
      if (!destroyed) {
        if (savedPace && typeof savedPace === "object") state.paceOverrides = savedPace;
        if (typeof savedSort === "string") state.sortBy = savedSort;
        if (typeof savedSel === "string") state.selectedId = savedSel;
        if (savedView === "strats" || savedView === "scanner" || savedView === "modbook") state.view = savedView;
        if (typeof savedJp === "string" && savedJp.trim()) state.baseJackpotRegex = savedJp;
        if (typeof savedGd === "string" && savedGd.trim()) state.baseGoodRegex = savedGd;
        if (typeof savedAuto === "boolean") state.autoSwitchOnScan = savedAuto;
        if (savedBook && typeof savedBook === "object") state.modBook = savedBook;
        if (savedThresh && typeof savedThresh === "object") {
          state.thresholds = {
            jackpotMinDiv: Number(savedThresh.jackpotMinDiv || 1.0),
            goodMinDiv: Number(savedThresh.goodMinDiv || 0.15),
          };
        }
        if (typeof savedSync === "boolean") state.autoSyncScalpel = savedSync;
        recomputeAdaptiveRegexes(false);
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
  // Live Ctrl+D capture hook from Scalpel
  const unsubItem = ctx.onCurrentItem?.((item) => {
    const parsed = parseTabletFromScalpelItem(item);
    if (parsed) ingestTablet(parsed, false);
  });
  // Live Ctrl+C clipboard watcher (zero GGG Trade2 rate limit!)
  const clipTimer = setInterval(async () => {
    if (destroyed) return;
    const raw = await readClipboardSafe();
    if (!raw || destroyed) return;
    const parsed = parseTabletFromClipboard(raw);
    if (parsed && parsed.rawKey !== state.lastClipboardKey) {
      state.lastClipboardKey = parsed.rawKey;
      ingestTablet(parsed, false);
    }
  }, CLIPBOARD_POLL_MS);
  const studioTimer = setInterval(() => void syncStudio(false), STUDIO_SYNC_INTERVAL_MS);

  return () => {
    destroyed = true;
    clearInterval(studioTimer);
    clearInterval(clipTimer);
    if (typeof unsubPrices === "function") unsubPrices();
    if (typeof unsubLeague === "function") unsubLeague();
    if (typeof unsubItem === "function") unsubItem();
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
