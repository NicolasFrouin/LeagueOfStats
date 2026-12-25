// Written by scripts/measure-items.ts from 259331 fights, patches 15.8 to 16.24. Do not edit by hand.
import type { Measured } from "./itemDamage.ts";

export const MEASURED: Measured = {
  since: "15.8",
  items: [
    1001, 1004, 1006, 1011, 1018, 1026, 1027, 1028, 1029, 1031, 1033, 1036, 1037, 1038, 1042, 1043, 1052, 1053, 1054, 1055,
    1056, 1057, 1058, 1082, 1083, 1086, 1101, 1102, 1103, 1120, 1203, 1204, 1206, 1207, 1208, 1209, 1220, 1221, 2003, 2010,
    2019, 2020, 2021, 2022, 2031, 2055, 2065, 2138, 2139, 2140, 2141, 2152, 2420, 2421, 2422, 2501, 2502, 2503, 2504, 2508,
    2510, 2512, 2517, 2520, 2522, 2523, 2524, 2525, 2526, 2530, 3002, 3003, 3004, 3006, 3008, 3009, 3010, 3013, 3020, 3024,
    3026, 3031, 3032, 3033, 3035, 3036, 3040, 3041, 3042, 3044, 3046, 3047, 3050, 3051, 3053, 3057, 3065, 3066, 3067, 3068,
    3070, 3071, 3072, 3073, 3074, 3075, 3076, 3077, 3078, 3082, 3083, 3084, 3085, 3086, 3087, 3089, 3091, 3094, 3095, 3097,
    3100, 3102, 3105, 3107, 3108, 3109, 3110, 3111, 3112, 3113, 3114, 3115, 3116, 3118, 3119, 3121, 3123, 3124, 3133, 3134,
    3135, 3137, 3139, 3140, 3142, 3143, 3144, 3145, 3146, 3147, 3152, 3153, 3155, 3156, 3157, 3158, 3161, 3165, 3168, 3170,
    3171, 3172, 3173, 3174, 3175, 3176, 3179, 3181, 3190, 3211, 3222, 3302, 3340, 3363, 3364, 3400, 3504, 3508, 3742, 3748,
    3801, 3802, 3803, 3814, 3865, 3866, 3867, 3869, 3870, 3871, 3876, 3877, 3916, 4005, 4401, 4628, 4629, 4630, 4632, 4633,
    4642, 4645, 4646, 6333, 6609, 6610, 6616, 6617, 6620, 6621, 6631, 6653, 6655, 6657, 6660, 6662, 6664, 6665, 6670, 6672,
    6673, 6675, 6676, 6690, 6692, 6694, 6695, 6696, 6697, 6698, 6699, 6701, 8010, 8020, 126697, 323190,
  ],
  runes: [
    8005, 8008, 8009, 8010, 8014, 8017, 8021, 8105, 8106, 8112, 8126, 8128, 8135, 8137, 8139, 8140, 8141, 8143, 8210, 8214,
    8224, 8226, 8229, 8230, 8232, 8233, 8234, 8236, 8237, 8242, 8275, 8299, 8304, 8306, 8313, 8316, 8321, 8345, 8347, 8351,
    8352, 8360, 8369, 8401, 8410, 8429, 8437, 8439, 8444, 8446, 8451, 8453, 8463, 8465, 8473, 8992, 9101, 9103, 9104, 9105,
    9111, 9923,
  ],
  champions: [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40,
    41, 42, 43, 44, 45, 48, 50, 51, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64,
    67, 68, 69, 72, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 89, 90, 91,
    92, 96, 98, 99, 101, 102, 103, 104, 105, 106, 107, 110, 111, 112, 113, 114, 115, 117, 119, 120,
    121, 122, 126, 127, 131, 133, 134, 136, 141, 142, 143, 145, 147, 150, 154, 157, 161, 163, 164, 166,
    200, 201, 202, 203, 221, 222, 223, 233, 234, 235, 236, 238, 240, 245, 246, 254, 266, 267, 268, 350,
    360, 412, 420, 421, 427, 429, 432, 497, 498, 516, 517, 518, 523, 526, 555, 711, 777, 799, 800, 804,
    805, 875, 876, 887, 888, 893, 895, 897, 901, 902, 904, 910, 950,
  ],
  channels: {
    "0P": {
      items: {
        3153: { weight: 188 }, // Blade of The Ruined King
        3078: { weight: 139 }, // Trinity Force
        6672: { weight: 126 }, // Kraken Slayer
        3748: { weight: 101 }, // Titanic Hydra
        6662: { weight: 96 }, // Iceborn Gauntlet
        6692: { weight: 68 }, // Eclipse
        3508: { weight: 66, from: "16.1" }, // Essence Reaver
        6699: { weight: 63 }, // Voltaic Cyclosword
        3057: { weight: 62 }, // Sheen
        3742: { weight: 62 }, // Dead Man's Plate
        3877: { weight: 20 }, // Bloodsong
        3042: { weight: 19 }, // Muramana
        3074: { weight: 17 }, // Ravenous Hydra
        6698: { weight: 15 }, // Profane Hydra
        6631: { weight: 14 }, // Stridebreaker
        3077: { weight: 12 }, // Tiamat
      },
      runes: {},
      champions: {
        897: { weight: null }, // K'Sante
        126: { weight: 183 }, // Jayce
        950: { weight: 180 }, // Naafiri
        62: { weight: 140 }, // Wukong
        234: { weight: 80 }, // Viego
        77: { weight: 54 }, // Udyr
        98: { weight: 40 }, // Shen
        72: { weight: 27 }, // Skarner
        777: { weight: 25 }, // Yone
        164: { weight: 25 }, // Camille
        102: { weight: 23 }, // Shyvana
        799: { weight: 15 }, // Ambessa
        223: { weight: 10 }, // Tahm Kench
        360: { weight: 9 }, // Samira
        887: { weight: 6 }, // Gwen
      },
    },
    "0M": {
      items: {
        6653: { weight: 148 }, // Liandry's Torment
        3100: { weight: 147 }, // Lich Bane
        3302: { weight: 108 }, // Terminus
        3115: { weight: 106 }, // Nashor's Tooth
        3091: { weight: 103 }, // Wit's End
        6655: { weight: 84 }, // Luden's Echo
        2503: { weight: 75 }, // Blackfire Torch
        2510: { weight: 65 }, // Dusk and Dawn
        3095: { weight: 42 }, // Stormrazor
        3087: { weight: 41, from: "16.9" }, // Statikk Shiv
        3097: { weight: 39 }, // ?
        3075: { weight: 38 }, // Thornmail
        3145: { weight: 25 }, // Hextech Alternator
        3871: { weight: 21 }, // Zaz'Zak's Realmspike
        2508: { weight: 18 }, // Fated Ashes
        3094: { weight: 12 }, // Rapid Firecannon
        3076: { weight: 12 }, // Bramble Vest
      },
      runes: {},
      champions: {
        102: { weight: 74 }, // Shyvana
        777: { weight: 12 }, // Yone
        76: { weight: 7 }, // Nidalee
      },
    },
    "-1P": {
      items: {
        126697: { weight: null }, // Hubris
        3181: { weight: 94 }, // Hullbreaker
        1043: { weight: 33 }, // Recurve Bow
      },
      runes: {
        8005: { weight: 24 }, // Press the Attack
      },
      champions: {
        166: { weight: 58 }, // Akshan
        133: { weight: 57 }, // Quinn
        238: { weight: 34 }, // Zed
        246: { weight: 34 }, // Qiyana
        236: { weight: 33 }, // Lucian
        91: { weight: 20 }, // Talon
        64: { weight: 15 }, // Lee Sin
        6: { weight: 15 }, // Urgot
        107: { weight: 13 }, // Rengar
        950: { weight: 11 }, // Naafiri
        110: { weight: 10 }, // Varus
        83: { weight: 9 }, // Yorick
      },
    },
    "-1M": {
      items: {
        3124: { weight: 80 }, // Guinsoo's Rageblade
        3087: { weight: 76, to: "16.8" }, // Statikk Shiv
        3118: { weight: 58 }, // Malignance
        3068: { weight: 49 }, // Sunfire Aegis
        3504: { weight: 46 }, // Ardent Censer
        4005: { weight: 44, to: "16.14" }, // Imperial Mandate
        6664: { weight: 43 }, // Hollow Radiance
        2502: { weight: 34 }, // Unending Despair
        4646: { weight: 33 }, // Stormsurge
        6660: { weight: 29 }, // Bami's Cinder
        3050: { weight: 17 }, // Zeke's Convergence
        3115: { weight: 10 }, // Nashor's Tooth
        2510: { weight: 9 }, // Dusk and Dawn
      },
      runes: {
        8992: { weight: 47 }, // Deathfire Touch
        8437: { weight: 45 }, // Grasp of the Undying
        8229: { weight: 34 }, // Arcane Comet
        8439: { weight: 24 }, // Aftershock
        8214: { weight: 23 }, // Summon Aery
        8128: { weight: 18 }, // Dark Harvest
        8112: { weight: 17 }, // Electrocute
      },
      champions: {
        143: { weight: null }, // Zyra
        99: { weight: null }, // Lux
        127: { weight: null }, // Lissandra
        43: { weight: null }, // Karma
        105: { weight: null }, // Fizz
        161: { weight: null }, // Vel'Koz
        136: { weight: null }, // Aurelion Sol
        1: { weight: null }, // Annie
        7: { weight: null }, // LeBlanc
        893: { weight: null }, // Aurora
        897: { weight: null }, // K'Sante
        711: { weight: null }, // Vex
        30: { weight: null }, // Karthus
        63: { weight: null }, // Brand
        28: { weight: null }, // Evelynn
        910: { weight: null }, // Hwei
        90: { weight: null }, // Malzahar
        60: { weight: null }, // Elise
        34: { weight: null }, // Anivia
        17: { weight: 31 }, // Teemo
        10: { weight: 20 }, // Kayle
        54: { weight: 15 }, // Malphite
        427: { weight: 9 }, // Ivern
        518: { weight: 8 }, // Neeko
      },
    },
    "-1T": {
      items: {
        2520: { weight: 84 }, // Bastionbreaker
        2512: { weight: 54 }, // Fiendhunter Bolts
        3179: { weight: 43 }, // Umbral Glaive
        6676: { weight: 24 }, // The Collector
      },
      runes: {
        8143: { weight: 36 }, // Sudden Impact
        8126: { weight: 27 }, // Cheap Shot
      },
      champions: {
        105: { weight: null }, // Fizz
        7: { weight: null }, // LeBlanc
        28: { weight: null }, // Evelynn
        421: { weight: 25 }, // Rek'Sai
        76: { weight: 19 }, // Nidalee
        950: { weight: 12 }, // Naafiri
        64: { weight: 10 }, // Lee Sin
        102: { weight: 7 }, // Shyvana
        56: { weight: 5 }, // Nocturne
      },
    },
    "-1bP": {
      items: {
        3084: { weight: 85 }, // Heartsteel
      },
      runes: {},
      champions: {},
    },
  },
};
