// Ysystem3 — Hoja de Item para el tipo «talento»
import { t, whenReady } from "./i18n.mjs";

const { ItemSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;

export class YsystemTalentoSheet extends HandlebarsApplicationMixin(ItemSheetV2) {

  static DEFAULT_OPTIONS = {
    classes: ["ysystem3", "sheet", "item", "talent-sheet"],
    position: { width: 520, height: 520 },
    window: { resizable: true },
    form: { submitOnChange: true, closeOnSubmit: false }
  };

  static PARTS = {
    main: {
      template: "systems/ysystem3/templates/item-talento.hbs",
      scrollable: [".ys-talent-body"]
    }
  };

  get item() {
    return this.document;
  }

  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    options.window = Object.assign(options.window ?? {}, { title: this.title });
  }

  async _prepareContext(options) {
    await whenReady();
    const context = await super._prepareContext(options);
    context.item = this.item;
    context.system = this.item.system;
    context.categorias = [
      t("Talentos.CatProezas"), t("Talentos.CatCombate"),
      t("Talentos.CatMecanica"), t("Talentos.CatSocial"), t("Talentos.CatEspecificos")
    ];
    return context;
  }
}
