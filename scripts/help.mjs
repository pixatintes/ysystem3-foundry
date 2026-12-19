// Ysystem3 — ajudes ràpides del joc (pantalles) obertes des de botons de macro.
// Les imatges viuen dins del sistema (systems/ysystem3/help/) i es mostren en un
// Journal Entry amb una pàgina d'imatge per a cada ajuda.
import * as i18n from "./i18n.mjs";

const SYSTEM_ID = "ysystem3";
const JOURNAL_FLAG = "helpJournal";
const PAGE_FLAG = "helpKey";
const HOTBAR_FLAG = "helpHotbar";
const HOTBAR_VERSION = 2;

// Noms en castellà per mantenir la coherència amb el compendi de Talentos.
const HELP = {
  pantalla1: { name: "Pantalla 1 · Tiradas, dificultades y proezas", file: "Pantalla1.jpg", img: "icons/svg/d20.svg", slot: 1 },
  pantalla2: { name: "Pantalla 2 · Iniciativa y combate", file: "Pantalla2.jpg", img: "icons/svg/sword.svg", slot: 2 },
  pantalla3: { name: "Pantalla 3 · Salud, protecciones y pánico", file: "Pantalla3.jpg", img: "icons/svg/shield.svg", slot: 3 }
};

function buildPages() {
  return Object.entries(HELP).map(([key, info], index) => ({
    name: info.name,
    type: "image",
    src: `systems/${SYSTEM_ID}/help/${info.file}`,
    sort: index * 100,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2 },
    flags: { [SYSTEM_ID]: { [PAGE_FLAG]: key } }
  }));
}

/** Migració: les versions anteriors feien servir pàgines PDF; les substituïm per imatges. */
async function migratePages(journal) {
  const stale = (journal.pages?.contents ?? []).filter(p =>
    p.getFlag(SYSTEM_ID, PAGE_FLAG) && (p.type !== "image" || !String(p.src ?? "").endsWith(".jpg")));
  if (!stale.length || !game.user.isGM) return;
  try {
    await JournalEntryPage.deleteDocuments(stale.map(p => p.id), { parent: journal });
    await JournalEntryPage.createDocuments(buildPages(), { parent: journal });
  } catch (err) {
    console.warn("Ysystem3 | No s'han pogut migrar les pàgines d'ajuda", err);
  }
}

/** Normalitza els noms a castellà per si el Journal es va crear amb una versió anterior. */
async function syncNames(journal) {
  if (!game.user.isGM) return;
  const updates = [];
  if (journal.name !== "Ayudas Ysystem3") updates.push(journal.update({ name: "Ayudas Ysystem3" }));
  for (const page of journal.pages?.contents ?? []) {
    const name = HELP[page.getFlag(SYSTEM_ID, PAGE_FLAG)]?.name;
    if (name && page.name !== name) updates.push(page.update({ name }));
  }
  await Promise.all(updates);
}

/** Retorna el Journal d'ajudes; el crea el DJ si encara no existeix. */
async function getOrCreateJournal() {
  const existing = game.journal?.find(j => j.getFlag(SYSTEM_ID, JOURNAL_FLAG));
  if (existing) {
    await migratePages(existing);
    await syncNames(existing);
    return existing;
  }
  if (!game.user.isGM) {
    ui.notifications.warn(i18n.t("Help.GMFirst"));
    return null;
  }
  try {
    return await JournalEntry.create({
      name: "Ayudas Ysystem3",
      pages: buildPages(),
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2 },
      flags: { [SYSTEM_ID]: { [JOURNAL_FLAG]: true } }
    });
  } catch (err) {
    console.error("Ysystem3 | No s'ha pogut crear el Journal d'ajudes", err);
    ui.notifications.error(i18n.t("Help.CreateError"));
    return null;
  }
}

/** Treu les macros d'ajuda heretades (només tenen helpKey) i neteja els seus espais a la barra. */
async function clearHotbarSlots(macroId) {
  if (!macroId) return;
  for (const user of game.users ?? []) {
    const hotbar = user.hotbar ?? {};
    const slots = Object.keys(hotbar).filter(slot => hotbar[slot] === macroId);
    for (const slot of slots) {
      try { await user.assignHotbarMacro(null, Number(slot)); } catch { /* usuari sense permís */ }
    }
  }
}

/** Neteja qualsevol espai de la barra que apunti a una macro que ja no existeix. */
async function clearStaleHotbarSlots() {
  const ids = new Set((game.macros?.contents ?? []).map(m => m.id));
  for (const user of game.users ?? []) {
    for (const [slot, id] of Object.entries(user.hotbar ?? {})) {
      if (ids.has(id)) continue;
      try { await user.assignHotbarMacro(null, Number(slot)); } catch { /* usuari sense permís */ }
    }
  }
}

async function migrateLegacyHelpMacros() {
  if (!game.user.isGM) return;
  const all = game.macros?.contents ?? [];
  for (const [key, info] of Object.entries(HELP)) {
    const candidates = all.filter(m => m.getFlag(SYSTEM_ID, PAGE_FLAG) === key);
    if (!candidates.length) continue;
    const keep = candidates.find(m => m.getFlag(SYSTEM_ID, HOTBAR_FLAG)) ?? candidates[0];
    try {
      if (keep.name !== info.name) await keep.update({ name: info.name });
      if (!keep.getFlag(SYSTEM_ID, HOTBAR_FLAG)) await keep.setFlag(SYSTEM_ID, HOTBAR_FLAG, true);
    } catch (err) { console.warn(`Ysystem3 | No s'ha pogut normalitzar la macro d'ajuda "${key}"`, err); }
    for (const macro of candidates) {
      if (macro.id === keep.id) continue;
      try { await clearHotbarSlots(macro.id); await macro.delete(); }
      catch (err) { console.warn(`Ysystem3 | No s'ha pogut esborrar la macro d'ajuda antiga "${macro.name}"`, err); }
    }
  }
  await clearStaleHotbarSlots();
}

/** Normalitza els noms de les macros del compendi per si venen d'una versió antiga (les del món es queden bloquejades). */
async function normalizePackNames() {
  const pack = game.packs?.get(`${SYSTEM_ID}.ajudes`);
  if (!pack) return;
  try {
    const docs = await pack.getDocuments();
    const stale = docs.filter(doc => {
      const name = HELP[doc.getFlag(SYSTEM_ID, PAGE_FLAG)]?.name;
      return name && doc.name !== name;
    });
    if (!stale.length) return;
    const wasLocked = pack.locked;
    if (wasLocked) await pack.configure({ locked: false });
    try {
      await Promise.all(stale.map(doc => doc.update({ name: HELP[doc.getFlag(SYSTEM_ID, PAGE_FLAG)].name })));
    } finally {
      if (wasLocked) await pack.configure({ locked: true });
    }
  } catch (err) {
    console.warn("Ysystem3 | No s'han pogut normalitzar els noms del compendi d'ajudes", err);
  }
}

function findWorldMacro(key) {
  return game.macros?.find(m => m.getFlag(SYSTEM_ID, PAGE_FLAG) === key && m.getFlag(SYSTEM_ID, HOTBAR_FLAG)) ?? null;
}

function worldMacroData(key, info) {
  return {
    name: info.name,
    type: "script",
    scope: "global",
    command: `game.ysystem3.openHelp(${JSON.stringify(key)})`,
    img: info.img,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2 },
    flags: { [SYSTEM_ID]: { [PAGE_FLAG]: key, [HOTBAR_FLAG]: true } }
  };
}

/** Crea (una sola vegada, com a DJ) les macros del món que la barra d'accés directe necessita. */
async function ensureWorldMacros() {
  if (!game.user.isGM) return;
  for (const [key, info] of Object.entries(HELP)) {
    if (findWorldMacro(key)) continue;
    try {
      await Macro.create(worldMacroData(key, info));
    } catch (err) {
      console.warn(`Ysystem3 | No s'ha pogut crear la macro d'ajuda "${key}"`, err);
    }
  }
}

function lookupWorldMacros() {
  const out = {};
  for (const key of Object.keys(HELP)) out[key] = findWorldMacro(key);
  return out;
}

/** Assigna les macros d'ajuda als espais 1, 2 i 3 de la barra si estan buits (una vegada per client). */
async function installHotbar(attempt = 0) {
  try {
    if (game.settings.get(SYSTEM_ID, "helpHotbarVersion") >= HOTBAR_VERSION) return;
  } catch { return; }
  if (!game.user?.hotbar) return;

  const macros = lookupWorldMacros();
  if (Object.values(macros).some(m => !m)) {
    // El DJ encara no ha creat les macros del món: reintentem uns instants.
    if (attempt < 6) setTimeout(() => installHotbar(attempt + 1), 2000);
    return;
  }

  try {
    for (const [key, info] of Object.entries(HELP)) {
      if (game.user.hotbar?.[info.slot]) continue; // Respectem les macros que ja hi hagi
      await game.user.assignHotbarMacro(macros[key], info.slot);
    }
    await game.settings.set(SYSTEM_ID, "helpHotbarVersion", HOTBAR_VERSION);
  } catch (err) {
    console.warn("Ysystem3 | No s'han pogut assignar els botons d'ajuda a la barra", err);
  }
}

/**
 * Inicialització del sistema (hook ready): crea/normalitza el Journal d'ajudes,
 * les macros del món i les assigna a la barra d'accés directe.
 */
export async function initializeHelp() {
  try {
    if (game.user.isGM) {
      await getOrCreateJournal();
      await normalizePackNames();
      await migrateLegacyHelpMacros();
      await ensureWorldMacros();
    }
    await installHotbar();
  } catch (err) {
    console.warn("Ysystem3 | No s'han pogut inicialitzar les ajudes", err);
  }
}

/** Finestra d'imatge al 65% de la mida estàndard de Foundry, sense haver de reajustar després. */
class HelpImagePopout extends foundry.applications.apps.ImagePopout {
  async _preFirstRender(context, options) {
    await super._preFirstRender(context, options);
    if (options.position?.width) options.position.width = Math.round(options.position.width * 0.65);
    if (options.position?.height) options.position.height = Math.round(options.position.height * 0.65);
  }
}

/**
 * Obre una ajuda (pantalla) en el seu Journal.
 * @param {string} key  Clau de l'ajuda: pantalla1, pantalla2 o pantalla3.
 */
export async function openHelp(key) {
  if (!(key in HELP)) {
    ui.notifications.warn(i18n.t("Help.NotFound"));
    return null;
  }
  const journal = await getOrCreateJournal();
  if (!journal) return null;
  const page = journal.pages?.find(p => p.getFlag(SYSTEM_ID, PAGE_FLAG) === key);
  if (!page) {
    ui.notifications.warn(i18n.t("Help.NotFound"));
    return null;
  }
  // Obrim directament la imatge en una finestra ampliable: el text es llegeix molt millor.
  const popout = new HelpImagePopout({
    src: page.src,
    uuid: page.uuid,
    window: { title: page.name }
  });
  await popout.render({ force: true });
  return popout;
}
