// Ysystem3 — punto de entrada del sistema
import { YsystemActorData, YsystemTalentoData } from "./data-models.mjs";
import { YsystemActorSheet } from "./actor-sheet.mjs";
import { YsystemTalentoSheet } from "./item-sheet.mjs";
import * as rolls from "./rolls.mjs";
import * as mechanics from "./mechanics.mjs";
import * as help from "./help.mjs";
import * as i18n from "./i18n.mjs";

const SYSTEM_ID = "ysystem3";

function refreshLocalizedWindows() {
  const apps = new Set(Object.values(ui.windows ?? {}));
  try {
    for (const app of foundry.applications.instances?.values?.() ?? []) apps.add(app);
  } catch { /* sin registro de instancias */ }
  for (const app of apps) {
    if (!app?.rendered) continue;
    if (app instanceof YsystemActorSheet || app instanceof YsystemTalentoSheet) {
      try { app.render(); } catch (err) { console.warn("Ysystem3 | No se pudo refrescar una hoja", err); }
    } else if (app.constructor?.name === "SettingsConfig") {
      try { app.render(); } catch { /* menú de ajustes cerrado */ }
    }
  }
}

/**
 * Migración v1.4.2: ninguna tirada (habilidad, magia, etc.) debe recordar ni sobrescribir la DC base.
 * Restablece una sola vez la DC por cliente al valor por defecto (10) para limpiar valores antiguos.
 */
async function migrateStoredDC() {
  try {
    const version = Number(game.settings.get(SYSTEM_ID, "dcPolicyVersion")) || 0;
    if (version >= 3) return;
    await game.settings.set(SYSTEM_ID, "dc", 10);
    await game.settings.set(SYSTEM_ID, "dcPolicyVersion", 3);
  } catch (err) {
    console.warn("Ysystem3 | No se pudo restablecer la DC base", err);
  }
}

/** Migración v1.1: los actores existentes (con Poder 0 por defecto) reciben su Poder inicial una sola vez. */
function migrateExistingActorsPower() {
  const pending = [];
  for (const actor of game.actors ?? []) {
    if (!["pj", "pnj"].includes(actor.type)) continue;
    if (actor.getFlag(SYSTEM_ID, "poderInicializado")) continue;
    const updates = { [`flags.${SYSTEM_ID}.poderInicializado`]: true };
    if ((Number(actor.system.poder?.value) || 0) <= 0) updates["system.poder.value"] = Math.max(0, Number(actor.system.derived?.poderMax) || 0);
    pending.push(actor.update(updates).catch(() => {}));
  }
  return Promise.all(pending);
}

let chatRouterBound = false;

/** Router unificat de les accions dels botons de xat (targetes de tirada + avisos). */
async function dispatchChatAction(action, message, dataset = {}) {
  const handled = await rolls.handleChatAction(action, message, dataset);
  if (!handled) await mechanics.handleChatAction(action, message, dataset);
  return handled;
}

function registerChatClickRouter() {
  if (chatRouterBound) return;
  chatRouterBound = true;
  document.addEventListener("click", async (event) => {
    const btn = event.target?.closest?.("[data-ys-action]");
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    const action = btn.dataset.ysAction;
    const holder = btn.closest("[data-message-id]") ?? btn.closest(".chat-message");
    const messageId = holder?.dataset.messageId ?? holder?.dataset.id ?? btn.dataset.messageId;
    const message = messageId ? game.messages?.get(messageId) : null;
    if (!message) { ui.notifications.warn(i18n.t("Notifications.MessageNotFound")); return; }
    try {
      await dispatchChatAction(action, message, btn.dataset);
    } catch (err) {
      console.error("Ysystem3 | Error al procesar la acción del chat", err);
      ui.notifications.error(String(err?.message ?? err));
    }
  });
}

Hooks.once("init", () => {
  console.log("Ysystem3 | Inicializando sistema");

  // Modelos de datos
  CONFIG.Actor.dataModels.pj = YsystemActorData;
  CONFIG.Actor.dataModels.pnj = YsystemActorData;
  CONFIG.Item.dataModels.talento = YsystemTalentoData;
  // Etiquetas de tipo traducidas (se resuelven con las traducciones que carga el sistema)
  CONFIG.Actor.typeLabels.pj = "YSYSTEM3.Actor.pj";
  CONFIG.Actor.typeLabels.pnj = "YSYSTEM3.Actor.pnj";
  CONFIG.Item.typeLabels.talento = "YSYSTEM3.Talentos.TypeLabel";

  // Hojas
  foundry.documents.collections.Actors.registerSheet(SYSTEM_ID, YsystemActorSheet, {
    types: ["pj", "pnj"],
    makeDefault: true,
    label: "YSYSTEM3.SheetName"
  });
  foundry.documents.collections.Items.registerSheet(SYSTEM_ID, YsystemTalentoSheet, {
    types: ["talento"],
    makeDefault: true,
    label: "YSYSTEM3.Talentos.SheetName"
  });

  // Helpers de plantilla
  Handlebars.registerHelper("ysEq", (a, b) => a === b);
  i18n.registerHelpers();

  // Ajuste: idioma del sistema (catalán / español)
  game.settings.register(SYSTEM_ID, "language", {
    name: "YSYSTEM3.Settings.Language.Name",
    hint: "YSYSTEM3.Settings.Language.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.StringField({
      required: true,
      blank: false,
      initial: i18n.DEFAULT_LANGUAGE,
      choices: Object.fromEntries(i18n.LANGUAGES.map(l => [l.value, l.label]))
    }),
    default: i18n.DEFAULT_LANGUAGE,
    onChange: value => {
      const lang = i18n.applyLanguage(value);
      refreshLocalizedWindows();
      const label = i18n.LANGUAGES.find(l => l.value === lang)?.label ?? lang;
      try { ui.notifications?.info(i18n.t("Notifications.LanguageChanged", { language: label })); } catch { /* sin UI */ }
    }
  });

  // Ajuste: Dificultad base (DC) — por cliente; valor por defecto 10 (no se modifica al tirar)
  game.settings.register(SYSTEM_ID, "dc", {
    name: "YSYSTEM3.Settings.DC.Name",
    hint: "YSYSTEM3.Settings.DC.Hint",
    scope: "client",
    config: true,
    type: Number,
    default: 10
  });
  // Control interno de migración de la DC por cliente (no visible en ajustes)
  game.settings.register(SYSTEM_ID, "dcPolicyVersion", {
    scope: "client",
    config: false,
    type: Number,
    default: 0
  });
  // Proesa per crític: automàtica (reglament) o lliurada pel DJ des de la targeta
  game.settings.register(SYSTEM_ID, "critProezaAutomatica", {
    name: "YSYSTEM3.Settings.CritProeza.Name",
    hint: "YSYSTEM3.Settings.CritProeza.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  // Control interno: botons d'ajuda ja assignats a la barra d'accés directe (por cliente)
  game.settings.register(SYSTEM_ID, "helpHotbarVersion", {
    scope: "client",
    config: false,
    type: Number,
    default: 0
  });

  // Carga de diccionarios (catalán / español) y aplicación del idioma configurado
  i18n.loadTranslations().then(lang => console.log(`Ysystem3 | Idioma activo: ${lang}`));
  // Foundry reconstruye game.i18n.translations durante i18nInit: volver a fusionar nuestro diccionario activo
  Hooks.once("i18nInit", () => {
    i18n.whenReady().then(() => i18n.applyLanguage(game.settings.get(SYSTEM_ID, "language") || i18n.DEFAULT_LANGUAGE));
  });

  // Estados personalizados (sorpresa, inmovilizado, crisis, armas caídas…)
  mechanics.registerStatuses();
  mechanics.registerHooks();

  // Iniciativa propia y orden del Combat Tracker: 1D6 + DES + INT y desempates del reglamento
  rolls.patchCombatInitiative();
});

Hooks.once("ready", () => {
  // Botones de las tarjetas de chat (Dany, repetir, defectos, umbrales, pánico…)
  registerChatClickRouter();
  // Migración: Puntos de Poder iniciales para actores creados antes de la v1.1
  migrateExistingActorsPower();
  // Migración: restablecer la DC base por cliente al valor por defecto (10)
  migrateStoredDC();
  // Ajudes: Journal amb els noms en castellà, macros del món i botons 1-3 de la barra
  help.initializeHelp();

  // API pública para macros y pruebas: game.ysystem3.*
  game.ysystem3 = {
    openSkillRoll: rolls.openSkillRoll,
    rollSkill: rolls.rollSkill,
    openResistanceRoll: rolls.openResistanceRoll,
    rollResistance: rolls.rollResistance,
    openMagicRoll: rolls.openMagicRoll,
    rollMagic: rolls.rollMagic,
    openAttackRoll: rolls.openAttackRoll,
    rollAttack: rolls.rollAttack,
    openDamageRoll: rolls.openDamageRoll,
    rollDamage: rolls.rollDamage,
    openDamageRollFromChat: rolls.openDamageRollFromChat,
    rollInitiativeRoll: rolls.rollInitiativeRoll,
    handleChatAction: dispatchChatAction,
    getDC: rolls.getDC,
    saveDC: rolls.saveDC,
    getLanguage: i18n.getLanguage,
    t: i18n.t,
    openHelp: help.openHelp,
    mechanics: {
      startSession: mechanics.startSession,
      spendGuion: mechanics.spendGuion,
      adjustTempBonus: mechanics.adjustTempBonus,
      endTurn: mechanics.endTurn,
      helpAgility: mechanics.helpAgility,
      defendFull: mechanics.defendFull,
      immobilize: mechanics.immobilize,
      freeSelf: mechanics.freeSelf,
      fleeCombat: mechanics.fleeCombat,
      toggleSurprised: mechanics.toggleSurprised,
      openPanicTool: mechanics.openPanicTool,
      recoverPower: mechanics.recoverPower
    }
  };
  // Reaplica el idioma cuando el almacén de ajustes ya está listo (por si el init fue demasiado pronto)
  i18n.whenReady().then(() => {
    try {
      const lang = game.settings.get(SYSTEM_ID, "language") || i18n.DEFAULT_LANGUAGE;
      const prev = i18n.getLanguage();
      i18n.applyLanguage(lang);
      if (lang !== prev) refreshLocalizedWindows();
    } catch { /* sin ajustes */ }
  });
  console.log("Ysystem3 | Sistema listo");
});
