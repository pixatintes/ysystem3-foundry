// Ysystem3 — Hoja de Actor (ApplicationV2): PJ y PNJ
import {
  ATTRIBUTES, SKILLS, SKILL_GROUPS, PNJ_SKILLS,
  ARMA_ATAQUE_OPTIONS, ARMA_BONIF_OPTIONS, PROTECCION_TIPO_OPTIONS, PODER_ATRIBUTO_OPTIONS,
  armaDanoTotal, armaAtaqueLabel, armaBonifLabel,
  attrLabel, attrAbbr, skillLabel, skillGroupTitle,
  proteccionTipoLabel, poderAtributoLabel
} from "./config.mjs";
import { t, whenReady } from "./i18n.mjs";
import * as rolls from "./rolls.mjs";
import * as mechanics from "./mechanics.mjs";

const { ActorSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;

export class YsystemActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {

  static DEFAULT_OPTIONS = {
    classes: ["ysystem3", "sheet", "actor"],
    position: { width: 980, height: 840 },
    window: { resizable: true },
    form: { submitOnChange: true, closeOnSubmit: false },
    actions: {
      rollSkill: YsystemActorSheet.onRollSkill,
      rollResistance: YsystemActorSheet.onRollResistance,
      rollInitiative: YsystemActorSheet.onRollInitiative,
      rollMagic: YsystemActorSheet.onRollMagic,
      rollAttack: YsystemActorSheet.onRollAttack,
      rollDamage: YsystemActorSheet.onRollDamage,
      addArma: YsystemActorSheet.onAddArma,
      removeArma: YsystemActorSheet.onRemoveArma,
      addProteccion: YsystemActorSheet.onAddProteccion,
      removeProteccion: YsystemActorSheet.onRemoveProteccion,
      addPoder: YsystemActorSheet.onAddPoder,
      removePoder: YsystemActorSheet.onRemovePoder,
      recalcMax: YsystemActorSheet.onRecalcMax,
      adjustVital: YsystemActorSheet.onAdjustVital,
      startSession: YsystemActorSheet.onStartSession,
      spendGuion: YsystemActorSheet.onSpendGuion,
      adjustTempBonus: YsystemActorSheet.onAdjustTempBonus,
      endTurn: YsystemActorSheet.onEndTurn,
      helpAgility: YsystemActorSheet.onHelpAgility,
      defendFull: YsystemActorSheet.onDefendFull,
      immobilize: YsystemActorSheet.onImmobilize,
      freeSelf: YsystemActorSheet.onFreeSelf,
      fleeCombat: YsystemActorSheet.onFleeCombat,
      toggleSurprised: YsystemActorSheet.onToggleSurprised,
      panicTool: YsystemActorSheet.onPanicTool,
      recoverPower: YsystemActorSheet.onRecoverPower,
      removeTalento: YsystemActorSheet.onRemoveTalento,
      editTalento: YsystemActorSheet.onEditTalento,
      editProfileField: YsystemActorSheet.onEditProfileField
    }
  };

  static PARTS = {
    main: {
      template: "systems/ysystem3/templates/actor-pj.hbs",
      scrollable: [".ys-body"]
    }
  };

  static TABS = {
    primary: {
      initial: "perfil",
      tabs: [
        { id: "perfil", label: "Perfil" },
        { id: "principal", label: "Principal" },
        { id: "combate", label: "Combate" },
        { id: "magia", label: "Magia" }
      ]
    }
  };

  get actor() {
    return this.document;
  }

  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    // Mantener el título de la ventana sincronizado con el nombre y el idioma activos
    options.window = Object.assign(options.window ?? {}, { title: this.title });
  }

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (this.actor.type === "pnj") {
      parts.main.template = "systems/ysystem3/templates/actor-pnj.hbs";
    }
    return parts;
  }

  /* ------------------------------------------------------------------ contexto */

  async _prepareContext(options) {
    await whenReady();
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const system = actor.system;
    const isPNJ = actor.type === "pnj";

    context.actor = actor;
    context.system = system;
    context.isPJ = !isPNJ;
    context.isGM = game.user.isGM;
    context.surprised = !!actor.statuses?.has?.("ys-sorprendido");

    context.attrs = Object.values(ATTRIBUTES).map(a => ({
      key: a.key, label: attrLabel(a.key), abbr: attrAbbr(a.key), value: system.attributes[a.key]
    }));

    const groups = isPNJ ? [{ key: "pnj", skills: PNJ_SKILLS }] : SKILL_GROUPS;
    context.skillGroups = groups.map(g => ({
      key: g.key,
      title: skillGroupTitle(g.key),
      skills: g.skills.map(k => {
        const meta = SKILLS[k];
        const value = system.attributes[meta.attr];
        return {
          key: k,
          label: skillLabel(k),
          attrAbbr: attrAbbr(meta.attr),
          attrLabel: attrLabel(meta.attr),
          attrValue: value >= 0 ? `+${value}` : `${value}`,
          dice: system.skills[k]
        };
      })
    }));

    context.armas = (system.armas ?? []).map((w, index) => ({
      index,
      nombre: w.nombre,
      ataque: w.ataque,
      ataqueLabel: armaAtaqueLabel(w.ataque),
      dano_base: w.dano_base,
      bonif: w.bonif,
      bonifLabel: armaBonifLabel(w.bonif),
      notas: w.notas,
      automatica: !!w.automatica,
      danoTotal: armaDanoTotal(w, system.attributes)
    }));

    context.protecciones = (system.protecciones ?? []).map((p, index) => {
      const nivel = Number(p.nivel) || 0;
      const esEscudo = p.tipo === "escudo";
      return {
        index,
        nombre: p.nombre,
        tipo: p.tipo,
        tipoLabel: proteccionTipoLabel(p.tipo),
        nivel,
        efecto: esEscudo
          ? t("Sheet.ProtectionEffectShield", { nivel })
          : t("Sheet.ProtectionEffectArmor", { nivel, pen: Math.floor(nivel / 2) })
      };
    });

    context.poderes = (system.poderes ?? []).map((p, index) => ({
      index,
      nombre: p.nombre,
      tipo: p.tipo,
      atributo: p.atributo,
      atributoLabel: ATTRIBUTES[p.atributo] ? attrAbbr(p.atributo) : p.atributo,
      dificultad: p.dificultad,
      preparacion: p.preparacion || "",
      tiempo_lanzamiento: p.tiempo_lanzamiento || "",
      duracion: p.duracion || "",
      caducidad: p.caducidad || "",
      coste_extra: Number(p.coste_extra) || 0,
      dano: Number(p.dano) || 0,
      descripcion: p.descripcion,
      detalles: p.detalles
    }));

    context.talentos = actor.items.contents
      .filter(i => i.type === "talento")
      .map(i => ({
        id: i.id,
        name: i.name,
        img: i.img,
        categoria: i.system.categoria || "",
        descripcion: i.system.descripcion || ""
      }));

    context.armaAtaqueOptions = ARMA_ATAQUE_OPTIONS.map(value => ({ value, label: armaAtaqueLabel(value) }));
    context.armaBonifOptions = ARMA_BONIF_OPTIONS.map(value => ({ value, label: armaBonifLabel(value) }));
    context.proteccionTipoOptions = PROTECCION_TIPO_OPTIONS.map(value => ({ value, label: proteccionTipoLabel(value) }));
    context.poderAtributoOptions = PODER_ATRIBUTO_OPTIONS.map(value => ({ value, label: poderAtributoLabel(value) }));

    const tabs = this._prepareTabs("primary");
    for (const [id, tab] of Object.entries(tabs)) tab.label = t(`Tabs.${id}`);
    context.tabs = tabs;
    return context;
  }

  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    // Los inputs numéricos vacíos llegan como null: convertirlos en 0 para no romper la validación
    const clean = (obj) => {
      if (!obj || typeof obj !== "object") return obj;
      for (const [k, v] of Object.entries(obj)) {
        if (v === null) obj[k] = 0;
        else if (typeof v === "object") clean(v);
      }
      return obj;
    };
    if (data.system) clean(data.system);
    return data;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const portrait = this.element.querySelector(".ys-portrait");
    if (portrait) portrait.addEventListener("click", this._onPortraitClick.bind(this));
    // Los campos numéricos seleccionan su contenido al enfocar: escribir sustituye el valor (p. ej. "0" → "4")
    rolls.enhanceNumberInputs(this.element);
  }

  /** Solo se permiten arrastrar talentos (Items de tipo «talento») a la hoja. */
  async _onDropItem(event, item) {
    if (item?.type !== "talento") {
      ui.notifications.warn(t("Talentos.OnlyTalents"));
      return null;
    }
    return super._onDropItem(event, item);
  }

  _onPortraitClick(event) {
    event.preventDefault();
    if (!this.isEditable) return;
    new foundry.applications.apps.FilePicker.implementation({
      current: this.actor.img,
      type: "image",
      callback: path => this.actor.update({ img: path })
    }).browse();
  }

  /* ------------------------------------------------------------------ acciones de tirada */

  static async onRollSkill(event, target) {
    event.preventDefault();
    await rolls.openSkillRoll(this.actor, target.dataset.skill);
  }

  static async onRollResistance(event, target) {
    event.preventDefault();
    await rolls.openResistanceRoll(this.actor, target.dataset.kind);
  }

  static async onRollInitiative(event) {
    event.preventDefault();
    await rolls.rollInitiativeRoll(this.actor);
  }

  static async onRollMagic(event) {
    event.preventDefault();
    await rolls.openMagicRoll(this.actor);
  }

  static async onRollAttack(event, target) {
    event.preventDefault();
    await rolls.openAttackRoll(this.actor, Number(target.dataset.index));
  }

  static async onRollDamage(event, target) {
    event.preventDefault();
    await rolls.openDamageRoll(this.actor, Number(target.dataset.index));
  }

  /* ------------------------------------------------------------------ acciones de edición de tablas */

  static async onAddArma(event) {
    event.preventDefault();
    const armas = foundry.utils.deepClone(this.actor.system.armas ?? []);
    armas.push({ nombre: t("Sheet.NewWeapon"), ataque: "lucha", dano_base: 3, bonif: "fue", notas: "", automatica: false });
    await this.actor.update({ "system.armas": armas });
    this.render();
  }

  static async onRemoveArma(event, target) {
    event.preventDefault();
    const index = Number(target.dataset.index);
    const armas = foundry.utils.deepClone(this.actor.system.armas ?? []);
    if (!Number.isInteger(index) || index < 0 || index >= armas.length) return;
    armas.splice(index, 1);
    await this.actor.update({ "system.armas": armas });
    this.render();
  }

  static async onAddProteccion(event) {
    event.preventDefault();
    const protecciones = foundry.utils.deepClone(this.actor.system.protecciones ?? []);
    protecciones.push({ nombre: t("Sheet.NewProtection"), tipo: "armadura", nivel: 1 });
    await this.actor.update({ "system.protecciones": protecciones });
    this.render();
  }

  static async onRemoveProteccion(event, target) {
    event.preventDefault();
    const index = Number(target.dataset.index);
    const protecciones = foundry.utils.deepClone(this.actor.system.protecciones ?? []);
    if (!Number.isInteger(index) || index < 0 || index >= protecciones.length) return;
    protecciones.splice(index, 1);
    await this.actor.update({ "system.protecciones": protecciones });
    this.render();
  }

  static async onAddPoder(event) {
    event.preventDefault();
    const poderes = foundry.utils.deepClone(this.actor.system.poderes ?? []);
    poderes.push({ nombre: t("Sheet.NewPower"), tipo: "", atributo: "int", dificultad: 8, preparacion: "", tiempo_lanzamiento: "", duracion: "", caducidad: "", coste_extra: 0, dano: 0, descripcion: "", detalles: "" });
    await this.actor.update({ "system.poderes": poderes });
    this.render();
  }

  static async onRemovePoder(event, target) {
    event.preventDefault();
    const index = Number(target.dataset.index);
    const poderes = foundry.utils.deepClone(this.actor.system.poderes ?? []);
    if (!Number.isInteger(index) || index < 0 || index >= poderes.length) return;
    poderes.splice(index, 1);
    await this.actor.update({ "system.poderes": poderes });
    this.render();
  }

  /** Flechas para subir/bajar Salud y Estabilidad actuales (0 … máximo) */
  static async onAdjustVital(event, target) {
    event.preventDefault();
    const path = target.dataset.path;
    const delta = Number(target.dataset.delta) || 0;
    if (!path || !delta) return;
    const getValue = (p) => Number(foundry.utils.getProperty(this.actor.system, String(p).replace(/^system\./, ""))) || 0;
    let next = getValue(path) + delta;
    next = Math.max(0, next);
    const maxPath = target.dataset.maxPath;
    if (maxPath) {
      const max = getValue(maxPath);
      if (max > 0) next = Math.min(max, next);
    }
    await this.actor.update({ [path]: next });
  }

  static async onRecalcMax(event) {
    event.preventDefault();
    const d = this.actor.system.derived;
    const sys = this.actor.system;
    const saludMax = Math.max(0, d.saludMaxSugerida);
    const estMax = Math.max(0, d.estabilidadMaxSugerida);
    await this.actor.update({
      "system.salud.max": saludMax,
      "system.salud.value": Math.min(Number(sys.salud.value) || 0, saludMax),
      "system.estabilidad.max": estMax,
      "system.estabilidad.value": Math.min(Number(sys.estabilidad.value) || 0, estMax)
    });
    ui.notifications.info(t("Notifications.MaxAdjusted", { salud: saludMax, estabilidad: estMax }));
    this.render();
  }

  /* ------------------------------------------------------------------ recursos de sesión y combate */

  static async onStartSession(event) {
    event.preventDefault();
    await mechanics.startSession(this.actor);
  }

  static async onSpendGuion(event) {
    event.preventDefault();
    await mechanics.spendGuion(this.actor);
  }

  static async onAdjustTempBonus(event, target) {
    event.preventDefault();
    await mechanics.adjustTempBonus(this.actor, target.dataset.stat, 3);
  }

  static async onEndTurn(event) {
    event.preventDefault();
    await mechanics.endTurn(this.actor);
  }

  static async onHelpAgility(event) {
    event.preventDefault();
    await mechanics.helpAgility(this.actor);
  }

  static async onDefendFull(event) {
    event.preventDefault();
    await mechanics.defendFull(this.actor);
  }

  static async onImmobilize(event) {
    event.preventDefault();
    await mechanics.immobilize(this.actor);
  }

  static async onFreeSelf(event) {
    event.preventDefault();
    await mechanics.freeSelf(this.actor);
  }

  static async onFleeCombat(event) {
    event.preventDefault();
    await mechanics.fleeCombat(this.actor);
  }

  static async onToggleSurprised(event) {
    event.preventDefault();
    await mechanics.toggleSurprised(this.actor);
  }

  static async onPanicTool(event) {
    event.preventDefault();
    await mechanics.openPanicTool(this.actor);
  }

  static async onRecoverPower(event) {
    event.preventDefault();
    await mechanics.recoverPower(this.actor);
  }

  /* ------------------------------------------------------------------ talentos (Items) */

  static async onRemoveTalento(event, target) {
    event.preventDefault();
    const itemId = target.dataset.itemId;
    const item = this.actor.items.get(itemId);
    if (!item) return;
    await item.delete();
    this.render();
  }

  static async onEditTalento(event, target) {
    event.preventDefault();
    const item = this.actor.items.get(target.dataset.itemId);
    if (item) item.sheet?.render(true);
  }

  /** Des de la previsualització de la capçalera: obri la pestanya Perfil i enfoca el camp corresponent. */
  static onEditProfileField(event, target) {
    event.preventDefault();
    const field = target?.dataset?.field;
    const tabLink = this.element?.querySelector('.ys-tabs .ys-tab[data-tab="perfil"]');
    tabLink?.click();
    if (!field) return;
    window.setTimeout(() => {
      const scope = this.element?.querySelector('.tab[data-tab="perfil"]') ?? this.element;
      const input = scope?.querySelector(`[name="system.${field}"]`);
      if (!input) return;
      try { input.scrollIntoView({ block: "center", behavior: "smooth" }); } catch { input.scrollIntoView(); }
      input.focus();
    }, 60);
  }
}

/**
 * Fitxa clàssica de PJ (conservada com a alternativa seleccionable des de la configuració de la fulla).
 * Manté la plantilla i les pestanyes antigues (Principal, Combat, Màgia, Equip).
 */
export class YsystemActorSheetClassic extends YsystemActorSheet {
  static TABS = {
    primary: {
      initial: "principal",
      tabs: [
        { id: "principal", label: "Principal" },
        { id: "combate", label: "Combate" },
        { id: "magia", label: "Magia" },
        { id: "equipo", label: "Equipo" }
      ]
    }
  };

  static PARTS = {
    main: {
      template: "systems/ysystem3/templates/actor-pj-classic.hbs",
      scrollable: [".ys-body"]
    }
  };
}
