import { DEFAULT_GAME_MODE, GAME_MODES, getModeDifficulty } from "./game-state.js";

const STORAGE_KEY = "goalkeeper-preferences-v2";
// Before the shoot-out became the default. Its mode and shoot-out difficulty
// are old defaults more often than choices, so only the rest carries over.
const OLD_STORAGE_KEY = "goalkeeper-preferences-v1";

function normalize(values) {
  return {
    mode: Object.hasOwn(GAME_MODES, values?.mode) ? values.mode : DEFAULT_GAME_MODE,
    timedDifficulty: getModeDifficulty("timed", values?.timedDifficulty),
    penaltyDifficulty: getModeDifficulty("penalty", values?.penaltyDifficulty),
    shootingDifficulty: getModeDifficulty("shooting", values?.shootingDifficulty),
    sound: typeof values?.sound === "boolean" ? values.sound : true,
    assist: typeof values?.assist === "boolean" ? values.assist : true,
  };
}

function readSaved(storage) {
  var saved = JSON.parse(storage?.getItem(STORAGE_KEY) || "null");
  if (saved) return saved;
  var old = JSON.parse(storage?.getItem(OLD_STORAGE_KEY) || "null");
  return old && { timedDifficulty: old.timedDifficulty, sound: old.sound, assist: old.assist };
}

export function readGamePreferences(windowRef) {
  var saved;
  try {
    saved = readSaved(windowRef?.localStorage);
  } catch {
    // Privacy settings or old, invalid storage must never prevent game startup.
  }
  var preferences = normalize(saved);
  var params = new URLSearchParams(windowRef?.location?.search || "");
  if (params.has("mode")) preferences.mode = normalize({ mode: params.get("mode") }).mode;
  if (params.has("difficulty")) {
    preferences[preferences.mode + "Difficulty"] = getModeDifficulty(preferences.mode, params.get("difficulty"));
  }
  return preferences;
}

export function saveGamePreferences(windowRef, preferences) {
  try {
    windowRef?.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalize(preferences)));
  } catch {
    // Settings still apply to the current session when storage is unavailable.
  }
}
