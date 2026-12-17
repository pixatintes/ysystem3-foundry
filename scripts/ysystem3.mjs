// Ysystem3 — punto de entrada del sistema
import { YsystemActorData } from "./data-models.mjs";
import { YsystemActorSheet } from "./actor-sheet.mjs";
import * as rolls from "./rolls.mjs";
import * as i18n from "./i18n.mjs";

const SYSTEM_ID = "ysystem3";

function refreshLocalizedWindows() {
  const apps = new Set(Object.values(ui.windows ?? {}));
  try {
    for (const app of foundry.applications.instances?.values?.() ?? []) apps.add(app);
  } catch { /* sin registro de instancias */ }
  for (const app of apps) {
    if (!app?.rendered) continue;
    if (app instanceof YsystemActorSheet) {
      try { app.render(); } catch (err) { console.warn("Ysystem3 | No se pudo refrescar una hoja", err); }
    } else if (app.constructor?.name === "SettingsConfig") {
      try { app.render(); } catch { /* menú de ajustes cerrado */ }
    }
  }
}

Hooks.once("init", () => {
  console.log("Ysystem3 | Inicializando sistema");

  // Modelos de datos de Actor (PJ y PNJ comparten esquema)
  CONFIG.Actor.dataModels.pj = YsystemActorData;
  CONFIG.Actor.dataModels.pnj = YsystemActorData;
  // Etiquetas de tipo traducidas (se resuelven con las traducciones que carga el sistema)
  CONFIG.Actor.typeLabels.pj = "YSYSTEM3.Actor.pj";
  CONFIG.Actor.typeLabels.pnj = "YSYSTEM3.Actor.pnj";

  // Hoja de actor por defecto para ambos tipos
  foundry.documents.collections.Actors.registerSheet(SYSTEM_ID, YsystemActorSheet, {
    types: ["pj", "pnj"],
    makeDefault: true,
    label: "YSYSTEM3.SheetName"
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

  // Ajuste: Dificultad base (DC)
  game.settings.register(SYSTEM_ID, "dc", {
    name: "YSYSTEM3.Settings.DC.Name",
    hint: "YSYSTEM3.Settings.DC.Hint",
    scope: "world",
    config: true,
    type: Number,
    default: 10
  });

  // Carga de diccionarios (catalán / español) y aplicación del idioma configurado
  i18n.loadTranslations().then(lang => console.log(`Ysystem3 | Idioma activo: ${lang}`));
  // Foundry reconstruye game.i18n.translations durante i18nInit: volver a fusionar nuestro diccionario activo
  Hooks.once("i18nInit", () => {
    i18n.whenReady().then(() => i18n.applyLanguage(game.settings.get(SYSTEM_ID, "language") || i18n.DEFAULT_LANGUAGE));
  });

  // Iniciativa propia en el Combat Tracker: 1D6 + DES + INT
  rolls.patchCombatInitiative();
});

Hooks.once("ready", () => {
  // Botones de las tarjetas de ataque («Daño»)
  rolls.registerChatListeners();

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
    getDC: rolls.getDC,
    saveDC: rolls.saveDC,
    getLanguage: i18n.getLanguage,
    t: i18n.t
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
