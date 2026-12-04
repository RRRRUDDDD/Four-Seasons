import { isMobileDevice } from "../ui/landscapeStage.js";
import { SEASON_TARGETS } from "../scene/constants.js";

export { SEASON_TARGETS };

export const DEFAULT_CONFIG = {
  palette: "seasons",
  aspect: "full", // full | auto | landscape | portrait
  quality: 0 // short-edge render size in px, 0 = adaptive up to 1080
};

export const SEASON_ORDER = ["spring", "summer", "autumn", "winter"];

export const SEASON_LABELS = {
  spring: "🌸 春 · 嫩芽初绽，蝴蝶纷飞",
  summer: "🌿 夏 · 绿荫深浓，萤火微光",
  autumn: "🍂 秋 · 金风拂柳，落叶漫盘",
  winter: "❄️ 冬 · 细雪星辰，双猫依偎"
};

export const SEASON_SHORT_LABELS = {
  spring: "🌸 春",
  summer: "🌿 夏",
  autumn: "🍂 秋",
  winter: "❄️ 冬 · 星辰"
};

export const MILESTONES = [5, 12, 22, 36];

export const WISH_PRESETS = ["岁岁平安", "四季与你", "猫肥家润", "星河长明", "所愿皆成"];

export const STATS_STORAGE_KEY = "four_seasons_stats_v1";

export function resolveRuntimeConfig(search = window.location.search) {
  const base = { ...DEFAULT_CONFIG, ...(window.PLAYER_CONFIG || {}) };
  const params = new URLSearchParams(search);
  const pick = (key, fallback) => (params.has(key) ? params.get(key) : fallback);

  const aspect = pick("aspect", base.aspect);
  const forceMobileLandscape = aspect !== "portrait";
  const mobile = isMobileDevice();
  const portrait =
    aspect === "portrait" ||
    ((aspect === "auto" || aspect === "full") && !(forceMobileLandscape && mobile) && window.innerHeight > window.innerWidth);
  const quality = Number(pick("quality", base.quality)) || 0;
  const blades = Number(pick("blades", 0)) || 0;
  const freezeAt = params.has("t") ? Number(params.get("t")) : null;

  return {
    palette: pick("palette", base.palette),
    aspect,
    portrait,
    forceMobileLandscape,
    quality,
    mobile,
    blades,
    freezeAt: Number.isFinite(freezeAt) ? freezeAt : null
  };
}
