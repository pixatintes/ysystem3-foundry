// Ysystem3 — DataModel de Actor (PJ y PNJ comparten esquema; la hoja cambia según el tipo)
import { ATTRIBUTES, SKILLS, saludPenalty, armaDanoTotal } from "./config.mjs";

const fields = foundry.data.fields;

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
      talento: text(),
      notas: text(),

      // Armas (fila: nombre, ataque, daño base, bonificador, notas)
      armas: new fields.ArrayField(new fields.SchemaField({
        nombre: text(),
        ataque: new fields.StringField({ required: true, blank: false, choices: ["lucha", "punteria"], initial: "lucha" }),
        dano_base: int(3),
        bonif: new fields.StringField({ required: true, blank: false, choices: ["media_fue", "fue", "fue15", "per"], initial: "fue" }),
        notas: text()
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
        descripcion: text(),
        detalles: text()
      }), { required: true, initial: [] })
    };
  }

  /** Valores derivados (no persistentes) */
  prepareDerivedData() {
    const a = this.attributes ?? {};
    const s = this.skills ?? {};

    const agi = 3 * (Number(s.atletismo) || 0) + (Number(a.des) || 0);
    const aplomo = (Number(a.car) || 0) + (Number(a.int) || 0) + 5;
    const perspicacia = (Number(a.int) || 0) + (Number(a.per) || 0) + 5;
    const iniciativa = (Number(a.des) || 0) + (Number(a.int) || 0);
    const resFisica = 12 - (Number(a.fue) || 0);
    const resMental = 12 - (Number(a.car) || 0);

    const saludValor = Number(this.salud?.value) || 0;
    const penSalud = saludPenalty(saludValor);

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
    const poderMax = 3 * (Number(this.magia) || 0) + perspicacia;

    this.derived = {
      agi,
      aplomo,
      perspicacia,
      iniciativa,
      resFisica,
      resMental,
      penSalud,
      penProteccion,
      reduccionArmadura,
      bonusEscudo,
      defensa: agi + bonusEscudo,
      proezasMax,
      poderMax,
      saludMaxSugerida: (Number(a.fue) || 0) * 2 + 16,
      estabilidadMaxSugerida: aplomo + 11,
      danoArmas: (this.armas ?? []).map(w => armaDanoTotal(w, a))
    };
  }
}
