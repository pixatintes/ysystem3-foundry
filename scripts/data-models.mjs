// Ysystem3 — DataModel de Actor (PJ y PNJ comparten esquema; la hoja cambia según el tipo)
// y DataModel de Item (talento).
import { ATTRIBUTES, SKILLS, saludPenalty, armaDanoTotal } from "./config.mjs";

const fields = foundry.data.fields;

const thresholdsField = () => new fields.SchemaField({
  u16: new fields.BooleanField({ required: true, initial: false }),
  u11: new fields.BooleanField({ required: true, initial: false }),
  u7: new fields.BooleanField({ required: true, initial: false }),
  u4: new fields.BooleanField({ required: true, initial: false }),
  u2: new fields.BooleanField({ required: true, initial: false })
});

export class YsystemActorData extends foundry.abstract.TypeDataModel {

  static defineSchema() {
    const attrFields = {};
    for (const key of Object.keys(ATTRIBUTES)) {
      attrFields[key] = new fields.NumberField({ required: true, integer: true, initial: 0, nullable: false });
    }
    const skillFields = {};
    for (const key of Object.keys(SKILLS)) {
      skillFields[key] = new fields.NumberField({ required: true, integer: true, initial: 1, min: 0, nullable: false });
    }
    const text = (initial = "") => new fields.StringField({ required: true, blank: true, initial });
    const int = (initial = 0, opts = {}) => new fields.NumberField({ required: true, integer: true, initial, nullable: false, ...opts });

    return {
      // Atributos básicos (bonificadores: 0, +1, +2, +4, +6 en PJ; libres en PNJ)
      attributes: new fields.SchemaField(attrFields),
      // Habilidades (dados: 1-3 normalmente)
      skills: new fields.SchemaField(skillFields),
      // Habilidad especial Magia/Psionica (dados)
      magia: int(0, { min: 0 }),

      // Recursos
      salud: new fields.SchemaField({ value: int(16), max: int(16, { min: 0 }) }),
      estabilidad: new fields.SchemaField({ value: int(16), max: int(16, { min: 0 }) }),
      proezas: new fields.SchemaField({ value: int(3, { min: 0 }) }),
      poder: new fields.SchemaField({ value: int(0, { min: 0 }) }),
      experiencia: int(0, { min: 0 }),

      // Usos por sesión
      recuerdo_usado: new fields.BooleanField({ required: true, initial: false }),
      guion_usado: new fields.BooleanField({ required: true, initial: false }),
      defecto_leve_usado: new fields.BooleanField({ required: true, initial: false }),
      defensa_completa_usada: new fields.BooleanField({ required: true, initial: false }),

      // Umbrales de Resistencia ya tirados en la sesión (16, 11, 7, 4, 2)
      umbrales_rf: thresholdsField(),
      umbrales_rm: thresholdsField(),

      // Bonificadores temporales hasta «Fin de turno» (proezas +3, ayuda con Agilidad, defensa completa…)
      bonos_temp: new fields.SchemaField({
        agi: int(0),
        aplomo: int(0),
        perspicacia: int(0)
      }),

      // Identidad y trasfondo
      profesion: text(),
      motivacion: text(),
      lugar_nacimiento: text(),
      edad: text(),
      cita: text(),
      defecto_grave: text(),
      defecto_leve: text(),
      descripcion_fisica: text(),
      situacion_familiar: text(),
      trasfondo: text(),
      equipo: text(),
      notas: text(),

      // Armas (fila: nombre, ataque, daño base, bonificador, notas, automática)
      armas: new fields.ArrayField(new fields.SchemaField({
        nombre: text(),
        ataque: new fields.StringField({ required: true, blank: false, choices: ["lucha", "punteria"], initial: "lucha" }),
        dano_base: int(3),
        bonif: new fields.StringField({ required: true, blank: false, choices: ["media_fue", "fue", "fue15", "per"], initial: "fue" }),
        notas: text(),
        automatica: new fields.BooleanField({ required: true, initial: false })
      }), { required: true, initial: [] }),

      // Protecciones (armaduras y escudos)
      protecciones: new fields.ArrayField(new fields.SchemaField({
        nombre: text(),
        tipo: new fields.StringField({ required: true, blank: false, choices: ["armadura", "escudo"], initial: "armadura" }),
        nivel: int(1, { min: 0 })
      }), { required: true, initial: [] }),

      // Poderes y hechizos
      poderes: new fields.ArrayField(new fields.SchemaField({
        nombre: text(),
        tipo: text(),
        atributo: new fields.StringField({ required: true, blank: false, choices: ["car", "des", "fue", "int", "per"], initial: "int" }),
        dificultad: int(8),
        preparacion: text(),
        tiempo_lanzamiento: text(),
        duracion: text(),
        caducidad: text(),
        coste_extra: int(0, { min: 0 }),
        dano: int(0, { min: 0 }),
        descripcion: text(),
        detalles: text()
      }), { required: true, initial: [] })
    };
  }

  /** Al crear un actor, inicializa los recursos según las fórmulas del reglamento. */
  async _preCreate(data, options, user) {
    const a = this.attributes ?? {};
    const car = Number(a.car) || 0;
    const fue = Number(a.fue) || 0;
    const int = Number(a.int) || 0;
    const per = Number(a.per) || 0;
    const magia = Number(this.magia) || 0;
    const aplomo = car + int + 5;
    const perspicacia = int + per + 5;
    const poderMax = 3 * magia + perspicacia;
    const proezasMax = Math.floor((fue + int) / 2) + 3;
    const saludMax = fue * 2 + 16;
    const estabilidadMax = aplomo + 11;

    const updates = { "flags.ysystem3.poderInicializado": true };
    if ((Number(this.poder?.value) || 0) <= 0) updates["system.poder.value"] = poderMax;
    if ((Number(this.proezas?.value) || 0) === 3) updates["system.proezas.value"] = proezasMax;
    if ((Number(this.salud?.max) || 0) === 16) {
      updates["system.salud.max"] = saludMax;
      updates["system.salud.value"] = saludMax;
    }
    if ((Number(this.estabilidad?.max) || 0) === 16) {
      updates["system.estabilidad.max"] = estabilidadMax;
      updates["system.estabilidad.value"] = estabilidadMax;
    }
    try { this.parent?.updateSource?.(updates); } catch { /* sin padre */ }
  }

  /** Valores derivados (no persistentes) */
  prepareDerivedData() {
    const a = this.attributes ?? {};
    const s = this.skills ?? {};
    const bt = this.bonos_temp ?? {};

    const agiBase = 3 * (Number(s.atletismo) || 0) + (Number(a.des) || 0);
    const aplomoBase = (Number(a.car) || 0) + (Number(a.int) || 0) + 5;
    const perspicaciaBase = (Number(a.int) || 0) + (Number(a.per) || 0) + 5;

    const agi = agiBase + (Number(bt.agi) || 0);
    const aplomo = aplomoBase + (Number(bt.aplomo) || 0);
    const perspicacia = perspicaciaBase + (Number(bt.perspicacia) || 0);

    const iniciativa = (Number(a.des) || 0) + (Number(a.int) || 0);
    const resFisica = 12 - (Number(a.fue) || 0);
    const resMental = 12 - (Number(a.car) || 0);

    const saludValor = Number(this.salud?.value) || 0;
    const penSalud = saludPenalty(saludValor);
    const penPoder = (Number(this.poder?.value) || 0) <= 0 ? 1 : 0;

    let penProteccion = 0;
    let reduccionArmadura = 0;
    let bonusEscudo = 0;
    for (const p of (this.protecciones ?? [])) {
      const nivel = Number(p?.nivel) || 0;
      if (!nivel) continue;
      if (p.tipo === "escudo") {
        penProteccion += nivel;
        bonusEscudo += nivel;
      } else {
        penProteccion += Math.floor(nivel / 2);
        reduccionArmadura += nivel;
      }
    }

    const proezasMax = Math.floor(((Number(a.fue) || 0) + (Number(a.int) || 0)) / 2) + 3;
    const poderMax = 3 * (Number(this.magia) || 0) + perspicaciaBase;

    this.derived = {
      agiBase,
      aplomoBase,
      perspicaciaBase,
      agi,
      aplomo,
      perspicacia,
      iniciativa,
      resFisica,
      resMental,
      penSalud,
      penProteccion,
      penPoder,
      reduccionArmadura,
      bonusEscudo,
      defensa: agi + bonusEscudo,
      proezasMax,
      poderMax,
      saludMaxSugerida: (Number(a.fue) || 0) * 2 + 16,
      estabilidadMaxSugerida: aplomoBase + 11,
      danoArmas: (this.armas ?? []).map(w => armaDanoTotal(w, a))
    };
  }
}

/** Item de tipo «talento»: descriptor arrastrable a la hoja (sin mecánica automatizada por ahora). */
export class YsystemTalentoData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const text = (initial = "") => new fields.StringField({ required: true, blank: true, initial });
    return {
      categoria: text(),
      descripcion: text()
    };
  }
}
