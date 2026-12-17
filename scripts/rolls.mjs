// Ysystem3 — diálogos y resolución de tiradas (habilidades, resistencias, iniciativa, magia, ataque y daño)
import {
  ATTRIBUTES, SKILLS, ARMOR_PENALTY_ATTRS, clamp,
  armaDanoTotal, armaAtaqueLabel, armaBonifLabel,
  maxProezasDano, apuntarMultiplicador,
  attrAbbr, skillLabel
} from "./config.mjs";
import { t } from "./i18n.mjs";

const SYSTEM_ID = "ysystem3";
const CARD_TEMPLATE = "systems/ysystem3/templates/chat-card.hbs";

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

/* ========================================================================== */
/*  DIÁLOGOS                                                                   */
/* ========================================================================== */

function escapeAttr(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function buildDialogContent(fields) {
  let html = '<div class="ys-dialog">';
  let openGroup = false;
  const closeGroup = () => { if (openGroup) { html += "</div>"; openGroup = false; } };
  for (const f of fields) {
    if (f.type === "header") { closeGroup(); html += `<h4 class="ys-dialog-header">${escapeAttr(f.label)}</h4>`; continue; }
    if (f.type === "note") { closeGroup(); html += `<p class="ys-dialog-note">${f.label}</p>`; continue; }
    html += `<div class="form-group ys-dialog-field${f.type === "checkbox" ? " ys-check" : ""}">`;
    if (f.type === "checkbox") {
      html += `<label><input type="checkbox" name="${f.name}" ${f.value ? "checked" : ""}/> ${escapeAttr(f.label)}</label>`;
    } else if (f.type === "number") {
      html += `<label>${escapeAttr(f.label)}</label><input type="number" name="${f.name}" value="${escapeAttr(f.value ?? 0)}" step="${f.step ?? 1}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""}/>`;
    } else if (f.type === "select") {
      html += `<label>${escapeAttr(f.label)}</label><select name="${f.name}">${(f.options ?? []).map(o => `<option value="${escapeAttr(o.value)}" ${String(o.value) === String(f.value) ? "selected" : ""}>${escapeAttr(o.label)}</option>`).join("")}</select>`;
    } else {
      html += `<label>${escapeAttr(f.label)}</label><input type="text" name="${f.name}" value="${escapeAttr(f.value ?? "")}"/>`;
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

export async function openRollDialog({ title, fields, okLabel = t("Dialog.Roll") }) {
  const content = buildDialogContent(fields);
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title },
    position: { width: 460 },
    content,
    render: (_event, dialog) => enhanceNumberInputs(dialog.element),
    buttons: [
      {
        action: "ok", label: okLabel, icon: "fa-solid fa-dice-d6", default: true,
        callback: (event, button) => {
          const form = button.form;
          const out = {};
          for (const f of fields) {
            if (f.type === "header" || f.type === "note") continue;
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
    rejectClose: false
  });
  return (result && typeof result === "object") ? result : null;
}

/* ========================================================================== */
/*  UTILIDADES DE DADOS Y CHAT                                                 */
/* ========================================================================== */

function diceResults(roll) {
  if (!roll?.dice?.length) return [];
  return roll.dice.flatMap(die => die.results.filter(r => r.active && !r.discarded).map(r => r.result));
}

async function sendCard(actor, cardData, roll = null, flags = {}) {
  const content = await foundry.applications.handlebars.renderTemplate(CARD_TEMPLATE, cardData);
  if (roll && game.dice3d) {
    try { await game.dice3d.showForRoll(roll, game.user, true); } catch { /* sin Dice So Nice */ }
  }
  const speaker = foundry.documents.ChatMessage.implementation.getSpeaker({ actor });
  const messageData = {
    speaker,
    content,
    flags: { [SYSTEM_ID]: flags }
  };
  if (roll) {
    messageData.rolls = [roll.toJSON()];
    try {
      const mode = game.settings.get("core", "rollMode");
      return await foundry.documents.ChatMessage.implementation.create(foundry.documents.ChatMessage.implementation.applyRollMode(messageData, mode));
    } catch { /* fallback abajo */ }
  }
  return foundry.documents.ChatMessage.implementation.create(messageData);
}

function outcomeData({ dice, total, dc, allowCrit = true }) {
  const sixes = dice.filter(v => v === 6).length;
  const isCrit = allowCrit && sixes >= 2;
  const isPifia = allowCrit && dice.length > 0 && dice.every(v => v === 1);
  const result = { isCrit, isPifia, sixes, outcome: "", outcomeClass: "", detail: "" };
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

function diceTokens(dice) {
  return dice.map(value => ({ value, six: value === 6, one: value === 1 }));
}

/* ========================================================================== */
/*  TIRADA DE HABILIDAD                                                        */
/* ========================================================================== */

/** Nota HTML con los dados base, el atributo y las penalizaciones (compartida por habilidad y ataque) */
function diceSummaryNote(actor, skillKey, armorPen) {
  const meta = SKILLS[skillKey];
  const sys = actor.system;
  const d = sys.derived;
  const attr = attrAbbr(meta.attr);
  const value = Number(sys.attributes[meta.attr]) || 0;
  const baseDice = Number(sys.skills?.[skillKey]) || 0;
  let note = t("Dialog.Skill.NoteBase", { label: skillLabel(skillKey), attr, dice: baseDice, value: value >= 0 ? `+${value}` : `${value}` });
  note += t("Dialog.Skill.NotePenSalud", { pen: d.penSalud });
  if (armorPen) note += t("Dialog.Skill.NotePenProt", { pen: armorPen });
  note += t("Dialog.Skill.NoteMax");
  return note;
}

export function defaultSkillDialogFields(actor, skillKey) {
  const meta = SKILLS[skillKey];
  const d = actor.system.derived;
  const armorPen = ARMOR_PENALTY_ATTRS.has(meta.attr) ? d.penProteccion : 0;
  const fields = [
    { type: "note", label: diceSummaryNote(actor, skillKey, armorPen) },
    { type: "number", name: "dc", label: t("Dialog.DC"), value: getDC(), min: 1 },
    { type: "checkbox", name: "profesion", label: t("Dialog.IsProfession"), value: false },
    { type: "number", name: "ayuda", label: t("Dialog.Helpers"), value: 0, min: 0, max: 5 },
    { type: "checkbox", name: "proeza", label: t("Dialog.SpendProezaNoCrit"), value: false },
    { type: "checkbox", name: "recuerdo", label: t("Dialog.Recuerdo"), value: false },
    { type: "number", name: "penExtra", label: t("Dialog.PenExtraGeneric"), value: 0, min: 0 },
    { type: "number", name: "bonus", label: t("Dialog.OtherMods"), value: 0 }
  ];
  return fields;
}

export async function openSkillRoll(actor, skillKey) {
  if (!SKILLS[skillKey]) return null;
  const meta = SKILLS[skillKey];
  const title = t("Dialog.Skill.Title", { label: skillLabel(skillKey), attr: attrAbbr(meta.attr) });
  const opts = await openRollDialog({ title, fields: defaultSkillDialogFields(actor, skillKey) });
  if (!opts) return null;
  return rollSkill(actor, skillKey, opts);
}

/**
 * Resuelve una tirada de habilidad.
 * @param {Actor} actor
 * @param {string} skillKey
 * @param {{dc:number, profesion:boolean, ayuda:number, proeza:boolean, recuerdo:boolean, penExtra:number, bonus:number}} opts
 */
export async function rollSkill(actor, skillKey, opts = {}) {
  const meta = SKILLS[skillKey];
  if (!meta) throw new Error(`Habilidad desconocida: ${skillKey}`);
  const sys = actor.system;
  const d = sys.derived;
  const dc = Number(opts.dc) > 0 ? Number(opts.dc) : getDC();
  await saveDC(dc);

  const baseDice = Number(sys.skills?.[skillKey]) || 0;
  const recuerdo = !!opts.recuerdo;
  const proeza = !!opts.proeza;
  const extraDice = recuerdo ? 2 : (proeza ? 1 : 0);
  const armorPen = ARMOR_PENALTY_ATTRS.has(meta.attr) ? d.penProteccion : 0;
  const penExtra = Math.max(0, Number(opts.penExtra) || 0);
  const rawDice = baseDice + extraDice - d.penSalud - armorPen - penExtra;
  const diceCount = clamp(rawDice, 0, 5);

  let roll = null;
  let dice = [];
  if (diceCount > 0) {
    roll = new Roll(`${diceCount}d6`);
    await roll.evaluate();
    dice = diceResults(roll);
  }
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const attrBonus = Number(sys.attributes[meta.attr]) || 0;
  const profBonus = opts.profesion ? 3 : 0;
  const ayudaBonus = Math.min(10, Math.max(0, Number(opts.ayuda) || 0) * 2);
  const bonus = Number(opts.bonus) || 0;
  const total = diceSum + attrBonus + profBonus + ayudaBonus + bonus;

  const outcome = outcomeData({ dice, total, dc });
  const notes = [];
  if (recuerdo && proeza) notes.push(t("Card.Notes.RecuerdoProezaConflict"));
  if (rawDice > 5) notes.push(t("Card.Notes.DiceCap5"));
  if (rawDice < 0) notes.push(t("Card.Notes.ZeroDice"));
  if (outcome.isPifia) notes.push(t("Card.Notes.PifiaSkill"));
  if (outcome.isCrit) notes.push(t("Card.Notes.CritSkill"));

  const rows = [
    { label: t("Card.Rows.Dice"), value: diceCount > 0 ? `${diceCount}D6 → [${dice.join(", ")}] = ${diceSum}` : "0D6 = 0" },
    { label: t("Card.Rows.Attribute", { attr: attrAbbr(meta.attr) }), value: `${attrBonus >= 0 ? "+" : ""}${attrBonus}` }
  ];
  if (profBonus) rows.push({ label: t("Card.Rows.Profession"), value: "+3" });
  if (ayudaBonus) rows.push({ label: t("Card.Rows.Help"), value: `+${ayudaBonus}` });
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: `${bonus >= 0 ? "+" : ""}${bonus}` });
  const pens = [];
  if (d.penSalud) pens.push(t("Card.Notes.PenSalud", { pen: d.penSalud }));
  if (armorPen) pens.push(t("Card.Notes.PenProt", { pen: armorPen }));
  if (penExtra) pens.push(t("Card.Notes.PenExtra", { pen: penExtra }));
  if (extraDice) pens.push(recuerdo ? t("Card.Notes.RecuerdoBonus") : t("Card.Notes.ProezaBonus"));

  const cardData = {
    title: `${skillLabel(skillKey)} (${attrAbbr(meta.attr)})`,
    actorName: actor.name,
    img: actor.img,
    total,
    dice: diceTokens(dice),
    outcome: outcome.outcome,
    outcomeClass: outcome.outcomeClass,
    dcLabel: `DC ${dc}`,
    rows,
    notes: [...pens.map(p => t("Card.Notes.DiceMods", { mods: p })), ...notes]
  };
  const message = await sendCard(actor, cardData, roll, { type: "skill", skill: skillKey, total, dc, outcome: outcome.outcome });
  return { total, dice, diceCount, dc, outcome: outcome.outcome, outcomeClass: outcome.outcomeClass, isCrit: outcome.isCrit, isPifia: outcome.isPifia, message };
}

/* ========================================================================== */
/*  TIRADAS DE RESISTENCIA                                                     */
/* ========================================================================== */

function resistanceName(isFisica) {
  return t(isFisica ? "Sheet.ResistFisica" : "Sheet.ResistMental");
}

export async function openResistanceRoll(actor, kind) {
  const isFisica = kind === "fisica";
  const label = resistanceName(isFisica);
  const fields = [
    { type: "note", label: t(isFisica ? "Dialog.Resistance.NoteFisica" : "Dialog.Resistance.NoteMental", { label }) },
    { type: "checkbox", name: "recuerdo", label: t("Dialog.Recuerdo"), value: false },
    { type: "number", name: "penExtra", label: t("Dialog.PenExtra"), value: 0, min: 0 },
    { type: "number", name: "bonus", label: t("Dialog.OtherMods"), value: 0 }
  ];
  const opts = await openRollDialog({ title: t("Dialog.Resistance.Title", { label }), fields });
  if (!opts) return null;
  return rollResistance(actor, kind, opts);
}

export async function rollResistance(actor, kind, opts = {}) {
  const isFisica = kind === "fisica";
  const sys = actor.system;
  const d = sys.derived;
  const target = isFisica ? d.resFisica : d.resMental;
  const label = resistanceName(isFisica);
  const recuerdo = !!opts.recuerdo;
  const penExtra = Math.max(0, Number(opts.penExtra) || 0);
  const base = 3 - (isFisica ? d.penSalud : 0) + (recuerdo ? 2 : 0) - penExtra;
  const diceCount = clamp(base, 0, 5);

  let roll = null;
  let dice = [];
  if (diceCount > 0) {
    roll = new Roll(`${diceCount}d6`);
    await roll.evaluate();
    dice = diceResults(roll);
  }
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const bonus = Number(opts.bonus) || 0;
  const total = diceSum + bonus;
  const success = total >= target;
  const rows = [
    { label: t("Card.Rows.Dice"), value: diceCount > 0 ? `${diceCount}D6 → [${dice.join(", ")}] = ${diceSum}` : "0D6 = 0" },
    { label: t("Card.Rows.ResistValue"), value: `${target}` }
  ];
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: `${bonus >= 0 ? "+" : ""}${bonus}` });
  const notes = [];
  if (isFisica && d.penSalud) notes.push(t("Card.Notes.PenSaludNote", { pen: d.penSalud }));
  if (recuerdo) notes.push(t("Card.Notes.RecuerdoBonusNote"));
  if (penExtra) notes.push(t("Card.Notes.PenExtraNote", { pen: penExtra }));
  notes.push(t(isFisica ? "Card.Notes.ResistFisicaFail" : "Card.Notes.ResistMentalFail"));

  const cardData = {
    title: label,
    actorName: actor.name,
    img: actor.img,
    total,
    dice: diceTokens(dice),
    outcome: success ? t("Outcomes.supera") : t("Outcomes.fallaRes"),
    outcomeClass: success ? "exito" : "fallo",
    dcLabel: t("Card.Labels.TargetValue", { value: target }),
    rows,
    notes
  };
  const message = await sendCard(actor, cardData, roll, { type: "resistance", kind, total, target, success });
  return { total, dice, diceCount, target, success, message };
}

/* ========================================================================== */
/*  MAGIA / PSIONICA                                                           */
/* ========================================================================== */

export async function openMagicRoll(actor) {
  const sys = actor.system;
  const fields = [
    { type: "note", label: t("Dialog.Magic.Note", { dice: Number(sys.magia) || 0 }) },
    { type: "number", name: "dc", label: t("Dialog.Magic.DC"), value: getDC(), min: 1 },
    { type: "number", name: "bonusAtributo", label: t("Dialog.Magic.AttrBonus"), value: 0 },
    { type: "checkbox", name: "proeza", label: t("Dialog.SpendProeza"), value: false },
    { type: "checkbox", name: "recuerdo", label: t("Dialog.Recuerdo"), value: false },
    { type: "number", name: "penExtra", label: t("Dialog.PenExtra"), value: 0, min: 0 },
    { type: "number", name: "bonus", label: t("Dialog.OtherMods"), value: 0 }
  ];
  const opts = await openRollDialog({ title: t("Dialog.Magic.Title"), fields });
  if (!opts) return null;
  return rollMagic(actor, opts);
}

export async function rollMagic(actor, opts = {}) {
  const sys = actor.system;
  const d = sys.derived;
  const dc = Number(opts.dc) > 0 ? Number(opts.dc) : getDC();
  await saveDC(dc);
  const recuerdo = !!opts.recuerdo;
  const proeza = !!opts.proeza;
  const extraDice = recuerdo ? 2 : (proeza ? 1 : 0);
  const penExtra = Math.max(0, Number(opts.penExtra) || 0);
  const rawDice = (Number(sys.magia) || 0) + extraDice - d.penSalud - penExtra;
  const diceCount = clamp(rawDice, 0, 5);

  let roll = null;
  let dice = [];
  if (diceCount > 0) {
    roll = new Roll(`${diceCount}d6`);
    await roll.evaluate();
    dice = diceResults(roll);
  }
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const bonusAtributo = Number(opts.bonusAtributo) || 0;
  const bonus = Number(opts.bonus) || 0;
  const total = diceSum + bonusAtributo + bonus;
  const outcome = outcomeData({ dice, total, dc });
  const rows = [
    { label: t("Card.Rows.Dice"), value: diceCount > 0 ? `${diceCount}D6 → [${dice.join(", ")}] = ${diceSum}` : "0D6 = 0" },
    { label: t("Card.Rows.PowerAttr"), value: `${bonusAtributo >= 0 ? "+" : ""}${bonusAtributo}` }
  ];
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: `${bonus >= 0 ? "+" : ""}${bonus}` });
  const coste = dc <= 8 ? 2 : (dc <= 12 ? 4 : 6);
  const notes = [t("Card.Notes.PowerCost", { cost: coste })];
  const cardData = {
    title: t("Card.Titles.Magic"),
    actorName: actor.name,
    img: actor.img,
    total,
    dice: diceTokens(dice),
    outcome: outcome.outcome,
    outcomeClass: outcome.outcomeClass,
    dcLabel: `DC ${dc}`,
    rows,
    notes
  };
  const message = await sendCard(actor, cardData, roll, { type: "magic", total, dc, outcome: outcome.outcome });
  return { total, dice, diceCount, dc, outcome: outcome.outcome, outcomeClass: outcome.outcomeClass, isCrit: outcome.isCrit, isPifia: outcome.isPifia, message };
}

/* ========================================================================== */
/*  INICIATIVA                                                                 */
/* ========================================================================== */

export async function rollInitiativeRoll(actor) {
  const d = actor.system.derived;
  const roll = new Roll("1d6");
  await roll.evaluate();
  const die = diceResults(roll)[0] ?? 0;
  const total = die + d.iniciativa;
  const notes = [t("Card.Notes.Initiative", { die, bonus: d.iniciativa })];
  if (die === 6) notes.push(t("Card.Notes.InitiativeSix"));
  const cardData = {
    title: t("Card.Titles.Initiative"),
    actorName: actor.name,
    img: actor.img,
    total,
    dice: diceTokens([die]),
    outcome: die === 6 ? t("Outcomes.seis") : "",
    outcomeClass: die === 6 ? "critico" : "",
    rows: [{ label: t("Card.Rows.Die"), value: `${die}` }, { label: t("Card.Rows.Initiative"), value: `${d.iniciativa >= 0 ? "+" : ""}${d.iniciativa}` }],
    notes
  };
  const message = await sendCard(actor, cardData, roll, { type: "initiative", total });

  // Actualizar el Combatiente si el actor está en el combate activo
  const combat = game.combats?.active ?? game.combat ?? null;
  if (combat) {
    const combatant = combat.combatants.find(c => c.actor?.id === actor.id || c.actor?.uuid === actor.uuid);
    if (combatant && (combatant.isOwner || game.user.isGM)) {
      try { await combatant.update({ initiative: total }); } catch (e) { console.warn("Ysystem3 | No se pudo actualizar la iniciativa", e); }
    }
  }
  return { die, total, message };
}

/**
 * Sustituye Combat#rollInitiative para usar 1D6 + DES + INT (sistema Ysystem3).
 */
export function patchCombatInitiative() {
  const proto = foundry.documents.Combat?.prototype ?? Combat.prototype;
  if (!proto || proto._ysystem3Patched) return;
  proto.rollInitiative = async function (ids, { updateTurn = true } = {}) {
    ids = typeof ids === "string" ? [ids] : ids;
    const updates = [];
    for (const id of ids) {
      const combatant = this.combatants.get(id);
      if (!combatant?.isOwner) continue;
      const actor = combatant.actor;
      const d = actor?.system?.derived;
      const roll = new Roll("1d6");
      await roll.evaluate();
      const die = diceResults(roll)[0] ?? 0;
      const iniBonus = d ? d.iniciativa : 0;
      const total = die + iniBonus;
      updates.push({ _id: id, initiative: total });
      if (actor) {
        const notes = [t("Card.Notes.Initiative", { die, bonus: iniBonus })];
        if (die === 6) notes.push(t("Card.Notes.InitiativeSixShort"));
        const cardData = {
          title: t("Card.Titles.Initiative"),
          actorName: combatant.name ?? actor.name,
          img: actor.img,
          total,
          dice: diceTokens([die]),
          outcome: die === 6 ? t("Outcomes.seis") : "",
          outcomeClass: die === 6 ? "critico" : "",
          rows: [{ label: t("Card.Rows.Die"), value: `${die}` }, { label: t("Card.Rows.Initiative"), value: `${iniBonus >= 0 ? "+" : ""}${iniBonus}` }],
          notes
        };
        await sendCard(actor, cardData);
      }
    }
    if (!updates.length) return this;
    const updateOptions = { turnEvents: false };
    if (!updateTurn) updateOptions.combatTurn = this.turn;
    await this.updateEmbeddedDocuments("Combatant", updates, updateOptions);
    return this;
  };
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

export async function openAttackRoll(actor, index) {
  const arma = actor.system.armas?.[index];
  if (!arma) return null;
  const target = getTargetToken();
  if (!target) {
    ui.notifications.warn(t("Notifications.SelectTargetAttack"));
    return null;
  }
  const skillKey = arma.ataque === "punteria" ? "punteria" : "lucha";
  const meta = SKILLS[skillKey];
  const armorPen = skillKey === "lucha" ? actor.system.derived.penProteccion : 0;
  const apuntarLabel = apuntarMultiplicador(arma) === 2 ? t("Dialog.Attack.ApuntarRanged") : t("Dialog.Attack.ApuntarMelee");
  const fields = [
    { type: "note", label: t("Dialog.Attack.NoteTarget", { weapon: arma.nombre, attack: armaAtaqueLabel(arma.ataque), target: target.name, defense: targetDefense(target.actor) }) },
    { type: "note", label: diceSummaryNote(actor, skillKey, armorPen) },
    { type: "checkbox", name: "profesion", label: t("Dialog.IsProfession"), value: false },
    { type: "number", name: "ayuda", label: t("Dialog.Helpers"), value: 0, min: 0, max: 5 },
    { type: "checkbox", name: "proeza", label: t("Dialog.SpendProeza"), value: false },
    { type: "checkbox", name: "recuerdo", label: t("Dialog.Recuerdo"), value: false },
    { type: "number", name: "penExtra", label: t("Dialog.Attack.PenExtra"), value: 0, min: 0 },
    { type: "number", name: "apuntar", label: apuntarLabel, value: 0, min: 0, max: 5 },
    { type: "number", name: "bonus", label: t("Dialog.OtherMods"), value: 0 }
  ];
  const opts = await openRollDialog({ title: t("Dialog.Attack.Title", { weapon: arma.nombre }), fields });
  if (!opts) return null;
  return rollAttack(actor, index, opts);
}

export async function rollAttack(actor, index, opts = {}) {
  const arma = actor.system.armas?.[index];
  if (!arma) throw new Error(t("Errors.WeaponNotFound"));
  const target = getTargetToken();
  if (!target) { ui.notifications.warn(t("Notifications.SelectTargetAttack")); return null; }
  const targetActor = target.actor;
  const skillKey = arma.ataque === "punteria" ? "punteria" : "lucha";
  const meta = SKILLS[skillKey];
  const sys = actor.system;
  const d = sys.derived;
  const defense = targetDefense(targetActor);

  const baseDice = Number(sys.skills?.[skillKey]) || 0;
  const recuerdo = !!opts.recuerdo;
  const proeza = !!opts.proeza;
  const extraDice = recuerdo ? 2 : (proeza ? 1 : 0);
  const armorPen = skillKey === "lucha" ? d.penProteccion : 0;
  const penExtra = Math.max(0, Number(opts.penExtra) || 0);
  const rawDice = baseDice + extraDice - d.penSalud - armorPen - penExtra;
  const availableDice = clamp(rawDice, 0, 5);
  // Apuntar: se sacrifican dados de la propia tirada de ataque (nunca más de los disponibles)
  const apuntarSolicitado = Math.max(0, Number(opts.apuntar) || 0);
  const apuntar = Math.min(apuntarSolicitado, availableDice);
  const diceCount = availableDice - apuntar;
  const apuntarMult = apuntarMultiplicador(arma);

  let roll = null;
  let dice = [];
  if (diceCount > 0) {
    roll = new Roll(`${diceCount}d6`);
    await roll.evaluate();
    dice = diceResults(roll);
  }
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const attrBonus = Number(sys.attributes[meta.attr]) || 0;
  const profBonus = opts.profesion ? 3 : 0;
  const ayudaBonus = Math.min(10, Math.max(0, Number(opts.ayuda) || 0) * 2);
  const bonus = Number(opts.bonus) || 0;
  const total = diceSum + attrBonus + profBonus + ayudaBonus + bonus;

  const outcome = outcomeData({ dice, total, dc: defense });
  let outcomeText = outcome.outcome;
  let outcomeClass = outcome.outcomeClass;
  if (outcome.isPifia) outcomeText = t("Outcomes.pifiaAtaque");
  else if (outcome.isCrit) outcomeText = t("Outcomes.criticoAtaque");
  else if (outcome.outcomeClass === "exito") { outcomeText = t("Outcomes.impacto"); outcomeClass = "exito"; }
  else if (outcome.outcomeClass === "fallo") { outcomeText = t("Outcomes.falloAtaque"); outcomeClass = "fallo"; }

  const rows = [
    { label: t("Card.Rows.Dice"), value: diceCount > 0 ? `${diceCount}D6 → [${dice.join(", ")}] = ${diceSum}` : "0D6 = 0" },
    { label: t("Card.Rows.Attribute", { attr: attrAbbr(meta.attr) }), value: `${attrBonus >= 0 ? "+" : ""}${attrBonus}` }
  ];
  if (profBonus) rows.push({ label: t("Card.Rows.Profession"), value: "+3" });
  if (ayudaBonus) rows.push({ label: t("Card.Rows.Help"), value: `+${ayudaBonus}` });
  if (apuntar > 0) rows.push({ label: t("Card.Rows.ApuntarSacrificed"), value: t("Card.Rows.ApuntarValue", { dice: apuntar, bonus: apuntar * apuntarMult }) });
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: `${bonus >= 0 ? "+" : ""}${bonus}` });
  const notes = [t("Card.Notes.AttackTarget", { target: target.name, defense, armor: targetArmorActorText(targetActor) })];
  if (recuerdo && proeza) notes.push(t("Card.Notes.RecuerdoProezaConflict"));
  if (rawDice > 5) notes.push(t("Card.Notes.DiceCap5"));
  if (apuntarSolicitado > apuntar) notes.push(t("Card.Notes.ApuntarExcess", { applied: apuntar, requested: apuntarSolicitado }));
  if (apuntar > 0) notes.push(t(apuntarMult === 2 ? "Card.Notes.ApuntarRanged" : "Card.Notes.ApuntarMelee", { dice: apuntar, bonus: apuntar * apuntarMult }));
  if (d.penSalud) notes.push(t("Card.Notes.PenSaludNote", { pen: d.penSalud }));
  if (armorPen) notes.push(t("Card.Notes.PenProtNote", { pen: armorPen }));
  if (penExtra) notes.push(t("Card.Notes.PenExtraNote", { pen: penExtra }));

  // En impactos y críticos, la tarjeta muestra un botón para aplicar el daño directamente
  const hits = outcomeClass === "exito" || outcomeClass === "critico";
  const chatDamage = hits ? { actorId: actor.id, weaponIndex: index, critico: outcome.isCrit, apuntar, targetId: target.id } : null;

  const cardData = {
    title: t("Card.Titles.Attack", { weapon: arma.nombre }),
    actorName: actor.name,
    img: actor.img,
    total,
    dice: diceTokens(dice),
    outcome: outcomeText,
    outcomeClass,
    dcLabel: t("Card.Labels.Defense", { value: defense }),
    rows,
    notes,
    chatDamage
  };
  const message = await sendCard(actor, cardData, roll, {
    type: "attack", actorId: actor.id, weaponIndex: index, weapon: arma.nombre,
    target: target.name, targetId: target.id, total, defense, outcome: outcomeText, apuntar
  });
  return { total, dice, diceCount, apuntar, defense, outcome: outcomeText, outcomeClass, isCrit: outcome.isCrit, isPifia: outcome.isPifia, message };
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

function targetArmorActorText(targetActor) {
  const arm = targetArmor(targetActor);
  return arm ? t("Card.Notes.AttackTargetArmor", { armor: arm }) : "";
}

/**
 * Abre el diálogo de daño de un arma.
 * @param {Actor} actor
 * @param {number} index                 Índice del arma en system.armas
 * @param {{critico?: boolean, apuntar?: number, targetTokenId?: string}} [overrides]
 *        Valores precargados (p. ej. desde el botón «Daño» de una tarjeta de ataque)
 */
export async function openDamageRoll(actor, index, overrides = {}) {
  const arma = actor.system.armas?.[index];
  if (!arma) return null;
  const target = resolveTargetToken(overrides.targetTokenId);
  if (!target) {
    ui.notifications.warn(t("Notifications.SelectTargetDamage"));
    return null;
  }
  const danoTotal = armaDanoTotal(arma, actor.system.attributes);
  const maxProezas = maxProezasDano(arma);
  const apuntarMult = apuntarMultiplicador(arma);
  const lastApuntar = getLastAttackApuntar(actor, index);
  const defaultApuntar = overrides.apuntar !== undefined
    ? clamp(Math.max(0, Number(overrides.apuntar) || 0), 0, 5)
    : lastApuntar;
  const defaultCritico = !!overrides.critico;
  const armor = targetArmor(target.actor);
  const fields = [
    { type: "note", label: t("Dialog.Damage.Note", { weapon: arma.nombre, total: danoTotal, base: arma.dano_base, bonus: armaBonifLabel(arma.bonif), target: target.name, armor: armor ? t("Dialog.Damage.NoteArmor", { armor }) : "" }) },
    ...(defaultApuntar > 0 ? [{ type: "note", label: t("Dialog.Damage.LastApuntar", { dice: defaultApuntar, bonus: defaultApuntar * apuntarMult }) }] : []),
    { type: "number", name: "proezasDano", label: t(maxProezas === 3 ? "Dialog.Damage.ProezasFirearm" : "Dialog.Damage.Proezas", { max: maxProezas }), value: 0, min: 0, max: maxProezas },
    { type: "number", name: "apuntar", label: t(apuntarMult === 2 ? "Dialog.Damage.ApuntarRanged" : "Dialog.Damage.ApuntarMelee"), value: defaultApuntar, min: 0, max: 5 },
    { type: "checkbox", name: "critico", label: t("Dialog.Damage.Crit"), value: defaultCritico }
  ];
  const opts = await openRollDialog({ title: t("Dialog.Damage.Title", { weapon: arma.nombre }), fields, okLabel: t("Dialog.ApplyDamage") });
  if (!opts) return null;
  return rollDamage(actor, index, { ...opts, targetTokenId: overrides.targetTokenId });
}

export async function rollDamage(actor, index, opts = {}) {
  const arma = actor.system.armas?.[index];
  if (!arma) throw new Error(t("Errors.WeaponNotFound"));
  const target = resolveTargetToken(opts.targetTokenId);
  if (!target) { ui.notifications.warn(t("Notifications.SelectTargetDamage")); return null; }
  const targetActor = target.actor;

  const critico = !!opts.critico;
  const maxProezas = maxProezasDano(arma);
  const proezasSolicitadas = Math.max(0, Number(opts.proezasDano) || 0);
  const proezas = Math.min(proezasSolicitadas, maxProezas);
  const apuntar = clamp(Math.max(0, Number(opts.apuntar) || 0), 0, 5);
  const fixed = armaDanoTotal(arma, actor.system.attributes) * (critico ? 2 : 1);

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

  const armor = critico ? 0 : targetArmor(targetActor);
  const total = Math.max(0, fixed + proezasTotal + apuntarTotal - armor);

  const rows = [
    { label: critico ? t("Card.Rows.FixedDamageCrit") : t("Card.Rows.FixedDamage"), value: `${fixed}` }
  ];
  if (proezas > 0) rows.push({ label: t("Card.Rows.Proezas", { count: proezas, dice: proezasDice.join(", ") }), value: `+${proezasTotal}` });
  if (apuntarDados > 0) rows.push({ label: t("Card.Rows.ApuntarDice", { count: apuntarDados }), value: `+${apuntarTotal}` });
  rows.push({ label: critico ? t("Card.Rows.ArmorIgnored") : t("Card.Rows.ArmorTarget"), value: critico ? "0" : `−${armor}` });
  rows.push({ label: t("Card.Rows.DamageTotal"), value: `${total}` });

  const notes = [];
  if (proezasSolicitadas > proezas) notes.push(t("Card.Notes.ProezasCap", { max: maxProezas, applied: proezas }));
  if (proezas > 0) notes.push(t("Card.Notes.ProezasExplode", { count: proezas }));
  if (apuntarDados > 0) notes.push(t("Card.Notes.ApuntarDice", { count: apuntarDados }));
  notes.push(t(critico ? "Card.Notes.CritDamage" : "Card.Notes.ArmorReduces"));

  let saludText = "";
  let applied = false;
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

  const cardData = {
    title: t("Card.Titles.Damage", { weapon: arma.nombre }),
    actorName: actor.name,
    img: actor.img,
    total,
    dice: null,
    outcome: t(applied ? "Outcomes.dano" : "Outcomes.danoPendiente"),
    outcomeClass: "dano",
    dcLabel: t("Card.Labels.Target", { target: target.name }),
    rows,
    notes
  };
  const message = await sendCard(actor, cardData, null, { type: "damage", weapon: arma.nombre, target: target.name, total, saludText, applied });
  return { total, fixed, proezasTotal, apuntarTotal, armor, saludText, applied, message };
}

/**
 * Abre el diálogo de daño desde el botón «Daño» de una tarjeta de ataque que ha impactado.
 * Usa el actor, el arma, el objetivo, el crítico y los dados apuntados de ese ataque.
 */
export async function openDamageRollFromChat(data = {}) {
  const actor = game.actors?.get(data.actorId);
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return null; }
  const index = Number(data.weaponIndex);
  if (!actor.system.armas?.[index]) { ui.notifications.warn(t("Errors.WeaponNotFound")); return null; }
  if (!actor.isOwner && !game.user.isGM) { ui.notifications.warn(t("Notifications.NotOwner")); return null; }
  return openDamageRoll(actor, index, {
    critico: String(data.critico) === "1" || data.critico === true,
    apuntar: Number(data.apuntar) || 0,
    targetTokenId: data.targetId || null
  });
}

let chatListenersBound = false;

/** Escucha (una sola vez) los clics en los botones «Daño» de las tarjetas de ataque. */
export function registerChatListeners() {
  if (chatListenersBound) return;
  chatListenersBound = true;
  document.addEventListener("click", (event) => {
    const btn = event.target?.closest?.(".ys-chat-damage-btn");
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    openDamageRollFromChat({
      actorId: btn.dataset.actorId,
      weaponIndex: btn.dataset.weaponIndex,
      critico: btn.dataset.critico,
      apuntar: btn.dataset.apuntar,
      targetId: btn.dataset.targetId
    });
  });
}
