// Ysystem3 — constantes y definiciones del sistema
import { t } from "./i18n.mjs";

export const ATTRIBUTES = {
  car: { key: "car" },
  des: { key: "des" },
  fue: { key: "fue" },
  int: { key: "int" },
  per: { key: "per" }
};

export const SKILLS = {
  atletismo: { attr: "des" },
  auxilio: { attr: "int" },
  conducir: { attr: "des" },
  conversacion: { attr: "car" },
  cultura: { attr: "int" },
  entorno: { attr: "per" },
  fuerza_bruta: { attr: "fue" },
  idioma_1: { attr: "int" },
  idioma_2: { attr: "int" },
  informacion: { attr: "int" },
  intimidacion: { attr: "car" },
  lucha: { attr: "des" },
  mecanica: { attr: "int" },
  memoria: { attr: "int" },
  observacion: { attr: "per" },
  ocultacion: { attr: "des" },
  oido: { attr: "per" },
  psicologia: { attr: "per" },
  punteria: { attr: "per" },
  rastreo: { attr: "per" },
  seduccion: { attr: "car" },
  sigilo: { attr: "des" },
  simulacion: { attr: "car" },
  supervivencia: { attr: "per" }
};

// Agrupación de habilidades por atributo (para la hoja de PJ)
export const SKILL_GROUPS = [
  { key: "des_fue", skills: ["atletismo", "conducir", "lucha", "ocultacion", "sigilo", "fuerza_bruta"] },
  { key: "car", skills: ["conversacion", "intimidacion", "seduccion", "simulacion"] },
  { key: "int", skills: ["auxilio", "cultura", "idioma_1", "idioma_2", "informacion", "mecanica", "memoria"] },
  { key: "per", skills: ["entorno", "observacion", "oido", "psicologia", "punteria", "rastreo", "supervivencia"] }
];

export const PNJ_SKILLS = ["atletismo", "fuerza_bruta", "lucha", "punteria"];

export const ARMA_ATAQUE_OPTIONS = ["lucha", "punteria"];
export const ARMA_BONIF_OPTIONS = ["media_fue", "fue", "fue15", "per"];
export const PROTECCION_TIPO_OPTIONS = ["armadura", "escudo"];
export const PODER_ATRIBUTO_OPTIONS = ["car", "des", "fue", "int", "per"];

/* ------------------------------------------------------------------ etiquetas traducidas */

export function attrLabel(key) {
  return t(`Attributes.${key}.label`);
}

export function attrAbbr(key) {
  return t(`Attributes.${key}.abbr`);
}

export function skillLabel(key) {
  return t(`Skills.${key}`);
}

export function skillGroupTitle(key) {
  return t(`SkillGroups.${key}`);
}

export function armaAtaqueLabel(ataque) {
  return t(`Options.Attack.${ataque === "punteria" ? "punteria" : "lucha"}`);
}

export function armaBonifLabel(bonif) {
  const key = `Options.Bonus.${bonif}`;
  const value = t(key);
  return value === key ? bonif : value;
}

export function proteccionTipoLabel(tipo) {
  return t(`Options.Protection.${tipo === "escudo" ? "escudo" : "armadura"}`);
}

export function poderAtributoLabel(key) {
  return t(`Options.AttributeOption.${key}`);
}

// Habilidades que sufren la penalización por armadura/escudo (DES y FUE)
export const ARMOR_PENALTY_ATTRS = new Set(["des", "fue"]);

/**
 * Penalización en dados por pérdida de Salud:
 *  -1D si baja de 11, -2D si baja de 7, -3D si baja de 4.
 */
export function saludPenalty(saludValue) {
  const v = Number(saludValue) || 0;
  if (v <= 0) return 0;
  if (v < 4) return 3;
  if (v < 7) return 2;
  if (v < 11) return 1;
  return 0;
}

/** Bonificador de daño según el tipo de arma y los atributos del actor */
export function armaBonifDano(bonif, attrs) {
  const fue = Number(attrs.fue) || 0;
  const per = Number(attrs.per) || 0;
  switch (bonif) {
    case "media_fue": return Math.floor(fue / 2);
    case "fue": return fue;
    case "fue15": return Math.floor(fue * 1.5);
    case "per": return per;
    default: return 0;
  }
}

/** Daño fijo total de un arma: daño base + bonificador de atributo */
export function armaDanoTotal(arma, attrs) {
  return (Number(arma?.dano_base) || 0) + armaBonifDano(arma?.bonif, attrs);
}

/** ¿El arma es de fuego? (se ataca con Puntería y el daño fijo de arma de fuego es 7, 11, 15...) */
export function armaEsFuego(arma) {
  return arma?.ataque === "punteria" && (Number(arma?.dano_base) || 0) >= 7;
}

/** Máximo de proezas gastables en daño: 2 (cuerpo a cuerpo / distancia no fuego) o 3 (armas de fuego) */
export function maxProezasDano(arma) {
  return armaEsFuego(arma) ? 3 : 2;
}

/** Dados de daño por cada dado sacrificado al apuntar: ×2 en ataques a distancia, ×1 en cuerpo a cuerpo */
export function apuntarMultiplicador(arma) {
  return arma?.ataque === "punteria" ? 2 : 1;
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
