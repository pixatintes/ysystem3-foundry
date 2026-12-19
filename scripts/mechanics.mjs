// Ysystem3 — mecánicas de sesión, umbrales, pánico, estados, acciones de combate y recursos narrativos
import { t } from "./i18n.mjs";
import { clamp, attrAbbr, skillLabel, ARMOR_PENALTY_ATTRS } from "./config.mjs";
import * as rolls from "./rolls.mjs";

const NOTICE_TEMPLATE = "systems/ysystem3/templates/notice-card.hbs";
const SYSTEM_ID = "ysystem3";
const THRESHOLDS = [16, 11, 7, 4, 2];

const { esc, chatButtons, rollDice, sendNotice } = rolls;

/* ========================================================================== */
/*  ESTADOS PERSONALIZADOS                                                     */
/* ========================================================================== */

export const CUSTOM_STATUSES = [
  { id: "ys-sorprendido", name: "YSYSTEM3.Statuses.Surprised", img: "icons/svg/daze.svg" },
  { id: "ys-inmovilizado", name: "YSYSTEM3.Statuses.Immobilized", img: "icons/svg/net.svg" },
  { id: "ys-crisis", name: "YSYSTEM3.Statuses.Crisis", img: "icons/svg/terror.svg" },
  { id: "ys-enloquecido", name: "YSYSTEM3.Statuses.Madness", img: "icons/svg/eye.svg" },
  { id: "ys-arma-caida", name: "YSYSTEM3.Statuses.WeaponDropped", img: "icons/svg/sword.svg" },
  { id: "ys-arma-encasquillada", name: "YSYSTEM3.Statuses.WeaponJammed", img: "icons/svg/hazard.svg" }
];

export function registerStatuses() {
  for (const status of CUSTOM_STATUSES) {
    if (!CONFIG.statusEffects.some(s => s.id === status.id)) CONFIG.statusEffects.push(status);
  }
}

function hasStatus(actor, id) {
  return !!actor?.statuses?.has?.(id);
}

async function setStatusSafe(actor, statusId, active = true) {
  if (!actor) return false;
  try { await actor.toggleStatusEffect(statusId, { active }); return true; }
  catch (err) { console.warn(`Ysystem3 | No se pudo ${active ? "aplicar" : "quitar"} el estado ${statusId}`, err); return false; }
}

function isPJ(actor) { return actor?.type === "pj"; }
function proezasOf(actor) { return Math.max(0, Number(actor?.system?.proezas?.value) || 0); }
function canModify(actor) { return !!actor && (actor.isOwner || game.user.isGM); }

/* ========================================================================== */
/*  UMBRALES DE SALUD Y ESTABILIDAD                                            */
/* ========================================================================== */

const prevQueue = new WeakMap();
const prevResources = new WeakMap();

function vitalPathsPresent(obj) {
  return foundry.utils.hasProperty(obj, "system.salud.value") || foundry.utils.hasProperty(obj, "system.estabilidad.value");
}

function resourcesChanged(data) {
  return foundry.utils.hasProperty(data, "system.attributes") || foundry.utils.hasProperty(data, "system.magia");
}

export function registerHooks() {
  Hooks.on("preUpdateActor", (actor, data, options, userId) => {
    if (userId && userId !== game.user.id) return;
    if (!actor?.system) return;
    if (resourcesChanged(data)) {
      const d = actor.system.derived ?? {};
      prevResources.set(actor, {
        poderMax: Number(d.poderMax) || 0,
        proezasMax: Number(d.proezasMax) || 0,
        saludMax: Number(actor.system.salud?.max) || 0,
        saludValue: Number(actor.system.salud?.value) || 0,
        estabMax: Number(actor.system.estabilidad?.max) || 0,
        estabValue: Number(actor.system.estabilidad?.value) || 0
      });
    }
    if (!vitalPathsPresent(data)) return;
    // Solo encolar si la actualización realmente cambia algún valor vital (evita desalinear la cola)
    const newSalud = foundry.utils.getProperty(data, "system.salud.value");
    const newEstab = foundry.utils.getProperty(data, "system.estabilidad.value");
    const curSalud = Number(actor.system.salud?.value) || 0;
    const curEstab = Number(actor.system.estabilidad?.value) || 0;
    const changesSalud = newSalud !== undefined && (Number(newSalud) || 0) !== curSalud;
    const changesEstab = newEstab !== undefined && (Number(newEstab) || 0) !== curEstab;
    if (!changesSalud && !changesEstab) return;
    const q = prevQueue.get(actor) ?? [];
    q.push({
      salud: curSalud,
      estabilidad: curEstab,
      saludChanged: changesSalud,
      estabChanged: changesEstab
    });
    prevQueue.set(actor, q);
  });

  Hooks.on("updateActor", (actor, changed, options, userId) => {
    // Ignorar actualitzacions d'altres clients abans de consumir la cua local
    if (userId !== game.user.id) return;
    if (!actor?.system) return;
    const prevR = prevResources.get(actor);
    if (prevR) {
      prevResources.delete(actor);
      syncInitialResources(actor, prevR).catch(err => console.warn("Ysystem3 | Error al sincronizar recursos iniciales", err));
    }
    if (!vitalPathsPresent(changed)) return;
    const q = prevQueue.get(actor);
    const prev = q?.shift();
    if (!prev) return;
    handleVitalChange(actor, prev).catch(err => console.warn("Ysystem3 | Error al comprobar umbrales", err));
  });
}

/** Mantener sincronizados los recursos "iniciales" cuando cambian atributos o Magia. */
async function syncInitialResources(actor, prev) {
  const d = actor.system.derived ?? {};
  const updates = {};
  const newPoder = Number(d.poderMax) || 0;
  const newProezas = Number(d.proezasMax) || 0;
  const newSalud = Math.max(0, Number(d.saludMaxSugerida) || 0);
  const newEstab = Math.max(0, Number(d.estabilidadMaxSugerida) || 0);

  if (newPoder !== prev.poderMax && (Number(actor.system.poder?.value) || 0) === prev.poderMax) {
    updates["system.poder.value"] = newPoder;
  }
  if (newProezas !== prev.proezasMax && (Number(actor.system.proezas?.value) || 0) === prev.proezasMax) {
    updates["system.proezas.value"] = newProezas;
  }
  if (newSalud !== prev.saludMax) {
    updates["system.salud.max"] = newSalud;
    if ((Number(actor.system.salud?.value) || 0) === prev.saludValue && prev.saludValue === prev.saludMax) {
      updates["system.salud.value"] = newSalud;
    }
  }
  if (newEstab !== prev.estabMax) {
    updates["system.estabilidad.max"] = newEstab;
    if ((Number(actor.system.estabilidad?.value) || 0) === prev.estabValue && prev.estabValue === prev.estabMax) {
      updates["system.estabilidad.value"] = newEstab;
    }
  }
  if (Object.keys(updates).length) await actor.update(updates);
}

/** En pujar el valor per sobre d'un llindar, es desmarca perquè pugui tornar a activar-se en baixar. */
async function clearRecoveredThresholds(actor, kind, prev, now) {
  const field = kind === "rf" ? "umbrales_rf" : "umbrales_rm";
  const flags = actor.system[field] ?? {};
  const updates = {};
  for (const th of THRESHOLDS) {
    if (prev < th && now >= th && flags[`u${th}`]) updates[`system.${field}.u${th}`] = false;
  }
  if (Object.keys(updates).length) {
    try { await actor.update(updates); }
    catch (err) { console.warn("Ysystem3 | No s'han pogut desmarcar els llindars recuperats", err); }
  }
}

async function handleVitalChange(actor, prev) {
  const saludNow = Number(actor.system.salud?.value) || 0;
  const estabNow = Number(actor.system.estabilidad?.value) || 0;

  if (prev.saludChanged && prev.salud !== saludNow) {
    if (saludNow <= 0 && prev.salud > 0) {
      // Mort directa: marcar els llindars travessats sense demanar tirades intermèdies
      await checkThresholds(actor, "rf", prev.salud, saludNow, { prompts: false });
      await announceDeath(actor);
    } else if (prev.salud > saludNow) await checkThresholds(actor, "rf", prev.salud, saludNow);
    else if (saludNow > prev.salud) await clearRecoveredThresholds(actor, "rf", prev.salud, saludNow);
  }
  if (isPJ(actor) && prev.estabChanged && prev.estabilidad !== estabNow) {
    if (estabNow <= 0 && prev.estabilidad > 0) {
      await checkThresholds(actor, "rm", prev.estabilidad, estabNow, { prompts: false });
      await announceMadness(actor);
    } else if (prev.estabilidad > estabNow) await checkThresholds(actor, "rm", prev.estabilidad, estabNow);
    else if (estabNow > prev.estabilidad) await clearRecoveredThresholds(actor, "rm", prev.estabilidad, estabNow);
  }
}

async function announceDeath(actor) {
  await setStatusSafe(actor, "dead", true);
  await sendNotice(actor, {
    title: t("Prompts.DeadTitle"), actorName: actor.name, img: actor.img, noticeClass: "ys-chat-pifia",
    bodyHtml: esc(t("Prompts.DeadBody", { actor: actor.name }))
  }, { notice: "death" });
}

async function announceMadness(actor) {
  await setStatusSafe(actor, "ys-enloquecido", true);
  await sendNotice(actor, {
    title: t("Prompts.MadnessTitle"), actorName: actor.name, img: actor.img, noticeClass: "ys-chat-pifia",
    bodyHtml: esc(t("Prompts.MadnessBody", { actor: actor.name }))
  }, { notice: "madness" });
}

async function checkThresholds(actor, kind, prev, now, { prompts = true } = {}) {
  const field = kind === "rf" ? "umbrales_rf" : "umbrales_rm";
  const flags = actor.system[field] ?? {};
  const crossed = THRESHOLDS.filter(th => prev >= th && now < th && !flags[`u${th}`]);
  if (!crossed.length) return;

  const updates = {};
  for (const th of crossed) updates[`system.${field}.u${th}`] = true;
  try { await actor.update(updates); } catch (err) { console.warn("Ysystem3 | No se pudieron marcar los umbrales", err); }
  if (!prompts) return;

  const loss = kind === "rm" ? Math.max(0, prev - now) : 0;
  const lossRange = loss >= 7 ? "7" : (loss === 6 ? "6" : (loss >= 4 ? "4-5" : "1-3"));
  for (const th of crossed) {
    await postThresholdPrompt(actor, kind, th, prev, now, lossRange);
  }
}

async function postThresholdPrompt(actor, kind, threshold, prev, now, lossRange) {
  const isRF = kind === "rf";
  const state = {
    kind: "thresholdPrompt", actorId: actor.id, actorUuid: actor.uuid,
    rkind: kind, threshold, prev, now, lossRange
  };
  const penPoder = Number(actor.system.derived.penPoder) || 0;
  const diceCount = clamp(3 - (isRF ? (actor.system.derived.penSalud || 0) : 0) - penPoder, 0, 5);
  const target = isRF ? actor.system.derived.resFisica : actor.system.derived.resMental;
  const btn = chatButtons([{
    action: "rollThreshold", label: t(isRF ? "Prompts.RollRF" : "Prompts.RollRM"), icon: "fa-dice", cls: "ys-btn-roll",
    title: t("Prompts.RollThresholdTitle")
  }]);
  await sendNotice(actor, {
    title: t(isRF ? "Prompts.ThresholdTitleRF" : "Prompts.ThresholdTitleRM", { threshold }),
    actorName: actor.name, img: actor.img, noticeClass: "ys-chat-aviso",
    bodyHtml: esc(t(isRF ? "Prompts.ThresholdBodyRF" : "Prompts.ThresholdBodyRM", {
      actor: actor.name, prev, now, threshold, dice: diceCount, target
    })),
    rows: [],
    notes: [t("Prompts.ThresholdNote")],
    chatActionsHtml: btn
  }, { notice: "threshold", state });
}

async function handleThresholdRoll(message) {
  const state = message.flags?.[SYSTEM_ID]?.state;
  if (!state || state.kind !== "thresholdPrompt") return;
  const actor = game.actors?.get(state.actorId) ?? (await rolls.resolveActorByUuid?.(state.actorUuid));
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  if (!canModify(actor)) { ui.notifications.warn(t("Notifications.NotOwner")); return; }
  return rolls.openResistanceRoll(actor, state.rkind === "rf" ? "fisica" : "mental", { lossRange: state.lossRange });
}

/* ========================================================================== */
/*  RECURSOS DE SESIÓN Y PUNTO DE GUIÓN                                        */
/* ========================================================================== */

export async function startSession(actor) {
  if (!game.user.isGM) { ui.notifications.warn(t("Notifications.GMOnly")); return; }
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: t("Session.ConfirmTitle") },
    content: `<p class="ys-dialog-note">${esc(t("Session.ConfirmBody", { actor: actor.name, max: actor.system.derived.proezasMax }))}</p>`,
    rejectClose: false
  });
  if (!ok) return;
  await actor.update({
    "system.proezas.value": Math.max(0, Number(actor.system.derived.proezasMax) || 0),
    "system.recuerdo_usado": false,
    "system.guion_usado": false,
    "system.defecto_leve_usado": false,
    "system.umbrales_rf": { u16: false, u11: false, u7: false, u4: false, u2: false },
    "system.umbrales_rm": { u16: false, u11: false, u7: false, u4: false, u2: false },
    "system.bonos_temp": { agi: 0, aplomo: 0, perspicacia: 0 },
    "system.defensa_completa_usada": false
  });
  ui.notifications.info(t("Notifications.SessionReset", { actor: actor.name }));
}

export async function spendGuion(actor) {
  if (actor.system.guion_usado) { ui.notifications.warn(t("Notifications.GuionAlreadyUsed")); return; }
  const opts = [
    { value: "contact", label: t("Guion.UseContact") },
    { value: "resource", label: t("Guion.UseResource") },
    { value: "object", label: t("Guion.UseObject") }
  ];
  const content = `<div class="ys-dialog">
    <p class="ys-dialog-note">${esc(t("Guion.DialogNote"))}</p>
    <div class="form-group ys-dialog-field"><label>${esc(t("Guion.UseLabel"))}</label><select name="use">${opts.map(o => `<option value="${o.value}">${esc(o.label)}</option>`).join("")}</select></div>
    <div class="form-group ys-dialog-field"><label>${esc(t("Guion.Detail"))}</label><input type="text" name="detail" value=""/></div>
  </div>`;
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: t("Guion.DialogTitle") }, position: { width: 460 }, content,
    buttons: [
      {
        action: "ok", label: t("Guion.Spend"), icon: "fa-solid fa-feather-pointed", default: true,
        callback: (event, button) => {
          const form = button.form;
          return { use: form?.elements?.namedItem("use")?.value ?? "contact", detail: form?.elements?.namedItem("detail")?.value ?? "" };
        }
      },
      { action: "cancel", label: t("Dialog.Cancel"), icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
  });
  if (!result || typeof result !== "object") return;
  await actor.update({ "system.guion_usado": true });
  const useLabel = opts.find(o => o.value === result.use)?.label ?? result.use;
  const detail = String(result.detail || "").trim();
  const body = `<b>${esc(useLabel)}</b>${detail ? `: ${esc(detail)}` : ""}`;
  await sendNotice(actor, {
    title: t("Guion.CardTitle"), actorName: actor.name, img: actor.img, noticeClass: "ys-chat-aviso",
    bodyHtml: body, notes: [t("Guion.CardNote")]
  }, { notice: "guion" });
}

/* ========================================================================== */
/*  BONIFICADORES TEMPORALES, DEFENSA COMPLETA Y AYUDA CON AGILIDAD            */
/* ========================================================================== */

export async function adjustTempBonus(actor, stat, delta = 3) {
  if (!["agi", "aplomo", "perspicacia"].includes(stat)) return;
  if (!isPJ(actor)) { ui.notifications.warn(t("Notifications.PNJNoProezas")); return; }
  if (delta > 0) {
    if (proezasOf(actor) < 1) { ui.notifications.warn(t("Notifications.NoProezas")); return; }
    const key = `system.bonos_temp.${stat}`;
    const current = Number(actor.system.bonos_temp?.[stat]) || 0;
    await actor.update({
      "system.proezas.value": Math.max(0, proezasOf(actor) - 1),
      [key]: current + delta
    });
  } else if (delta < 0) {
    const key = `system.bonos_temp.${stat}`;
    const current = Number(actor.system.bonos_temp?.[stat]) || 0;
    await actor.update({ [key]: current + delta });
  }
}

export async function endTurn(actor) {
  await actor.update({ "system.bonos_temp": { agi: 0, aplomo: 0, perspicacia: 0 }, "system.defensa_completa_usada": false });
  ui.notifications.info(t("Notifications.EndTurnDone", { actor: actor.name }));
}

function actorDisposition(actor) {
  try {
    const active = actor?.getActiveTokens?.(false, true)?.[0];
    const disp = active?.disposition ?? active?.document?.disposition ?? actor?.token?.document?.disposition ?? actor?.token?.disposition ?? actor?.prototypeToken?.disposition;
    return disp === undefined || disp === null ? null : Number(disp);
  } catch { return null; }
}

function tokenDisposition(token) {
  const disp = token?.document?.disposition ?? token?.disposition;
  return disp === undefined || disp === null ? null : Number(disp);
}

/** Els PJ i els PNJ aliats (amics) no es poden ajudar entre si si són de bàndols contraris. */
function isAllyTarget(actor, targetToken) {
  const selfDisp = actorDisposition(actor);
  const targetDisp = tokenDisposition(targetToken);
  if (selfDisp === null || targetDisp === null) return true;
  const HOSTILE = CONST.TOKEN_DISPOSITIONS?.HOSTILE ?? -1;
  const FRIENDLY = CONST.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1;
  return !((selfDisp === FRIENDLY && targetDisp === HOSTILE) || (selfDisp === HOSTILE && targetDisp === FRIENDLY));
}

export async function helpAgility(actor) {
  const targetToken = rolls.getTargetToken();
  const pickedActor = targetToken?.actor ?? null;
  const picksOther = !!pickedActor && pickedActor.id !== actor.id;
  if (picksOther && !isAllyTarget(actor, targetToken)) {
    ui.notifications.warn(t("Combat.AgiHelpNotAlly"));
    return;
  }
  const content = `<div class="ys-dialog">
    <p class="ys-dialog-note">${esc(t("Combat.AgiHelpDialogNote"))}</p>
    <div class="form-group ys-dialog-field"><label>${esc(t("Combat.AgiHelpDiceLabel"))}</label><select name="dice"><option value="1">1D</option><option value="2">2D</option></select></div>
  </div>`;
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: t("Combat.AgiHelpTitle") }, position: { width: 440 }, content,
    buttons: [
      {
        action: "ok", label: t("Dialog.Roll"), icon: "fa-solid fa-dice-d6", default: true,
        callback: (event, button) => ({ dice: Number(button.form?.elements?.namedItem("dice")?.value) || 1 })
      },
      { action: "cancel", label: t("Dialog.Cancel"), icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
  });
  if (!res || typeof res !== "object") return;
  const count = clamp(res.dice, 1, 2);
  const { roll, dice } = await rollDice(count);
  const total = dice.reduce((a, b) => a + b, 0);

  // Restar de la propia Agilidad
  const own = Number(actor.system.bonos_temp?.agi) || 0;
  await actor.update({ "system.bonos_temp.agi": own - total });

  // Sumar a l'alià seleccionat si es pot modificar
  const allyActor = picksOther ? pickedActor : null;
  const allyName = allyActor?.name ?? "";
  let allyApplied = false;
  if (allyActor && (allyActor.isOwner || game.user.isGM)) {
    const allyAgi = Number(allyActor.system.bonos_temp?.agi) || 0;
    try { await allyActor.update({ "system.bonos_temp.agi": allyAgi + total }); allyApplied = true; } catch { allyApplied = false; }
  }
  const notes = [];
  if (allyActor) notes.push(allyApplied ? t("Combat.AgiHelpApplied", { ally: allyName, value: total }) : t("Combat.AgiHelpManualAlly", { ally: allyName, value: total }));
  else notes.push(t("Combat.AgiHelpNoAlly"));
  notes.push(t("Combat.AgiHelpClearNote"));

  await sendNotice(actor, {
    title: t("Combat.AgiHelpTitle"), actorName: actor.name, img: actor.img, noticeClass: "ys-chat-aviso",
    bodyHtml: esc(t("Combat.AgiHelpBody", { actor: actor.name, value: total })),
    rows: [{ label: t("Card.Rows.Dice"), value: `${count}D6 → [${dice.join(", ")}] = ${total}` }],
    notes
  }, { notice: "agiHelp" });
}

export async function defendFull(actor) {
  if (!canModify(actor)) { ui.notifications.warn(t("Notifications.NotOwner")); return; }
  if (actor.system.defensa_completa_usada) {
    ui.notifications.warn(t("Notifications.DefendAlready", { actor: actor.name }));
    return;
  }
  const { dice } = await rollDice(1);
  const die = dice[0] ?? 1;
  const own = Number(actor.system.bonos_temp?.agi) || 0;
  await actor.update({ "system.bonos_temp.agi": own + die, "system.defensa_completa_usada": true });
  await sendNotice(actor, {
    title: t("Combat.DefendTitle"), actorName: actor.name, img: actor.img, noticeClass: "ys-chat-aviso",
    bodyHtml: esc(t("Combat.DefendBody", { actor: actor.name, value: die })),
    rows: [{ label: t("Card.Rows.Die"), value: `${die}` }],
    notes: [t("Combat.DefendNote")]
  }, { notice: "defend" });
}

/* ========================================================================== */
/*  PÁNICO (DJ)                                                                */
/* ========================================================================== */

export async function openPanicTool(actor) {
  if (!game.user.isGM) { ui.notifications.warn(t("Notifications.GMOnly")); return; }
  const content = `<div class="ys-dialog">
    <p class="ys-dialog-note">${esc(t("Prompts.PanicDialogNote", { actor: actor.name }))}</p>
    <div class="form-group ys-dialog-field"><label>${esc(t("Prompts.PanicSeverity"))}</label><input type="number" name="severity" value="2" min="1" max="7" step="1"/></div>
    <div class="form-group ys-dialog-field"><label>${esc(t("Prompts.PanicMode"))}</label><select name="mode">
      <option value="pj">${esc(t("Prompts.PanicModePJ"))}</option>
      <option value="pnj">${esc(t("Prompts.PanicModePNJ"))}</option>
    </select></div>
    <div class="form-group ys-dialog-field ys-check"><label><input type="checkbox" name="perfil"/> ${esc(t("Prompts.PanicProfileBonus"))}</label></div>
  </div>`;
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: t("Prompts.PanicToolTitle") }, position: { width: 460 }, content,
    render: (_event, dialog) => rolls.enhanceNumberInputs(dialog.element),
    buttons: [
      {
        action: "ok", label: t("Prompts.PanicAnnounce"), icon: "fa-solid fa-bullhorn", default: true,
        callback: (event, button) => {
          const f = button.form;
          return {
            severity: clamp(Number(f?.elements?.namedItem("severity")?.value) || 1, 1, 7),
            mode: f?.elements?.namedItem("mode")?.value === "pnj" ? "pnj" : "pj",
            perfil: !!f?.elements?.namedItem("perfil")?.checked
          };
        }
      },
      { action: "cancel", label: t("Dialog.Cancel"), icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
  });
  if (!res || typeof res !== "object") return;
  const state = {
    kind: "panicPrompt", actorId: actor.id, actorUuid: actor.uuid,
    severity: res.severity, mode: res.mode, perfil: !!res.perfil, rolled: false, result: null
  };
  const data = panicPromptData(actor, state);
  await sendNotice(actor, data, { notice: "panic", state });
}

function panicPromptData(actor, state) {
  const aplomo = (Number(actor.system.derived.aplomo) || 0) + (state.perfil ? 3 : 0);
  const diceCount = state.mode === "pnj" ? 2 : state.severity;
  const body = t("Prompts.PanicPromptBody", {
    actor: actor.name, severity: state.severity, dice: diceCount, mode: state.mode === "pnj" ? t("Prompts.PanicModePNJ") : t("Prompts.PanicModePJ"), aplomo, perfil: state.perfil ? t("Prompts.PanicPerfilSuffix") : ""
  });
  const rows = [];
  const notes = [];
  let actions = "";
  let noticeClass = "ys-chat-aviso";
  if (state.rolled && state.result) {
    const r = state.result;
    rows.push({ label: t("Card.Rows.Dice"), value: `${diceCount}D6 → [${r.dice.join(", ")}] = ${r.total}` });
    rows.push({ label: t("Card.Rows.Aplomo"), value: `${aplomo}` });
    notes.push(t(r.lose ? "Prompts.PanicResultTriggered" : "Prompts.PanicResultSafe", { total: r.total, aplomo }));
    notes.push(state.mode === "pnj" ? t(r.lose ? "Prompts.PanicPnjFlee" : "Prompts.PanicPnjHold") : t(r.lose ? "Prompts.PanicLose" : "Prompts.PanicSafe", { loss: state.severity }));
    noticeClass = r.lose ? "ys-chat-pifia" : "";
  } else {
    rows.push({ label: t("Card.Rows.Aplomo"), value: `${aplomo}` });
    actions = chatButtons([{
      action: "panicRoll", label: t("Prompts.PanicRollBtn"), icon: "fa-dice", cls: "ys-btn-roll", title: t("Prompts.PanicRollTitle")
    }]);
  }
  return {
    title: t("Prompts.PanicTitle", { severity: state.severity }), actorName: actor.name, img: actor.img, noticeClass,
    bodyHtml: esc(body), rows, notes, chatActionsHtml: actions
  };
}

async function handlePanicRoll(message) {
  if (!game.user.isGM) { ui.notifications.warn(t("Notifications.GMOnly")); return; }
  const state = message.flags?.[SYSTEM_ID]?.state;
  if (!state || state.kind !== "panicPrompt" || state.rolled) return;
  const actor = game.actors?.get(state.actorId) ?? (await rolls.resolveActorByUuid?.(state.actorUuid));
  if (!actor) { ui.notifications.warn(t("Notifications.ActorNotFound")); return; }
  const count = state.mode === "pnj" ? 2 : clamp(state.severity, 1, 7);
  const { dice } = await rollDice(count);
  const total = dice.reduce((a, b) => a + b, 0);
  const aplomo = (Number(actor.system.derived.aplomo) || 0) + (state.perfil ? 3 : 0);
  const lose = total >= aplomo;
  state.rolled = true;
  state.result = { dice, total, lose };

  if (state.mode === "pj" && lose) {
    const before = Number(actor.system.estabilidad?.value) || 0;
    const after = Math.max(0, before - state.severity);
    try { await actor.update({ "system.estabilidad.value": after }); } catch (err) { console.warn("Ysystem3 | No se pudo aplicar la pérdida de Estabilidad por pánico", err); }
  }

  const content = await foundry.applications.handlebars.renderTemplate(NOTICE_TEMPLATE, panicPromptData(actor, state));
  await message.update({ content, flags: { [SYSTEM_ID]: { type: "notice", notice: "panic", state } } });
}

/* ========================================================================== */
/*  ACCIONES DE COMBATE: INMOVILIZAR, ZAFARSE, HUIR, SORPRENDIDO               */
/* ========================================================================== */

export async function toggleSurprised(actor) {
  if (!game.user.isGM) { ui.notifications.warn(t("Notifications.GMOnly")); return; }
  const active = !hasStatus(actor, "ys-sorprendido");
  const ok = await setStatusSafe(actor, "ys-sorprendido", active);
  if (ok) ui.notifications.info(t(active ? "Notifications.SurprisedOn" : "Notifications.SurprisedOff", { actor: actor.name }));
}

async function openSimpleCombatDialog({ actor, title, targetName, dc, dcLabel, attrKey, skillKey, manualDc = false, onRoll }) {
  const sys = actor.system; const d = sys.derived;
  const armorPen = ARMOR_PENALTY_ATTRS.has(attrKey) ? d.penProteccion : 0;
  let note = t("Dialog.Skill.NoteBase", {
    label: skillLabel(skillKey), attr: attrAbbr(attrKey), dice: Number(sys.skills?.[skillKey]) || 0,
    value: `${Number(sys.attributes[attrKey]) >= 0 ? "+" : "−"}${Math.abs(Number(sys.attributes[attrKey]) || 0)}`
  });
  note += t("Dialog.Skill.NotePenSalud", { pen: d.penSalud });
  if (armorPen) note += t("Dialog.Skill.NotePenProt", { pen: armorPen });
  if (d.penPoder) note += t("Dialog.Skill.NotePenPoder", { pen: d.penPoder });
  note += t("Dialog.Skill.NoteMax");
  const fields = [
    manualDc
      ? { type: "note", label: t("Combat.ManualTargetNote") }
      : { type: "note", label: t("Combat.DCObjective", { target: targetName, dc }) + " · " + dcLabel },
    ...(manualDc ? [rolls.difficultyFieldFor("manualDc", "Combat.ManualDC", dc)] : []),
    { type: "note", label: note },
    { type: "note", label: rolls.resourcesNoteFor(actor) },
    { type: "checkbox", name: "profesion", label: t("Dialog.IsProfession"), value: false },
    rolls.helpDiceFieldFor(),
    rolls.collaboratorFieldFor("Dialog.HelpersSkill"),
    rolls.proezaFieldFor(actor, "Dialog.SpendProezaNoCrit"),
    rolls.recuerdoFieldFor(actor),
    rolls.penaltyDiceFieldFor("Dialog.PenExtraGeneric"),
    rolls.modifierFieldFor("Dialog.OtherMods")
  ];
  const opts = await rolls.openRollDialog({ title, fields });
  if (!opts) return null;
  let effectiveDc = dc;
  if (manualDc) {
    const manualInput = Number(opts.manualDc);
    effectiveDc = Number.isFinite(manualInput) && manualInput > 0
      ? Math.max(1, Math.floor(manualInput))
      : Math.max(1, Math.floor(Number(rolls.getDC()) || 10));
  }
  await onRoll(opts, effectiveDc);
}

export async function immobilize(actor) {
  const target = rolls.getTargetToken();
  const targetActor = target?.actor ?? null;
  const hasTarget = !!targetActor;
  const dc = hasTarget ? (Number(targetActor.system.derived?.agi) || 0) + 3 : Math.max(1, Number(rolls.getDC()) || 10);
  const targetName = hasTarget ? target.name : t("Combat.GenericTarget");
  await openSimpleCombatDialog({
    actor, title: t("Combat.ImmobilizeTitle"), targetName, dc, dcLabel: t("Combat.LluitaLabel"), attrKey: "des", skillKey: "lucha", manualDc: !hasTarget,
    onRoll: async (opts, effectiveDc) => {
      const res = await resolveSimpleRoll(actor, "lucha", "des", opts, effectiveDc);
      const hit = !res.isPifia && (res.success || res.isCrit);
      let statusOk = true; let statusNote = "";
      if (hasTarget && hit) {
        statusOk = await setStatusSafe(targetActor, "ys-inmovilizado", true);
        if (!statusOk) statusNote = t("Notifications.ApplyStatusManually");
      }
      const noteKey = hasTarget ? (hit ? "Combat.ImmobilizeSuccess" : "Combat.ImmobilizeFail") : (hit ? "Combat.ImmobilizeSuccessManual" : "Combat.ImmobilizeFailManual");
      const notes = [t(noteKey, { target: targetName, actor: actor.name })];
      if (statusNote) notes.push(statusNote);
      if (res.isPifia) notes.push(t("Card.Notes.PifiaSkill"));
      if (res.isCrit) { notes.push(t("Card.Notes.CritSkill")); if (isPJ(actor)) notes.push(t("Card.Notes.CritProeza", { actor: actor.name })); }
      await sendNotice(actor, {
        title: t("Combat.ImmobilizeTitle"), actorName: actor.name, img: actor.img, noticeClass: hit ? "ys-chat-exito" : "",
        bodyHtml: esc(hasTarget ? t("Combat.ImmobilizeBody", { actor: actor.name, target: targetName, dc: effectiveDc }) : t("Combat.ImmobilizeBodyManual", { actor: actor.name, dc: effectiveDc })),
        rows: res.rows, notes, chatActionsHtml: ""
      }, { notice: "immobilize" });
    }
  });
}

export async function freeSelf(actor) {
  const target = rolls.getTargetToken();
  const targetActor = target?.actor ?? null;
  const hasTarget = !!targetActor;
  const dc = hasTarget ? (Number(targetActor.system.derived?.agi) || 0) + 3 : Math.max(1, Number(rolls.getDC()) || 10);
  const targetName = hasTarget ? target.name : t("Combat.GenericTarget");
  await openSimpleCombatDialog({
    actor, title: t("Combat.FreeTitle"), targetName, dc, dcLabel: t("Combat.FuerzaBrutaLabel"), attrKey: "fue", skillKey: "fuerza_bruta", manualDc: !hasTarget,
    onRoll: async (opts, effectiveDc) => {
      const res = await resolveSimpleRoll(actor, "fuerza_bruta", "fue", opts, effectiveDc);
      const ok = (res.success || res.isCrit) && !res.isPifia;
      let removed = false;
      if (ok) removed = await setStatusSafe(actor, "ys-inmovilizado", false);
      const noteKey = hasTarget ? (ok ? "Combat.FreeSuccess" : "Combat.FreeFail") : (ok ? "Combat.FreeSuccessManual" : "Combat.FreeFailManual");
      const notes = [t(noteKey, { actor: actor.name, target: targetName })];
      if (ok) notes.push(t(removed ? "Combat.FreeStatusRemoved" : "Combat.FreeStatusRemoveManually"));
      if (res.isPifia) notes.push(t("Card.Notes.PifiaSkill"));
      if (res.isCrit) { notes.push(t("Card.Notes.CritSkill")); if (isPJ(actor)) notes.push(t("Card.Notes.CritProeza", { actor: actor.name })); }
      await sendNotice(actor, {
        title: t("Combat.FreeTitle"), actorName: actor.name, img: actor.img, noticeClass: ok ? "ys-chat-exito" : "",
        bodyHtml: esc(hasTarget ? t("Combat.FreeBody", { actor: actor.name, target: targetName, dc: effectiveDc }) : t("Combat.FreeBodyManual", { actor: actor.name, dc: effectiveDc })),
        rows: res.rows, notes, chatActionsHtml: ""
      }, { notice: "free" });
    }
  });
}

/** Tirada genérica de Lucha / Fuerza bruta (para Inmovilizar y Zafarse). */
async function resolveSimpleRoll(actor, skillKey, attrKey, opts, dc) {
  const sys = actor.system; const d = sys.derived;
  const baseDice = Number(sys.skills?.[skillKey]) || 0;
  const recuerdoReq = !!opts.recuerdo && isPJ(actor) && !sys.recuerdo_usado;
  const proezaReq = !!opts.proeza && isPJ(actor) && proezasOf(actor) >= 1 && !recuerdoReq;
  const extraSource = recuerdoReq ? "recuerdo" : (proezaReq ? "proeza" : null);
  const extraDice = extraSource === "recuerdo" ? 2 : (extraSource === "proeza" ? 1 : 0);
  const helpDice = clamp(Math.floor(Number(opts.ayudaDados) || 0), 0, 5);
  const armorPen = ARMOR_PENALTY_ATTRS.has(attrKey) ? d.penProteccion : 0;
  const penExtra = Math.max(0, Math.floor(Number(opts.penExtra) || 0));
  const penSalud = d.penSalud; const penPoder = d.penPoder || 0;
  const rawDice = baseDice + extraDice + helpDice - penSalud - armorPen - penExtra - penPoder;
  const diceCount = clamp(rawDice, 0, 5);
  const { dice } = await rollDice(diceCount);
  const diceSum = dice.reduce((a, b) => a + b, 0);
  const attrBonus = Number(sys.attributes[attrKey]) || 0;
  const ayudaBonus = Math.min(10, Math.max(0, Number(opts.ayuda) || 0) * 2);
  const profBonus = opts.profesion ? 3 : 0;
  const bonus = Number(opts.bonus) || 0;
  const total = diceSum + attrBonus + ayudaBonus + profBonus + bonus;
  const sixes = dice.filter(v => v === 6).length;
  const isCrit = sixes >= 2;
  const isPifia = dice.length > 0 && dice.every(v => v === 1);
  const success = total >= dc;
  let outcomeClass = "fallo";
  if (isPifia) outcomeClass = "pifia"; else if (isCrit) outcomeClass = "critico"; else if (success) outcomeClass = "exito";

  if (proezaReq) await actor.update({ "system.proezas.value": Math.max(0, proezasOf(actor) - 1) });
  if (recuerdoReq) await actor.update({ "system.recuerdo_usado": true });
  if (isCrit && isPJ(actor) && rolls.critProezaAutomatica()) await actor.update({ "system.proezas.value": proezasOf(actor) + 1 });

  const rows = [
    { label: t("Card.Rows.Dice"), value: diceCount > 0 ? `${diceCount}D6 → [${dice.join(", ")}] = ${diceSum}` : "0D6 = 0" },
    { label: t("Card.Rows.Attribute", { attr: attrAbbr(attrKey) }), value: `${attrBonus >= 0 ? "+" : ""}${attrBonus}` }
  ];
  if (profBonus) rows.push({ label: t("Card.Rows.Profession"), value: "+3" });
  if (ayudaBonus) rows.push({ label: t("Card.Rows.Help"), value: `+${ayudaBonus}` });
  if (helpDice) rows.push({ label: t("Card.Rows.HelpDice"), value: `+${helpDice}D` });
  if (bonus) rows.push({ label: t("Card.Rows.OtherMods"), value: `${bonus >= 0 ? "+" : ""}${bonus}` });
  return { total, dice, rows, success, isCrit, isPifia, outcomeClass };
}

export async function fleeCombat(actor) {
  await sendNotice(actor, {
    title: t("Combat.FleeTitle"), actorName: actor.name, img: actor.img, noticeClass: "ys-chat-aviso",
    bodyHtml: esc(t("Combat.FleeBody", { actor: actor.name })),
    notes: [t("Combat.FleeNote")]
  }, { notice: "flee" });
}

/* ========================================================================== */
/*  RECUPERAR PUNTOS DE PODER                                                  */
/* ========================================================================== */

export async function recoverPower(actor) {
  const current = Number(actor.system.poder?.value) || 0;
  const max = Math.max(0, Number(actor.system.derived.poderMax) || 0);
  if (max <= 0 || current >= max) { ui.notifications.info(t("Notifications.PowerAlreadyFull", { value: current, max })); return; }
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: t("Dialog.Magic.RecoverTitle") },
    position: { width: 420 },
    content: `<p class="ys-dialog-note">${esc(t("Dialog.Magic.RecoverNote", { value: current, max }))}</p>`,
    buttons: [
      { action: "h8", label: t("Dialog.Magic.Rest8"), icon: "fa-solid fa-moon", default: true, callback: () => ({ hours: 8 }) },
      { action: "h4", label: t("Dialog.Magic.Rest4"), icon: "fa-solid fa-cloud-moon", callback: () => ({ hours: 4 }) },
      { action: "cancel", label: t("Dialog.Cancel"), icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
  });
  if (!res || typeof res !== "object") return;
  const target = res.hours >= 8 ? max : Math.min(max, current + Math.floor(max / 2));
  await actor.update({ "system.poder.value": target });
  ui.notifications.info(t("Notifications.PowerRecovered", { value: target, max }));
}

/* ========================================================================== */
/*  ROUTER DE ACCIONES DE CHAT (las que no son de tiradas)                      */
/* ========================================================================== */

export async function handleChatAction(action, message, dataset = {}) {
  switch (action) {
    case "rollThreshold": await handleThresholdRoll(message); return true;
    case "panicRoll": await handlePanicRoll(message); return true;
    default: return false;
  }
}
