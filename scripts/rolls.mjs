// Ysystem3 — diálogos, tiradas, combate, iniciativa, magia, tarjetas y acciones de chat
import {
  ATTRIBUTES, SKILLS, ARMOR_PENALTY_ATTRS, clamp,
  armaDanoTotal, armaAtaqueLabel, armaBonifLabel,
  maxProezasDano, apuntarMultiplicador, armaEsFuego,
  attrAbbr, skillLabel, darkDelta, parseAge
} from "./config.mjs";
import { t, whenReady } from "./i18n.mjs";

const SYSTEM_ID = "ysystem3";
const CARD_TEMPLATE = "systems/ysystem3/templates/chat-card.hbs";
const NOTICE_TEMPLATE = "systems/ysystem3/templates/notice-card.hbs";
const DIALOG_OPTS = { rejectClose: false };

/* ========================================================================== */
/*  UTILIDADES                                                                 */
/* ========================================================================== */

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const fmtSigned = (n) => `${Number(n) >= 0 ? "+" : "−"}${Math.abs(Number(n) || 0)}`;
const isPJ = (actor) => actor?.type === "pj";
const proezasOf = (actor) => Math.max(0, Number(actor?.system?.proezas?.value) || 0);

function escapeAttr(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("\"", "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function diceResults(roll) {
  if (!roll?.dice?.length) return [];
  return roll.dice.flatMap(die => die.results.filter(r => r.active && !r.discarded).map(r => r.result));
}

function diceTokens(dice) {
  return (dice ?? []).map(value => ({ value, six: value === 6, one: value === 1 }));
}

export async function rollDice(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n <= 0) return { roll: null, dice: [] };
  const roll = new Roll(`${n}d6`);
  await roll.evaluate();
  return { roll, dice: diceResults(roll) };
}

function diceRowValue(dice) {
  const sum = dice.reduce((a, b) => a + b, 0);
  return dice.length > 0 ? `${dice.length}D6 → [${dice.join(", ")}] = ${sum}` : "0D6 = 0";
}

export async function resolveActorByUuid(uuid) {
  if (!uuid) return null;
  try {
    const doc = await fromUuid(uuid);
    if (!doc) return null;
    return doc.documentName === "Actor" ? doc : (doc.actor ?? null);
  } catch { return null; }
}

async function resolveActor(state) {
  if (!state) return null;
  return game.actors?.get(state.actorId) ?? await resolveActorByUuid(state.actorUuid);
}

async function setStatusSafe(actor, statusId, active = true) {
  if (!actor) return false;
  try {
    await actor.toggleStatusEffect(statusId, { active });
    return true;
  } catch (err) {
    console.warn(`Ysystem3 | No se pudo ${active ? "aplicar" : "quitar"} el estado ${statusId}`, err);
    return false;
  }
}

function hasStatus(actor, statusId) {
  return !!actor?.statuses?.has?.(statusId);
}

/* ========================================================================== */
/*  AJUSTE DE DIFICULTAD (DC)                                                  */
/* ========================================================================== */

export function getDC() {
  try {
    const value = Number(game.settings.get(SYSTEM_ID, "dc"));
    return Number.isFinite(value) && value > 0 ? value : 10;
  } catch {
    return 10;
  }
}

export async function saveDC(dc) {
  const value = Number(dc);
  if (!Number.isFinite(value) || value <= 0) return;
  try { await game.settings.set(SYSTEM_ID, "dc", value); } catch { /* jugador sin permisos: se ignora */ }
}

/** La proesa per crític automàtica és configurable; si no, el DJ la lliura des de la targeta. */
export function critProezaAutomatica() {
  try { return game.settings.get(SYSTEM_ID, "critProezaAutomatica") !== false; } catch { return true; }
}

/* ========================================================================== */
/*  DIÁLOGOS                                                                   */
/* ========================================================================== */

function buildDialogContent(fields) {
  let html = '<div class="ys-dialog">';
  let openGroup = false;
  const closeGroup = () => { if (openGroup) { html += "</div>"; openGroup = false; } };
  const dis = (f) => f.disabled ? " disabled" : "";
  for (const f of fields) {
    if (f.type === "header") { closeGroup(); html += `<h4 class="ys-dialog-header">${escapeAttr(f.label)}</h4>`; continue; }
    if (f.type === "note") { closeGroup(); html += `<p class="ys-dialog-note">${f.label}</p>`; continue; }
    if (f.type === "raw") { closeGroup(); html += f.html; continue; }
    html += `<div class="form-group ys-dialog-field${f.type === "checkbox" ? " ys-check" : ""}">`;
    if (f.type === "checkbox") {
      html += `<label><input type="checkbox" name="${f.name}" ${f.value ? "checked" : ""}${dis(f)}/> ${escapeAttr(f.label)}</label>`;
    } else if (f.type === "number") {
      html += `<label>${escapeAttr(f.label)}</label><input type="number" name="${f.name}" value="${escapeAttr(f.value ?? 0)}" step="${f.step ?? 1}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""}${dis(f)}/>`;
    } else if (f.type === "select") {
      const selClass = f.className ? ` class="${escapeAttr(f.className)}"` : "";
      const opts = (f.options ?? []).map(o => {
        const optClass = o.className ? ` class="${escapeAttr(o.className)}"` : "";
        const optTone = o.tone ? ` data-tone="${escapeAttr(o.tone)}"` : "";
        return `<option value="${escapeAttr(o.value)}"${optClass}${optTone} ${String(o.value) === String(f.value) ? "selected" : ""}>${escapeAttr(o.label)}</option>`;
      }).join("");
      html += `<label>${escapeAttr(f.label)}</label><select name="${f.name}"${selClass}${dis(f)}>${opts}</select>`;
    } else {
      html += `<label>${escapeAttr(f.label)}</label><input type="text" name="${f.name}" value="${escapeAttr(f.value ?? "")}"${dis(f)}/>`;
    }
    html += "</div>";
  }
  closeGroup();
  html += "</div>";
  return html;
}

/**
 * Al enfocar o hacer clic en un campo numérico, selecciona todo su contenido para que
 * escribir sustituya el valor (evita que al teclear "4" sobre un "0" quede "40").
 * @param {HTMLElement} root
 */
export function enhanceNumberInputs(root) {
  if (!root) return;
  for (const input of root.querySelectorAll('input[type="number"]')) {
    if (input.dataset.ysSelect === "1") continue;
    input.dataset.ysSelect = "1";
    let justFocused = false;
    input.addEventListener("focus", () => { justFocused = true; input.select(); });
    input.addEventListener("click", () => { if (justFocused) { justFocused = false; input.select(); } });
    input.addEventListener("blur", () => { justFocused = false; });
  }
}

function bindDialogAdjustments(fields, form) {
  for (const f of fields) {
    if (f.type !== "checkbox" || !f.adjusts) continue;
    const chk = form?.elements?.namedItem(f.name);
    const target = form?.elements?.namedItem(f.adjusts);
    if (!chk || !target) continue;
    const delta = Number(f.adjust) || 0;
    chk.addEventListener("change", () => {
      const current = Number(target.value) || 0;
      target.value = String(current + (chk.checked ? delta : -delta));
      // Avisar els selectors (p. ex. el de dificultat) perquè actualitzin el seu to/color
      target.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
}

export async function openRollDialog({ title, fields, okLabel = t("Dialog.Roll"), onRender = null, width = 460 }) {
  const content = buildDialogContent(fields);
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title },
    position: { width },
    content,
    render: (_event, dialog) => {
      const form = dialog.element?.querySelector("form") ?? dialog.form ?? dialog.element;
      enhanceNumberInputs(dialog.element);
      bindDialogAdjustments(fields, form);
      bindDifficultySelects(dialog.element);
      if (onRender) { try { onRender(dialog, form); } catch (err) { console.warn("Ysystem3 | Error en onRender del diálogo", err); } }
    },
    buttons: [
      {
        action: "ok", label: okLabel, icon: "fa-solid fa-dice-d6", default: true,
        callback: (event, button) => {
          const form = button.form;
          const out = {};
          for (const f of fields) {
            if (f.type === "header" || f.type === "note" || f.type === "raw") continue;
            const el = form?.elements?.namedItem(f.name);
            if (!el) continue;
            if (f.type === "checkbox") out[f.name] = !!el.checked;
            else if (f.type === "number") out[f.name] = el.value === "" ? 0 : Number(el.value);
            else out[f.name] = el.value;
          }
          return out;
        }
      },
      { action: "cancel", label: t("Dialog.Cancel"), icon: "fa-solid fa-xmark" }
    ],
    ...DIALOG_OPTS
  });
  return (result && typeof result === "object") ? result : null;
}

/* ========================================================================== */
/*  TARJETAS DE CHAT Y BOTONES                                                 */
/* ========================================================================== */

export function chatButtons(buttons = []) {
  const list = buttons.filter(Boolean);
  if (!list.length) return "";
  return list.map(b => {
    const data = Object.entries(b.data ?? {}).filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => ` data-${k}="${escapeAttr(v)}"`).join("");
    return `<button type="button" class="ys-chat-btn ${b.cls ?? "ys-btn-dmg"}" data-ys-action="${escapeAttr(b.action)}"${data} title="${escapeAttr(b.title ?? b.label ?? "")}"><i class="fa-solid ${b.icon ?? "fa-dice-d6"}"></i> ${esc(b.label ?? "")}</button>`;
  }).join("");
}

async function sendCard(actor, cardData, roll = null, flags = {}, messageOptions = {}) {
  const content = await foundry.applications.handlebars.renderTemplate(CARD_TEMPLATE, cardData);
  if (roll && game.dice3d) {
    try { await game.dice3d.showForRoll(roll, game.user, true); } catch { /* sin Dice So Nice */ }
  }
  const speaker = foundry.documents.ChatMessage.implementation.getSpeaker({ actor });
  const messageData = { speaker, content, flags: { [SYSTEM_ID]: flags } };
  const CM = foundry.documents.ChatMessage.implementation;
  if (roll) {
    messageData.rolls = [roll.toJSON()];
    try {
      const mode = messageOptions?.rollMode ?? game.settings.get("core", "rollMode");
      return await CM.create(CM.applyRollMode(messageData, mode));
    } catch { /* fallback abajo */ }
  }
  if (messageOptions?.rollMode) {
    try { return await CM.create(CM.applyRollMode(messageData, messageOptions.rollMode)); } catch { /* fallback abajo */ }
  }
  return CM.create(messageData);
}

export async function sendNotice(actor, data, flags = {}) {
  const content = await foundry.applications.handlebars.renderTemplate(NOTICE_TEMPLATE, data);
  const speaker = actor ? foundry.documents.ChatMessage.implementation.getSpeaker({ actor }) : {};
  return foundry.documents.ChatMessage.implementation.create({
    speaker,
    content,
    flags: { [SYSTEM_ID]: { type: "notice", ...flags } }
  });
}

async function refreshCardMessage(message, cardData, flags) {
  const content = await foundry.applications.handlebars.renderTemplate(CARD_TEMPLATE, cardData);
  return message.update({ content, flags: { [SYSTEM_ID]: flags } });
}

/* ========================================================================== */
/*  RESULTADOS                                                                 */
/* ========================================================================== */

function outcomeData({ dice, total, dc, allowCrit = true }) {
  const sixes = dice.filter(v => v === 6).length;
  const isCrit = allowCrit && sixes >= 2;
  // La repetició amb proesa només impedeix el crític; la pífia continua sent possible.
  const isPifia = dice.length > 0 && dice.every(v => v === 1);
  const result = { isCrit, isPifia, sixes, ones: dice.filter(v => v === 1).length, outcome: "", outcomeClass: "" };
  if (isPifia) {
    result.outcome = t("Outcomes.pifia");
    result.outcomeClass = "pifia";
  } else if (isCrit) {
    result.outcome = t("Outcomes.critico");
    result.outcomeClass = "critico";
  } else if (dc !== null && dc !== undefined && total >= Number(dc)) {
    result.outcome = t("Outcomes.exito");
    result.outcomeClass = "exito";
  } else if (dc !== null && dc !== undefined) {
    result.outcome = t("Outcomes.fallo");
    result.outcomeClass = "fallo";
  }
  return result;
}

/* ========================================================================== */
/*  NOTAS Y FILAS COMUNES                                                      */
/* ========================================================================== */

function resourcesNote(actor) {
  const sys = actor.system;
  const poder = Number(sys.poder?.value) || 0;
  const poderPart = `${poder}${poder <= 0 ? ` (${t("Dialog.PoderZeroShort")})` : ""}`;
  if (isPJ(actor)) {
    const proezas = proezasOf(actor);
    return t("Dialog.ResourcesNotePJ", {
      proezas, max: sys.derived.proezasMax,
      recuerdo: sys.recuerdo_usado ? t("Dialog.RecuerdoSpentShort") : t("Dialog.RecuerdoAvailable"),
      poder: poderPart
    });
  }
  return t("Dialog.ResourcesNotePNJ", { poder: poderPart });
}

function proezaField(actor, labelKey) {
  const has = isPJ(actor) && proezasOf(actor) >= 1;
  const why = has ? "" : ` — ${t(isPJ(actor) ? "Dialog.NoProezas" : "Dialog.PNJNoProezas")}`;
  return { type: "checkbox", name: "proeza", label: t(labelKey) + why, value: false, disabled: !has };
}

function recuerdoField(actor) {
  const can = isPJ(actor) && !actor.system.recuerdo_usado;
  const why = can ? "" : ` — ${t(isPJ(actor) ? "Dialog.RecuerdoSpentShort" : "Dialog.PNJNoRecuerdo")}`;
  return { type: "checkbox", name: "recuerdo", label: t("Dialog.Recuerdo") + why, value: false, disabled: !can };
}

// Versiones públicas para mechanics.mjs (diálogos de acciones de combate)
export const resourcesNoteFor = (actor) => resourcesNote(actor);
export const proezaFieldFor = (actor, labelKey) => proezaField(actor, labelKey);
export const recuerdoFieldFor = (actor) => recuerdoField(actor);

/** Opcions vàlides de col·laboradors (acció combinada): 0–5, +2 cadascun fins a +10. */
function collaboratorOptions() {
  const options = [{ value: "0", label: t("Dialog.CollaboratorsNone") }];
  for (let count = 1; count <= 5; count++) {
    options.push({
      value: String(count),
      label: t(count === 1 ? "Dialog.CollaboratorsOne" : "Dialog.CollaboratorsMany", { count, bonus: count * 2 })
    });
  }
  return options;
}

export function collaboratorFieldFor(labelKey, value = 0) {
  const normalized = String(clamp(Math.floor(Number(value) || 0), 0, 5));
  return { type: "select", name: "ayuda", label: t(labelKey), value: normalized, options: collaboratorOptions() };
}

/** Escala de dificultat 5–25 amb trams i colors (el tram mitjà queda neutre/blanc). */
const DIFFICULTY_BANDS = [
  { min: 5, max: 6, tone: "very-easy", label: "Difficulty.VeryEasy" },
  { min: 7, max: 8, tone: "easy", label: "Difficulty.Easy" },
  { min: 9, max: 10, tone: "medium", label: "Difficulty.Medium" },
  { min: 11, max: 13, tone: "challenging", label: "Difficulty.Challenging" },
  { min: 14, max: 17, tone: "hard", label: "Difficulty.Hard" },
  { min: 18, max: 21, tone: "very-hard", label: "Difficulty.VeryHard" },
  { min: 22, max: 25, tone: "extreme", label: "Difficulty.Extreme" }
];

function difficultyBand(value) {
  return DIFFICULTY_BANDS.find(b => value >= b.min && value <= b.max) ?? null;
}

export function difficultyFieldFor(name, labelKey, value = getDC(), extraValue = null) {
  let current = Number(value);
  current = Number.isFinite(current) && current > 0 ? Math.floor(current) : Math.max(1, Math.floor(Number(getDC()) || 10));
  const values = new Set();
  for (let v = 5; v <= 25; v++) values.add(v);
  // Si un valor antic (DC desat o dificultat d'un poder) cau fora de 5–25, s'afig perquè no es trenque res
  if (current < 5 || current > 25) values.add(current);
  const extra = Number(extraValue);
  if (Number.isFinite(extra) && extra > 0 && (extra < 5 || extra > 25)) values.add(Math.floor(extra));
  const options = Array.from(values).sort((a, b) => a - b).map(v => {
    const band = difficultyBand(v);
    const tone = band?.tone ?? "medium";
    return {
      value: String(v),
      label: band ? `${v} · ${t(band.label)}` : `${v}`,
      className: `ys-diff-opt ys-diff-${tone}`,
      tone
    };
  });
  return { type: "select", name, label: t(labelKey), value: String(current), options, className: "ys-difficulty-select" };
}

export function bindDifficultySelects(root) {
  if (!root) return;
  for (const sel of root.querySelectorAll("select.ys-difficulty-select")) {
    const update = () => {
      const opt = sel.selectedOptions?.[0] ?? sel.options?.[sel.selectedIndex];
      sel.dataset.tone = opt?.dataset?.tone ?? "medium";
    };
    sel.addEventListener("change", update);
    update();
  }
}

function helpDiceOptions() {
  return Array.from({ length: 6 }, (_, n) => ({ value: String(n), label: `${n}D` }));
}

export function helpDiceFieldFor(value = 0) {
  const normalized = String(clamp(Math.floor(Number(value) || 0), 0, 5));
  return { type: "select", name: "ayudaDados", label: t("Dialog.HelpDice"), value: normalized, options: helpDiceOptions() };
}

function declaredDiceOptions() {
  return Array.from({ length: 6 }, (_, n) => ({ value: String(n), label: n === 0 ? "0" : `${n}D` }));
}

export function declaredDiceFieldFor(name, labelKey, value = 0) {
  const normalized = String(clamp(Math.floor(Number(value) || 0), 0, 5));
  return { type: "select", name, label: t(labelKey), value: normalized, options: declaredDiceOptions() };
}

function penaltyDiceOptions() {
  return Array.from({ length: 6 }, (_, n) => ({ value: String(n), label: n === 0 ? "0" : `−${n}D` }));
}

export function penaltyDiceFieldFor(labelKey, value = 0) {
  const normalized = String(clamp(Math.floor(Number(value) || 0), 0, 5));
  return { type: "select", name: "penExtra", label: t(labelKey), value: normalized, options: penaltyDiceOptions() };
}

function modifierOptions() {
  const options = [];
  for (let n = -10; n <= 10; n++) {
    options.push({ value: String(n), label: n > 0 ? `+${n}` : (n < 0 ? `−${Math.abs(n)}` : "0") });
  }
  return options;
}

export function modifierFieldFor(labelKey = "Dialog.OtherMods", value = 0) {
  const normalized = String(clamp(Math.trunc(Number(value) || 0), -10, 10));
  return { type: "select", name: "bonus", label: t(labelKey), value: normalized, options: modifierOptions() };
}

/** Nota HTML con los dados base, el atributo y las penalizaciones (habilidad y ataque) */
function diceSummaryNote(actor, skillKey, armorPen) {
  const meta = SKILLS[skillKey];
  const sys = actor.system;
  const d = sys.derived;
  const attr = attrAbbr(meta.attr);
  const value = Number(sys.attributes[meta.attr]) || 0;
  const baseDice = Number(sys.skills?.[skillKey]) || 0;
  let note = t("Dialog.Skill.NoteBase", { label: skillLabel(skillKey), attr, dice: baseDice, value: fmtSigned(value) });
  note += t("Dialog.Skill.NotePenSalud", { pen: d.penSalud });
  if (armorPen) note += t("Dialog.Skill.NotePenProt", { pen: armorPen });
  if (d.penPoder) note += t("Dialog.Skill.NotePenPoder", { pen: d.penPoder });
  note += t("Dialog.Skill.NoteMax");
  return note;
}

function appendRerollNotes(notes, actor, state) {
  if (state.rerolled === "proeza") notes.push(t("Card.Notes.RerollProeza"));
  else if (state.rerolled === "defectoGrave") notes.push(t("Card.Notes.RerollDefectGrave", { actor: actor.name }));
  else if (state.rerolled === "defectoLleu") notes.push(t("Card.Notes.RerollDefectLeve", { actor: actor.name }));
}

function rerollAllowed(state, outcomeClass, actor = null) {
  if (actor && !isPJ(actor)) return false;
  const failed = outcomeClass === "fallo" || outcomeClass === "pifia";
  if (!failed) return false;
  return state.rerolled !== "proeza" && state.rerolled !== "defectoGrave" && state.rerolled !== "defectoLleu";
}

function addRerollButton(buttons, state, outcomeClass, actor = null) {
  if (!rerollAllowed(state, outcomeClass, actor)) return;
  buttons.push({ action: "rerollProeza", label: t("Card.Buttons.RerollProeza"), icon: "fa-dice", cls: "ys-btn-roll", title: t("Card.Buttons.RerollProezaTitle") });
}

function addDefectButtons(buttons, actor, state, outcomeClass = "") {
  if (!["skill", "attack", "magic"].includes(state.kind) || !isPJ(actor)) return;
  if (outcomeClass === "critico" && !state.critProezaGranted && !critProezaAutomatica()) {
    buttons.push({ action: "grantCritProeza", label: t("Card.Buttons.GrantCritProeza"), icon: "fa-star", cls: "ys-btn-gm", title: t("Card.Buttons.GrantCritProezaTitle") });
  }
  buttons.push({ action: "defectGrave", label: t("Card.Buttons.DefectGrave"), icon: "fa-skull", cls: "ys-btn-gm", title: t("Card.Buttons.DefectGraveTitle") });
  if (!actor.system.defecto_leve_usado) {
    buttons.push({ action: "defectLeve", label: t("Card.Buttons.DefectLeve"), icon: "fa-clover", cls: "ys-btn-gm", title: t("Card.Buttons.DefectLeveTitle") });
  }
}

function canUserModifyActor(actor) {
  return !!actor && (actor.isOwner || game.user.isGM);
}

/* ========================================================================== */
/*  TIRADA DE HABILIDAD                                                        */
/* ========================================================================== */

export function defaultSkillDialogFields(actor, skillKey) {
  const meta = SKILLS[skillKey];
  const d = actor.system.derived;
  const armorPen = ARMOR_PENALTY_ATTRS.has(meta.attr) ? d.penProteccion : 0;
  const delta = darkDelta(skillKey);
  const fields = [
    { type: "note", label: diceSummaryNote(actor, skillKey, armorPen) },
    { type: "note", label: resourcesNote(actor) }
  ];
  if (delta) fields.push({ type: "checkbox", name: "foscor", label: t("Dialog.DarknessSkill", { delta: fmtSigned(delta) }), value: false, adjusts: "dc", adjust: delta });
  fields.push(
    difficultyFieldFor("dc", "Dialog.DC", getDC()),
    { type: "checkbox", name: "profesion", label: t("Dialog.IsProfession"), value: false },
    collaboratorFieldFor("Dialog.HelpersSkill"),
    helpDiceFieldFor(),
    proezaField(actor, "Dialog.SpendProezaNoCrit"),
    recuerdoField(actor),
    penaltyDiceFieldFor("Dialog.PenExtraGeneric"),
    modifierFieldFor("Dialog.OtherMods")
  );
  return fields;
}

export async function openSkillRoll(actor, skillKey) {
  if (!SKILLS[skillKey]) return null;
  const meta = SKILLS[skillKey];
  const title = t("Dialog.Skill.Title", { label: skillLabel(skillKey), attr: attrAbbr(meta.attr) });
  const opts = await openRollDialog({ title, fields: defaultSkillDialogFields(actor, skillKey) });
  if (!opts) return null;
  // El diàleg ja ha ajustat la DC amb la casella de foscor; no ho tornem a sumar.
  return rollSkill(actor, skillKey, { ...opts, dcAlreadyAdjusted: true });
}

export async function rollSkill(actor, skillKey, opts = {}) {
  const meta = SKILLS[skillKey];
  if (!meta) throw new Error(`Habilidad desconocida: ${skillKey}`);
  const sys = actor.system;
  const d = sys.derived;

  const delta = darkDelta(skillKey);
  const foscor = !!opts.foscor && delta !== 0;
  const foscorDelta = foscor ? delta : 0;
  // Des del diàleg la DC ja inclou l'ajust; des de l'API (sense marcador) cal aplicar-lo aquí.
  const dcBase = Number(opts.dc) > 0 ? Number(opts.dc) : getDC();
  const dc = Math.max(1, dcBase + (foscor && !opts.dcAlreadyAdjusted ? foscorDelta : 0));
  // No es desa la DC de cada tirada: cada nou diàleg torna a començar amb la DC base (10 per defecte)

  const baseDice = Number(sys.skills?.[skillKey]) || 0;
  const recuerdoReq = !!opts.recuerdo && isPJ(actor) && !sys.recuerdo_usado;
  // Recuerdo quan… i proeza són incompatibles: si tots dos estan marcats, només compta el Recuerdo.
  const proezaReq = !!opts.proeza && isPJ(actor) && proezasOf(actor) >= 1 && !recuerdoReq;
  const extraSource = recuerdoReq ? "recuerdo" : (proezaReq ? "proeza" : null);
  const extraDice = extraSource === "recuerdo" ? 2 : (extraSource === "proeza" ? 1 : 0);
  const helpDice = clamp(Math.max(0, Math.floor(Number(opts.ayudaDados) || 0)), 0, 5);
  const armorPen = ARMOR_PENALTY_ATTRS.has(meta.attr) ? d.penProteccion : 0;
  const penExtra = Math.max(0, Math.floor(Number(opts.penExtra) || 0));
  const penSalud = d.penSalud;
  const penPoder = d.penPoder || 0;
  const rawDice = baseDice + extraDice + helpDice - penSalud - armorPen - penExtra - penPoder;
  const diceCount = clamp(rawDice, 0, 5);
  const { roll, dice } = await rollDice(diceCount);

  const state = {
    kind: "skill", actorId: actor.id, actorUuid: actor.uuid, skillKey,
    opts: {
      dc, profesion: !!opts.profesion, ayuda: Math.max(0, Number(opts.ayuda) || 0),
      proeza: proezaReq, recuerdo: recuerdoReq, penExtra, bonus: Number(opts.bonus) || 0, foscor
    },
    dc, foscor, foscorDelta, rawDice,
    baseDice, extraDice, extraSource, helpDice, penSalud, armorPen, penExtra, penPoder,
    conflict: recuerdoReq && !!opts.proeza && isPJ(actor),
    dice, rerolled: null, critProezaGranted: false
  };

  // Efectos laterales de recursos
  if (proezaReq) await actor.update({ "system.proezas.value": Math.max(0, proezasOf(actor) - 1) });
  if (recuerdoReq) await actor.update({ "system.recuerdo_usado": true });

  let built = await skillCardData(actor, state);
  const critGranted = await grantCritProezaIfNeeded(actor, state, built);
  if (critGranted) built = await skillCardData(actor, state);

  const message = await sendCard(actor, built.cardData, roll, built.flags);
  return {
    total: built.computed.total, dice: [...state.dice], diceCount: state.dice.length, dc: state.dc,
    outcome: built.computed.outcome.outcome, outcomeClass: built.computed.outcome.outcomeClass,
    isCrit: built.computed.outcome.isCrit, isPifia: built.computed.outcome.isPifia, message
  };
}

async function skillCardData(actor, state) {
  const meta = SKILLS[state.skillKey];
  const attrKey = meta.attr;
  const sys = actor.system;
  const dice = state.dice ?? [];
  const diceCount = dice.length;
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const allowCrit = state.rerolled !== "proeza";
  const attrBonus = Number(sys.attributes[attrKey]) || 0;
  const profBonus = state.opts.profesion ? 3 : 0;
  const ayudaBonus = Math.min(10, Math.max(0, Number(state.opts.ayuda) || 0) * 2);
  const bonus = Number(state.opts.bonus) || 0;
  const total = diceSum + attrBonus + profBonus + ayudaBonus + bonus;
  const outcome = outcomeData({ dice, total, dc: state.dc, allowCrit });

  const notes = [];
  if (state.conflict) notes.push(t("Card.Notes.RecuerdoProezaConflict"));
  if (state.rawDice > 5) notes.push(t("Card.Notes.DiceCap5"));
  if (state.rawDice < 0) notes.push(t("Card.Notes.ZeroDice"));
  if (outcome.isPifia) notes.push(t("Card.Notes.PifiaSkill"));
  if (outcome.isCrit) notes.push(t("Card.Notes.CritSkill"));
  if (state.foscor) notes.push(t("Card.Notes.DarknessSkill", { delta: fmtSigned(state.foscorDelta), dc: state.dc }));
  appendRerollNotes(notes, actor, state);
  if (state.critProezaGranted) notes.push(t("Card.Notes.CritProeza", { actor: actor.name }));
  const pens = [];
  if (state.penSalud) pens.push(t("Card.Notes.PenSalud", { pen: state.penSalud }));
  if (state.armorPen) pens.push(t("Card.Notes.PenProt", { pen: state.armorPen }));
  if (state.penExtra) pens.push(t("Card.Notes.PenExtra", { pen: state.penExtra }));
  if (state.penPoder) pens.push(t("Card.Notes.PenPoder"));
  if (state.extraDice) pens.push(state.extraSource === "recuerdo" ? t("Card.Notes.RecuerdoBonus") : t("Card.Notes.ProezaBonus"));
  notes.unshift(...pens.map(p => t("Card.Notes.DiceMods", { mods: p })));
  if (state.helpDice > 0) notes.push(t("Card.Notes.HelpDice", { dice: state.helpDice }));

  const rows = [
    { label: t("Card.Rows.Dice"), value: diceRowValue(dice) },
    { label: t("Card.Rows.Attribute", { attr: attrAbbr(attrKey) }), value: fmtSigned(attrBonus) }
  ];
  if (profBonus) rows.push({ label: t("Card.Rows.Profession"), value: "+3" });
  if (ayudaBonus) rows.push({ label: t("Card.Rows.Help"), value: `+${ayudaBonus}` });
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: fmtSigned(bonus) });

  const buttons = [];
  addRerollButton(buttons, state, outcome.outcomeClass, actor);
  addDefectButtons(buttons, actor, state, outcome.outcomeClass);

  const cardData = {
    title: `${skillLabel(state.skillKey)} (${attrAbbr(attrKey)})`,
    actorName: actor.name, img: actor.img, total,
    dice: diceTokens(dice),
    outcome: outcome.outcome, outcomeClass: outcome.outcomeClass,
    dcLabel: `DC ${state.dc}`, rows, notes,
    chatActionsHtml: chatButtons(buttons)
  };
  const flags = { type: "skill", actorId: actor.id, actorUuid: actor.uuid, skill: state.skillKey, total, dc: state.dc, outcome: outcome.outcome, state };
  return { cardData, flags, computed: { total, outcome } };
}

/* ========================================================================== */
/*  TIRADAS DE RESISTENCIA                                                     */
/* ========================================================================== */

export function openResistanceRoll(actor, kind, preset = {}) {
  const isFisica = kind === "fisica";
  const label = t(isFisica ? "Sheet.ResistFisica" : "Sheet.ResistMental");
  const fields = [
    { type: "note", label: t(isFisica ? "Dialog.Resistance.NoteFisica" : "Dialog.Resistance.NoteMental", { label }) },
    { type: "note", label: resourcesNote(actor) }
  ];
  if (!isFisica) {
    fields.push({
      type: "select", name: "perdida", label: t("Dialog.Resistance.Loss"), value: preset.lossRange ?? "1-3",
      options: [
        { value: "1-3", label: t("Dialog.Resistance.Loss13") },
        { value: "4-5", label: t("Dialog.Resistance.Loss45") },
        { value: "6", label: t("Dialog.Resistance.Loss6") },
        { value: "7", label: t("Dialog.Resistance.Loss7") }
      ]
    });
  }
  fields.push(
    recuerdoField(actor),
    penaltyDiceFieldFor("Dialog.PenExtra"),
    modifierFieldFor("Dialog.OtherMods"),
    { type: "checkbox", name: "critOpcional", label: t("Dialog.Resistance.OptionalCrits"), value: false }
  );
  return openRollDialog({ title: t("Dialog.Resistance.Title", { label }), fields }).then(opts => {
    if (!opts) return null;
    return rollResistance(actor, kind, opts);
  });
}

export async function rollResistance(actor, kind, opts = {}) {
  const isFisica = kind === "fisica";
  const sys = actor.system;
  const d = sys.derived;
  const target = isFisica ? d.resFisica : d.resMental;
  const recuerdoReq = !!opts.recuerdo && isPJ(actor) && !sys.recuerdo_usado;
  const extraDice = recuerdoReq ? 2 : 0;
  const penExtra = Math.max(0, Math.floor(Number(opts.penExtra) || 0));
  const penSalud = isFisica ? d.penSalud : 0;
  const penPoder = d.penPoder || 0;
  const rawDice = 3 + extraDice - penSalud - penExtra - penPoder;
  const diceCount = clamp(rawDice, 0, 5);
  const { roll, dice } = await rollDice(diceCount);

  const state = {
    kind: "resistance", actorId: actor.id, actorUuid: actor.uuid, rkind: isFisica ? "fisica" : "mental",
    opts: {
      recuerdo: recuerdoReq, penExtra, bonus: Number(opts.bonus) || 0,
      critOpcional: !!opts.critOpcional, perdida: isFisica ? null : String(opts.perdida ?? "1-3")
    },
    rawDice, extraDice, penSalud, penExtra, penPoder, target,
    dice, rerolled: null, critProezaGranted: false, lastResolution: null, consequenceStatus: null
  };

  if (recuerdoReq) await actor.update({ "system.recuerdo_usado": true });

  const built = await resistanceCardData(actor, state);
  await applyResistanceEffects(actor, state, built.computed);
  const message = await sendCard(actor, built.cardData, roll, built.flags);
  return {
    total: built.computed.total, dice: [...state.dice], diceCount: state.dice.length,
    target, success: built.computed.success, outcome: built.computed.outcome.outcome,
    outcomeClass: built.computed.outcome.outcomeClass, message
  };
}

function crisisUnitForLoss(lossRange) {
  if (lossRange === "7") return { units: "weeks", n: 1 };
  if (lossRange === "6") return { units: "days", n: 1 };
  if (lossRange === "4-5") return { units: "hours", n: 1 };
  return { units: "minutes", n: 1 };
}

async function resistanceCardData(actor, state) {
  const isFisica = state.rkind === "fisica";
  const dice = state.dice ?? [];
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const bonus = Number(state.opts.bonus) || 0;
  const total = diceSum + bonus;
  const target = state.target;
  // La repetició amb proesa impedeix el crític, però no la pífia (regla opcional).
  const allowCritSpecial = !!state.opts.critOpcional && state.rerolled !== "proeza";
  const allowPifiaSpecial = !!state.opts.critOpcional;
  const sixes = dice.filter(v => v === 6).length;
  const ones = dice.filter(v => v === 1).length;
  const allOnes = dice.length > 0 && ones === dice.length;

  let special = null;
  if (allowCritSpecial && sixes >= 2) special = sixes >= 3 ? "crit3" : "crit2";
  else if (allowPifiaSpecial && allOnes && dice.length >= 2) special = dice.length >= 3 ? "pifia3" : "pifia2";

  let success;
  if (special === "crit2" || special === "crit3") success = true;
  else if (special === "pifia2" || special === "pifia3") success = false;
  else success = total >= target;

  // Tiradas adicionales necesarias (se guardan en el estado para que la tarjeta sea reproducible)
  if (special === "crit3" && state.critHealRoll === undefined) {
    const r = await rollDice(1);
    state.critHealRoll = r.dice[0] ?? 1;
  }
  if (!special && !success && !isFisica && !state.crisis) {
    const unit = crisisUnitForLoss(state.opts.perdida);
    const r = await rollDice(1);
    state.crisis = { roll: r.dice[0] ?? 1, units: unit.units };
  }

  let outcome, outcomeClass;
  if (special === "crit2" || special === "crit3") { outcome = t("Outcomes.critico"); outcomeClass = "critico"; }
  else if (special === "pifia2" || special === "pifia3") { outcome = t("Outcomes.pifia"); outcomeClass = "pifia"; }
  else { outcome = success ? t("Outcomes.supera") : t("Outcomes.fallaRes"); outcomeClass = success ? "exito" : "fallo"; }

  const resOutcome = { isCrit: special === "crit2" || special === "crit3", isPifia: special === "pifia2" || special === "pifia3", sixes, ones, outcome, outcomeClass };

  const notes = [];
  if (state.penSalud) notes.push(t("Card.Notes.PenSaludNote", { pen: state.penSalud }));
  if (state.penExtra) notes.push(t("Card.Notes.PenExtraNote", { pen: state.penExtra }));
  if (state.penPoder) notes.push(t("Card.Notes.PenPoderNote"));
  if (state.opts.recuerdo) notes.push(t("Card.Notes.RecuerdoBonusNote"));
  appendRerollNotes(notes, actor, state);

  // Consecuencia
  const label = isFisica ? t("Card.Rows.ResistFisicaLabel") : t("Card.Rows.ResistMentalLabel");
  if (special === "crit2") {
    notes.push(t(isFisica ? "Card.Notes.ResCritRF2" : "Card.Notes.ResCritRM2"));
  } else if (special === "crit3") {
    notes.push(t(isFisica ? "Card.Notes.ResCritRF3" : "Card.Notes.ResCritRM3", { roll: state.critHealRoll }));
  } else if (special === "pifia2") {
    notes.push(t(isFisica ? "Card.Notes.ResPifiaRF2" : "Card.Notes.ResPifiaRM2"));
  } else if (special === "pifia3") {
    notes.push(t(isFisica ? "Card.Notes.ResPifiaRF3" : "Card.Notes.ResPifiaRM3"));
  } else if (success) {
    notes.push(t(isFisica ? "Card.Notes.ResistFisicaSuccess" : "Card.Notes.ResistMentalSuccess"));
  } else if (isFisica) {
    notes.push(t("Card.Notes.ResistFisicaFail"));
  } else {
    notes.push(t("Card.Notes.ResistMentalFail"));
    if (state.crisis) {
      const unitLabel = t(`Prompts.Units_${state.crisis.units}`);
      notes.push(t("Card.Notes.CrisisDuration", { roll: state.crisis.roll, unit: unitLabel }));
    }
  }

  const rows = [
    { label: t("Card.Rows.Dice"), value: diceRowValue(dice) },
    { label: t("Card.Rows.ResistValue"), value: `${target}` }
  ];
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: fmtSigned(bonus) });

  const buttons = [];
  addRerollButton(buttons, state, outcomeClass, actor);

  const cardData = {
    title: label, actorName: actor.name, img: actor.img, total,
    dice: diceTokens(dice), outcome, outcomeClass,
    dcLabel: t("Card.Labels.TargetValue", { value: target }), rows, notes,
    chatActionsHtml: chatButtons(buttons)
  };
  const flags = { type: "resistance", actorId: actor.id, actorUuid: actor.uuid, kind: state.rkind, total, target, success, outcome, outcomeClass, state };
  return { cardData, flags, computed: { total, success, outcome: resOutcome, outcomeClass, special, crisis: state.crisis ?? null } };
}

/** Aplica estats y ajustes de Salud/Estabilidad derivados del resultado de una Resistencia (idempotente por firma). */
async function applyResistanceEffects(actor, state, computed) {
  const isFisica = state.rkind === "fisica";
  const special = computed.special;
  const res = computed.outcome;
  const sig = `${res.outcomeClass}:${special ?? ""}:${res.sixes}:${res.ones}`;
  if (state.lastResolution === sig) return;
  const prevSig = state.lastResolution;
  state.lastResolution = sig;

  // Al pasar de fallo a éxito en una repetición con proeza, retirar el estado de consecuencia
  const clearConsequence = async () => {
    if (state.consequenceStatus) {
      await setStatusSafe(actor, state.consequenceStatus, false);
      state.consequenceStatus = null;
    }
  };

  if (special === "crit2" || special === "crit3") {
    await clearConsequence();
    const amount = special === "crit3" ? Math.max(1, Number(state.critHealRoll) || 1) : 1;
    if (isFisica) {
      const max = Number(actor.system.salud?.max) || 0;
      const before = Number(actor.system.salud?.value) || 0;
      let after = before + amount; if (max > 0) after = Math.min(after, max);
      if (after !== before) { try { await actor.update({ "system.salud.value": after }); } catch { /* sin permiso */ } }
    } else {
      const max = Number(actor.system.estabilidad?.max) || 0;
      const before = Number(actor.system.estabilidad?.value) || 0;
      let after = before + amount; if (max > 0) after = Math.min(after, max);
      if (after !== before) { try { await actor.update({ "system.estabilidad.value": after }); } catch { /* sin permiso */ } }
    }
    return;
  }
  if (special === "pifia2") {
    // Dos unos: cae inconsciente y pierde 1 punto extra (tanto en RF como en RM)
    await setStatusSafe(actor, "unconscious", true);
    state.consequenceStatus = "unconscious";
    if (state.pifiaExtraApplied !== true) {
      state.pifiaExtraApplied = true;
      try {
        if (isFisica) {
          const v = Math.max(0, (Number(actor.system.salud?.value) || 0) - 1);
          await actor.update({ "system.salud.value": v });
        } else {
          const v = Math.max(0, (Number(actor.system.estabilidad?.value) || 0) - 1);
          await actor.update({ "system.estabilidad.value": v });
        }
      } catch { /* sin permiso */ }
    }
    return;
  }
  if (special === "pifia3") {
    await setStatusSafe(actor, "dead", true);
    state.consequenceStatus = "dead";
    return;
  }
  if (computed.success) {
    await clearConsequence();
    return;
  }
  // Fallo normal
  if (isFisica) {
    await setStatusSafe(actor, "unconscious", true);
    state.consequenceStatus = "unconscious";
  } else if (state.crisis) {
    await setStatusSafe(actor, "ys-crisis", true);
    state.consequenceStatus = "ys-crisis";
  }
  if (prevSig === null) { /* primera aplicación */ }
}

/* ========================================================================== */
/*  MAGIA / PSIONICA                                                           */
/* ========================================================================== */

const costeBasePorDC = (dc) => Number(dc) <= 8 ? 2 : (Number(dc) <= 12 ? 4 : 6);

function magicPowerSummary(actor, poder) {
  if (!poder) return t("Dialog.Magic.ManualSummary");
  const attr = attrAbbr(poder.atributo);
  const bonus = Number(actor.system.attributes[poder.atributo]) || 0;
  const costBase = costeBasePorDC(poder.dificultad);
  return t("Dialog.Magic.PowerSummary", {
    name: esc(poder.nombre || t("Dialog.Magic.UnnamedPower")), attr, bonus: fmtSigned(bonus),
    dc: poder.dificultad, base: costBase, extra: Number(poder.coste_extra) || 0,
    total: costBase + (Number(poder.coste_extra) || 0), poder: Number(actor.system.poder?.value) || 0
  });
}

export async function openMagicRoll(actor) {
  await whenReady();
  const sys = actor.system;
  if ((Number(sys.poder?.value) || 0) <= 0) { ui.notifications.warn(t("Notifications.NoPowerPoints")); return null; }
  const poderes = sys.poderes ?? [];
  const hasPoderes = poderes.length > 0;
  const first = hasPoderes ? poderes[0] : null;
  const targetToken = getTargetToken();
  const targetActor = targetToken?.actor ?? null;
  const fields = [
    { type: "note", label: t("Dialog.Magic.Note", { dice: Number(sys.magia) || 0 }) },
    { type: "note", label: resourcesNote(actor) },
    { type: "raw", html: `<p class="ys-dialog-note" id="ys-magic-dyn">${magicPowerSummary(actor, first)}</p>` }
  ];
  if (hasPoderes) {
    fields.push({ type: "select", name: "poder", label: t("Dialog.Magic.SelectPower"), value: "0", options: poderes.map((p, i) => ({ value: String(i), label: `${p.nombre || t("Dialog.Magic.UnnamedPower")} (DC ${p.dificultad})` })).concat([{ value: "-1", label: t("Dialog.Magic.NoPower") }]) });
  }
  fields.push(
    { type: "number", name: "dc", label: t("Dialog.Magic.DC"), value: first ? Number(first.dificultad) || 8 : getDC(), min: 1 },
    { type: "number", name: "bonusAtributo", label: t("Dialog.Magic.AttrBonus"), value: first ? Number(sys.attributes[first.atributo]) || 0 : 0 }
  );
  if (targetActor) {
    const d = targetActor.system.derived;
    fields.push({
      type: "select", name: "victimPassive", label: t("Dialog.Magic.VictimPassiveTarget", { target: targetToken.name }), value: "none",
      options: [
        { value: "none", label: t("Dialog.Magic.VictimNone") },
        { value: "agi", label: t("Dialog.Magic.VictimAgi", { value: d.agi }) },
        { value: "aplomo", label: t("Dialog.Magic.VictimAplomo", { value: d.aplomo }) },
        { value: "perspicacia", label: t("Dialog.Magic.VictimPerspicacia", { value: d.perspicacia }) }
      ]
    });
  } else {
    fields.push({ type: "number", name: "victimPassiveNum", label: t("Dialog.Magic.VictimPassive"), value: 0, min: 0 });
  }
  fields.push(
    proezaField(actor, "Dialog.SpendProeza"),
    recuerdoField(actor),
    penaltyDiceFieldFor("Dialog.PenExtra"),
    modifierFieldFor("Dialog.OtherMods")
  );

  const opts = await openRollDialog({
    title: t("Dialog.Magic.Title"), fields, width: 500,
    onRender: (dialog, form) => {
      const sel = form?.elements?.namedItem("poder");
      if (!sel) return;
      const dyn = dialog.element.querySelector("#ys-magic-dyn");
      const dcInput = form?.elements?.namedItem("dc");
      const bonInput = form?.elements?.namedItem("bonusAtributo");
      const update = () => {
        const idx = Number(sel.value);
        const poder = idx >= 0 ? poderes[idx] : null;
        if (dyn) dyn.innerHTML = magicPowerSummary(actor, poder);
        if (poder) {
          if (dcInput) dcInput.value = String(Number(poder.dificultad) || 8);
          if (bonInput) bonInput.value = String(Number(actor.system.attributes[poder.atributo]) || 0);
        } else {
          // Mode manual: no heretar la DC ni el bonificador de l'últim poder seleccionat
          if (dcInput) dcInput.value = String(getDC());
          if (bonInput) bonInput.value = "0";
        }
      };
      sel.addEventListener("change", update);
      update();
    }
  });
  if (!opts) return null;
  const out = {
    dc: opts.dc, bonusAtributo: opts.bonusAtributo,
    poderIndex: opts.poder !== undefined ? Number(opts.poder) : -1,
    victimPassive: opts.victimPassive ?? opts.victimPassiveNum ?? 0,
    proeza: opts.proeza, recuerdo: opts.recuerdo, penExtra: opts.penExtra, bonus: opts.bonus,
    // Capturar el mode i l'objectiu del diàleg perquè la tirada no depengui d'un canvi de selecció posterior
    manualTarget: !targetActor,
    targetId: targetActor ? (targetToken?.id ?? null) : null,
    targetActorUuid: targetActor?.uuid ?? null
  };
  return rollMagic(actor, out);
}

export async function rollMagic(actor, opts = {}) {
  const sys = actor.system;
  const d = sys.derived;
  if ((Number(sys.poder?.value) || 0) <= 0) { ui.notifications.warn(t("Notifications.NoPowerPoints")); return null; }

  const poderIndex = Number.isInteger(Number(opts.poderIndex)) && Number(opts.poderIndex) >= 0 ? Number(opts.poderIndex) : -1;
  const poder = poderIndex >= 0 ? (sys.poderes?.[poderIndex] ?? null) : null;
  const dc = Number(opts.dc) > 0 ? Number(opts.dc) : (poder ? Number(poder.dificultad) || 8 : getDC());
  const bonusAtributo = (opts.bonusAtributo !== undefined && opts.bonusAtributo !== null && opts.bonusAtributo !== "")
    ? Number(opts.bonusAtributo) || 0
    : (poder ? Number(sys.attributes[poder.atributo]) || 0 : 0);

  // Valor pasiu de la víctima. Respectar el mode capturat pel diàleg (manual o token concret)
  // en lloc de reconsultar la selecció actual de l'escena.
  const explicitManual = opts.manualTarget === true;
  const explicitTarget = opts.manualTarget === false && !!(opts.targetId || opts.targetActorUuid);
  let targetToken = null;
  let targetActor = null;
  if (!explicitManual) {
    if (explicitTarget) {
      targetToken = opts.targetId ? resolveTargetToken(opts.targetId) : null;
      targetActor = targetToken?.actor ?? (opts.targetActorUuid ? await resolveActorByUuid(opts.targetActorUuid) : null);
    } else {
      targetToken = getTargetToken();
      targetActor = targetToken?.actor ?? null;
    }
  }
  let passiveValue = 0; let passiveLabel = ""; let passiveKey = "none";
  const vp = opts.victimPassive;
  if (typeof vp === "string" && ["agi", "aplomo", "perspicacia"].includes(vp)) {
    passiveKey = vp;
    if (targetActor) passiveValue = Number(targetActor.system.derived?.[vp]) || 0;
    passiveLabel = t(`Dialog.Magic.Passive_${vp}`);
  } else if (Number(vp) > 0) {
    passiveKey = "value"; passiveValue = Number(vp); passiveLabel = t("Dialog.Magic.Passive_value");
  }
  const effectiveDc = Math.max(dc, passiveValue);

  // Coste de Poder
  const costBase = costeBasePorDC(dc);
  const costExtra = poder ? Number(poder.coste_extra) || 0 : 0;
  const costTotal = costBase + costExtra;
  const poderBefore = Number(sys.poder?.value) || 0;
  const poderAfter = Math.max(0, poderBefore - costTotal);

  const baseDice = Number(sys.magia) || 0;
  const recuerdoReq = !!opts.recuerdo && isPJ(actor) && !sys.recuerdo_usado;
  const proezaReq = !!opts.proeza && isPJ(actor) && proezasOf(actor) >= 1 && !recuerdoReq;
  const extraSource = recuerdoReq ? "recuerdo" : (proezaReq ? "proeza" : null);
  const extraDice = extraSource === "recuerdo" ? 2 : (extraSource === "proeza" ? 1 : 0);
  const penExtra = Math.max(0, Math.floor(Number(opts.penExtra) || 0));
  const penSalud = d.penSalud;
  const penPoder = d.penPoder || 0;
  const rawDice = baseDice + extraDice - penSalud - penExtra - penPoder;
  const diceCount = clamp(rawDice, 0, 5);
  const { roll, dice } = await rollDice(diceCount);
  // La Dificultat del poder (8/12/16) no ha de substituir la DC base recordada per a la resta de tirades

  const state = {
    kind: "magic", actorId: actor.id, actorUuid: actor.uuid,
    poderIndex: poder ? poderIndex : -1,
    poderName: poder?.nombre ?? "",
    opts: { dc, bonusAtributo, proeza: proezaReq, recuerdo: recuerdoReq, penExtra, bonus: Number(opts.bonus) || 0, victimKey: passiveKey },
    dc, effectiveDc, victimPassive: { key: passiveKey, value: passiveValue, label: passiveLabel },
    costBase, costExtra, costTotal, poderBefore, poderAfter,
    dano: poder ? Number(poder.dano) || 0 : 0,
    targetId: explicitManual ? null : (targetToken?.id ?? (explicitTarget ? (opts.targetId ?? null) : null)),
    targetActorUuid: explicitManual ? null : (targetActor?.uuid ?? (explicitTarget ? (opts.targetActorUuid ?? null) : null)),
    targetName: explicitManual ? null : (targetToken?.name ?? null),
    rawDice, baseDice, extraDice, extraSource, penSalud, penExtra, penPoder,
    conflict: recuerdoReq && !!opts.proeza && isPJ(actor),
    dice, rerolled: null, critProezaGranted: false, damageApplied: false
  };

  // Descontar Poder y recursos (independiente de éxito o fallo)
  if (proezaReq) await actor.update({ "system.proezas.value": Math.max(0, proezasOf(actor) - 1) });
  const baseUpdates = { "system.poder.value": poderAfter };
  if (recuerdoReq) baseUpdates["system.recuerdo_usado"] = true;
  await actor.update(baseUpdates);

  let built = await magicCardData(actor, state);
  const critGranted = await grantCritProezaIfNeeded(actor, state, built);
  if (critGranted) built = await magicCardData(actor, state);

  const message = await sendCard(actor, built.cardData, roll, built.flags);
  return {
    total: built.computed.total, dice: [...state.dice], diceCount: state.dice.length, dc: state.effectiveDc,
    outcome: built.computed.outcome.outcome, outcomeClass: built.computed.outcome.outcomeClass,
    isCrit: built.computed.outcome.isCrit, isPifia: built.computed.outcome.isPifia,
    cost: costTotal, poderAfter, message
  };
}

async function magicCardData(actor, state) {
  const dice = state.dice ?? [];
  const diceCount = dice.length;
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const allowCrit = state.rerolled !== "proeza";
  const attrBonus = Number(state.opts.bonusAtributo) || 0;
  const bonus = Number(state.opts.bonus) || 0;
  const total = diceSum + attrBonus + bonus;
  const outcome = outcomeData({ dice, total, dc: state.effectiveDc, allowCrit });
  // Compatibilitat amb targetes antigues que no tenien victimPassive desat a l'estat
  const victimPassive = state.victimPassive ?? { key: "none", value: 0, label: "" };

  const notes = [];
  notes.push(t("Card.Notes.PowerCostDetail", { total: state.costTotal, base: state.costBase, extra: state.costExtra, remaining: state.poderAfter }));
  if (state.poderAfter <= 0) notes.push(t("Card.Notes.PowerZero"));
  if (state.conflict) notes.push(t("Card.Notes.RecuerdoProezaConflict"));
  if (state.rawDice > 5) notes.push(t("Card.Notes.DiceCap5"));
  if (state.rawDice < 0) notes.push(t("Card.Notes.ZeroDice"));
  if (outcome.isPifia) notes.push(t("Card.Notes.PifiaSkill"));
  if (outcome.isCrit) notes.push(t("Card.Notes.CritSkill"));
  if (victimPassive.value > state.dc) notes.push(t("Card.Notes.MagicEffectiveDC", { eff: state.effectiveDc, dc: state.dc, label: victimPassive.label, value: victimPassive.value }));
  appendRerollNotes(notes, actor, state);
  if (state.critProezaGranted) notes.push(t("Card.Notes.CritProeza", { actor: actor.name }));
  const pens = [];
  if (state.penSalud) pens.push(t("Card.Notes.PenSalud", { pen: state.penSalud }));
  if (state.penExtra) pens.push(t("Card.Notes.PenExtra", { pen: state.penExtra }));
  if (state.penPoder) pens.push(t("Card.Notes.PenPoder"));
  if (state.extraDice) pens.push(state.extraSource === "recuerdo" ? t("Card.Notes.RecuerdoBonus") : t("Card.Notes.ProezaBonus"));
  notes.unshift(...pens.map(p => t("Card.Notes.DiceMods", { mods: p })));

  const rows = [
    { label: t("Card.Rows.Dice"), value: diceRowValue(dice) },
    { label: t("Card.Rows.PowerAttr"), value: fmtSigned(attrBonus) }
  ];
  if (state.poderIndex >= 0) rows.push({ label: t("Card.Rows.Power"), value: state.poderName || "—" });
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: fmtSigned(bonus) });

  const dcLabel = victimPassive.value > state.dc
    ? t("Card.Labels.EffectiveDC", { eff: state.effectiveDc, dc: state.dc, label: victimPassive.label, value: victimPassive.value })
    : `DC ${state.dc}`;

  const buttons = [];
  const hit = outcome.outcomeClass === "exito" || outcome.outcomeClass === "critico";
  const hasTarget = !!state.targetActorUuid;
  if (hit && !state.damageApplied && state.dano > 0) {
    buttons.push({
      action: "applyPowerDamage",
      label: t(hasTarget ? "Card.Buttons.ApplyPowerDamage" : "Card.Buttons.RollPowerDamage", { dano: state.dano }),
      icon: "fa-fire", cls: "ys-btn-dmg",
      title: t(hasTarget ? "Card.Buttons.ApplyPowerDamageTitle" : "Card.Buttons.RollPowerDamageTitle")
    });
  }
  if (hit && state.dano > 0 && !hasTarget) notes.push(t("Card.Notes.MagicManualDamage"));
  addRerollButton(buttons, state, outcome.outcomeClass, actor);
  addDefectButtons(buttons, actor, state, outcome.outcomeClass);

  const title = state.poderName ? `${t("Card.Titles.Magic")} — ${state.poderName}` : t("Card.Titles.Magic");
  const cardData = {
    title, actorName: actor.name, img: actor.img, total,
    dice: diceTokens(dice), outcome: outcome.outcome, outcomeClass: outcome.outcomeClass,
    dcLabel, rows, notes, chatActionsHtml: chatButtons(buttons)
  };
  const flags = { type: "magic", actorId: actor.id, actorUuid: actor.uuid, total, dc: state.effectiveDc, outcome: outcome.outcome, state };
  return { cardData, flags, computed: { total, outcome } };
}

async function applyPowerDamageFromMessage(message) {
  const flags = message.flags?.[SYSTEM_ID];
  const state = flags?.state;
  if (!state || state.kind !== "magic") return;
  const actor = await resolveActor(state);
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  if (!canUserModifyActor(actor)) { ui.notifications.warn(t("Notifications.NotOwner")); return; }
  const built0 = await magicCardData(actor, state);
  const oc = built0.computed.outcome.outcomeClass;
  if (!(oc === "exito" || oc === "critico")) { ui.notifications.warn(t("Notifications.AttackNotHit")); return; }
  if (state.damageApplied) return;
  if (!(state.dano > 0)) { ui.notifications.warn(t("Notifications.PowerNoDamage")); return; }
  const hasTarget = !!state.targetActorUuid;
  if (!hasTarget) {
    // Poder llançat sense objectiu seleccionat: es mostra el dany fix al xat per aplicar-lo manualment
    state.damageApplied = true;
    const built = await magicCardData(actor, state);
    await refreshCardMessage(message, built.cardData, built.flags);
    await sendNotice(actor, {
      title: t("Card.Titles.PowerDamage"), actorName: actor.name, img: actor.img, noticeClass: "ys-chat-dano",
      bodyHtml: esc(t("Card.Notes.PowerDamageManualBody", { power: state.poderName || t("Card.Titles.Magic"), dano: state.dano })),
      rows: [{ label: t("Card.Rows.DamageTotal"), value: `${state.dano}` }],
      notes: [t("Card.Notes.PowerDamageArmor")]
    }, { notice: "powerDamage" });
    return;
  }
  const target = state.targetId ? resolveTargetToken(state.targetId) : null;
  const targetActor = target?.actor ?? (state.targetActorUuid ? await resolveActorByUuid(state.targetActorUuid) : null);
  if (!targetActor) { ui.notifications.warn(t("Notifications.SelectTargetDamage")); return; }
  const hasSalud = targetActor.system?.salud && typeof targetActor.system.salud.value === "number";
  if (!hasSalud) { ui.notifications.warn(t("Card.Notes.NoHealthTarget", { target: targetActor.name })); return; }
  const before = Number(targetActor.system.salud.value) || 0;
  const after = Math.max(0, before - state.dano);
  try {
    await targetActor.update({ "system.salud.value": after });
  } catch (err) {
    console.warn("Ysystem3 | No se pudo aplicar el daño del poder", err);
    ui.notifications.warn(t("Card.Notes.NoPermissionTarget", { target: targetActor.name }));
    return;
  }
  state.damageApplied = true;
  const built = await magicCardData(actor, state);
  await refreshCardMessage(message, built.cardData, built.flags);

  await sendNotice(actor, {
    title: t("Card.Titles.PowerDamage"), actorName: actor.name, img: actor.img, noticeClass: "ys-chat-dano",
    bodyHtml: esc(t("Card.Notes.PowerDamageBody", { power: state.poderName || t("Card.Titles.Magic"), target: targetActor.name, dano: state.dano, before, after })),
    rows: [{ label: t("Card.Rows.TargetHealth", { target: targetActor.name }), value: `${before} → ${after}` }],
    notes: [t("Card.Notes.PowerDamageArmor")]
  }, { notice: "powerDamage" });
}

/* ========================================================================== */
/*  INICIATIVA                                                                 */
/* ========================================================================== */

function initiativeRows(die, bonus) {
  const rows = [];
  if (die > 0) rows.push({ label: t("Card.Rows.Die"), value: `${die}` });
  rows.push({ label: t("Card.Rows.Initiative"), value: `${bonus >= 0 ? "+" : ""}${bonus}` });
  return rows;
}

export async function rollInitiativeRoll(actor) {
  const d = actor.system.derived;
  const surprised = hasStatus(actor, "ys-sorprendido");
  let die = 0; let total = 0; let roll = null;
  const notes = [];
  if (surprised) {
    notes.push(t("Card.Notes.InitiativeSurprised"));
  } else {
    const r = await rollDice(1);
    roll = r.roll; die = r.dice[0] ?? 0; total = die + d.iniciativa;
    notes.push(t("Card.Notes.Initiative", { die, bonus: d.iniciativa }));
    if (die === 6) notes.push(t("Card.Notes.InitiativeSix"));
  }
  const cardData = {
    title: t("Card.Titles.Initiative"), actorName: actor.name, img: actor.img, total,
    dice: surprised ? [] : diceTokens([die]),
    outcome: (!surprised && die === 6) ? t("Outcomes.seis") : "",
    outcomeClass: (!surprised && die === 6) ? "critico" : "",
    dcLabel: "",
    rows: initiativeRows(die, d.iniciativa),
    notes, chatActionsHtml: ""
  };
  const message = await sendCard(actor, cardData, roll, { type: "initiative", actorId: actor.id, total });

  // Actualizar el Combatiente si el actor está en el combate activo
  const combat = game.combats?.active ?? game.combat ?? null;
  if (combat) {
    const combatant = combat.combatants.find(c => c.actor?.id === actor.id || c.actor?.uuid === actor.uuid);
    if (combatant && (combatant.isOwner || game.user.isGM)) {
      try { await combatant.update({ initiative: surprised ? 0 : total }); } catch (e) { console.warn("Ysystem3 | No se pudo actualizar la iniciativa", e); }
    }
  }
  return { die, total, message };
}

function surpriseLast(c) {
  return hasStatus(c.actor, "ys-sorprendido");
}

function tieBreakValues(c) {
  const sys = c.actor?.system;
  if (!sys) return { des: 0, int: 0, per: 0, agi: 0, age: Number.POSITIVE_INFINITY };
  return {
    des: Number(sys.attributes?.des) || 0,
    int: Number(sys.attributes?.int) || 0,
    per: Number(sys.attributes?.per) || 0,
    agi: Number(sys.derived?.agiBase ?? sys.derived?.agi) || 0,
    age: parseAge(sys.edad)
  };
}

/** Ordena iniciativa: sorprendidos al final; empate → DES > INT > PER > Agilidad > menor edad. */
function sortCombatantsYsystem(a, b) {
  const sa = surpriseLast(a), sb = surpriseLast(b);
  if (sa !== sb) return sa ? 1 : -1;
  const ia = Number.isNumeric(a.initiative) ? Number(a.initiative) : -Infinity;
  const ib = Number.isNumeric(b.initiative) ? Number(b.initiative) : -Infinity;
  if (ia !== ib) return ib - ia;
  const A = tieBreakValues(a), B = tieBreakValues(b);
  for (const k of ["des", "int", "per", "agi"]) {
    if (A[k] !== B[k]) return B[k] - A[k];
  }
  if (A.age !== B.age) return A.age - B.age;
  return 0;
}

/**
 * Sustituye Combat#rollInitiative para usar 1D6 + DES + INT (sistema Ysystem3)
 * y ordena el Combat Tracker con los desempates del reglamento.
 */
export function patchCombatInitiative() {
  const proto = foundry.documents.Combat?.prototype ?? Combat.prototype;
  if (!proto) return;
  if (proto._ysystem3Patched) return;
  proto.rollInitiative = async function (ids, { updateTurn = true, messageOptions = {} } = {}) {
    ids = typeof ids === "string" ? [ids] : ids;
    const updates = [];
    for (const id of ids) {
      const combatant = this.combatants.get(id);
      if (!combatant?.isOwner) continue;
      const actor = combatant.actor;
      const d = actor?.system?.derived;
      if (hasStatus(actor, "ys-sorprendido")) {
        updates.push({ _id: id, initiative: 0 });
        await sendNotice(actor, {
          title: t("Card.Titles.Initiative"), actorName: combatant.name ?? actor.name, img: actor.img,
          rows: [{ label: t("Card.Rows.Initiative"), value: "0" }],
          notes: [t("Card.Notes.InitiativeSurprised")]
        }, { notice: "initiative" });
        continue;
      }
      const r = await rollDice(1);
      const die = r.dice[0] ?? 0;
      const iniBonus = d ? d.iniciativa : 0;
      const total = die + iniBonus;
      updates.push({ _id: id, initiative: total });
      if (actor) {
        const notes = [t("Card.Notes.Initiative", { die, bonus: iniBonus })];
        if (die === 6) notes.push(t("Card.Notes.InitiativeSixShort"));
        const cardData = {
          title: t("Card.Titles.Initiative"),
          actorName: combatant.name ?? actor.name, img: actor.img, total,
          dice: diceTokens([die]),
          outcome: die === 6 ? t("Outcomes.seis") : "",
          outcomeClass: die === 6 ? "critico" : "",
          dcLabel: "",
          rows: initiativeRows(die, iniBonus),
          notes, chatActionsHtml: ""
        };
        await sendCard(actor, cardData, null, {}, messageOptions);
      }
    }
    if (!updates.length) return this;
    const updateOptions = { turnEvents: false };
    if (!updateTurn) updateOptions.combatTurn = this.turn;
    await this.updateEmbeddedDocuments("Combatant", updates, updateOptions);
    return this;
  };
  proto._sortCombatants = sortCombatantsYsystem;
  proto._ysystem3Patched = true;
}

/* ========================================================================== */
/*  ATAQUE Y DAÑO (COMBATE)                                                    */
/* ========================================================================== */

export function getTargetToken() {
  const targets = game.user.targets;
  if (!targets) return null;
  if (typeof targets.first === "function") return targets.first() ?? null;
  return Array.from(targets)[0] ?? null;
}

export function getTargetTokens() {
  const targets = game.user.targets;
  if (!targets) return [];
  return Array.from(targets).filter(t => t?.actor);
}

/**
 * Busca el token objetivo: si se indica un token concreto (p. ej. el objetivo de un ataque
 * anterior) se usa ese; si ya no existe, se recurre al objetivo seleccionado actualmente.
 */
function resolveTargetToken(preferredTokenId) {
  if (preferredTokenId) {
    const doc = game.scenes?.active?.tokens?.get?.(preferredTokenId);
    if (doc?.actor) return doc;
    const placeable = canvas?.tokens?.get?.(preferredTokenId);
    if (placeable?.actor) return placeable;
    // Si es demana un token concret i ja no existeix, no redirigir silenciosament cap al target actual
    return null;
  }
  return getTargetToken();
}

function targetDefense(targetActor) {
  const d = targetActor?.system?.derived;
  if (d) return Number(d.defensa) || 0;
  const alt = targetActor?.system?.attributes;
  if (alt?.agi?.value !== undefined) return Number(alt.agi.value) || 0;
  return 10;
}

function targetArmor(targetActor) {
  return Number(targetActor?.system?.derived?.reduccionArmadura) || 0;
}

function pifiaKindForWeapon(arma) {
  if (arma?.bonif === "media_fue") return "unarmed";
  if (armaEsFuego(arma)) return "jammed";
  return "dropped";
}

function pifiaOutcomeKey(kind) {
  if (kind === "unarmed") return "Outcomes.pifiaAtaqueUnarmed";
  if (kind === "jammed") return "Outcomes.pifiaAtaqueJammed";
  return "Outcomes.pifiaAtaqueDropped";
}

function pifiaStatusId(kind) {
  if (kind === "unarmed") return "prone";
  if (kind === "jammed") return "ys-arma-encasquillada";
  return "ys-arma-caida";
}

const COVER_VALUES = [0, 3, 6, 12];

export async function openAttackRoll(actor, index) {
  const arma = actor.system.armas?.[index];
  if (!arma) return null;
  const target = getTargetToken();
  const hasTarget = !!target;
  const skillKey = arma.ataque === "punteria" ? "punteria" : "lucha";
  const d = actor.system.derived;
  const armorPen = skillKey === "lucha" ? d.penProteccion : 0;
  const fields = [];
  if (hasTarget) {
    fields.push({ type: "note", label: t("Dialog.Attack.NoteTarget", { weapon: esc(arma.nombre), attack: armaAtaqueLabel(arma.ataque), target: esc(target.name), defense: targetDefense(target.actor) }) });
  } else {
    fields.push({ type: "note", label: t("Dialog.Attack.NoteManualTarget", { weapon: esc(arma.nombre), attack: armaAtaqueLabel(arma.ataque) }) });
  }
  fields.push(
    { type: "note", label: diceSummaryNote(actor, skillKey, armorPen) },
    { type: "note", label: resourcesNote(actor) }
  );
  if (!hasTarget) {
    fields.push({ type: "number", name: "manualDefense", label: t("Dialog.Attack.ManualDefense"), value: getDC(), min: 1 });
  }
  fields.push(
    { type: "checkbox", name: "profesion", label: t("Dialog.IsProfession"), value: false },
    collaboratorFieldFor("Dialog.HelpersAtk"),
    helpDiceFieldFor(),
    proezaField(actor, "Dialog.SpendProeza"),
    recuerdoField(actor),
    penaltyDiceFieldFor("Dialog.Attack.PenExtra"),
    declaredDiceFieldFor("apuntar", apuntarMultiplicador(arma) === 2 ? "Dialog.Attack.ApuntarRanged" : "Dialog.Attack.ApuntarMelee", 0)
  );
  // Les opcions lligades al token objectiu (noquejar, ràfega, cobertura, foscor) només apareixen si hi ha objectiu seleccionat.
  if (hasTarget && skillKey === "lucha") fields.push({ type: "checkbox", name: "noquear", label: t("Dialog.Attack.Knockout"), value: false });
  if (hasTarget && skillKey === "punteria") {
    if (arma.automatica) {
      fields.push({ type: "checkbox", name: "rafaga", label: t("Dialog.Attack.Rafaga", { count: Math.max(1, getTargetTokens().length) }), value: false });
      fields.push({ type: "note", label: t("Dialog.Attack.RafagaHint") });
    }
    fields.push({
      type: "select", name: "cover", label: t("Dialog.Attack.Cover"), value: "0",
      options: COVER_VALUES.map((v, i) => ({ value: String(v), label: t(`Dialog.Attack.Cover_${v}`) }))
    });
  }
  if (hasTarget) fields.push({ type: "checkbox", name: "foscor", label: t("Dialog.Attack.Darkness"), value: false });
  fields.push(modifierFieldFor("Dialog.OtherMods"));
  const opts = await openRollDialog({
    title: t("Dialog.Attack.Title", { weapon: arma.nombre }),
    fields, width: 500,
    onRender: (dialog, form) => {
      const noq = form?.elements?.namedItem("noquear");
      const apu = form?.elements?.namedItem("apuntar");
      if (!noq || !apu) return;
      noq.addEventListener("change", () => {
        if (noq.checked && (Number(apu.value) || 0) < 1) apu.value = "1";
      });
      apu.addEventListener("change", () => {
        if ((Number(apu.value) || 0) < 1 && noq.checked) noq.checked = false;
      });
    }
  });
  if (!opts) return null;
  if (hasTarget) {
    const targetId = target.document?.id ?? target.id;
    // Capturar l'objectiu del diàleg perquè un canvi de selecció posterior no alteri la tirada
    return rollAttack(actor, index, { ...opts, manualTarget: false, targetId });
  }
  return rollAttack(actor, index, { ...opts, manualTarget: true, targetId: null });
}

export async function rollAttack(actor, index, opts = {}) {
  const arma = actor.system.armas?.[index];
  if (!arma) throw new Error(t("Errors.WeaponNotFound"));
  const skillKey = arma.ataque === "punteria" ? "punteria" : "lucha";
  const rafagaReq = !!opts.rafaga && skillKey === "punteria" && !!arma.automatica;
  if (rafagaReq) {
    let targets = getTargetTokens();
    if (!targets.length) { ui.notifications.warn(t("Notifications.RafagaNoTargets")); return null; }
    if (targets.length > 5) { ui.notifications.warn(t("Notifications.RafagaMax")); targets = targets.slice(0, 5); }
    // Ràfega: cada objectiu és una tirada independent. La proeza es gasta per cada tirada,
    // per tant cal validar abans que n'hi ha prou per a tots els objectius.
    if (opts.proeza) {
      if (!isPJ(actor)) { ui.notifications.warn(t("Dialog.PNJNoProezas")); return null; }
      const available = proezasOf(actor);
      if (available < targets.length) {
        ui.notifications.warn(t("Notifications.RafagaProezaCost", { cost: targets.length, available }));
        return null;
      }
    }
    const ammoRoll = await rollDice(1);
    const die = ammoRoll.dice[0] ?? 1;
    const ammo = { die, empty: die <= 2 };
    const results = [];
    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i];
      const optsForTarget = i === 0 ? opts : { ...opts, recuerdo: false };
      const res = await rollSingleAttack(actor, index, optsForTarget, { target: tgt, rafaga: { count: targets.length, ammo } });
      if (res) results.push(res);
    }
    return { rafaga: true, results, proezasGastades: opts.proeza && isPJ(actor) ? targets.length : 0 };
  }
  // Respectar el mode capturat pel diàleg: manual, token concret o selecció actual (crides API)
  let target = null;
  if (opts.manualTarget !== true) {
    target = opts.targetId ? resolveTargetToken(opts.targetId) : getTargetToken();
  }
  return rollSingleAttack(actor, index, opts, { target });
}

async function rollSingleAttack(actor, index, opts, { target, rafaga = null } = {}) {
  const arma = actor.system.armas?.[index];
  if (!arma) throw new Error(t("Errors.WeaponNotFound"));
  const manualTarget = !target;
  const targetId = target ? (target.document?.id ?? target.id) : null;
  const targetActor = target?.actor ?? null;
  const skillKey = arma.ataque === "punteria" ? "punteria" : "lucha";
  const sys = actor.system;
  const d = sys.derived;

  // Defensa efectiva: la de l'actor objectiu o una Defensa manual si no hi ha cap objectiu seleccionat
  let defenseOriginal;
  let defense;
  let halvedReason = null;
  let coverBonus = 0;
  let darknessBonus = 0;
  let rafagaBonus = 0;
  if (manualTarget) {
    const manualInput = Number(opts.manualDefense);
    const manualDefense = Number.isFinite(manualInput) && manualInput > 0
      ? Math.max(1, Math.floor(manualInput))
      : Math.max(1, Math.floor(Number(getDC()) || 10));
    defenseOriginal = manualDefense;
    defense = manualDefense;
  } else {
    defenseOriginal = targetDefense(targetActor);
    const surprised = hasStatus(targetActor, "ys-sorprendido");
    const immobilized = hasStatus(targetActor, "ys-inmovilizado");
    defense = defenseOriginal;
    if (surprised || immobilized) { defense = Math.floor(defense / 2); halvedReason = surprised ? "surprised" : "immobilized"; }
    coverBonus = skillKey === "punteria" ? (COVER_VALUES.includes(Number(opts.cover)) ? Number(opts.cover) : 0) : 0;
    darknessBonus = opts.foscor ? 5 : 0;
    rafagaBonus = rafaga ? rafaga.count * 2 : 0;
    defense += coverBonus + darknessBonus + rafagaBonus;
  }
  const foscor = !manualTarget && !!opts.foscor;

  const baseDice = Number(sys.skills?.[skillKey]) || 0;
  const recuerdoReq = !!opts.recuerdo && isPJ(actor) && !sys.recuerdo_usado;
  const proezaReq = !!opts.proeza && isPJ(actor) && proezasOf(actor) >= 1 && !recuerdoReq;
  const extraSource = recuerdoReq ? "recuerdo" : (proezaReq ? "proeza" : null);
  const extraDice = extraSource === "recuerdo" ? 2 : (extraSource === "proeza" ? 1 : 0);
  const helpDice = clamp(Math.max(0, Math.floor(Number(opts.ayudaDados) || 0)), 0, 5);
  const armorPen = skillKey === "lucha" ? d.penProteccion : 0;
  const penExtra = Math.max(0, Math.floor(Number(opts.penExtra) || 0));
  const penSalud = d.penSalud;
  const penPoder = d.penPoder || 0;
  const rawDice = baseDice + extraDice + helpDice - penSalud - armorPen - penExtra - penPoder;
  const availableDice = clamp(rawDice, 0, 5);
  const noquear = !manualTarget && !!opts.noquear && skillKey === "lucha";
  let apuntarSolicitado = Math.max(0, Math.floor(Number(opts.apuntar) || 0));
  if (noquear) apuntarSolicitado = Math.max(1, apuntarSolicitado);
  const apuntar = Math.min(apuntarSolicitado, availableDice);
  const diceCount = availableDice - apuntar;
  const apuntarMult = apuntarMultiplicador(arma);
  const { roll, dice } = await rollDice(diceCount);

  const state = {
    kind: "attack", actorId: actor.id, actorUuid: actor.uuid, weaponIndex: index,
    weaponName: arma.nombre, skillKey,
    opts: {
      profesion: !!opts.profesion, ayuda: Math.max(0, Number(opts.ayuda) || 0), ayudaDados: helpDice,
      proeza: proezaReq, recuerdo: recuerdoReq, penExtra, bonus: Number(opts.bonus) || 0,
      apuntarSolicitado, apuntar, apuntarMult, foscor, noquear, cover: coverBonus
    },
    targetId, targetName: target?.name ?? "", targetActorUuid: targetActor?.uuid ?? null, manualTarget,
    defenseOriginal, defense, halvedReason, coverBonus, darknessBonus, targetArmor: manualTarget ? 0 : targetArmor(targetActor),
    rafagaCount: rafaga?.count ?? 0, rafagaAmmo: rafaga?.ammo ?? null,
    rawDice, baseDice, extraDice, extraSource, helpDice, penSalud, armorPen, penExtra, penPoder,
    apuntar, apuntarMult, noquear, pifiaKind: pifiaKindForWeapon(arma),
    conflict: recuerdoReq && !!opts.proeza && isPJ(actor),
    dice, rerolled: null, critProezaGranted: false, convertedCrit: false, convertedProezas: 0,
    damageApplied: false, fortRolled: false, fortResult: null, pifiaStatus: null
  };

  if (proezaReq) await actor.update({ "system.proezas.value": Math.max(0, proezasOf(actor) - 1) });
  if (recuerdoReq) await actor.update({ "system.recuerdo_usado": true });

  let built = await attackCardData(actor, state);
  const critGranted = await grantCritProezaIfNeeded(actor, state, built);
  if (critGranted) built = await attackCardData(actor, state);
  await syncAttackPifiaStatus(actor, state, built.computed.outcome);

  const message = await sendCard(actor, built.cardData, roll, built.flags);
  return {
    total: built.computed.total, dice: [...state.dice], diceCount: state.dice.length, apuntar,
    defense: state.defense, outcome: built.computed.outcome.outcome, outcomeClass: built.computed.outcome.outcomeClass,
    isCrit: built.computed.outcome.isCrit, isPifia: built.computed.outcome.isPifia, message, state
  };
}

async function attackCardData(actor, state) {
  const skillKey = state.skillKey;
  const attrKey = SKILLS[skillKey].attr;
  const sys = actor.system;
  const dice = state.dice ?? [];
  const diceCount = dice.length;
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const allowCrit = state.rerolled !== "proeza";
  const attrBonus = Number(sys.attributes[attrKey]) || 0;
  const profBonus = state.opts.profesion ? 3 : 0;
  const ayudaBonus = Math.min(10, Math.max(0, Number(state.opts.ayuda) || 0) * 2);
  const bonus = Number(state.opts.bonus) || 0;
  const total = diceSum + attrBonus + profBonus + ayudaBonus + bonus;
  const baseOutcome = outcomeData({ dice, total, dc: state.defense, allowCrit });

  let outcomeText = baseOutcome.outcome;
  let outcomeClass = baseOutcome.outcomeClass;
  let isCrit = baseOutcome.isCrit;
  if (state.convertedCrit && baseOutcome.isCrit) {
    isCrit = false;
    outcomeText = t("Outcomes.falloConverted");
    outcomeClass = "fallo";
  } else if (baseOutcome.isPifia) {
    outcomeText = t(pifiaOutcomeKey(state.pifiaKind));
    outcomeClass = "pifia";
  } else if (baseOutcome.isCrit) {
    outcomeText = t("Outcomes.criticoAtaque");
    outcomeClass = "critico";
  } else if (baseOutcome.outcomeClass === "exito") {
    outcomeText = t("Outcomes.impacto"); outcomeClass = "exito";
  } else if (baseOutcome.outcomeClass === "fallo") {
    outcomeText = t("Outcomes.falloAtaque"); outcomeClass = "fallo";
  }
  const outcome = { ...baseOutcome, isCrit, isPifia: baseOutcome.isPifia && outcomeClass === "pifia", outcome: outcomeText, outcomeClass };
  const hits = outcomeClass === "exito" || outcomeClass === "critico";

  const notes = [];
  if (state.manualTarget) {
    notes.push(t("Card.Notes.AttackManualTarget", { defense: state.defense }));
  } else {
    const armorText = state.targetArmor ? t("Card.Notes.AttackTargetArmor", { armor: state.targetArmor }) : "";
    notes.push(t("Card.Notes.AttackTarget", { target: state.targetName, defense: state.defense, armor: armorText }));
  }
  if (state.halvedReason === "surprised") notes.push(t("Card.Notes.TargetSurprised", { value: state.defenseOriginal, halved: Math.floor(state.defenseOriginal / 2) }));
  else if (state.halvedReason === "immobilized") notes.push(t("Card.Notes.TargetImmobilized", { value: state.defenseOriginal, halved: Math.floor(state.defenseOriginal / 2) }));
  if (state.coverBonus) notes.push(t("Card.Notes.Cover", { bonus: fmtSigned(state.coverBonus) }));
  if (state.opts.foscor) notes.push(t("Card.Notes.DarknessAttack"));
  if (state.rafagaCount > 0) notes.push(t("Card.Notes.Rafaga", { count: state.rafagaCount, bonus: state.rafagaCount * 2 }));
  if (state.rafagaCount > 0 && state.opts.proeza) notes.push(t("Card.Notes.RafagaProeza", { count: state.rafagaCount }));
  if (state.rafagaCount > 0 && state.opts.recuerdo) notes.push(t("Card.Notes.RafagaRecuerdo"));
  if (state.rafagaAmmo) notes.push(t(state.rafagaAmmo.empty ? "Card.Notes.RafagaAmmoEmpty" : "Card.Notes.RafagaAmmoOk", { die: state.rafagaAmmo.die }));
  if (state.noquear) notes.push(t("Card.Notes.Knockout"));
  if (state.convertedCrit) notes.push(t("Card.Notes.CritConverted", { target: state.targetName, proezas: state.convertedProezas }));
  if (state.fortResult) {
    notes.push(t(state.fortResult.success ? "Card.Notes.KnockoutResistSummaryOk" : "Card.Notes.KnockoutResistSummaryFail", { total: state.fortResult.total, rf: state.fortResult.rf, target: state.targetName }));
  }
  if (state.conflict) notes.push(t("Card.Notes.RecuerdoProezaConflict"));
  if (state.rawDice > 5) notes.push(t("Card.Notes.DiceCap5"));
  if (state.opts.apuntarSolicitado > state.apuntar) {
    notes.push(t("Card.Notes.ApuntarExcess", { applied: state.apuntar, requested: state.opts.apuntarSolicitado }));
  }
  if (state.apuntar > 0) {
    if (state.noquear) notes.push(t("Card.Notes.ApuntarKnockout", { dice: state.apuntar }));
    else notes.push(t(state.apuntarMult === 2 ? "Card.Notes.ApuntarRanged" : "Card.Notes.ApuntarMelee", { dice: state.apuntar, bonus: state.apuntar * state.apuntarMult }));
  }
  if (state.penSalud) notes.push(t("Card.Notes.PenSaludNote", { pen: state.penSalud }));
  if (state.armorPen) notes.push(t("Card.Notes.PenProtNote", { pen: state.armorPen }));
  if (state.penExtra) notes.push(t("Card.Notes.PenExtraNote", { pen: state.penExtra }));
  if (state.penPoder) notes.push(t("Card.Notes.PenPoderNote"));
  if (state.helpDice > 0) notes.push(t("Card.Notes.HelpDice", { dice: state.helpDice }));
  appendRerollNotes(notes, actor, state);
  if (state.critProezaGranted) notes.push(t("Card.Notes.CritProeza", { actor: actor.name }));

  const rows = [
    { label: t("Card.Rows.Dice"), value: diceRowValue(dice) },
    { label: t("Card.Rows.Attribute", { attr: attrAbbr(attrKey) }), value: fmtSigned(attrBonus) }
  ];
  if (profBonus) rows.push({ label: t("Card.Rows.Profession"), value: "+3" });
  if (ayudaBonus) rows.push({ label: t("Card.Rows.Help"), value: `+${ayudaBonus}` });
  if (state.apuntar > 0) {
    const val = state.noquear
      ? t("Card.Rows.ApuntarKnockoutValue", { dice: state.apuntar })
      : t("Card.Rows.ApuntarValue", { dice: state.apuntar, bonus: state.apuntar * state.apuntarMult });
    rows.push({ label: t("Card.Rows.ApuntarSacrificed"), value: val });
  }
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: fmtSigned(bonus) });

  const buttons = [];
  if (hits && !state.convertedCrit && !state.damageApplied) {
    buttons.push({ action: "applyDamage", label: t("Card.Actions.Damage"), icon: "fa-heart-crack", cls: "ys-btn-dmg", title: t("Card.Actions.DamageTitle") });
  }
  if (outcomeClass === "critico" && state.targetActorUuid && !state.convertedCrit && !state.damageApplied) {
    buttons.push({ action: "convertCrit", label: t("Card.Buttons.ConvertCrit"), icon: "fa-shield-halved", cls: "ys-btn-roll", title: t("Card.Buttons.ConvertCritTitle") });
  }
  if (state.noquear && hits && !state.fortRolled) {
    buttons.push({ action: "targetFort2D", label: t("Card.Buttons.TargetFort2D"), icon: "fa-bed", cls: "ys-btn-roll", title: t("Card.Buttons.TargetFort2DTitle") });
  }
  addRerollButton(buttons, state, outcomeClass, actor);
  addDefectButtons(buttons, actor, state, outcomeClass);

  const cardData = {
    title: t("Card.Titles.Attack", { weapon: state.weaponName }),
    actorName: actor.name, img: actor.img, total,
    dice: diceTokens(dice), outcome: outcomeText, outcomeClass,
    dcLabel: t("Card.Labels.Defense", { value: state.defense }),
    rows, notes, chatActionsHtml: chatButtons(buttons)
  };
  const flags = {
    type: "attack", actorId: actor.id, actorUuid: actor.uuid, weaponIndex: state.weaponIndex,
    weapon: state.weaponName, target: state.targetName, targetId: state.targetId,
    targetActorUuid: state.targetActorUuid, total, defense: state.defense,
    outcome: outcomeText, outcomeClass, apuntar: state.apuntar, state
  };
  return { cardData, flags, computed: { total, outcome } };
}

async function syncAttackPifiaStatus(actor, state, outcome) {
  const shouldBe = outcome.isPifia && outcome.outcomeClass === "pifia" ? pifiaStatusId(state.pifiaKind) : null;
  if (state.pifiaStatus === shouldBe) return;
  if (state.pifiaStatus) {
    await setStatusSafe(actor, state.pifiaStatus, false);
    state.pifiaStatus = null;
  }
  if (shouldBe && !hasStatus(actor, shouldBe)) {
    const ok = await setStatusSafe(actor, shouldBe, true);
    if (ok) state.pifiaStatus = shouldBe;
  } else if (shouldBe) {
    state.pifiaStatus = shouldBe;
  }
}

/** Últimos dados declarados al apuntar en un ataque del actor con esa arma (para precargar el diálogo de daño) */
export function getLastAttackApuntar(actor, index) {
  try {
    const messages = game.messages?.contents ?? [];
    let checked = 0;
    for (let i = messages.length - 1; i >= 0 && checked < 25; i--) {
      const f = messages[i].flags?.[SYSTEM_ID];
      if (!f || f.type !== "attack") continue;
      checked++;
      if (f.actorId === actor.id && Number(f.weaponIndex) === Number(index)) return Number(f.apuntar) || 0;
    }
  } catch { /* sin mensajes */ }
  return 0;
}

/**
 * Abre el diálogo de daño de un arma.
 * @param {Actor} actor
 * @param {number} index                 Índice del arma en system.armas
 * @param {{critico?: boolean, apuntar?: number, noquear?: boolean, targetTokenId?: string}} [overrides]
 */
export async function openDamageRoll(actor, index, overrides = {}) {
  const arma = actor.system.armas?.[index];
  if (!arma) return null;
  const target = overrides.manualOnly ? null : resolveTargetToken(overrides.targetTokenId);
  if (!overrides.manualOnly && overrides.targetTokenId && !target) ui.notifications.warn(t("Notifications.TargetNotFoundManual"));
  const manualTarget = !target;
  const danoTotal = armaDanoTotal(arma, actor.system.attributes);
  const maxProezasBase = maxProezasDano(arma);
  // Només els PJ tenen proeses, i no se'n poden gastar més de les que els queden.
  const maxProezas = Math.min(maxProezasBase, isPJ(actor) ? proezasOf(actor) : 0);
  const apuntarMult = apuntarMultiplicador(arma);
  const lastApuntar = getLastAttackApuntar(actor, index);
  const noquear = !!overrides.noquear;
  const defaultApuntar = noquear ? 0 : (overrides.apuntar !== undefined
    ? clamp(Math.max(0, Number(overrides.apuntar) || 0), 0, 5)
    : lastApuntar);
  const defaultCritico = !!overrides.critico;
  const armor = manualTarget ? Math.max(0, Math.floor(Number(overrides.manualArmor) || 0)) : targetArmor(target.actor);
  const fields = [
    manualTarget
      ? { type: "note", label: t("Dialog.Damage.NoteManual", { weapon: esc(arma.nombre), total: danoTotal, base: arma.dano_base, bonus: armaBonifLabel(arma.bonif) }) }
      : { type: "note", label: t("Dialog.Damage.Note", { weapon: esc(arma.nombre), total: danoTotal, base: arma.dano_base, bonus: armaBonifLabel(arma.bonif), target: esc(target.name), armor: armor ? t("Dialog.Damage.NoteArmor", { armor }) : "" }) },
    ...(noquear ? [{ type: "note", label: t("Dialog.Damage.KnockoutNote") }] : []),
    ...(defaultApuntar > 0 ? [{ type: "note", label: t("Dialog.Damage.LastApuntar", { dice: defaultApuntar, bonus: defaultApuntar * apuntarMult }) }] : []),
    ...(manualTarget ? [{ type: "number", name: "manualArmor", label: t("Dialog.Damage.ManualArmor"), value: armor, min: 0 }] : []),
    { type: "select", name: "proezasDano", label: t(maxProezasBase === 3 ? "Dialog.Damage.ProezasFirearm" : "Dialog.Damage.Proezas", { max: maxProezas }), value: "0", options: Array.from({ length: maxProezas + 1 }, (_, n) => ({ value: String(n), label: String(n) })), disabled: maxProezas <= 0 },
    ...(noquear ? [] : [declaredDiceFieldFor("apuntar", apuntarMult === 2 ? "Dialog.Damage.ApuntarRanged" : "Dialog.Damage.ApuntarMelee", defaultApuntar)]),
    { type: "checkbox", name: "critico", label: t("Dialog.Damage.Crit"), value: defaultCritico }
  ];
  const opts = await openRollDialog({
    title: t("Dialog.Damage.Title", { weapon: arma.nombre }),
    fields,
    okLabel: t(manualTarget ? "Dialog.RollDamage" : "Dialog.ApplyDamage")
  });
  if (!opts) return null;
  return rollDamage(actor, index, { ...opts, noquear, targetTokenId: overrides.targetTokenId, manualOnly: !!overrides.manualOnly });
}

export async function rollDamage(actor, index, opts = {}) {
  const arma = actor.system.armas?.[index];
  if (!arma) throw new Error(t("Errors.WeaponNotFound"));
  const target = opts.manualOnly ? null : resolveTargetToken(opts.targetTokenId);
  const manualTarget = !target;
  const targetActor = target?.actor ?? null;

  const critico = !!opts.critico;
  const noquear = !!opts.noquear;
  const maxProezasBase = maxProezasDano(arma);
  const maxProezas = Math.min(maxProezasBase, isPJ(actor) ? proezasOf(actor) : 0);
  const proezasSolicitadas = Math.max(0, Math.floor(Number(opts.proezasDano) || 0));
  let proezas = Math.min(proezasSolicitadas, maxProezas);
  const apuntar = noquear ? 0 : clamp(Math.max(0, Number(opts.apuntar) || 0), 0, 5);
  let fixed = armaDanoTotal(arma, actor.system.attributes) * (critico ? 2 : 1);
  if (noquear) fixed = Math.max(1, Math.floor(fixed / 2));

  // Descomptar les proeses gastades en el dany (1D6 explosiu per proesa)
  if (proezas > 0) {
    try {
      await actor.update({ "system.proezas.value": Math.max(0, proezasOf(actor) - proezas) });
    } catch (err) {
      console.warn("Ysystem3 | No se pudieron descontar las proezas del daño", err);
      proezas = 0;
    }
  }

  let proezasRoll = null, proezasTotal = 0, proezasDice = [];
  if (proezas > 0) {
    proezasRoll = new Roll(`${proezas}d6x6`);
    await proezasRoll.evaluate();
    proezasTotal = Number(proezasRoll.total) || 0;
    proezasDice = diceResults(proezasRoll);
  }

  const apuntarDados = apuntar * apuntarMultiplicador(arma);
  let apuntarRoll = null, apuntarTotal = 0;
  if (apuntarDados > 0) {
    apuntarRoll = new Roll(`${apuntarDados}d6`);
    await apuntarRoll.evaluate();
    apuntarTotal = Number(apuntarRoll.total) || 0;
  }

  const armor = critico ? 0 : (manualTarget ? Math.max(0, Math.floor(Number(opts.manualArmor) || 0)) : targetArmor(targetActor));
  const total = Math.max(0, fixed + proezasTotal + apuntarTotal - armor);

  const rows = [
    { label: critico ? t("Card.Rows.FixedDamageCrit") : t("Card.Rows.FixedDamage"), value: `${fixed}` }
  ];
  if (proezas > 0) rows.push({ label: t("Card.Rows.Proezas", { count: proezas, dice: proezasDice.join(", ") }), value: `+${proezasTotal}` });
  if (apuntarDados > 0) rows.push({ label: t("Card.Rows.ApuntarDice", { count: apuntarDados }), value: `+${apuntarTotal}` });
  rows.push({ label: critico ? t("Card.Rows.ArmorIgnored") : t("Card.Rows.ArmorTarget"), value: critico ? "0" : `−${armor}` });
  rows.push({ label: t("Card.Rows.DamageTotal"), value: `${total}` });

  const notes = [];
  if (noquear) notes.push(t("Card.Notes.KnockoutDamage"));
  if (proezasSolicitadas > proezas) notes.push(t("Card.Notes.ProezasCap", { max: maxProezasBase, applied: proezas }));
  if (proezas > 0) notes.push(t("Card.Notes.ProezasExplode", { count: proezas }));
  if (apuntarDados > 0) notes.push(t("Card.Notes.ApuntarDice", { count: apuntarDados }));
  if (manualTarget) {
    notes.push(t(critico ? "Card.Notes.CritDamage" : "Card.Notes.ManualArmor", { armor }));
    notes.push(t("Card.Notes.DamageManualTarget"));
  } else {
    notes.push(t(critico ? "Card.Notes.CritDamage" : "Card.Notes.ArmorReduces"));
  }

  let saludText = "";
  let applied = false;
  if (!manualTarget) {
    const hasSalud = targetActor?.system?.salud && typeof targetActor.system.salud.value === "number";
    if (hasSalud) {
      const before = Number(targetActor.system.salud.value) || 0;
      const after = Math.max(0, before - total);
      try {
        await targetActor.update({ "system.salud.value": after });
        applied = true;
        saludText = `${before} → ${after}`;
        rows.push({ label: t("Card.Rows.TargetHealth", { target: target.name }), value: saludText });
        if (after === 0) notes.push(t("Card.Notes.TargetDown", { target: target.name }));
      } catch (err) {
        console.warn("Ysystem3 | No se pudo aplicar el daño al objetivo", err);
        notes.push(t("Card.Notes.NoPermissionTarget", { target: target.name }));
      }
    } else {
      notes.push(t("Card.Notes.NoHealthTarget", { target: target.name }));
    }
  }

  const cardData = {
    title: t("Card.Titles.Damage", { weapon: arma.nombre }),
    actorName: actor.name, img: actor.img, total, dice: null,
    outcome: t(applied ? "Outcomes.dano" : "Outcomes.danoPendiente"),
    outcomeClass: "dano",
    dcLabel: manualTarget ? t("Card.Labels.NoTarget") : t("Card.Labels.Target", { target: target.name }),
    rows, notes, chatActionsHtml: ""
  };
  const message = await sendCard(actor, cardData, null, {
    type: "damage", actorId: actor.id, weapon: arma.nombre, target: target?.name ?? null,
    total, saludText, applied, noquear, manualTarget
  });
  return { total, fixed, proezasTotal, apuntarTotal, armor, saludText, applied, message };
}

/**
 * Abre el diálogo de daño desde una tarjeta de ataque que ha impactado.
 * @param {{actorId:string, weaponIndex:number, critico?:boolean|string, apuntar?:number|string, noquear?:boolean|string, targetId?:string}} data
 */
export async function openDamageRollFromChat(data = {}) {
  const actor = game.actors?.get(data.actorId);
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return null; }
  const index = Number(data.weaponIndex);
  if (!actor.system.armas?.[index]) { ui.notifications.warn(t("Errors.WeaponNotFound")); return null; }
  if (!canUserModifyActor(actor)) { ui.notifications.warn(t("Notifications.NotOwner")); return null; }
  return openDamageRoll(actor, index, {
    critico: String(data.critico) === "1" || data.critico === true,
    apuntar: Number(data.apuntar) || 0,
    noquear: String(data.noquear) === "1" || data.noquear === true,
    targetTokenId: data.targetId || null,
    manualOnly: data.manualOnly === true || String(data.manualOnly) === "1"
  });
}

/* ========================================================================== */
/*  PROEZAS: CRÍTICO, REPETICIÓN, DEFECTOS, CONVERTIR CRÍTICO, NOQUEO         */
/* ========================================================================== */

async function grantCritProezaIfNeeded(actor, state, built) {
  if (!isPJ(actor) || !critProezaAutomatica()) return false;
  const outcome = built.computed.outcome;
  if (outcome?.isCrit && state.rerolled !== "proeza") {
    state.critProezaGranted = true;
    await actor.update({ "system.proezas.value": proezasOf(actor) + 1 });
    return true;
  }
  return false;
}

async function builderFor(actor, state) {
  switch (state.kind) {
    case "skill": return skillCardData(actor, state);
    case "magic": return magicCardData(actor, state);
    case "attack": return attackCardData(actor, state);
    case "resistance": return resistanceCardData(actor, state);
    default: throw new Error(`Tipo de tirada desconocido: ${state.kind}`);
  }
}

async function applyOutcomeSideEffects(actor, state, built) {
  if (state.kind === "attack") await syncAttackPifiaStatus(actor, state, built.computed.outcome);
  else if (state.kind === "resistance") await applyResistanceEffects(actor, state, built.computed);
}

async function promptRerollDice(state) {
  const content = `<div class="ys-dialog">
    <p class="ys-dialog-note">${esc(t("Reroll.Instruction"))}</p>
    <div class="ys-reroll-dice">${state.dice.map((v, i) => `<label class="ys-check" title="${esc(t("Reroll.DieTitle", { value: v }))}"><input type="checkbox" name="die${i}" checked/> <span class="ys-die${v === 6 ? " ys-die-six" : ""}${v === 1 ? " ys-die-one" : ""}">${v}</span></label>`).join("")}</div>
  </div>`;
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: t("Reroll.Title") },
    position: { width: 420 },
    content,
    buttons: [
      {
        action: "ok", label: t("Reroll.Confirm"), icon: "fa-solid fa-dice", default: true,
        callback: (event, button) => {
          const form = button.form;
          const indices = [];
          state.dice.forEach((_, i) => { if (form?.elements?.namedItem(`die${i}`)?.checked) indices.push(i); });
          return { indices };
        }
      },
      { action: "cancel", label: t("Dialog.Cancel"), icon: "fa-solid fa-xmark" }
    ],
    ...DIALOG_OPTS
  });
  return res && Array.isArray(res.indices) ? res.indices : null;
}

async function handleRerollProeza(message) {
  const flags = message.flags?.[SYSTEM_ID];
  const state = flags?.state;
  if (!state) return;
  const actor = await resolveActor(state);
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  if (!canUserModifyActor(actor)) { ui.notifications.warn(t("Notifications.NotOwner")); return; }
  if (!isPJ(actor)) { ui.notifications.warn(t("Dialog.PNJNoProezas")); return; }
  const built0 = await builderFor(actor, state);
  if (!rerollAllowed(state, built0.computed.outcome.outcomeClass, actor)) { ui.notifications.warn(t("Notifications.CannotReroll")); return; }
  if (proezasOf(actor) < 1) { ui.notifications.warn(t("Notifications.NoProezas")); return; }
  const indices = await promptRerollDice(state);
  if (!indices) return;
  if (!indices.length) { ui.notifications.warn(t("Notifications.RerollSelectOne")); return; }

  await actor.update({ "system.proezas.value": Math.max(0, proezasOf(actor) - 1) });
  const { dice: newDice } = await rollDice(indices.length);
  const dice = [...state.dice];
  indices.forEach((idx, k) => { dice[idx] = newDice[k]; });
  state.dice = dice;
  state.rerolled = "proeza";
  // Una repetición con proeza no puede obtener crítico → nunca concede proeza por crítico
  state.critProezaGranted = false;
  // En Resistencia, el crítico opcional tampoco se aplica, pero la pífia opcional sí.

  const built = await builderFor(actor, state);
  await applyOutcomeSideEffects(actor, state, built);
  await refreshCardMessage(message, built.cardData, built.flags);
}

async function handleDefect(message, type) {
  const flags = message.flags?.[SYSTEM_ID];
  const state = flags?.state;
  if (!state || !["skill", "attack", "magic"].includes(state.kind)) return;
  if (!game.user.isGM) { ui.notifications.warn(t("Notifications.GMOnly")); return; }
  const actor = await resolveActor(state);
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  if (type === "leve" && actor.system.defecto_leve_usado) { ui.notifications.warn(t("Defect.LeveAlready")); return; }

  const defectText = type === "grave" ? actor.system.defecto_grave : actor.system.defecto_leve;
  const title = t(type === "grave" ? "Defect.TitleGrave" : "Defect.TitleLeve", { actor: actor.name });
  const body = t(type === "grave" ? "Defect.ConfirmGrave" : "Defect.ConfirmLeve", {
    defect: defectText || t("Defect.NoDefect"), actor: actor.name
  });
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title },
    content: `<p class="ys-dialog-note">${esc(body)}</p>`,
    rejectClose: false
  });
  if (!ok) return;

  // Revocar la proeza concedida por un crítico anterior (el crítico queda anulado)
  let deltaProezas = 0;
  if (state.critProezaGranted) {
    state.critProezaGranted = false;
    if (isPJ(actor)) deltaProezas -= 1;
  }
  const newCount = type === "grave" ? Math.max(0, state.dice.length - 1) : state.dice.length;
  const { dice: newDice } = await rollDice(newCount);
  state.dice = newDice;
  state.rerolled = type === "grave" ? "defectoGrave" : "defectoLleu";

  let built = await builderFor(actor, state);
  if (type === "grave" && isPJ(actor)) deltaProezas += 1; // compensación del defecto grave
  if (built.computed.outcome.isCrit && isPJ(actor) && state.rerolled !== "proeza") {
    state.critProezaGranted = true;
    deltaProezas += 1;
  }
  const updates = {};
  if (deltaProezas !== 0) updates["system.proezas.value"] = Math.max(0, proezasOf(actor) + deltaProezas);
  if (type === "leve") updates["system.defecto_leve_usado"] = true;
  if (Object.keys(updates).length) await actor.update(updates);

  // Reconstruir siempre tras actualizar el actor (botones de defecto, notas de crítico, etc.)
  built = await builderFor(actor, state);
  await applyOutcomeSideEffects(actor, state, built);
  await refreshCardMessage(message, built.cardData, built.flags);
  ui.notifications.info(t(type === "grave" ? "Defect.AppliedGrave" : "Defect.AppliedLeve", { actor: actor.name }));
}

async function applyDamageFromMessage(message) {
  const flags = message.flags?.[SYSTEM_ID];
  const state = flags?.state;
  if (!state || state.kind !== "attack") return;
  const actor = await resolveActor(state);
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  if (!canUserModifyActor(actor)) { ui.notifications.warn(t("Notifications.NotOwner")); return; }
  if (state.damageApplied) return;
  const built = await attackCardData(actor, state);
  const oc = built.computed.outcome.outcomeClass;
  if (!(oc === "exito" || oc === "critico")) { ui.notifications.warn(t("Notifications.AttackNotHit")); return; }
  const result = await openDamageRoll(actor, state.weaponIndex, {
    critico: oc === "critico",
    apuntar: state.noquear ? 0 : state.apuntar,
    noquear: !!state.noquear,
    targetTokenId: state.targetId,
    manualOnly: !!state.manualTarget
  });
  if (!result) return null; // diàleg cancel·lat: el botó continua disponible
  state.damageApplied = true;
  const builtAfter = await attackCardData(actor, state);
  await refreshCardMessage(message, builtAfter.cardData, builtAfter.flags);
  return result;
}

async function convertCritFromMessage(message) {
  const flags = message.flags?.[SYSTEM_ID];
  const state = flags?.state;
  if (!state || state.kind !== "attack") return;
  if (state.damageApplied) { ui.notifications.warn(t("Notifications.DamageAlreadyApplied")); return; }
  const actor = await resolveActor(state);
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  if (actor.type !== "pnj") { ui.notifications.warn(t("Notifications.CritOnlyPNJ")); return; }
  const built0 = await builderFor(actor, state);
  if (built0.computed.outcome.outcomeClass !== "critico" || state.convertedCrit) { return; }
  const targetActor = (await resolveActorByUuid(state.targetActorUuid)) ?? (state.targetId ? (resolveTargetToken(state.targetId)?.actor ?? null) : null);
  if (!targetActor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  const isDefender = game.user.isGM || targetActor.isOwner;
  if (!isDefender) { ui.notifications.warn(t("Notifications.NotOwnerTarget")); return; }
  const proezas = proezasOf(targetActor);
  if (!isPJ(targetActor) || proezas < 1) { ui.notifications.warn(t("Notifications.NoProezasToConvert")); return; }

  await targetActor.update({ "system.proezas.value": 0 });
  if (state.critProezaGranted && isPJ(actor)) {
    state.critProezaGranted = false;
    await actor.update({ "system.proezas.value": Math.max(0, proezasOf(actor) - 1) });
  }
  state.convertedCrit = true;
  state.convertedProezas = proezas;

  const built = await builderFor(actor, state);
  await refreshCardMessage(message, built.cardData, built.flags);
  ui.notifications.info(t("Notifications.CritConverted", { actor: targetActor.name, proezas }));
}

async function rollKnockoutFort(message) {
  const flags = message.flags?.[SYSTEM_ID];
  const state = flags?.state;
  if (!state || state.kind !== "attack" || !state.noquear || state.fortRolled) return;
  const actor = await resolveActor(state);
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  const built0 = await builderFor(actor, state);
  const oc = built0.computed.outcome.outcomeClass;
  if (!(oc === "exito" || oc === "critico")) return;
  const targetActor = (await resolveActorByUuid(state.targetActorUuid)) ?? (state.targetId ? (resolveTargetToken(state.targetId)?.actor ?? null) : null);
  if (!targetActor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }

  const { dice } = await rollDice(2);
  const total = dice.reduce((a, b) => a + b, 0);
  const rf = Number(targetActor.system.derived?.resFisica) || 0;
  const success = total >= rf;
  state.fortRolled = true;
  state.fortResult = { dice, total, rf, success };

  let statusNote = "";
  if (!success) {
    const ok = await setStatusSafe(targetActor, "unconscious", true);
    if (!ok) statusNote = t("Notifications.ApplyUnconsciousManually");
  }
  const built = await builderFor(actor, state);
  await refreshCardMessage(message, built.cardData, built.flags);

  const notes = [t(success ? "Card.Notes.KnockoutResistSuccess" : "Card.Notes.KnockoutResistFail", { target: targetActor.name })];
  if (statusNote) notes.push(statusNote);
  await sendNotice(targetActor, {
    title: t("Card.Titles.KnockoutRF"), actorName: targetActor.name, img: targetActor.img,
    bodyHtml: esc(t("Card.Notes.KnockoutResistBody", { target: targetActor.name, rf })),
    rows: [
      { label: t("Card.Rows.Dice"), value: `2D6 → [${dice.join(", ")}] = ${total}` },
      { label: t("Card.Rows.ResistValue"), value: `${rf}` }
    ],
    notes
  }, { notice: "knockout" });
}

/* ========================================================================== */
/*  ACCIONES DE CHAT (botones de las tarjetas)                                 */
/* ========================================================================== */

/** El DJ lliura manualment la proesa d'un crític (quan la opció automàtica està desactivada). */
async function grantCritProezaFromMessage(message) {
  if (!game.user.isGM) { ui.notifications.warn(t("Notifications.GMOnly")); return; }
  const flags = message.flags?.[SYSTEM_ID];
  const state = flags?.state;
  if (!state || !["skill", "attack", "magic"].includes(state.kind)) return;
  if (state.critProezaGranted) return;
  const actor = await resolveActor(state);
  if (!actor || !isPJ(actor)) { ui.notifications.warn(t("Notifications.NotOwner")); return; }
  const built = await builderFor(actor, state);
  if (built.computed.outcome.outcomeClass !== "critico") { ui.notifications.warn(t("Notifications.AttackNotHit")); return; }
  state.critProezaGranted = true;
  await actor.update({ "system.proezas.value": proezasOf(actor) + 1 });
  const after = await builderFor(actor, state);
  await refreshCardMessage(message, after.cardData, after.flags);
  ui.notifications.info(t("Notifications.CritGranted", { actor: actor.name }));
}

/** Gestiona las acciones de botones de tarjetas de tirada. Devuelve true si la acción era suya. */
export async function handleChatAction(action, message, dataset = {}) {
  switch (action) {
    case "applyDamage": await applyDamageFromMessage(message); return true;
    case "convertCrit": await convertCritFromMessage(message); return true;
    case "rerollProeza": await handleRerollProeza(message); return true;
    case "defectGrave": await handleDefect(message, "grave"); return true;
    case "defectLeve": await handleDefect(message, "leve"); return true;
    case "grantCritProeza": await grantCritProezaFromMessage(message); return true;
    case "targetFort2D": await rollKnockoutFort(message); return true;
    case "applyPowerDamage": await applyPowerDamageFromMessage(message); return true;
    default: return false;
  }
}
