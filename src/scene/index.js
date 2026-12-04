import * as THREE from "three";
import { mulberry32, smooth } from "../engine/util.js";
import { placeOrbitCamera } from "../engine/timing.js";
import {
  DURATION,
  HUB,
  RADIUS,
  SEASON_GLSL,
  SWEEPS,
  TAU,
  TL,
  camAt,
  fronts,
  getHandAngle,
  getSeasonName,
  palette
} from "./constants.js";
import { makeGalaxy, makeVignette } from "./sky.js";
import { makeDial, makeHand } from "./dial.js";
import { POND } from "./pond.js";
import { makeBlossoms, makeGrass, makeWeather } from "./grass.js";
import { makeSnow, snowHeight } from "./snow.js";
import { TREE, makeWillow } from "./willow.js";
import { windDirAt } from "./wind.js";
import { makeMeteors } from "./meteors.js";
import { makeButterflies } from "./butterflies.js";
import { catState, clampToDial, makeCat } from "./cats.js";
import { makeEnding } from "./ending.js";
import { createFXOverlay } from "./fxOverlay.js";

const LINES = {
  petSoft: {
    white: {
      spring: ["喵~ 春风软软的", "蹭蹭，好暖", "花瓣落身上啦"],
      summer: ["呼噜呼噜~", "夏夜好舒服", "萤火虫在飞呀"],
      autumn: ["喵~ 风里有落叶", "好想打滚呀", "蹭蹭 ♥"],
      winter: ["喵… 好暖和", "靠在你手边~", "雪地里也不冷"]
    },
    black: {
      spring: ["哼，就摸一下", "呼噜… 还行吧", "别捏耳朵"],
      summer: ["勉为其难让你摸", "尾巴别拽", "凉风正好"],
      autumn: ["叶子黏爪了…", "呼噜，舒服", "再摸一会儿也行"],
      winter: ["手好暖…", "就靠一下下", "哼，谁冷啦"]
    }
  },
  petMore: {
    white: { default: ["再摸摸嘛~", "最喜欢你的手", "呼噜停不下来", "痒痒的 ♥"] },
    black: { default: ["…还没摸够", "轻点，痒", "好吧，准你摸", "手法还行"] }
  },
  petEcstatic: {
    white: { default: ["开心到起飞! ✨", "最喜欢你啦 ♥", "转个圈给你看"] },
    black: { default: ["尾巴都翘起来啦", "才没有很爽…", "跳给你看!"] }
  },
  pickup: {
    white: { default: ["呀! 飞起来啦", "喵呜~ 抱高高", "爪爪悬空啦!", "要去哪儿呀~"] },
    black: { default: ["喂! 放我下来", "咪呜?!", "高处风好大…", "哼，轻点抱"] }
  },
  land: {
    white: { default: ["稳稳落地 ✨", "这里好舒服~", "着陆!", "蹭蹭草地"] },
    black: { default: ["哼，还行", "着陆…", "下次轻点放", "落地成功"] }
  },
  landNear: {
    white: { default: ["咦，你也在呀", "一起玩嘛~", "借我靠一下"] },
    black: { default: ["看我干嘛", "让一让啦", "…你踩着我了"] }
  },
  catch: {
    white: { default: ["抓到了!", "扑中啦 ✨", "握在手心啦", "好玩!"] },
    black: { default: ["哼哼~ 小意思", "还想跑?", "一口咬住", "接住啦"] }
  },
  bat: {
    white: { default: ["啪! 弹走啦", "看我的!", "接球~", "嘿呀 ✨"] },
    black: { default: ["弹回去了!", "再拍一次", "球球别跑", "哈! 打中"] }
  },
  curious: {
    white: {
      spring: ["喵? 有蝴蝶吗", "在叫我呀~", "要一起玩吗"],
      summer: ["喵? 是萤火吗", "要玩吗~", "你在看星星呀"],
      autumn: ["喵? 有落叶吗", "陪我玩嘛", "风把你吹来啦?"],
      winter: ["喵? 下雪啦", "摸摸我嘛", "手好冷，借我暖暖"]
    },
    black: {
      spring: ["咪? 干嘛", "别盯着我", "…有事吗"],
      summer: ["…有事?", "看什么看", "别逗萤火虫"],
      autumn: ["嗅嗅…什么味", "想摸就直说", "…看我这么久"],
      winter: ["咪? 冷…", "靠过来点", "别用凉手碰我"]
    }
  },
  summon: {
    white: {
      spring: ["来啦来啦~", "跑过来咯!", "等等我嘛"],
      summer: ["来啦~", "萤火虫让让!", "这就到"],
      autumn: ["踩到叶子啦~", "来啦!", "穿过落叶来了"],
      winter: ["雪地好滑~", "马上到!", "脚好凉…来了"]
    },
    black: {
      spring: ["叫什么叫", "哼，来了", "别催"],
      summer: ["别催别催", "这就来", "…来了来了"],
      autumn: ["树叶缠脚了", "…来了", "路上有刺果"],
      winter: ["冷死了…来啦", "谁叫的", "…挪过来了"]
    }
  },
  hubLocked: {
    white: { default: ["先把四季走完一轮嘛~", "陪我们看完春夏秋冬 ♥", "四季还没转完一圈呢~"] },
    black: { default: ["哼，先把四季走完", "急什么急", "转完一圈再说"] }
  },
  hubUnlock: {
    white: { default: ["四季转完一圈啦 ♥"] },
    black: { default: ["水潭可以点啦 ✨"] }
  },
  // 水潭：落水、划水、泡温泉、爬上岸、甩干；以及岸边围观和被甩一身水
  pondSplash: {
    white: {
      spring: ["扑通！掉水里啦", "喵呜——春水好凉", "花瓣都溅起来了"],
      summer: ["扑通！好凉快~", "夏天就要泡水呀", "喵！水花好大"],
      autumn: ["扑通！叶子飘过来了", "秋水凉凉的…", "喵呜，头上黏了片叶子"],
      winter: ["扑通…咦？是暖的！", "温、温泉！♥", "热水！是热水诶"]
    },
    black: {
      spring: ["喂！这里有水！", "咪呜!? 冷死了", "谁把水潭放这的…"],
      summer: ["扑通…哼，正好热", "本猫是自愿下水的", "凉快是凉快…"],
      autumn: ["喂！叶子糊我一脸", "湿了…烦", "秋水怎么这么凉"],
      winter: ["…是温泉？", "热的？那勉强泡一下", "谁准你把本猫丢进温泉的"]
    }
  },
  pondSwim: {
    white: { default: ["划水划水~", "我会游泳哦！", "游啊游~", "爪爪不停扑腾"] },
    black: { default: ["哼，才不是怕水", "本猫会游泳", "赶紧上岸…", "别看着，要游了"] }
  },
  pondSoak: {
    white: { default: ["温泉好舒服 ♥", "泡得毛都软了~", "再泡一会儿嘛", "暖到尾巴尖了"] },
    black: { default: ["…勉强舒服", "就泡一下下", "别盯着看，毛湿了", "哼，这温泉还行"] }
  },
  pondSoakStart: {
    white: { default: ["水变暖了！", "变成温泉啦 ♥"] },
    black: { default: ["…水怎么热了", "变温泉了？行吧"] }
  },
  pondSoakEnd: {
    white: { default: ["好想一直泡着…", "还不想出去嘛"] },
    black: { default: ["…再泡五分钟", "哼，是水自己变凉的"] }
  },
  pondClimb: {
    white: { default: ["手脚并用爬上去", "爪爪有点滑…", "上岸啦!"] },
    black: { default: ["哼，上岸了", "这沿有点滑", "谁设计的岸"] }
  },
  pondShake: {
    white: { default: ["抖抖抖——", "水珠飞走!", "甩干啦 ✨"] },
    black: { default: ["抖掉水…", "别靠太近，甩你一身", "毛湿了，烦"] }
  },
  pondWatch: {
    white: { default: ["你没事吧?", "要拉你上来吗", "扑通！好大的水花"], winter: ["掉进温泉了？", "…我也要泡"] },
    black: { default: ["活该", "傻猫，那是水", "…要爪子拉你吗"], winter: ["泡温泉的是傻子", "…让让，本猫也要泡"] }
  },
  pondTogether: {
    white: { default: ["一起游泳啦 ♥", "你也来啦~"] },
    black: { default: ["……你怎么也下来了", "水里挤死了"] }
  },
  pondHit: {
    white: { default: ["喂！甩我一身水!", "呀，我也湿掉了", "冷冷冷！"] },
    black: { default: ["喂！别甩过来", "…本猫也湿了", "你完蛋了"] }
  },
  pondPet: {
    white: { default: ["在游泳呢，别推我~", "摸鱼吗？我是猫", "扑腾扑腾"] },
    black: { default: ["想把我按下去？", "别闹，在游泳", "再点就溅你"] }
  },
  pondVisit: {
    white: {
      spring: ["喝水水~", "有花瓣漂过来", "水有点甜"],
      summer: ["有鱼！好大的鱼", "荷叶下面藏了鱼", "拍一下水"],
      autumn: ["叶子在水上打转", "喝口水，有点叶子味"],
      winter: ["温泉边上好暖和 ♥", "脚爪烤暖啦", "热气熏得想睡觉"]
    },
    black: {
      spring: ["喝口水", "…水有点甜", "别跟着我"],
      summer: ["盯着鱼…", "今天必须抓到一条", "鱼比逗猫棒老实"],
      autumn: ["叶子别飘过来", "将就喝一口"],
      winter: ["…就烤一会儿爪子", "暖和，仅此而已", "别告诉它我来了"]
    }
  },
  pairNuzzle: {
    white: {
      spring: ["闻到春天啦 ♥", "蹭蹭，香的", "你身上有花瓣"],
      summer: ["萤火虫在看我们", "夏夜好甜~", "蹭一下就好"],
      autumn: ["落叶的味道~", "贴贴 ♥", "你头上粘叶子啦"],
      winter: ["耳朵好凉…", "靠着你暖", "一起挤挤"]
    },
    black: {
      spring: ["…就蹭一下", "花香弄我一鼻子", "别把花粉蹭我身上"],
      summer: ["萤火虫别照", "热，但还行", "就一会儿"],
      autumn: ["叶子掉你头上了", "哼，靠一下", "你身上凉凉的"],
      winter: ["挤挤更暖", "谁怕冷啦", "…再靠紧点"]
    }
  },
  pairNap: {
    white: {
      spring: ["春日午睡…", "梦到小鱼干啦", "呼…好困"],
      summer: ["夏夜打盹…", "萤火虫晚安", "呼…"],
      autumn: ["落叶当被子~", "睡一会儿…", "风别吵我们"],
      winter: ["挤在一起最暖", "冬眠一下下…", "雪声好催眠"]
    },
    black: {
      spring: ["别吵…", "就眯一会儿", "…呼噜"],
      summer: ["夏夜正好睡", "…呼噜", "别摇尾巴"],
      autumn: ["叶子别落嘴里…", "困…", "…翻身"],
      winter: ["毛压毛更暖", "谁先醒谁是猫…", "…呼"]
    }
  },
  pairTag: {
    white: { default: ["来追我呀!", "追不上咯~", "这边这边!", "抓不到我 ♥"] },
    black: { default: ["别跑!", "抓到你就完啦", "站住!", "这次一定逮到你"] }
  },
  pairFollow: {
    white: { default: ["等等我嘛~", "你去哪呀", "我也要跟着", "别丢下我"] },
    black: { default: ["别走那么快", "跟着你", "…等等", "走慢点啦"] }
  },
  pairGroomLick: {
    white: { default: ["给你舔舔毛~", "这里沾叶子啦", "别动，有灰"] },
    black: { default: ["别动，有灰", "帮你理理毛", "毛乱了，忍住"] }
  },
  pairGroomRest: {
    white: { default: ["呼噜…好酥服 ♥", "轻点…", "好舒服呀"] },
    black: { default: ["…别舔乱的", "哼，勉强舒服", "轻点啦"] }
  }
};
const WIND_LINES = {
  spring: ["花瓣飘过来啦 🌸", "好香的春风~"],
  summer: ["萤火虫亮啦 ✨", "晚风好凉快"],
  autumn: ["接住落叶! 🍂", "起秋风啦~"],
  winter: ["下雪啦 ❄️", "雪花凉凉的!", "星尘落下来了 ✨", "好美的夜空 ♥"]
};

const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];
const SPRING_TARGET_T = 2.85;
const SPRING_PHASE = (SPRING_TARGET_T - SWEEPS[0]) / (SWEEPS[1] - SWEEPS[0]);
const INTRO_SPRING_START = 11.3;
const INTRO_SPRING_DUR = 1.9;
const INTRO_CAT_SETTLE = [
  { x: 0.62, z: 2.42, face: 1 },
  { x: 1.62, z: 2.32, face: -1 }
];
// 水潭温泉度的采样点：潭内东、南、西、北各一处
const HEAT_SAMPLE = [0, 1, 2, 3].map((i) => [0.6 * Math.cos(i * 1.5708), 0.6 * Math.sin(i * 1.5708)]);

function thawMaskJS(phase, thaw, thawStart = 0) {
  if (thaw <= 0.0001) return 0;
  const relPhase = (((phase - thawStart) % 1) + 1) % 1;
  const head = thaw * 0.98;
  const edge = smooth((head - relPhase + 0.02) / 0.14);
  const startEdge = smooth(relPhase / 0.045);
  const finish = smooth((thaw - 0.86) / 0.14);
  return Math.max(edge * (startEdge + (1 - startEdge) * finish), finish) * smooth(thaw / 0.06);
}

// C1 连续 Hermite 曲线：初速度精确衔接冬季扫盘速度，末速度柔和归零
function springReturnEase(u) {
  const t = Math.max(0, Math.min(1, u));
  return 1.28 * t + 0.44 * t * t - 0.72 * t * t * t;
}

function create(stage, opts) {
  const { scene, shared, camera } = stage;
  const rand = mulberry32(92108);
  const angle = { value: 0 };

  const uniforms = {
    uTime: shared.uTime,
    uAnimTime: shared.uAnimTime,
    uScale: shared.uScale,
    uAngle: angle,
    uCats: { value: new THREE.Vector4() },
    uTrail: { value: Array.from({ length: 64 }, () => new THREE.Vector2(99, 99)) },
    uTextMask: { value: null },
    uTextBox: { value: new THREE.Vector4() },
    uPenX: { value: -99 },
    uCursor: { value: new THREE.Vector3(99, 0, 99) },
    uBurst: { value: new THREE.Vector4(99, 99, 0, 0) },
    uGustBoost: { value: 0 },
    uWindWave: { value: new THREE.Vector4(0, 0, 0, 0) },
    uWindDir: { value: new THREE.Vector2(1, 0) },
    uSnowForce: { value: 0 },
    uDialReveal: { value: 1 },
    uWillowReveal: { value: 1 },
    uThaw: { value: 0 },
    uThawStart: { value: 0 },
    uWinterMix: { value: 0 },
    uPondHeat: { value: 0 },
    uStart: { value: new THREE.Vector4(...SWEEPS.slice(0, -1)) },
    uPeriods: { value: new THREE.Vector4(...SWEEPS.slice(0, -1).map((t, i) => SWEEPS[i + 1] - t)) }
  };

  const sky = makeGalaxy(scene, shared.uAnimTime);
  const skyAspect = sky.aspect;
  makeVignette(scene);

  const dbg = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
  const meteors = dbg.get("nomet")
    ? { aspect: {}, height: {}, setVisible() {} }
    : makeMeteors(scene, shared, mulberry32(4411));
  const flies = dbg.get("nofly")
    ? { update() {}, getWorldPositions: () => [], scatter() {} }
    : makeButterflies(scene);

  scene.add(new THREE.HemisphereLight("#e3edfa", "#494735", 1.53));
  const sun = new THREE.DirectionalLight("#fff0c5", 2.25);
  sun.position.set(-4.2, 8.5, 6);
  scene.add(sun);
  const rim = new THREE.DirectionalLight("#b5ccff", 1.27);
  rim.position.set(3.7, 5, -5.8);
  scene.add(rim);

  const hub = makeDial(scene, uniforms);
  const pond = hub.userData.pond;
  const snowCap = makeSnow(scene, uniforms, SEASON_GLSL, RADIUS, HUB);
  const bladeCount = Math.round(
    Number.isFinite(opts?.blades) && opts.blades > 0 ? opts.blades : opts?.mobile ? 14e4 : 48e4
  );
  const grass = makeGrass(scene, uniforms, rand, bladeCount);
  const blades = grass.count;
  const blossoms = makeBlossoms(scene, uniforms, rand);
  const weather = makeWeather(scene, uniforms, rand);
  const hand = makeHand(scene);
  const tree = makeWillow(scene, uniforms, mulberry32(7731), {
    release: fronts.map((front) => front(...TREE)),
    fadeAt: TL.fade
  });

  const endCam = camera.clone();
  endCam.aspect = opts.portrait ? 9 / 16 : 16 / 9;
  endCam.fov = opts.portrait ? 56 : 33;
  placeOrbitCamera(endCam, camAt(21.5), opts.portrait);
  const ending = makeEnding(scene, uniforms, mulberry32(6203), {
    groundY: (x, z) => snowHeight(x, z, 1, RADIUS, HUB),
    camera: endCam
  });

  // 水潭某处的"温泉度"：被冬季前沿扫过、且还没融雪回春
  function pondHeatAt(x, z, t = lastT) {
    const phase = (((Math.atan2(z, x) % TAU) + TAU) % TAU) / TAU;
    const thawed = thawMaskJS(phase, uniforms.uThaw.value, uniforms.uThawStart.value);
    return smooth((t - TL.winter - phase * (SWEEPS[4] - TL.winter) - 0.12) / 0.68) * (1 - thawed);
  }

  function catSurface(x, z, t) {
    const r = Math.hypot(x, z);
    const phase = (((Math.atan2(z, x) % TAU) + TAU) % TAU) / TAU;
    const thawed = thawMaskJS(phase, uniforms.uThaw.value, uniforms.uThawStart.value);
    // 与 winter() 的积雪厚度同步，猫才不会被突然变厚的雪埋住
    const weight = smooth((t - fronts[3](x, z) - 0.12) / 0.8) * (1 - thawed);
    const melt = uniforms.uPondHeat.value * (1 - smooth((r - HUB) / 0.7));
    let h = snowHeight(x, z, weight, RADIUS, HUB, uniforms.uPondHeat.value) - 0.07 * weight * (1 - melt);
    if (r < 1.3) {
      // 潭内是水面，潭沿是一圈能站上去的窄台
      const onBank = smooth((1.3 - r) / 0.19);
      h += (POND.bankY - h) * onBank;
      const inWater = smooth((POND.waterR + 0.012 - r) / 0.05);
      h += (POND.waterY - 0.03 - h) * inWater;
    }
    return h;
  }

  const cats = [makeCat(scene, true, catSurface), makeCat(scene, false, catSurface)];
  const liveTrail = [[], []];
  const userSnowTrail = [];
  let lastTrailT = -1;
  let trailCleared = false;
  let seasonLocked = true;
  let lastT = 0;
  let lastAnimT = 0;

  const camOff = { az: 0, dist: 0, camY: 0 };
  const camTarget = { az: 0, dist: 0, camY: 0 };
  const parallax = { az: 0, y: 0, targetAz: 0, targetY: 0 };
  const hover = { active: false, x: 99, z: 99, strength: 0, hitType: null, catIndex: -1 };
  const burst = { x: 99, z: 99, r: 0, strength: 0 };
  let gustBoost = 0;
  let gustTarget = 0;
  const windWave = { x: TREE[0] + 0.35, z: TREE[1] + 0.25, r: 0.3, strength: 0, dx: 1, dz: 0 };
  const windReactions = [];
  let handGlow = 0;
  let hubGlow = 0;
  let welcomeGlow = 0;
  let flowIntensity = 0;
  let dialGrabbed = false;
  let activeLure = null;
  const summonMeet = { at: -99, count: 0 };
  const wandState = { active: false, x: 0, z: 0, trail: [] };
  const dragCat = { idx: -1, planeY: 0.55, offsetX: 0, offsetZ: 0, lastSparkAt: 0 };
  const touchMark = { x: 99, z: 99, at: -99 };
  let onEventCb = null;
  let introState = null;
  let introExit = null;
  let introVisual = null;
  let introFxMarks = {};
  let springWrap = null;
  const lastReveal = { skyRev: 1, dialRev: 1, handRev: 1, willowRev: 1 };
  const lastCamLook = new THREE.Vector3(0, 1.35, 0);
  const _camBase = [0, 0, 0, 0];
  const _camA = [0, 0, 0, 0];
  const _camB = [0, 0, 0, 0];
  const _camArgs = [0, 0, 0, 0];
  const _endPos = new THREE.Vector3();
  const _endLook = new THREE.Vector3();
  const _startPos = new THREE.Vector3();
  const _startLook = new THREE.Vector3();
  const _camDir = new THREE.Vector3();
  // 镜头右方向（世界 xz）与俯角正弦：猫只能朝屏幕左 / 右，朝向得按镜头看到的算
  const _camAxes = [1, 0, 0.44];
  const lastCatIntroPoses = [null, null];

  function applyWorldReveal(skyRev, dialRev, handRev, willowRev, worldVis, endingVis = true) {
    lastReveal.skyRev = skyRev;
    lastReveal.dialRev = dialRev;
    lastReveal.handRev = handRev;
    lastReveal.willowRev = willowRev;
    sky.reveal.value = skyRev;
    uniforms.uDialReveal.value = dialRev;
    uniforms.uWillowReveal.value = willowRev;
    hub.userData.setReveal?.(dialRev);
    hand.userData.setReveal?.(handRev);
    grass.setVisible(worldVis);
    blossoms.setVisible(worldVis);
    weather.setVisible(worldVis);
    snowCap.setVisible(worldVis);
    tree.setVisible(willowRev > 0.005);
    meteors.setVisible(skyRev > 0.15);
    ending.setVisible(endingVis);
  }

  function computeIntroChoreography(state, animT) {
    if (state.mode === "idle") {
      const bx = 0.45;
      const bz = 2.35;
      return {
        skyRev: 0,
        dialRev: 0,
        handRev: 0,
        willowRev: 0,
        worldVis: false,
        endingVis: false,
        thaw: 0,
        overrideAngle: null,
        camSpringBlend: 0,
        camBlend: 0,
        voidCam: {
          pos: [bx + Math.sin(animT * 0.35) * 0.14, 2.74 + Math.sin(animT * 0.5) * 0.035, 9.75],
          posPortrait: [bx + Math.sin(animT * 0.35) * 0.11, 3.14 + Math.sin(animT * 0.5) * 0.035, 11.4],
          look: [bx, 0.53, bz]
        },
        whitePose: { visible: false, opacity: 0, x: -1.95, z: bz, face: 1, action: "sit", flatGround: true },
        blackPose: { visible: true, opacity: 1, shadowOpacity: 0.28, x: bx, z: bz, face: -1, action: "sit", flatGround: true },
        visual: {
          voidAura: 1,
          blackPos: [bx, 0.04, bz],
          whitePortal: 0,
          whiteGlow: 0,
          bloomWave: 0,
          springFlash: 0
        }
      };
    }

    const it = Math.max(0, state.time || 0);
    const bz = 2.35;

    // 1. 小白演出轨迹
    const whiteOpacity = smooth((it - 2.0) / 0.85);
    let wx = -1.95;
    let wz = bz;
    let wAction = "sit";
    let wFace = 1;
    let wAir = 0;
    let wLean = 0;

    if (it >= 2.7 && it < 4.4) {
      const u = smooth((it - 2.7) / 1.7);
      wx = -1.95 + (-0.06 - -1.95) * u;
      wz = bz + Math.sin(u * Math.PI) * 0.12;
      wAction = "walk";
      wFace = 1;
    } else if (it >= 4.4 && it < 5.75) {
      wx = -0.06;
      wz = 2.38;
      wAction = "cuddle";
      wFace = 1;
      wLean = smooth((it - 4.4) / 0.35);
    } else if (it >= 5.75 && it < 6.25) {
      const u = (it - 5.75) / 0.5;
      wx = -0.06 + (0.28 - -0.06) * smooth(u);
      wz = 2.38 + (2.46 - 2.38) * smooth(u);
      wAction = "leap";
      wFace = 1;
      wAir = 0.38 * 4 * u * (1 - u);
    } else if (it >= 6.25 && it < 8.6) {
      const u = smooth((it - 6.25) / 2.35);
      wx = 0.28 + (0.62 - 0.28) * u;
      wz = 2.46 + (2.42 - 2.46) * u;
      wAction = u < 0.7 ? "walk" : "sit";
      wFace = 1;
    } else if (it >= 8.6) {
      wx = 0.62;
      wz = 2.42;
      wAction = it > 9.9 && it < 10.6 ? "crouch" : "sit";
      wFace = 1;
    }

    // 2. 小黑演出轨迹
    let bx = 0.45;
    let bZ = bz;
    let bAction = "sit";
    let bFace = -1;
    let bAir = 0;
    let bLean = 0;

    if (it >= 1.55 && it < 2.65) {
      bAction = "crouch";
      bFace = -1;
    } else if (it >= 2.65 && it < 3.12) {
      const u = (it - 2.65) / 0.47;
      bx = 0.45 + (0.58 - 0.45) * smooth(u);
      bAction = "leap";
      bFace = -1;
      bAir = 0.26 * 4 * u * (1 - u);
    } else if (it >= 3.12 && it < 3.45) {
      bx = 0.58;
      bAction = "crouch";
      bFace = -1;
    } else if (it >= 3.45 && it < 4.4) {
      const u = smooth((it - 3.45) / 0.95);
      bx = 0.58 + (0.38 - 0.58) * u;
      bZ = bz + 0.03 * u;
      bAction = "walk";
      bFace = -1;
    } else if (it >= 4.4 && it < 5.85) {
      bx = 0.38;
      bZ = 2.38;
      bAction = "cuddle";
      bFace = -1;
      bLean = smooth((it - 4.4) / 0.35);
    } else if (it >= 5.85 && it < 8.6) {
      const u = smooth((it - 5.85) / 2.75);
      bx = 0.38 + (1.62 - 0.38) * u;
      bZ = 2.38 + (2.32 - 2.38) * u;
      bAction = u < 0.78 ? "walk" : "sit";
      bFace = u < 0.78 ? 1 : -1;
    } else if (it >= 8.6 && it < 9.12) {
      const u = (it - 8.6) / 0.52;
      bx = 1.62 - 0.14 * Math.sin(u * Math.PI);
      bZ = 2.32;
      bAction = "leap";
      bFace = -1;
      bAir = 0.32 * 4 * u * (1 - u);
    } else if (it >= 9.12) {
      bx = 1.62;
      bZ = 2.32;
      bAction = "sit";
      bFace = -1;
    }

    // 3. 世界苏醒进度
    const skyRev = smooth((it - 4.75) / 1.85);
    const dialRev = smooth((it - 4.82) / 1.6);
    const handRev = smooth((it - 5.1) / 1.0);
    const willowRev = smooth((it - 5.2) / 1.85);
    const worldVis = it >= 4.82;

    // 4. 冬去春来顺时针融雪回春进度（无缝衔接到可交互初春）
    const springU = it >= INTRO_SPRING_START ? Math.min(1, (it - INTRO_SPRING_START) / INTRO_SPRING_DUR) : 0;
    const springEase = springU > 0 ? springReturnEase(springU) : 0;

    // 5. 镜头平滑运镜：虚无中聚焦小黑（与 idle 首帧完全连续）-> 向左平移迎接小白 -> 相遇后拉远至全景
    const idleSwayFade = 1 - smooth((it - 4.4) / 1.2);
    const panLeft = smooth((it - 1.1) / 1.65) * (1 - smooth((it - 3.6) / 1.3));
    const lookX = 0.45 - 0.85 * panLeft - 0.28 * smooth((it - 3.4) / 1.1);
    const camBlend = smooth((it - 4.9) / 2.9);

    // 6. 光影氛围参数
    const voidAura = 1 - smooth((it - 4.7) / 1.15);
    const whitePortal = smooth((it - 1.7) / 0.65) * (1 - smooth((it - 2.85) / 1.25));
    const whiteGlow = whiteOpacity * (1 - smooth((it - 5.0) / 1.5));
    const bloomWave = it >= 4.75 && it <= 6.65 ? (it - 4.75) / 1.9 : 0;
    const springFlash =
      springU > 0 && springU < 0.78 ? Math.sin(Math.min(1, springU / 0.78) * Math.PI) * 0.65 : 0;

    // 7. 触发关键节点的粒子特效（每项仅触发一次）
    if (it >= 2.0 && !introFxMarks.whiteAppear) {
      introFxMarks.whiteAppear = true;
      fx.addRipple(-1.95, 0.08, bz, "rgba(255,226,162,1)", 64);
      fx.addHearts(-1.95, 0.45, bz, 6, "warm");
    }
    if (it >= 2.68 && !introFxMarks.blackNotice) {
      introFxMarks.blackNotice = true;
      fx.addRipple(0.45, 0.08, bz, "rgba(156,204,255,0.9)", 42);
    }
    const stepTimes = [2.95, 3.35, 3.75, 4.12];
    stepTimes.forEach((st, idx) => {
      const key = `step${idx}`;
      if (it >= st && !introFxMarks[key]) {
        introFxMarks[key] = true;
        fx.addRipple(wx, 0.06, wz, "rgba(255,224,158,0.85)", 32);
      }
    });
    if (it >= 4.48 && !introFxMarks.reunion) {
      introFxMarks.reunion = true;
      fx.addHearts(0.16, 0.68, 2.38, 12, "warm");
      fx.addRipple(0.16, 0.08, 2.38, "rgba(255,224,162,1)", 68);
    }
    if (it >= 4.78 && !introFxMarks.worldAwaken) {
      introFxMarks.worldAwaken = true;
      triggerBurst(0.16, 2.38, 1.45);
      fx.addRipple(0.16, 0.14, 2.38, "rgba(255,232,172,1)", 92);
    }
    if (it >= 5.75 && !introFxMarks.spring) {
      introFxMarks.spring = true;
      fx.spawnSeasonal(0, 1.2, 1.0, 22, 3.2, 2.85, { lifeScale: 0.56 });
    }
    if (it >= 7.08 && !introFxMarks.summer) {
      introFxMarks.summer = true;
      fx.spawnSeasonal(0, 1.1, 1.0, 22, 3.4, 8.2, { lifeScale: 0.54 });
    }
    if (it >= 8.45 && !introFxMarks.autumnEarly) {
      introFxMarks.autumnEarly = true;
      fx.spawnSeasonal(1.65, 0.72, 2.65, 9, 1.1, 14.2, { lifeScale: 0.56 });
    }
    if (it >= 9.05 && !introFxMarks.autumnWillow) {
      introFxMarks.autumnWillow = true;
      gustTarget = Math.max(gustTarget, 0.58);
      fx.spawnSeasonal(TREE[0] + 0.4, 2.5, TREE[1] + 0.2, 18, 1.4, 14.2, {
        origins: tree.crown,
        wind: windDirAt(animT),
        windSpeed: 1.25,
        stagger: 0.4,
        sizeScale: 0.82,
        lifeScale: 0.7
      });
    }
    if (it >= 9.95 && !introFxMarks.winter) {
      introFxMarks.winter = true;
      fx.spawnSeasonal(0, 1.9, 0.8, 28, 3.8, 20.4, { lifeScale: 0.58 });
    }
    if (it >= INTRO_SPRING_START + 0.05 && !introFxMarks.springReturn) {
      introFxMarks.springReturn = true;
      triggerBurst(0, 0, 1.15);
      pond.ripple(0, 0, 1.4);
      fx.addRipple(0, POND.waterY + 0.02, 0, "rgba(255,232,172,0.95)", 72);
      fx.spawnSeasonal(0, 1.0, 0.4, 24, 3.0, SPRING_TARGET_T, { lifeScale: 0.72 });
    }

    const flatGround = it < 5.35;
    const shadowFade = 0.28 + 0.72 * dialRev;

    return {
      skyRev,
      dialRev,
      handRev,
      willowRev,
      worldVis,
      endingVis: false,
      thaw: springEase,
      overrideAngle: springU > 0 ? springEase * SPRING_PHASE * TAU : null,
      camSpringBlend: springU > 0 ? smooth(springU) : 0,
      camBlend,
      voidCam: {
        pos: [
          lookX + Math.sin(animT * 0.35) * 0.14 * idleSwayFade,
          2.74 + Math.sin(animT * 0.5) * 0.035 * idleSwayFade,
          9.75
        ],
        posPortrait: [
          lookX + Math.sin(animT * 0.35) * 0.11 * idleSwayFade,
          3.14 + Math.sin(animT * 0.5) * 0.035 * idleSwayFade,
          11.4
        ],
        look: [lookX, 0.53, bz]
      },
      whitePose: {
        visible: whiteOpacity > 0.005,
        opacity: whiteOpacity,
        shadowOpacity: whiteOpacity * shadowFade,
        x: wx,
        z: wz,
        face: wFace,
        action: wAction,
        air: wAir,
        lean: wLean,
        flatGround
      },
      blackPose: {
        visible: true,
        opacity: 1,
        shadowOpacity: shadowFade,
        x: bx,
        z: bZ,
        face: bFace,
        action: bAction,
        air: bAir,
        lean: bLean,
        flatGround
      },
      visual: {
        voidAura,
        blackPos: [bx, 0.04, bZ],
        whitePortal,
        whitePortalPos: [-1.95, 0.38, bz],
        whiteGlow,
        whitePos: [wx, 0.04, wz],
        bloomWave,
        bloomPos: [0.16, 0.12, 2.38],
        springFlash
      }
    };
  }

  function computeIntroExitFrame(exit, stepDt) {
    exit.elapsed = Math.min(exit.duration, exit.elapsed + stepDt);
    const u = Math.min(1, exit.elapsed / Math.max(0.001, exit.duration));
    const e = smooth(u);
    const revE = smooth(u / 0.85);
    const fadeOut = 1 - smooth(u / 0.55);

    const makeCatPose = (c) => {
      const x = c.x + (c.targetX - c.x) * e;
      const z = c.z + (c.targetZ - c.z) * e;
      const distLeft = Math.hypot(c.targetX - x, c.targetZ - z);
      const moving = distLeft > 0.14 && u < 0.84;
      return {
        visible: true,
        opacity: c.opacity + (1 - c.opacity) * smooth(u / 0.72),
        shadowOpacity: c.shadowOpacity + (1 - c.shadowOpacity) * e,
        x,
        z,
        face: moving ? (c.targetX >= x ? 1 : -1) : c.targetFace,
        action: moving ? "walk" : "sit",
        air: c.air * (1 - smooth(u / 0.42)),
        lean: c.lean * (1 - smooth(u / 0.42)),
        flatGround: false
      };
    };

    const vis = exit.fromVisual
      ? {
          ...exit.fromVisual,
          voidAura: (exit.fromVisual.voidAura || 0) * fadeOut,
          whitePortal: (exit.fromVisual.whitePortal || 0) * fadeOut,
          whiteGlow: (exit.fromVisual.whiteGlow || 0) * fadeOut,
          bloomWave: 0,
          springFlash: (exit.fromVisual.springFlash || 0) * fadeOut
        }
      : null;

    return {
      skyRev: exit.fromReveal.skyRev + (1 - exit.fromReveal.skyRev) * revE,
      dialRev: exit.fromReveal.dialRev + (1 - exit.fromReveal.dialRev) * revE,
      handRev: exit.fromReveal.handRev + (1 - exit.fromReveal.handRev) * revE,
      willowRev: exit.fromReveal.willowRev + (1 - exit.fromReveal.willowRev) * revE,
      worldVis: true,
      endingVis: false,
      thaw: exit.needsThaw ? exit.fromThaw + (1 - exit.fromThaw) * e : 0,
      effectiveT: exit.needsThaw ? exit.fromT : exit.fromT + (exit.targetT - exit.fromT) * e,
      overrideAngle: exit.fromAngle + exit.angleDelta * e,
      camBlend: e,
      exitCam: {
        fromPos: exit.fromCamPos,
        fromLook: exit.fromCamLook
      },
      whitePose: makeCatPose(exit.fromCats[0]),
      blackPose: makeCatPose(exit.fromCats[1]),
      visual: vis
    };
  }

  const _p3 = new THREE.Vector3();
  const _projOut = { x: 0, y: 0, z: 0 };
  function project3D(x, y, z, W, H) {
    const v = _p3.set(x, y, z).project(camera);
    if (v.z > 1.05 || v.z < -1.05) return null;
    _projOut.x = (v.x * 0.5 + 0.5) * W;
    _projOut.y = (-v.y * 0.5 + 0.5) * H;
    _projOut.z = v.z;
    return _projOut;
  }

  const fx = createFXOverlay({
    project3D,
    getCatWorldPos: (idx) => cats[idx].getWorldPos(),
    getGustBoost: () => gustBoost
  });

  // season：水里的猫按脚下的水温挑词（温泉说温泉的台词），不传就按当前季节
  function say(idx, group, dur = 2.0, season) {
    const byCat = LINES[group] && LINES[group][idx === 0 ? "white" : "black"];
    if (!byCat) return;
    const pool = byCat[season || getSeasonName(lastT)] || byCat.default;
    if (pool && pool.length) fx.addBubble(idx, pickRandom(pool), dur);
  }

  const pondQueue = []; // 水潭互动里错开半拍的台词和动作 { t, run }
  const soakLineAt = [-99, -99];
  const _peekExit = [[0, 0], [0, 0]];
  const _dropPos = [0, 0, 0, 0];

  // 潭沿上适合站的位置：贴着落水点，但收在潭的左侧或右侧（猫的贴图只能朝左/朝右）
  function bankSpot(x, z) {
    const a = Math.atan2(z, x);
    const off = Math.max(-0.5, Math.min(0.5, a < 0 ? a + Math.PI : a - Math.PI));
    const side = x >= 0 ? Math.max(-0.5, Math.min(0.5, a)) : Math.PI + off;
    return [Math.cos(side) * 1.06, Math.sin(side) * 1.06];
  }

  function pickPairKind() {
    const winter = getSeasonName(lastT) === "winter";
    const weights = {
      nuzzle: 30,
      groom: 20,
      tag: winter ? 6 : 26,
      nap: winter ? 30 : 8,
      follow: 12
    };
    let total = 0;
    for (const k in weights) total += weights[k];
    let roll = Math.random() * total;
    for (const k in weights) {
      roll -= weights[k];
      if (roll <= 0) return k;
    }
    return "nuzzle";
  }

  function startPairPlay(kind) {
    if (!cats[0] || !cats[1]) return false;
    if (cats[0].isDragged() || cats[1].isDragged() || cats[0].isAirborne() || cats[1].isAirborne()) return false;
    // 有猫正在水潭里扑腾时不安排双猫贴贴
    if (cats[0].isPondBusy() || cats[1].isPondBusy()) return false;
    const [wx, wy, wz] = cats[0].getWorldPos();
    const [bx, by, bz] = cats[1].getWorldPos();
    const mx = (wx + bx) * 0.5;
    const mz = (wz + bz) * 0.5;
    const my = Math.max(wy, by);

    if (kind === "nuzzle") {
      cats[0].nuzzleWith(bx);
      cats[1].nuzzleWith(wx);
      fx.addHearts(mx, my + 0.7, mz, 8, "warm");
      say(0, "pairNuzzle", 2.3);
      say(1, "pairNuzzle", 2.3);
    } else if (kind === "nap") {
      cats[0].napWith(bx);
      cats[1].napWith(wx);
      fx.addHearts(mx, my + 0.6, mz, 5, "warm");
      say(0, "pairNap", 2.6);
      say(1, "pairNap", 2.6);
    } else if (kind === "groom") {
      const licker = Math.random() < 0.5 ? 0 : 1;
      cats[licker].groomWith(licker === 0 ? bx : wx, "lick");
      cats[1 - licker].groomWith(licker === 0 ? wx : bx, "rest");
      fx.addHearts(mx, my + 0.55, mz, 4, "warm");
      say(licker, "pairGroomLick", 2.2);
      say(1 - licker, "pairGroomRest", 2.4);
    } else if (kind === "tag") {
      const r = Math.max(0.85, Math.min(1.5, Math.hypot(wx - bx, wz - bz) * 0.5 + 0.55));
      cats[0].tagAround(mx, mz, r, 1);
      cats[1].tagAround(mx, mz, r, -1);
      say(0, "pairTag", 1.8);
      say(1, "pairTag", 2.0);
    } else if (kind === "follow") {
      const follower = Math.random() < 0.5 ? 0 : 1;
      cats[follower].followWith(5.2);
      say(follower, "pairFollow", 2.2);
    } else {
      return false;
    }
    return kind;
  }

  const _ray3 = new THREE.Vector3();
  const _rayOut = { origin: camera.position, dir: _ray3 };
  function screenRay(nx, ny) {
    camera.updateMatrixWorld();
    _ray3.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
    return _rayOut;
  }

  function rayToDial(nx, ny, y = 0.22) {
    const { origin, dir } = screenRay(nx, ny);
    if (Math.abs(dir.y) < 1e-4) return null;
    const s = (y - origin.y) / dir.y;
    if (s <= 0) return null;
    return { x: origin.x + dir.x * s, y, z: origin.z + dir.z * s };
  }

  function projectPointerToDial(nx, ny, planeY = 0.55) {
    const pt = rayToDial(nx, ny, planeY);
    if (pt) return clampToDial(pt.x, pt.z);
    const { origin, dir } = screenRay(nx, ny);
    const horiz = Math.hypot(dir.x, dir.z);
    if (horiz < 1e-4) return null;
    return clampToDial(origin.x + (dir.x / horiz) * 30, origin.z + (dir.z / horiz) * 30);
  }

  function getDialAngleAt(nx, ny) {
    const pt = rayToDial(nx, ny, 0.24);
    if (!pt) return null;
    return Math.atan2(pt.z, pt.x);
  }

  function hitTest(nx, ny, W, H) {
    camera.updateMatrixWorld();
    const px = (nx * 0.5 + 0.5) * W;
    const py = (-ny * 0.5 + 0.5) * H;
    const hitR = Math.max(46, Math.min(W, H) * 0.068);

    // 1. 飘浮孔明灯
    const lanternIdx = fx.hitTestLantern(px, py, W, H);
    if (lanternIdx >= 0) return { type: "lantern", lanternIndex: lanternIdx };

    // 2. 双猫
    let bestCat = -1;
    let bestDist = hitR;
    cats.forEach((cat, idx) => {
      const [cx, cy, cz] = cat.getWorldPos();
      const scr = project3D(cx, cy + 0.42, cz, W, H);
      if (!scr) return;
      const d = Math.hypot(scr.x - px, scr.y - py);
      if (d < bestDist) {
        bestDist = d;
        bestCat = idx;
      }
    });
    if (bestCat >= 0) return { type: "cat", catIndex: bestCat };

    // 3. 蝴蝶
    const bPos = flies.getWorldPositions();
    const bHitR = Math.max(28, Math.min(W, H) * 0.042);
    for (let i = 0; i < bPos.length; i++) {
      if (!bPos[i]) continue;
      const bScr = project3D(bPos[i][0], bPos[i][1], bPos[i][2], W, H);
      if (bScr && Math.hypot(bScr.x - px, bScr.y - py) < bHitR) {
        return { type: "butterfly", butterflyIndex: i, pos: bPos[i] };
      }
    }

    // 4. 左侧垂柳
    const treeScr = project3D(TREE[0] + 0.3, 2.35, TREE[1] - 0.1, W, H);
    if (treeScr) {
      const treeR = Math.max(66, Math.min(W, H) * 0.13);
      if (Math.hypot(treeScr.x - px, treeScr.y - py) < treeR) return { type: "willow" };
    }

    // 5. 中心水潭、麦穗指针、外圈刻度环、草坪/雪地
    // 水潭不随积雪升高，单独用水面平面求交，入冬后点击才不会偏出去
    const pondPt = rayToDial(nx, ny, POND.waterY);
    if (pondPt && Math.hypot(pondPt.x, pondPt.z) <= HUB + 0.16) {
      return { type: "hub", point: pondPt };
    }
    const pt = rayToDial(nx, ny, lastT >= TL.winter && uniforms.uThaw.value < 0.5 ? 0.36 : 0.2);
    if (pt) {
      const r = Math.hypot(pt.x, pt.z);
      if (r <= HUB + 0.16) {
        return { type: "hub", point: pt };
      }
      const ptAng = Math.atan2(pt.z, pt.x);
      const angDiff = Math.abs(Math.atan2(Math.sin(ptAng - angle.value), Math.cos(ptAng - angle.value)));
      if (r >= HUB * 0.9 && r <= RADIUS + 0.78 && angDiff < 0.24 && r * Math.sin(angDiff) < 0.72) {
        return { type: "hand", point: pt, angle: ptAng };
      }
      if (r >= RADIUS - 0.16 && r <= RADIUS + 0.85) {
        return { type: "bezel", point: pt, angle: ptAng };
      }
      if (r <= RADIUS) {
        return { type: "dial", point: pt };
      }
    }

    return { type: "sky", uv: [(nx + 1) * 0.5, (ny + 1) * 0.5] };
  }

  function triggerBurst(x, z, strength = 1.0) {
    burst.x = x;
    burst.z = z;
    burst.r = 0.05;
    burst.strength = strength;
  }

  function pushUserSnowMark(x, z) {
    if (lastT < TL.winter + 0.4 || uniforms.uThaw.value > 0.35) return;
    const prev = userSnowTrail[userSnowTrail.length - 1];
    if (!prev || Math.hypot(prev[0] - x, prev[1] - z) > 0.19) {
      userSnowTrail.push([x, z]);
      if (userSnowTrail.length > 20) userSnowTrail.shift();
    }
  }

  function petCat(idx) {
    const cat = cats[idx];
    if (!cat) return null;
    const res = cat.pet(lastAnimT);
    if (res && res.wet) {
      // 泡在水里还被点：只能原地扑腾两下，不会从水里站起来
      pond.ripple(res.x, res.z, 1.2);
      fx.addSplash(res.x, POND.waterY, res.z, 0.5);
      fx.addHearts(res.x, res.y, res.z, 4, idx === 0 ? "warm" : "blue");
      say(idx, "pondPet", 1.8);
      return { ...res, twinCuddle: false, pairKind: null };
    }
    fx.addHearts(res.x, res.y, res.z, res.ecstatic ? 12 : 6, idx === 0 ? "warm" : "blue");
    fx.addRipple(res.x, res.y - 0.5, res.z, idx === 0 ? "rgba(255,212,158,1)" : "rgba(156,204,255,1)", 40);
    say(idx, res.ecstatic ? "petEcstatic" : res.combo >= 2 ? "petMore" : "petSoft", 2.1);
    triggerBurst(res.x, res.z, res.ecstatic ? 1.15 : 0.65);

    const other = cats[1 - idx];
    const [ox, oy, oz] = other.getWorldPos();
    const d = Math.hypot(ox - res.x, oz - res.z);
    let pairKind = null;
    if (d < 2.2 && !other.isAirborne() && !other.isDragged()) {
      if (res.ecstatic) {
        // 撸到起飞时顺手邀请另一只一起追逐
        pairKind = startPairPlay(Math.random() < 0.7 ? "tag" : "nuzzle");
      } else if (d < 1.5) {
        pairKind = startPairPlay(Math.random() < 0.55 ? "groom" : "nuzzle");
        if (pairKind) fx.addHearts((res.x + ox) * 0.5, Math.max(res.y, oy + 0.65), (res.z + oz) * 0.5, 11, "warm");
      }
    }
    return { ...res, twinCuddle: !!pairKind, pairKind };
  }

  function startDragCat(idx, nx, ny) {
    const cat = cats[idx];
    if (!cat) return false;
    if (dragCat.idx >= 0 && dragCat.idx !== idx) {
      cats[dragCat.idx]?.endDrag();
    }
    const [cx, , cz] = cat.getWorldPos();
    const gy = catSurface(cx, cz, lastT);
    dragCat.idx = idx;
    dragCat.planeY = gy + 0.52;
    dragCat.lastSparkAt = lastAnimT;
    const pt = projectPointerToDial(nx, ny, dragCat.planeY);
    if (pt) {
      dragCat.offsetX = Math.max(-0.55, Math.min(0.55, cx - pt[0]));
      dragCat.offsetZ = Math.max(-0.55, Math.min(0.55, cz - pt[1]));
    } else {
      dragCat.offsetX = 0;
      dragCat.offsetZ = 0;
    }
    cat.startDrag(cx, cz);
    hover.active = true;
    hover.x = cx;
    hover.z = cz;
    hover.hitType = "cat";
    hover.catIndex = idx;
    fx.addRipple(cx, gy + 0.08, cz, idx === 0 ? "rgba(255,222,158,0.95)" : "rgba(156,204,255,0.95)", 38);
    say(idx, "pickup", 1.85);
    triggerBurst(cx, cz, 0.45);
    return true;
  }

  function moveDragCat(nx, ny) {
    if (dragCat.idx < 0) return;
    const cat = cats[dragCat.idx];
    if (!cat) return;
    dragCat.offsetX *= 0.86;
    dragCat.offsetZ *= 0.86;
    const pt = projectPointerToDial(nx, ny, dragCat.planeY);
    if (!pt) return;
    let [tx, tz] = clampToDial(pt[0] + dragCat.offsetX, pt[1] + dragCat.offsetZ, 0.2);
    // 指到水潭上方时改用水面平面求交：猫才会真的悬在指尖下方的水面上，
    // 而不是被高处的拖拽平面带着往镜头这边偏出去
    const wp = rayToDial(nx, ny, POND.waterY);
    if (wp) {
      const k = smooth((POND.waterR + 0.3 - Math.hypot(wp.x, wp.z)) / 0.4);
      if (k > 0) {
        tx += (wp.x - tx) * k;
        tz += (wp.z - tz) * k;
      }
    }
    cat.moveDrag(tx, tz);
    hover.active = true;
    hover.x = tx;
    hover.z = tz;
    if (lastAnimT - dragCat.lastSparkAt > 0.14) {
      dragCat.lastSparkAt = lastAnimT;
      const [cx, cy, cz] = cat.getWorldPos();
      fx.spawnSeasonal(cx, cy + 0.22, cz, 2, 0.25, lastT, { lifeScale: 0.65 });
    }
  }

  function endDragCat() {
    if (dragCat.idx < 0) return false;
    const idx = dragCat.idx;
    const cat = cats[idx];
    dragCat.idx = -1;
    dragCat.offsetX = 0;
    dragCat.offsetZ = 0;
    hover.catIndex = -1;
    // 松手时正悬在水潭上方：丢进水里，让它自己划水再爬上来
    const [px, , pz] = cat.getWorldPos();
    if (Math.hypot(px, pz) < POND.waterR - 0.12 && cat.dropInWater()) return true;
    return !!cat.endDrag();
  }

  function dropLure(x, z) {
    const [cx, cz] = clampToDial(x, z);
    const gy = catSurface(cx, cz, lastT);
    activeLure = {
      x: cx,
      y: gy + 0.24,
      z: cz,
      vx: 0,
      vz: 0,
      air: 0.72,
      vzAir: 0.4,
      bouncesLeft: Math.random() < 0.65 ? 2 : 1,
      age: 0,
      maxAge: 10.5,
      trail: []
    };
    triggerBurst(cx, cz, 1.0);
    pushUserSnowMark(cx, cz);
    fx.addRipple(cx, gy + 0.08, cz, "rgba(255,222,148,1)", 48);
    fx.spawnSeasonal(cx, gy + 0.25, cz, 16, 0.55, lastT);
    cats.forEach((c) => c.noticeLure(cx, cz));
    return { x: cx, z: cz };
  }

  function batLure(fromX, fromZ) {
    if (!activeLure) return;
    const angleToCenter = Math.atan2(-fromZ, -fromX) + (Math.random() - 0.5) * 1.45;
    const dist = 2.0 + Math.random() * 1.9;
    const [nx, nz] = clampToDial(fromX + Math.cos(angleToCenter) * dist, fromZ + Math.sin(angleToCenter) * dist);
    const flightTime = 0.68;
    activeLure.vx = (nx - activeLure.x) / flightTime;
    activeLure.vz = (nz - activeLure.z) / flightTime;
    activeLure.air = 0.05;
    activeLure.vzAir = 2.75;
    activeLure.bouncesLeft -= 1;
    activeLure.age = Math.min(activeLure.age, 3.2);
    cats.forEach((c) => c.noticeLure(nx, nz));
  }

  function callCats(targetX, targetZ) {
    let tx = targetX;
    let tz = targetZ;
    if (typeof tx !== "number" || typeof tz !== "number") {
      tx = 0.25;
      tz = 2.85;
    }
    const [cx, cz] = clampToDial(tx, tz);
    const gy = catSurface(cx, cz, lastT);
    cats[0].summonTo(cx - 0.42, cz + 0.06);
    cats[1].summonTo(cx + 0.42, cz - 0.06);
    say(0, "summon", 1.9);
    say(1, "summon", 1.9);
    fx.addRipple(cx, gy + 0.08, cz, "rgba(255,204,224,1)", 56);
    fx.addHearts(cx, gy + 0.5, cz, 6, "warm");
    triggerBurst(cx, cz, 0.85);
  }

  function pokeButterfly(idx) {
    const positions = flies.getWorldPositions();
    const pos = positions[idx];
    flies.scatter(idx);
    if (pos) {
      fx.spawnSeasonal(pos[0], pos[1], pos[2], 14, 0.45, lastT);
      fx.addRipple(pos[0], pos[1], pos[2], "rgba(255,244,196,1)", 34);
    }
  }

  function tapLantern(idx) {
    const txt = fx.tapLantern(idx);
    if (txt) fx.addBubble(Math.random() < 0.5 ? 0 : 1, "星愿升空 ✨", 1.8);
    return txt;
  }

  function pulseHub(tForParticles = lastT) {
    triggerBurst(0, 0, 1.35);
    pond.ripple(0, 0, 1.6);
    fx.addRipple(0, POND.waterY + 0.02, 0, "rgba(255,228,156,1)", 72);
    fx.spawnSeasonal(0, 0.9, 0, 26, 2.2, tForParticles);
  }

  function spawnHandSparks(t = lastT) {
    const r = RADIUS * 0.94;
    const x = Math.cos(angle.value) * r;
    const z = Math.sin(angle.value) * r;
    fx.spawnSeasonal(x, 0.55, z, 3, 0.35, t);
  }

  function queueWindReaction(delay = 0.38) {
    if (windReactions.length) return;
    const s = getSeasonName(lastT);
    windReactions.push({
      t: delay,
      line: Math.random() < 0.72 ? pickRandom(WIND_LINES[s] || WIND_LINES.spring) : null
    });
  }

  function kickWindWave(strength, wind) {
    windWave.x = TREE[0] + 0.35;
    windWave.z = TREE[1] + 0.25;
    windWave.r = 0.3;
    windWave.strength = Math.min(1.25, windWave.strength * 0.5 + strength);
    windWave.dx = wind[0];
    windWave.dz = wind[1];
  }

  function shakeWillow(power = 1.15) {
    gustTarget = Math.min(2.3, gustTarget + power * 1.05);
    const wind = windDirAt(lastAnimT);
    // 从树冠各处错时脱落，再顺着同一阵风斜斜飘过草坪
    fx.spawnSeasonal(TREE[0] + 0.4, 2.6, TREE[1] + 0.2, Math.round(10 + power * 10), 1.4, lastT, {
      origins: tree.crown,
      wind,
      windSpeed: 0.95 + power * 0.45,
      stagger: 0.42,
      sizeScale: 0.82,
      lifeScale: 1.05
    });
    kickWindWave(power * 0.8, wind);
    queueWindReaction(0.55 + power * 0.06);
  }

  function triggerWind() {
    gustTarget = Math.min(2.5, gustTarget + 1.5);
    const wind = windDirAt(lastAnimT);
    fx.spawnSeasonal(TREE[0] + 0.4, 2.4, TREE[1] + 0.2, 22, 1.6, lastT, {
      origins: tree.crown,
      wind,
      windSpeed: 1.55,
      stagger: 0.5,
      sizeScale: 0.85
    });
    fx.spawnSeasonal(0, 1.4, 0.6, 16, 3.0, lastT, {
      wind,
      windSpeed: 1.65,
      stagger: 0.6,
      sizeScale: 0.85
    });
    kickWindWave(1.1, wind);
    queueWindReaction(0.72);
  }

  function celebrateMilestone() {
    const [wx, wy, wz] = cats[0].getWorldPos();
    const [bx, by, bz] = cats[1].getWorldPos();
    fx.addHearts(wx, wy + 0.7, wz, 10, "warm");
    fx.addHearts(bx, by + 0.7, bz, 10, "blue");
    fx.addBubble(0, "最喜欢你啦 ♥", 2.8);
    fx.addBubble(1, "四季贴贴 ✨", 2.8);
    fx.spawnMeteor(0.88, 0.92);
    setTimeout(() => fx.spawnMeteor(0.72, 0.88), 220);
    setTimeout(() => fx.spawnMeteor(0.95, 0.82), 440);
    fx.spawnSeasonal(0, 1.5, 1.5, 36, 3.2, lastT);
  }

  function updateTrail(t, catPositions) {
    if (t < TL.winter - 0.2) {
      liveTrail[0].length = 0;
      liveTrail[1].length = 0;
      userSnowTrail.length = 0;
      if (!trailCleared) {
        const arr = uniforms.uTrail.value;
        for (let i = 0; i < arr.length; i++) arr[i].set(99, 99);
        trailCleared = true;
      }
      lastTrailT = t;
      return;
    }
    trailCleared = false;
    if (Math.abs(t - lastTrailT) > 1.4) {
      liveTrail[0].length = 0;
      liveTrail[1].length = 0;
      for (let ci = 0; ci < 2; ci++) {
        const white = ci === 0;
        for (let k = Math.ceil(TL.winter / 0.24); k * 0.24 <= t; k++) {
          const s = catState(white, k * 0.24);
          if (s.air < 0.04 && k * 0.24 > fronts[3](s.x, s.z) + 1.5) liveTrail[ci].push([s.x, s.z]);
        }
        if (liveTrail[ci].length > 22) liveTrail[ci].splice(0, liveTrail[ci].length - 22);
      }
    }
    lastTrailT = t;
    for (let ci = 0; ci < 2; ci++) {
      const [x, z] = catPositions[ci];
      if (!cats[ci].isAirborne() && t > fronts[3](x, z) + 1.35) {
        const arr = liveTrail[ci];
        const prev = arr[arr.length - 1];
        if (!prev || Math.hypot(prev[0] - x, prev[1] - z) > 0.18) {
          arr.push([x, z]);
          if (arr.length > 22) arr.shift();
        }
      }
    }
    const uTrail = uniforms.uTrail.value;
    let idx = 0;
    for (let ci = 0; ci < 2; ci++) {
      const arr = liveTrail[ci];
      const n = Math.min(arr.length, 22);
      for (let k = 0; k < n; k++) uTrail[idx++].set(arr[k][0], arr[k][1]);
      for (let k = n; k < 22; k++) uTrail[idx++].set(99, 99);
    }
    const uCount = Math.min(userSnowTrail.length, 20);
    for (let k = 0; k < uCount; k++) uTrail[idx++].set(userSnowTrail[k][0], userSnowTrail[k][1]);
    while (idx < uTrail.length) uTrail[idx++].set(99, 99);
  }

  let envT = 0;
  const _hoverEnv = { x: 0, z: 0 };
  const _otherPos = [[0, 0], [0, 0]];
  const envBase = {
    locked: true,
    thaw: 0,
    lure: null,
    wand: null,
    hover: null,
    // 水潭：同伴是否在水里、围观中的同伴站在哪（水里的猫朝那边爬上岸）
    otherInPond: false,
    pondExit: null,
    pondHeat(x, z) {
      return pondHeatAt(x, z, envT);
    },
    onPondSplash(white, x, z, soaking) {
      const idx = white ? 0 : 1;
      const otherIdx = 1 - idx;
      const other = cats[otherIdx];
      const hot = soaking;
      pond.ripple(x, z, 2.4);
      fx.addSplash(x, POND.waterY, z, soaking ? 0.8 : 1);
      fx.addRipple(x, POND.waterY + 0.02, z, soaking ? "rgba(255,236,200,1)" : "rgba(190,232,255,1)", 64, true);
      say(idx, "pondSplash", 2.2, soaking ? "winter" : undefined);
      // 另一只猫：先喊一句，再跑到潭边围观；两只都在水里就改成一起游
      pondQueue.push({
        t: 0.55,
        run: () => {
          if (!other.isInPond()) say(otherIdx, "pondWatch", 2.0, hot ? "winter" : undefined);
        }
      });
      if (other.isInPond()) {
        pondQueue.push({ t: 1.5, run: () => say(otherIdx, "pondTogether", 2.2) });
      } else {
        const spot = bankSpot(x, z);
        other.peekPond(spot[0], spot[1]);
      }
      if (onEventCb) onEventCb("pond_splash", { idx, hot: soaking });
    },
    onPondPaddle(white, x, z, soaking) {
      pond.ripple(x, z, soaking ? 0.5 : 0.45);
      if (!soaking) return;
      const idx = white ? 0 : 1;
      fx.addHearts(x, POND.waterY + 0.4, z, 1, "warm");
      if (lastAnimT - soakLineAt[idx] > 3.2) {
        soakLineAt[idx] = lastAnimT;
        say(idx, "pondSoak", 2.4);
      }
    },
    onPondSoak(white, x, z) {
      say(white ? 0 : 1, "pondSoakStart", 2.4);
      fx.addHearts(x, POND.waterY + 0.4, z, 5, "warm");
      if (onEventCb) onEventCb("pond_heat");
    },
    onPondClimb(white, soaking) {
      say(white ? 0 : 1, soaking ? "pondSoakEnd" : "pondClimb", 1.7);
    },
    onPondOut(white, x, z) {
      const idx = white ? 0 : 1;
      const gy = catSurface(x, z, envT);
      fx.addDroplets(x, gy + 0.42, z, 16);
      fx.addRipple(x, gy + 0.06, z, white ? "rgba(255,222,158,0.9)" : "rgba(156,204,255,0.9)", 40);
      say(idx, "pondShake", 1.5);
      // 甩水时离得近的同伴遭殃：被甩一身水，往后跳开
      const other = cats[1 - idx];
      const [ox, , oz] = other.getWorldPos();
      if (Math.hypot(ox - x, oz - z) < 1.75 && other.splashAway(x, z)) {
        const [nx, ny, nz] = other.getWorldPos();
        fx.addDroplets(nx, ny + 0.4, nz, 10);
        fx.addHearts(nx, ny + 0.6, nz, 3, "blue");
        const hitIdx = 1 - idx;
        pondQueue.push({ t: 0.3, run: () => say(hitIdx, "pondHit", 2.0) });
        if (onEventCb) onEventCb("pond_hit");
      }
      if (onEventCb) onEventCb("pond_out", { idx });
    },
    onPondPaw(white, x, z) {
      // 伸爪子拍水面：拍在潭沿朝潭心的一侧
      const px = x * 0.82;
      const pz = z * 0.82;
      pond.ripple(px, pz, 0.6);
      fx.addDroplets(px, POND.waterY + 0.02, pz, 4, 0.35);
      if (onEventCb) onEventCb("pond_paw");
    },
    onPondSip(white, x, z) {
      pond.ripple(x * 0.78, z * 0.78, 0.28);
      if (onEventCb) onEventCb("pond_sip");
    },
    onPondWarm(white, x, z) {
      fx.addHearts(x, POND.bankY + 0.55, z, 2, white ? "warm" : "blue");
    },
    onPondVisit(white, kind) {
      say(white ? 0 : 1, "pondVisit", 2.2, kind === "warm" ? "winter" : undefined);
    },
    // 闲逛的猫偶尔想去水潭边：喝水 / 看鱼，冬天在温泉沿上取暖
    pickPondVisit(white) {
      const other = cats[white ? 1 : 0];
      const om = other.getMode();
      // 同伴正占着水潭或潭沿时就不去凑热闹
      if (other.isPondBusy() || om === "pond_visit" || om === "pond_peek") return null;
      const a = (Math.random() - 0.5) * 0.9;
      const side = Math.random() < 0.5 ? a : Math.PI + a;
      const heat = uniforms.uPondHeat.value;
      const kind = heat > 0.6 ? "warm" : Math.random() < 0.55 ? "drink" : "watch";
      return { kind, x: Math.cos(side) * 1.06, z: Math.sin(side) * 1.06 };
    },
    onTouchLure(white, x, z) {
      const idx = white ? 0 : 1;
      const gy = catSurface(x, z, envT);
      if (activeLure && activeLure.bouncesLeft > 0) {
        batLure(x, z);
        fx.spawnSeasonal(x, gy + 0.3, z, 10, 0.45, envT);
        fx.addRipple(x, gy + 0.1, z, white ? "rgba(255,220,162,1)" : "rgba(156,204,255,1)", 42);
        say(idx, "bat", 1.4);
        triggerBurst(x, z, 0.72);
        if (onEventCb) onEventCb("bounce", idx);
        return "bat";
      }
      activeLure = null;
      fx.addHearts(x, gy + 0.6, z, 8, white ? "warm" : "blue");
      fx.spawnSeasonal(x, gy + 0.35, z, 20, 0.75, envT);
      fx.addRipple(x, gy + 0.1, z, "rgba(255,212,158,1)", 52);
      say(idx, "catch", 1.9);
      triggerBurst(x, z, 0.9);
      const other = cats[1 - idx];
      const [ox, , oz] = other.getWorldPos();
      if (Math.hypot(ox - x, oz - z) < 1.6 && Math.random() < 0.6) startPairPlay("nuzzle");
      if (onEventCb) onEventCb("catch", idx);
      return "catch";
    },
    onCurious(white) {
      say(white ? 0 : 1, "curious", 1.7);
    },
    onSpontaneousCuddle() {
      if (cats[0].isAirborne() || cats[1].isAirborne() || cats[0].isDragged() || cats[1].isDragged()) return;
      startPairPlay(pickPairKind());
    },
    onSummonArrive(white, x, z) {
      const gy = catSurface(x, z, envT);
      fx.addHearts(x, gy + 0.6, z, 4, white ? "warm" : "blue");
      if (lastAnimT - summonMeet.at < 1.1) summonMeet.count += 1;
      else summonMeet.count = 1;
      summonMeet.at = lastAnimT;
      if (summonMeet.count >= 2) {
        summonMeet.count = 0;
        startPairPlay("nuzzle");
      }
    },
    onPairDone(white) {
      const [x, , z] = cats[white ? 0 : 1].getWorldPos();
      triggerBurst(x, z, 0.45);
    },
    onLand(x, z) {
      triggerBurst(x, z, 0.55);
    },
    onDragLand(white, x, z) {
      const idx = white ? 0 : 1;
      const gy = catSurface(x, z, envT);
      triggerBurst(x, z, 0.78);
      pushUserSnowMark(x, z);
      fx.addRipple(x, gy + 0.08, z, white ? "rgba(255,220,158,0.95)" : "rgba(156,204,255,0.95)", 46);
      fx.spawnSeasonal(x, gy + 0.18, z, 10, 0.42, envT, { lifeScale: 0.75 });
      const other = cats[1 - idx];
      const [ox, oy, oz] = other.getWorldPos();
      const d = Math.hypot(ox - x, oz - z);
      const twinCuddle = d < 1.35 && !other.isAirborne() && !other.isDragged() && !other.isPondBusy();
      if (twinCuddle) {
        cats[idx].nuzzleWith(ox);
        other.nuzzleWith(x);
        fx.addHearts((x + ox) * 0.5, Math.max(gy, oy) + 0.7, (z + oz) * 0.5, 11, "warm");
        say(idx, "pairNuzzle", 2.3);
        say(1 - idx, "pairNuzzle", 2.3);
      } else {
        say(idx, d < 2.4 ? "landNear" : "land", 1.7);
      }
      if (onEventCb) onEventCb("cat_land", { idx, twinCuddle });
    }
  };
  const catEnvWhite = Object.create(envBase);
  const catEnvBlack = Object.create(envBase);
  catEnvWhite.otherPos = _otherPos[0];
  catEnvBlack.otherPos = _otherPos[1];

  return {
    counts: { blades, cats: cats.length, ...tree.counts },
    setBladeCount(n) {
      grass.setCount(n);
    },
    setEventHandler(fn) {
      onEventCb = fn;
    },
    setSeasonLock(locked) {
      seasonLocked = !!locked;
    },
    setIntroState(next, { resetCatPositions = false, targetT = SPRING_TARGET_T } = {}) {
      const wasIntro = introState !== null || introExit !== null;
      if (next) dragCat.idx = -1;
      if (next && (!introState || introState.mode !== next.mode)) {
        if (next.mode === "playing") introFxMarks = {};
      }
      introState = next;
      if (!next) {
        introExit = null;
        uniforms.uThaw.value = 0;
        uniforms.uThawStart.value = 0;
      }
      if (!next && wasIntro) {
        introVisual = null;
        applyWorldReveal(1, 1, 1, 1, true, true);
        if (resetCatPositions) {
          cats.forEach((c) => {
            c.endIntro();
            c.resetScript(targetT);
          });
        } else {
          cats.forEach((c) => c.endIntro());
        }
      }
    },
    beginIntroExit({ targetT = SPRING_TARGET_T, duration = 0.85 } = {}) {
      const targetAngle = SPRING_PHASE * TAU;
      const curAngle = ((angle.value % TAU) + TAU) % TAU;
      let fromAngle = curAngle;
      let angleDelta = targetAngle - fromAngle;
      if (lastReveal.handRev < 0.15) {
        fromAngle = targetAngle - 0.32 * TAU;
        angleDelta = 0.32 * TAU;
      } else {
        if (angleDelta > Math.PI) angleDelta -= TAU;
        if (angleDelta < -Math.PI) angleDelta += TAU;
      }
      const needsThaw = lastT > 3.12;
      const fromT = needsThaw ? lastT : Math.max(lastT, -0.4);
      const fromCats = INTRO_CAT_SETTLE.map((target, i) => {
        const pose = lastCatIntroPoses[i];
        const wasVisible = pose ? pose.visible !== false && (pose.opacity ?? 1) > 0.08 : true;
        return {
          x: wasVisible && pose ? pose.x : target.x,
          z: wasVisible && pose ? pose.z : target.z,
          opacity: pose ? (pose.opacity ?? 1) : 1,
          shadowOpacity: pose ? (pose.shadowOpacity ?? 1) : 1,
          face: pose ? (pose.face ?? target.face) : target.face,
          air: pose ? (pose.air ?? 0) : 0,
          lean: pose ? (pose.lean ?? 0) : 0,
          targetX: target.x,
          targetZ: target.z,
          targetFace: target.face
        };
      });
      introState = null;
      introExit = {
        elapsed: 0,
        duration,
        targetT,
        fromT,
        fromThaw: uniforms.uThaw.value,
        needsThaw,
        fromAngle,
        angleDelta,
        fromCamPos: camera.position.clone(),
        fromCamLook: lastCamLook.clone(),
        fromReveal: { ...lastReveal },
        fromVisual: introVisual ? { ...introVisual } : null,
        fromCats
      };
    },
    isIntroExitDone() {
      return !introExit || introExit.elapsed >= introExit.duration;
    },
    welcomePlayable() {
      welcomeGlow = 1.0;
      pond.ripple(0, 0, 1.2);
      fx.addRipple(0, POND.waterY + 0.02, 0, "rgba(255,228,158,0.82)", 60);
      fx.spawnSeasonal(0, 0.95, 0.2, 16, 2.4, SPRING_TARGET_T);
    },
    getSeasonName,
    isMyLovePermanent: () => ending.isPermanent(),
    getDialAngleAt,
    setDialGrabbed(grabbed) {
      dialGrabbed = !!grabbed;
    },
    setFlowIntensity(level) {
      flowIntensity = Math.max(0, Math.min(1, Number(level) || 0));
    },
    setSpringWrap(next) {
      springWrap = next
        ? {
            thaw: Math.max(0, Math.min(1, Number(next.thaw) || 0)),
            thawStart: (((Number(next.thawStart) || 0) % 1) + 1) % 1,
            angle: typeof next.angle === "number" ? next.angle : null,
            camBlend: Math.max(0, Math.min(1, Number(next.camBlend) || 0))
          }
        : null;
    },
    softBlendCats() {
      cats.forEach((c) => c.softBlend?.());
    },
    spawnHandSparks,
    pulseHub,
    refuseHubTap() {
      say(Math.random() < 0.5 ? 0 : 1, "hubLocked", 2.4);
    },
    announceHubUnlock() {
      say(0, "hubUnlock", 2.8);
      say(1, "hubUnlock", 2.8);
    },
    // 轻点水潭：指尖点出一圈涟漪
    tapPond(point) {
      pond.ripple(point.x, point.z, 0.9);
      if (onEventCb) onEventCb("pond_tap");
    },
    getPondHint() {
      return uniforms.uPondHeat.value > 0.6 ? "♨️ 温泉 · 拖猫来泡汤" : "💧 水潭 · 拖猫入水";
    },
    hitTest,
    petCat,
    startDragCat,
    moveDragCat,
    endDragCat,
    dropLure,
    callCats,
    pokeButterfly,
    tapLantern,
    shakeWillow,
    triggerWind,
    spawnMeteor(uvX, uvY) {
      fx.spawnMeteor(uvX, uvY);
      if (Math.random() < 0.45) fx.addBubble(Math.random() < 0.5 ? 0 : 1, "快看流星 ✨", 1.8);
    },
    launchLantern: fx.launchLantern,
    celebrateMilestone,
    setPointerParallax(nx, ny) {
      parallax.targetAz = nx * 0.075;
      parallax.targetY = ny * 0.42;
    },
    setHover(nx, ny, W, H, isWand) {
      const hit = hitTest(nx, ny, W, H);
      hover.hitType = hit.type;
      hover.catIndex = hit.type === "cat" ? hit.catIndex : -1;
      const pt =
        hit.type === "dial" || hit.type === "hub" || hit.type === "hand" || hit.type === "bezel"
          ? hit.point
          : rayToDial(nx, ny, lastT >= TL.winter && uniforms.uThaw.value < 0.5 ? 0.35 : 0.18);
      if (pt && Math.hypot(pt.x, pt.z) <= RADIUS + 0.15) {
        hover.active = true;
        hover.x = pt.x;
        hover.z = pt.z;
        if (isWand) {
          const [cx, cz] = clampToDial(pt.x, pt.z);
          wandState.active = true;
          wandState.x = cx;
          wandState.z = cz;
          const gy = catSurface(cx, cz, lastT);
          pushUserSnowMark(cx, cz);
          const last = wandState.trail[wandState.trail.length - 1];
          if (!last || Math.hypot(last.x - cx, last.z - cz) > 0.08) {
            wandState.trail.push({ x: cx, y: gy + 0.34, z: cz, age: 0 });
            if (wandState.trail.length > 26) wandState.trail.shift();
            if (Math.random() < 0.32) fx.spawnSeasonal(cx, gy + 0.25, cz, 2, 0.25, lastT);
          }
        } else {
          wandState.active = false;
        }
      } else {
        hover.active = false;
        wandState.active = false;
      }
      return hit;
    },
    clearHover() {
      hover.active = false;
      hover.hitType = null;
      hover.catIndex = -1;
      wandState.active = false;
      parallax.targetAz = 0;
      parallax.targetY = 0;
    },
    addCameraOrbit(dAz, dY) {
      camTarget.az += dAz;
      camTarget.camY = Math.max(-6.8, Math.min(6.8, camTarget.camY + dY));
    },
    addCameraZoom(dDist) {
      camTarget.dist = Math.max(-8.6, Math.min(6.8, camTarget.dist + dDist));
    },
    resetCamera() {
      camTarget.az = 0;
      camTarget.dist = 0;
      camTarget.camY = 0;
    },
    isCameraMoved() {
      return Math.abs(camTarget.az) > 0.02 || Math.abs(camTarget.dist) > 0.15 || Math.abs(camTarget.camY) > 0.15;
    },
    resetCats(t) {
      activeLure = null;
      dragCat.idx = -1;
      pondQueue.length = 0;
      cats.forEach((c) => c.resetScript(t));
    },
    drawFX(ctx, W, H, t, animT, dt) {
      fx.draw(ctx, W, H, t, animT, dt, {
        activeLure,
        onExpireLure: () => {
          activeLure = null;
        },
        wandTrail: wandState.trail,
        hoveredCatIdx: hover.catIndex,
        draggedCatIdx: dragCat.idx,
        // 第 4 位标记落点是不是水面：拖到水潭上方时落点圈换成水色
        getCatGroundPos: (idx) => {
          const [x, , z] = cats[idx].getWorldPos();
          const overWater = Math.hypot(x, z) < POND.waterR;
          _dropPos[0] = x;
          _dropPos[1] = overWater ? POND.waterY : catSurface(x, z, lastT);
          _dropPos[2] = z;
          _dropPos[3] = overWater ? 1 : 0;
          return _dropPos;
        },
        introVisual
      });
    },
    update(t, dt = 0.016, animT = t) {
      const stepDt = Math.min(0.06, Math.max(0.001, dt));
      lastAnimT = animT;

      const exitFrame = introExit ? computeIntroExitFrame(introExit, stepDt) : null;
      const introFrame = !exitFrame && introState ? computeIntroChoreography(introState, animT) : null;
      const activeFrame = exitFrame || introFrame;

      const effectiveT = exitFrame ? exitFrame.effectiveT : t;
      lastT = effectiveT;
      uniforms.uTime.value = effectiveT;
      uniforms.uThaw.value = activeFrame ? (activeFrame.thaw ?? 0) : (springWrap ? springWrap.thaw : 0);
      uniforms.uThawStart.value = activeFrame ? 0 : (springWrap ? springWrap.thawStart : 0);

      gustTarget *= Math.exp(-stepDt * 1.15);
      if (gustTarget < 0.005) gustTarget = 0;
      gustBoost += (gustTarget - gustBoost) * Math.min(1, stepDt * 9);
      if (gustBoost < 0.004 && gustTarget === 0) gustBoost = 0;
      uniforms.uGustBoost.value = gustBoost;

      if (windWave.strength > 0.01) {
        windWave.r += stepDt * 9.5;
        windWave.strength *= Math.exp(-stepDt * 1.55);
        uniforms.uWindWave.value.set(windWave.x, windWave.z, windWave.r, windWave.strength);
        uniforms.uWindDir.value.set(windWave.dx, windWave.dz);
      } else {
        uniforms.uWindWave.value.set(0, 0, 0, 0);
      }

      for (let i = windReactions.length - 1; i >= 0; i--) {
        const wr = windReactions[i];
        wr.t -= stepDt;
        if (wr.t > 0) continue;
        windReactions.splice(i, 1);
        cats.forEach((c) => c.reactWind());
        if (wr.line) fx.addBubble(Math.random() < 0.5 ? 0 : 1, wr.line, 2.0);
      }

      for (let i = pondQueue.length - 1; i >= 0; i--) {
        const q = pondQueue[i];
        q.t -= stepDt;
        if (q.t > 0) continue;
        pondQueue.splice(i, 1);
        q.run();
      }

      welcomeGlow *= Math.exp(-stepDt * 2.1);
      if (welcomeGlow < 0.005) welcomeGlow = 0;

      const hoverHandGlow = hover.hitType === "hand" || hover.hitType === "bezel" ? 0.65 : 0;
      const wantHandGlow = dialGrabbed ? 1.0 : Math.max(hoverHandGlow, flowIntensity * 0.62, welcomeGlow * 0.55);
      handGlow += (wantHandGlow - handGlow) * Math.min(1, stepDt * 9);
      hand.userData.setGlow?.(handGlow);

      const wantHubGlow = Math.max(hover.hitType === "hub" ? 0.9 : 0, flowIntensity * 0.35, welcomeGlow * 0.65);
      hubGlow += (wantHubGlow - hubGlow) * Math.min(1, stepDt * 9);
      hub.userData.setGlow?.(hubGlow);

      hover.strength +=
        ((hover.active ? (wandState.active ? 1.4 : 0.98) : 0) - hover.strength) *
        Math.min(1, stepDt * 10);
      uniforms.uCursor.value.set(hover.x, hover.strength, hover.z);

      if (burst.strength > 0.01) {
        burst.r += stepDt * 3.1;
        burst.strength *= Math.exp(-stepDt * 2.4);
        uniforms.uBurst.value.set(burst.x, burst.z, burst.r, burst.strength);
      } else {
        uniforms.uBurst.value.set(99, 99, 0, 0);
      }

      const snowThawFade = 1 - smooth(uniforms.uThaw.value / 0.5);
      uniforms.uSnowForce.value =
        (effectiveT >= TL.winter + 0.15 ? smooth((effectiveT - (TL.winter + 0.15)) / 1.5) : 0.0) * snowThawFade;
      // 冬季整体色温：雪线来临前就开始褪色变冷，回春时随融雪迅速退去
      uniforms.uWinterMix.value =
        smooth((effectiveT - (TL.winter - 0.55)) / 3.6) * (1 - smooth(uniforms.uThaw.value / 0.6));

      // 更新弹跳光球物理
      if (activeLure) {
        if (activeLure.air > 0 || activeLure.vzAir > 0) {
          activeLure.x += activeLure.vx * stepDt;
          activeLure.z += activeLure.vz * stepDt;
          const [cx, cz] = clampToDial(activeLure.x, activeLure.z);
          if (cx !== activeLure.x || cz !== activeLure.z) {
            activeLure.vx *= -0.5;
            activeLure.vz *= -0.5;
            activeLure.x = cx;
            activeLure.z = cz;
          }
          activeLure.air += activeLure.vzAir * stepDt;
          activeLure.vzAir -= 8.2 * stepDt;
          activeLure.y = catSurface(activeLure.x, activeLure.z, effectiveT) + 0.24;
          if (activeLure.air <= 0) {
            activeLure.air = 0;
            if (Math.abs(activeLure.vzAir) > 1.1) {
              activeLure.vzAir = -activeLure.vzAir * 0.42;
              activeLure.vx *= 0.62;
              activeLure.vz *= 0.62;
              triggerBurst(activeLure.x, activeLure.z, 0.5);
              fx.addRipple(activeLure.x, activeLure.y - 0.14, activeLure.z, "rgba(255,222,152,0.85)", 32);
            } else {
              activeLure.vzAir = 0;
              activeLure.vx *= 0.2;
              activeLure.vz *= 0.2;
            }
          }
          activeLure.trail.push({ x: activeLure.x, y: activeLure.y + activeLure.air, z: activeLure.z, age: 0 });
          if (activeLure.trail.length > 18) activeLure.trail.shift();
        }
        for (let i = activeLure.trail.length - 1; i >= 0; i--) {
          activeLure.trail[i].age += stepDt;
          if (activeLure.trail[i].age > 0.36) activeLure.trail.splice(i, 1);
        }
      }

      const damp = Math.min(1, stepDt * 7.5);
      camOff.az += (camTarget.az - camOff.az) * damp;
      camOff.dist += (camTarget.dist - camOff.dist) * damp;
      camOff.camY += (camTarget.camY - camOff.camY) * damp;
      parallax.az += (parallax.targetAz - parallax.az) * Math.min(1, stepDt * 4.5);
      parallax.y += (parallax.targetY - parallax.y) * Math.min(1, stepDt * 4.5);

      if (activeFrame && activeFrame.overrideAngle !== null && activeFrame.overrideAngle !== undefined) {
        angle.value = activeFrame.overrideAngle;
      } else if (springWrap && typeof springWrap.angle === "number") {
        angle.value = springWrap.angle;
      } else {
        angle.value = getHandAngle(effectiveT);
      }
      hand.rotation.y = -angle.value;
      // 入冬只有麦穗指针随积雪抬高；水潭不升降，金沿本来就高出四周的雪
      const winterLift = smooth((effectiveT - TL.winter) / 2.4) * (1 - smooth(uniforms.uThaw.value / 0.65));
      hand.position.y = 0.055 + 0.22 * winterLift;

      // 水潭整体的温泉度取潭沿四处的平均，化雪只认这一个标量
      let pondHeat = 0;
      for (let i = 0; i < 4; i++) pondHeat += pondHeatAt(HEAT_SAMPLE[i][0], HEAT_SAMPLE[i][1], effectiveT);
      uniforms.uPondHeat.value = pondHeat * 0.25;

      // 指针或拖拽中的猫悬在水面上：按出小凹坑，划过时留下一圈圈涟漪
      if (hover.active && Math.hypot(hover.x, hover.z) < POND.waterR - 0.03) {
        pond.touch(hover.x, hover.z, hover.strength);
        if (lastAnimT - touchMark.at > 0.22 && Math.hypot(hover.x - touchMark.x, hover.z - touchMark.z) > 0.2) {
          touchMark.x = hover.x;
          touchMark.z = hover.z;
          touchMark.at = lastAnimT;
          pond.ripple(hover.x, hover.z, 0.35);
        }
      } else {
        pond.clearTouch();
      }

      if (activeFrame) {
        applyWorldReveal(
          activeFrame.skyRev,
          activeFrame.dialRev,
          activeFrame.handRev,
          activeFrame.willowRev,
          activeFrame.worldVis,
          activeFrame.endingVis
        );
        lastCatIntroPoses[0] = activeFrame.whitePose;
        lastCatIntroPoses[1] = activeFrame.blackPose;
        cats[0].setIntroPose(activeFrame.whitePose);
        cats[1].setIntroPose(activeFrame.blackPose);
        introVisual = activeFrame.visual;
      } else {
        introVisual = null;
      }

      let baseCam;
      if (exitFrame) {
        baseCam = camAt(introExit.targetT, _camBase);
      } else if (introFrame && introFrame.camSpringBlend > 0) {
        camAt(SWEEPS[SWEEPS.length - 1], _camA);
        camAt(SPRING_TARGET_T, _camB);
        const cb = introFrame.camSpringBlend;
        for (let i = 0; i < 4; i++) _camBase[i] = _camA[i] + (_camB[i] - _camA[i]) * cb;
        baseCam = _camBase;
      } else if (springWrap && springWrap.camBlend > 0) {
        camAt(Math.max(0, effectiveT), _camA);
        camAt(SPRING_TARGET_T, _camB);
        const cb = smooth(springWrap.camBlend);
        for (let i = 0; i < 4; i++) _camBase[i] = _camA[i] + (_camB[i] - _camA[i]) * cb;
        baseCam = _camBase;
      } else {
        baseCam = camAt(Math.max(0, effectiveT), _camBase);
      }

      const isPortraitView = camera.aspect < 0.9;
      _camArgs[0] = baseCam[0] + camOff.az + parallax.az;
      _camArgs[1] = Math.max(7.8, Math.min(24.5, baseCam[1] + camOff.dist));
      _camArgs[2] = Math.max(2.6, Math.min(16.6, baseCam[2] + camOff.camY + parallax.y));
      _camArgs[3] = baseCam[3];
      placeOrbitCamera(camera, _camArgs, isPortraitView);
      lastCamLook.set(0, baseCam[3] + (isPortraitView ? 0.8 : 0), 0);

      if (exitFrame && exitFrame.camBlend < 0.999) {
        _endPos.copy(camera.position);
        _endLook.copy(lastCamLook);
        camera.position.lerpVectors(exitFrame.exitCam.fromPos, _endPos, exitFrame.camBlend);
        lastCamLook.lerpVectors(exitFrame.exitCam.fromLook, _endLook, exitFrame.camBlend);
        camera.lookAt(lastCamLook);
      } else if (introFrame && introFrame.camBlend < 0.999) {
        _endPos.copy(camera.position);
        _endLook.copy(lastCamLook);
        const startPosArr = isPortraitView ? introFrame.voidCam.posPortrait : introFrame.voidCam.pos;
        _startPos.set(startPosArr[0], startPosArr[1], startPosArr[2]);
        _startLook.set(introFrame.voidCam.look[0], introFrame.voidCam.look[1], introFrame.voidCam.look[2]);
        camera.position.lerpVectors(_startPos, _endPos, introFrame.camBlend);
        lastCamLook.lerpVectors(_startLook, _endLook, introFrame.camBlend);
        camera.lookAt(lastCamLook);
      }
      camera.getWorldDirection(_camDir);
      const camHoriz = Math.hypot(_camDir.x, _camDir.z) || 1;
      _camAxes[0] = -_camDir.z / camHoriz;
      _camAxes[1] = _camDir.x / camHoriz;
      _camAxes[2] = -_camDir.y;

      skyAspect.value = camera.aspect;
      stage.renderer.getDrawingBufferSize(tree.viewport.value);
      meteors.aspect.value = camera.aspect;
      meteors.height.value = tree.viewport.value.y;

      const pos0 = cats[0].getWorldPos();
      const pos1 = cats[1].getWorldPos();
      envT = effectiveT;
      envBase.locked = seasonLocked;
      envBase.thaw = uniforms.uThaw.value;
      envBase.lure = activeLure;
      envBase.wand = wandState.active ? wandState : null;
      envBase.cam = _camAxes;
      if (hover.active && !wandState.active) {
        _hoverEnv.x = hover.x;
        _hoverEnv.z = hover.z;
        envBase.hover = _hoverEnv;
      } else {
        envBase.hover = null;
      }
      _otherPos[0][0] = pos1[0];
      _otherPos[0][1] = pos1[2];
      _otherPos[1][0] = pos0[0];
      _otherPos[1][1] = pos0[2];
      // 水潭：告诉每只猫同伴是不是在水里、围观中的同伴站在哪；锦鲤和漂浮物据此让开
      catEnvWhite.otherInPond = cats[1].isInPond();
      catEnvBlack.otherInPond = cats[0].isInPond();
      _peekExit[0][0] = pos1[0];
      _peekExit[0][1] = pos1[2];
      _peekExit[1][0] = pos0[0];
      _peekExit[1][1] = pos0[2];
      catEnvWhite.pondExit = cats[1].getMode() === "pond_peek" ? _peekExit[0] : null;
      catEnvBlack.pondExit = cats[0].getMode() === "pond_peek" ? _peekExit[1] : null;
      pond.setSwim(catEnvWhite.otherInPond, catEnvBlack.otherInPond);

      const white = cats[0].update(effectiveT, stepDt, animT, catEnvWhite);
      const black = cats[1].update(effectiveT, stepDt, animT, catEnvBlack);
      uniforms.uCats.value.set(...white, ...black);

      const attract = hover.active && effectiveT < 11.4 ? [hover.x, hover.z] : null;
      flies.update(
        effectiveT,
        [(white[0] + black[0]) / 2, (white[1] + black[1]) / 2],
        animT,
        attract,
        stepDt,
        uniforms.uThaw.value
      );
      updateTrail(effectiveT, [white, black]);
      ending.setHeight(tree.viewport.value.y);
      ending.update(effectiveT, animT, stepDt, !activeFrame);

      // 保持世界始终明亮可交互，不再在尾声黑屏淡出
      stage.renderer.toneMappingExposure = 0.98;
    }
  };
}

export const seasonsSubject = {
  name: "seasons",
  title: "四季轮盘",
  defaultPalette: "seasons",
  palettes: { seasons: palette },
  minDuration: DURATION,
  previewAt: 2.85,
  TL,
  stage: { fov: 33, fovPortrait: 56, bloom: [0.23, 0.32, 0.96] },
  create
};
