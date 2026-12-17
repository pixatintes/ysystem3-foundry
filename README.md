# Ysystem3 per a Foundry VTT

Sistema **no oficial** (fet per fans) per jugar a **Ysystem3** (3a edició, Walhalla Ediciones) a **Foundry VTT v13** (provat a la 13.351). Inclou fitxa completa de PJ i PNJ, resolució de tirades, combat amb iniciativa, màgia i interfície completa en **català** i **espanyol**.

- **id**: `ysystem3` · **versió**: `1.0.0` · `compatibility: minimum 13, verified 13.351`

## Instal·lació (estàndard de Foundry)

1. Obre Foundry VTT i ves a **Setup → Game Systems → Install System**.
2. Enganxa l'URL del manifest:
   ```
   https://github.com/pixatintes/ysystem3-foundry/releases/latest/download/system.json
   ```
3. Prem **Install** i espera que acabi la instal·lació.
4. Crea un món nou i tria el sistema **Ysystem3**.
5. Crea actors de tipus **Personatge Jugador** (`pj`) o **PNJ** (`pnj`).

Per actualitzar el sistema més endavant, Foundry ho comprovarà automàticament amb el manifest (o des de *Install System* es pot reinstal·lar).

## Idioma

Tota la interfície del sistema (fitxa, diàlegs de tirada, targetes de xat, avisos, tipus d'actor i ajustos del sistema) està traduïda:

- **Català** (per defecte) i **Español**.
- Es canvia en calent a **Configurar ajustos → Ysystem3 → Idioma del sistema**. Les fitxes obertes, els títols i els diàlegs s'actualitzen a l'instant i el canvi es desa al món.
- Diccionaris: `lang/ca.json` i `lang/es.json` (mateixa estructura de claus sota `YSYSTEM3`).

## Què inclou

### Fitxa de Personatge Jugador (PJ)
- **Capçalera**: retrat (clic per canviar-lo), nom, professió/perfil (+3), motivació, lloc de naixement, edat, defectes greu i lleu, cita, Salut actual/màxima i Estabilitat actual/màxima (amb **fletxetes ▲▼** per pujar i baixar el valor actual, dins dels límits 0 i màxim) i indicadors de penalització (Salut −XD, Protecció −XD).
- **Pestanya Principal**: atributs (CAR, DES, FUE, INT, PER), valors passius calculats (Agilitat, Aplom, Perspicàcia, Iniciativa, Res. Física, Res. Mental, Defensa, Armadura), recursos de sessió (Proeses amb màxim calculat, caselles *Record quan…* i *Punt de guió*, botó *Ajustar màxims*), les **24 habilitats** (botó per tirar, daus 0–6 i bonificació de l'atribut), botons de Resistència Física/Mental i textos de descripció física i situació familiar.
- **Pestanya Combat**: botó *Tirar Iniciativa* (1D6 + DES + INT), resum de protecció, taula d'**Armes** (afegir/eliminar; atac Lluita/Punteria, dany base, bonificador, dany total calculat, botons **Atacar** i **Dany**) i taula de **Proteccions** (armadura/escut, nivell, efecte calculat).
- **Pestanya Màgia**: daus de Màgia/Psíònica, botó *Llançar poder*, Punts de Poder (màxim = 3 × Màgia + Perspicàcia), Experiència i llista editable de **Poders i encanteris**.
- **Pestanya Equip**: equip i pertinences, talents i rerefons/historial.

### Fitxa de PNJ
Atributs, valors derivats, Salut actual/màxima (amb fletxetes ▲▼), les 4 habilitats de PNJ (Atletisme, Força bruta, Lluita, Punteria), botons d'Iniciativa i Resistència Física, taula d'armes (Atacar/Dany), proteccions i notes.

### Tirades
- **Habilitat**: diàleg amb Dificultat (DC, es recorda a l'ajust del sistema), és de professió? (+3), ajudants (×2, màx. +10), proesa (+1D; no anul·la crítics), Record quan… (+2D; si es marquen tots dos s'aplica Record), penalització extra i altres modificadors.
  - Daus = habilitat + extra − penalització per Salut (−1D si Salut < 11, −2D < 7, −3D < 4) − penalització per protecció (només DES i FUE) − extra; límit 0–5D.
  - Total = suma dels daus + bonificació de l'atribut + professió + ajuda + altres.
  - Resultat: **PÍFIA** (tots 1) > **¡CRÍTIC!** (2+ sisos) > **ÈXIT/FALL** segons la DC.
- **Resistència Física / Mental**: 3D (−penalització per Salut a la Física; +2D amb Record; les proeses no afegeixen daus) contra Res. Física (12 − FUE) / Res. Mental (12 − CAR) → **SUPERA / FALLA**.
- **Màgia/Psíònica**: daus de Màgia + bonificació de l'atribut del poder (+ proesa/Record/penalitzacions) contra la DC del poder; la targeta recorda el cost de Punts de Poder (2/4/6).
- **Iniciativa**: botó a la fitxa (1D6 + DES + INT; avís si surt 6) i **Combat Tracker** adaptat per tirar 1D6 + DES + INT per combatent.

### Combat
- **Atacar** (requereix un objectiu seleccionat, *target*): Lluita (DES, amb penalització per protecció) o Punteria (PER) contra la **Defensa** de l'objectiu (Agilitat + escut); crítics i pífies; text IMPACTE/FALL/CRÍTIC/PÍFIA.
- **Apuntar**: els daus sacrificats surten de la mateixa tirada d'atac (mai més dels disponibles) i, si impacta, sumen +1D de dany cadascun (+2D en atacs a distància, daus que no exploten). L'atac desa quants daus s'han apuntat.
- **Botó «Dany» a la targeta d'atac**: quan l'atac **impacta o és crític**, la targeta de xat mostra un botó **Dany** que obre el diàleg de dany ja preparat amb l'objectiu, el crític i els daus apuntats d'aquell atac.
- **Dany** (requereix objectiu): dany fix (base + bonificador d'atribut) ×2 si és crític i ignorant l'armadura; + 1D6 explosius per proesa gastada en dany (màx. 2; màx. 3 amb armes de foc — Punteria i dany base ≥ 7); + 1D6 de dany per dau apuntat a l'atac (×2 a distància, no exploten; el diàleg els precarrega); − reducció d'armadura de l'objectiu; es resta automàticament de la **Salut** de l'objectiu.
- **Edició còmoda**: els camps numèrics seleccionen el contingut en enfocar-los (escriure substitueix el valor).

### Targetes de xat i API
- Targetes pròpies (`templates/chat-card.hbs`) amb daus, total, resultat, desglossament i notes; integració amb Dice So Nice si és actiu.
- API per a macros: `game.ysystem3.rollSkill(actor, clau, opcions)`, `rollResistance(actor, "fisica"|"mental", opcions)`, `rollMagic`, `rollAttack(actor, índexArma, opcions)`, `rollDamage(actor, índexArma, opcions)`, `openDamageRoll`, `rollInitiativeRoll(actor)`, `t(clau, dades)`, `getLanguage()`, etc.

## Estructura del projecte

```
system.json            Manifest del sistema (id, versió, compatibilitat, manifest, download…)
lang/ca.json           Diccionari català
lang/es.json           Diccionari espanyol
scripts/ysystem3.mjs   Punt d'entrada (init, ajustos, helpers, API)
scripts/i18n.mjs       Càrrega i aplicació d'idiomes
scripts/config.mjs     Constants, habilitats, opcions i càlculs
scripts/data-models.mjs Model de dades del Actor i valors derivats
scripts/actor-sheet.mjs Fitxa ApplicationV2 (PJ i PNJ) i accions
scripts/rolls.mjs      Diàlegs, tirades, combat, iniciativa i targetes
templates/             Plantilles Handlebars (fitxes i targeta de xat)
styles/ysystem3.css    Estils de la fitxa, diàlegs i targetes
```

## Proves realitzades (Foundry 13.351)
- Càrrega del sistema, creació d'actors PJ/PNJ i valors derivats.
- Render de les dues fitxes; pestanyes; desat automàtic de camps; edició de textos, nombres, caselles, àrees de text, selectors i files d'armes/proteccions/poders.
- Fletxetes de Salut i Estabilitat (pujar, baixar, topalls a 0 i al màxim) en PJ i PNJ.
- Tirades d'habilitat, resistències, màgia i iniciativa; combat complet amb apuntar, crítics, armadura i proeses; botó «Dany» a les targetes d'atac que impacten (precàrrega de crític i apuntar, aplicació a la Salut de l'objectiu); les targetes de fallada no mostren el botó.
- Interfície completa en català i espanyol, canvi d'idioma en calent i persistència.

## Limitacions
- No hi ha compendis ni objectes Item (armes, proteccions i poders són files dins de l'actor).
- Els talents i poders són text/estructura informativa (sense automatitzar-ne els efectes).
- No s'automatitzen: tirades de pànic del DJ, taules de successos de persecucions, aprenentatge/experiència ni NM.

## Llicència i avís legal
- El **codi** d'aquest sistema es publica sota llicència **MIT** (veure `LICENSE`).
- **Ysystem3** i les seves regles, textos i marques són propietat de **Walhalla Ediciones**. Aquest sistema és un projecte no oficial de fans per a Foundry VTT, sense afiliació ni suport de Walhalla Ediciones, i no inclou ni reprodueix el text del manual.
