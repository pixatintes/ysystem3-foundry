# Ysystem3 para Foundry VTT

Sistema **directo** (no Sandbox) para Foundry VTT **v13** (probado en 13.351).
- **id**: `ysystem3` · **versión**: `1.0.0` · `compatibility: minimum 13, verified 13.351`
- **Idiomas completos**: Català (por defecto) y Español.

## Instalación

1. Copia la carpeta del sistema en `Data/systems/ysystem3/` (o instálalo desde Foundry con el manifest si hay release).
2. Reinicia Foundry / recarga la página de Setup y crea un mundo nuevo con el sistema **Ysystem3**.
3. Crea actores de tipo **Personatge Jugador / Personaje Jugador** (`pj`) o **PNJ** (`pnj`).

## Idioma

Toda la interfaz del sistema (ficha, diálogos de tirada, tarjetas de chat, etiquetas de tipo de Actor, avisos y ajustes del sistema) está traducida y se puede cambiar en caliente:

- **Configurar ajustes → Ysystem3 → Idioma del sistema**: `Català` (por defecto) o `Español`.
- El cambio se aplica al instante (las hojas abiertas se vuelven a renderizar) y se guarda como ajuste de mundo.
- Los diccionarios están en `lang/ca.json` y `lang/es.json` (misma estructura de claves bajo `YSYSTEM3`).

## Qué incluye

### Ficha de PJ (`templates/actor-pj.hbs`)
- Cabecera: retrato (clic para cambiar), nombre, profesión/perfil (+3), motivación, lugar de nacimiento, edad, defectos grave y leve, cita, Salud actual/máx., Estabilidad actual/máx. y chapas de penalización (Salud −XD, Protección −XD).
- Pestaña **Principal**: atributos (CAR, DES, FUE, INT, PER), valores pasivos derivados (Agilidad, Aplomo, Perspicacia, Iniciativa, Res. Física, Res. Mental, Defensa, Armadura), recursos de sesión (Proezas con máximo, casillas Recuerdo cuando… y Punto de guion, botón *Ajustar máximos*), las **24 habilidades** (cada una con botón de tirada, dados 0–6 y bonificador del atributo) y botones de Resistencia Física/Mental + textos de descripción física y situación familiar.
- Pestaña **Combate**: botón *Tirar Iniciativa* (1D6 + DES + INT, actualiza el Combatiente), resumen de protección, tabla de **Armas** (añadir/quitar; ataque Lucha/Puntería, daño base, bonificador, daño total calculado, botones **Atacar** y **Daño**) y tabla de **Protecciones** (armadura/escudo, nivel, efecto calculado).
- Pestaña **Magia**: dados de Magia/Psionica, botón *Lanzar poder*, Puntos de Poder (máx. calculado = 3 × Magia + Perspicacia), Experiencia y lista editable de **Poderes y hechizos**.
- Pestaña **Equipo**: equipo y pertenencias, talentos, trasfondo/historial.

### Ficha de PNJ (`templates/actor-pnj.hbs`)
Atributos, valores derivados, Salud actual/máx., las 4 habilidades de PNJ (Atletismo, Fuerza bruta, Lucha, Puntería) con tirada, botones de Iniciativa y Resistencia Física, tabla de armas (Atacar/Daño), protecciones y notas.

### Resolución de tiradas (`scripts/rolls.mjs`)
- **Tirada de habilidad**: diálogo con Dificultad (DC, se recuerda en el ajuste `dc` del sistema), ¿es de profesión? (+3), ayudantes (×2, máx. +10), proeza (+1D; no anula críticos), Recuerdo cuando… (+2D; si se marcan ambos se aplica Recuerdo), penalización extra en dados y otros modificadores (± resultado).
  - Dados = habilidad + extra − penalización Salud (−1D si Salud <11, −2D <7, −3D <4) − penalización protección (solo DES y FUE) − extra; límite 0–5D.
  - Total = suma de dados + bonificador del atributo + profesión + ayuda + otros.
  - Resultado: **PIFIA** (todos 1) > **¡CRÍTICO!** (2+ seises) > **ÉXITO/FALLO** según DC.
- **Resistencia Física / Mental**: 3D (−penalización Salud en la Física; +2D con Recuerdo; sin proezas para añadir dados) contra Res. Física (12 − FUE) / Res. Mental (12 − CAR) → SUPERA / FALLA.
- **Magia/Psionica**: dados de Magia + bonificador del atributo del poder (+ proeza/Recuerdo/penalizaciones) contra la DC del poder; la tarjeta recuerda el coste de Poder (2/4/6).
- **Iniciativa**: botón en la ficha (1D6 + DES + INT; aviso si sale 6) y **Combat Tracker**: `Combat#rollInitiative` está parcheado para tirar 1D6 + DES + INT por combatiente.
- **Ataque** (requiere objetivo seleccionado, *target*): Lucha (DES, con penalización por protección) o Puntería (PER) vs **Defensa** del objetivo (Agilidad + escudo); mismo crítico/pifia; texto IMPACTO/FALLO/CRÍTICO/PIFIA. Incluye la opción **Apuntar**: los dados sacrificados salen de la propia tirada de ataque (nunca más de los disponibles) y, si impacta, suman +1D de daño cada uno (+2D en ataques a distancia, dados que no explotan). El ataque guarda cuántos dados se apuntaron.
- **Daño** (requiere objetivo): daño fijo (base + bonificador de atributo) ×2 si crítico e ignorando armadura; + 1D6 explosivos por proeza gastada en daño (máx. 2; máx. 3 con armas de fuego — Puntería y daño base ≥ 7); + 1D6 de daño por dado apuntado en el ataque (×2 en ataques a distancia, no explotan; el diálogo de daño precarga los dados apuntados en el último ataque con esa arma); − reducción de armadura del objetivo; se resta automáticamente de la **Salud** del objetivo.
- **Edición cómoda**: los campos numéricos de la hoja y de los diálogos seleccionan su contenido al enfocar/clicar, de modo que escribir sustituye el valor (evita que al teclear «4» sobre un «0» quede «40»).
- Tarjetas de chat propias (`templates/chat-card.hbs`) con dados, total, resultado, desglose y notas; integración con Dice So Nice si está activo.
- API para macros: `game.ysystem3.rollSkill(actor, clave, opciones)`, `rollResistance(actor, "fisica"|"mental", opciones)`, `rollMagic`, `rollAttack(actor, índiceArma, opciones)`, `rollDamage(actor, índiceArma, opciones)`, `rollInitiativeRoll(actor)`, `t(clave, datos)`, `getLanguage()`, etc.

### Datos (`scripts/data-models.mjs`)
Un único `TypeDataModel` (`YsystemActorData`) para `pj` y `pnj` con atributos, 24 habilidades, magia, salud, estabilidad, proezas, poder, experiencia, casillas de sesión, textos, armas, protecciones y poderes. Valores derivados en `system.derived` (agi, aplomo, perspicacia, iniciativa, resFisica, resMental, penSalud, penProteccion, reduccionArmadura, bonusEscudo, defensa, proezasMax, poderMax, danoArmas...).

### Internacionalización (`scripts/i18n.mjs`, `lang/ca.json`, `lang/es.json`)
- Carga los diccionarios y los fusiona en `game.i18n.translations.YSYSTEM3` para que también funcionen las etiquetas nativas de Foundry (tipos de Actor, ajustes, nombre de la hoja).
- Helper de plantilla `{{ysT "Clave" param=valor}}` y función `t(clave, datos)` en JS.
- Validación de claves: `node tools/check-i18n.mjs` (en el repositorio de desarrollo).

## Pruebas realizadas (Foundry 13.351 headless + navegador integrado)
- Carga del sistema, creación de actores PJ/PNJ, valores derivados correctos.
- Render de ambas hojas sin errores; cambio de pestañas; guardado automático de campos (`submitOnChange`); edición de textos, números (el valor se sustituye al teclear), checkboxes, textareas, selectores y filas de armas/protecciones/poderes (añadir, editar y eliminar).
- Tiradas de habilidad (normal, profesión+ayuda+proeza+bonus, Recuerdo, salud baja con 0 dados), resistencias, magia e iniciativa.
- Combate completo desde la UI: seleccionar objetivo, Atacar (diálogo → tarjeta IMPACTO/CRÍTICO/FALLO; apuntar), Daño (aplicado a la Salud del objetivo; crítico ×2 ignora armadura; proezas y apuntar; límite de proezas).
- Iniciativa en Combat Tracker (override de `Combat#rollInitiative`).
- Idiomas: interfaz completa en catalán y español; cambio en caliente desde los ajustes (hojas abiertas, títulos, etiquetas de tipo, diálogos y tarjetas); persistencia tras recargar.

## Limitaciones / ideas futuras
- No hay compendios ni objetos Item (armas/protecciones/poderes son filas dentro del actor).
- Los talentos y poderes son texto/estructura informativa (sin automatizar sus efectos).
- No se automatizan: tiradas de pánico del DJ, tablas de sucesos de persecuciones, aprendizaje/experiencia, NM.

## Licencia y aviso legal
- El **código** de este sistema se publica bajo licencia **MIT** (ver `LICENSE`).
- **Ysystem3** y sus reglas, textos y marcas son propiedad de **Walhalla Ediciones**. Este sistema es un proyecto no oficial de fans para Foundry VTT, sin afiliación ni respaldo de Walhalla Ediciones, y no incluye ni reproduce el texto del manual.
