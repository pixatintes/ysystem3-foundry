// Ysystem3 — internacionalización (Català / Español)
// Los diccionarios están en lang/ca.json y lang/es.json bajo la clave raíz "YSYSTEM3".

export const LANGUAGES = [
  { value: "ca", label: "Català" },
  { value: "es", label: "Español" }
];
export const DEFAULT_LANGUAGE = "ca";
const PREFIX = "YSYSTEM3";
const SYSTEM_ID = "ysystem3";

const dictionaries = {};
let activeLang = DEFAULT_LANGUAGE;
let loaded = false;
let resolveReady;
const ready = new Promise(resolve => { resolveReady = resolve; });

function lookup(dict, key) {
  if (!dict) return undefined;
  return key.split(".").reduce((obj, part) => (obj && typeof obj === "object" ? obj[part] : undefined), dict);
}

function deepMerge(target, source) {
  if (!source || typeof source !== "object") return target;
  for (const [k, v] of Object.entries(source)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if (!target[k] || typeof target[k] !== "object") target[k] = {};
      deepMerge(target[k], v);
    } else {
      target[k] = v;
    }
  }
  return target;
}

async function fetchDictionary(lang) {
  try {
    const path = `systems/${SYSTEM_ID}/lang/${lang}.json`;
    const url = foundry.utils.getRoute ? foundry.utils.getRoute(path) : `/${path}`;
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = await response.json();
    return json?.[PREFIX] ?? null;
  } catch (err) {
    console.warn(`Ysystem3 | No se ha podido cargar el idioma "${lang}"`, err);
    return null;
  }
}

function getSettingLanguage() {
  try {
    return game.settings.get(SYSTEM_ID, "language") || DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function getLanguage() {
  return activeLang;
}

/**
 * Activa un idioma y fusiona su diccionario en las traducciones de Foundry para que
 * localize()/format() y las etiquetas nativas (tipos de Actor, ajustes, hoja) funcionen.
 */
export function applyLanguage(lang) {
  activeLang = dictionaries[lang] ? lang : (dictionaries[DEFAULT_LANGUAGE] ? DEFAULT_LANGUAGE : (Object.keys(dictionaries)[0] ?? DEFAULT_LANGUAGE));
  const dict = dictionaries[activeLang];
  if (dict) game.i18n.translations[PREFIX] = deepMerge({}, dict);
  return activeLang;
}

export async function loadTranslations() {
  const results = await Promise.all(LANGUAGES.map(l => fetchDictionary(l.value)));
  LANGUAGES.forEach((l, i) => { if (results[i]) dictionaries[l.value] = results[i]; });
  loaded = true;
  applyLanguage(getSettingLanguage());
  resolveReady(activeLang);
  return activeLang;
}

/** Promesa que se resuelve cuando los diccionarios ya están cargados y aplicados. */
export function whenReady() {
  return loaded ? Promise.resolve(activeLang) : ready;
}

/**
 * Traduce una clave (sin el prefijo YSYSTEM3.) y sustituye los marcadores {nombre}.
 * @param {string} key
 * @param {object} [data]
 * @returns {string}
 */
export function t(key, data = {}) {
  let value = lookup(dictionaries[activeLang], key);
  if (typeof value !== "string") value = lookup(dictionaries[DEFAULT_LANGUAGE], key);
  if (typeof value !== "string") value = lookup(dictionaries.es, key);
  if (typeof value !== "string") return key;
  if (data && typeof data === "object") {
    value = value.replace(/\{([^}]+)\}/g, (match, name) => (
      (name in data) && data[name] !== undefined && data[name] !== null ? String(data[name]) : match
    ));
  }
  return value;
}

/** Registra el helper de Handlebars {{ysT "Clave" param=valor}}. */
export function registerHelpers() {
  Handlebars.registerHelper("ysT", function (key, options) {
    const data = (options && typeof options === "object" && options.hash) ? options.hash : {};
    return t(key, data);
  });
  Handlebars.registerHelper("ysCat", function (key) {
    const k = { proezas: "Talentos.CatProezas", combate: "Talentos.CatCombate", mecanica: "Talentos.CatMecanica", social: "Talentos.CatSocial", especificos: "Talentos.CatEspecificos" }[key];
    return k ? t(k) : (key ?? "");
  });
}
