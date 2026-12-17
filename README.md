# Ysystem3 per a Foundry VTT

Sistema **no oficial** (fet per fans) per jugar a **Ysystem3** (3a edició, Walhalla Ediciones) a **Foundry VTT v13** (provat a la 13.351). Inclou fitxa completa de PJ i PNJ, resolució de tirades, combat amb iniciativa, màgia i interfície completa en **català** i **espanyol**.

- **id**: `ysystem3` · **versió**: `1.1.1` · `compatibility: minimum 13.332, verified 13.351`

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

Tota la interfície del sistema (fitxa, diàlegs de tirada, targetes de xat, avisos, tipus d'actor, ajustos i fulla de talents) està traduïda:

- **Català** (per defecte) i **Español**.
- Es canvia en calent a **Configurar ajustos → Ysystem3 → Idioma del sistema**. Les fitxes obertes, els títols i la finestra d'ajustos s'actualitzen a l'instant, i el canvi es desa al món; els diàlegs i les targetes de xat ja renderitzats poden conservar l'idioma anterior fins que es tornin a obrir.
- Diccionaris: `lang/ca.json` i `lang/es.json` (mateixa estructura de claus sota `YSYSTEM3`).

## Què inclou

### Fitxa de Personatge Jugador (PJ)
- **Capçalera**: retrat (clic per canviar-lo), nom, professió/perfil (+3), motivació, lloc de naixement, edat, defectes greu i lleu, cita, Salut actual/màxima i Estabilitat actual/màxima (amb **fletxetes ▲▼** per pujar i baixar el valor actual), **llindars de Resistència** (16/11/7/4/2) i indicadors de penalització (Salut −XD, Protecció −XD, Poder 0 −1D).
- **Pestanya Principal**: atributs (CAR, DES, FUE, INT, PER), valors passius calculats (Agilitat, Aplom, Perspicàcia, Iniciativa, Res. Física, Res. Mental, Defensa, Armadura), recursos de sessió (Proeses amb màxim, caselles *Record quan…*, *Punt de guió* i *Defecte lleu usat*, botó *Gastar punt de guió*, *Ajustar màxims* i, només per al DJ, *Inici de sessió*), les **24 habilitats** (botó per tirar, daus 0–6 i bonificació de l'atribut), botons de Resistència Física/Mental i textos narratius.
- **Pestanya Combat**: *Tirar Iniciativa* (1D6 + DES + INT), resum de protecció, **accions de combat** (Defensar-se completament, Immobilitzar, Zafar-se, Fugir, Ajudar amb Agilitat; per al DJ: Sorprès i Pànic), **bonus temporals** (fins a *Final de torn*), taula d'**Armes** (atac, dany base, bonificador, dany total, casella *Auto.* per a armes automàtiques, botons Atacar/Dany) i taula de **Proteccions**.
- **Pestanya Màgia**: daus de Màgia/Psíònica, *Llançar poder*, Poder màxim, Punts de Poder, Experiència, botó *Recuperar Poder (8 h)*, llista de **Poders i encanteris** (atribut, dificultat, cost extraordinari, dany fix, descripció i detalls).
- **Pestanya Equip**: equip, **Talentos** (panell *Talents* en català; objectes de tipus *Talent* arrossegables des del compendi) i rerefons.

### Fitxa de PNJ
Atributs, valors derivats, Salut i llindars de RF (amb fletxetes ▲▼), les 4 habilitats de PNJ, accions de combat, armes, proteccions, **Màgia/Poders**, **Talentos** i notes.

### Tirades, proeses, defectes i recursos
- **Habilitat**: diàleg amb Dificultat (DC, es recorda a l'ajust del sistema; cada usuari recorda l'última que ha fet servir), professió (+3), **col·laboradors** (acció combinada: +2 cadascun, màx. +10), **daus prestats per ajuda** (+1D cadascun, regla d'Ajudar), proesa (+1D; no anul·la crítics), Record quan… (+2D), penalització extra i altres modificadors.
  - Daus = habilitat + extra + ajuda − penalització per Salut (−1D <11, −2D <7, −3D <4) − protecció (DES/FUE) − Poder 0 (−1D) − extra; límit 0–5D.
  - Resultat: **PÍFIA** (tots 1) > **¡CRÍTIC!** (2+ sisos) > **ÈXIT/FALL** segons la DC.
  - **Foscor** (casella): ajusta la DC +5 a les 12 habilitats afectades i −5 a Ocultació.
- **Comptabilitat automàtica de recursos**: les proeses es descompten en gastar-les (també en dany); el crític en una tirada d'habilitat, atac o màgia dona +1 proesa; el Recuerdo quan… i el Defecte lleu queden marcats en usar-se; els Punts de Poder es descompten en llançar poders. Recuerdo quan… i proesa són incompatibles: si es marquen tots dos, només s'aplica el Recuerdo. *Inici de sessió* (DJ) posa Proeses al màxim i reinicia Recuerdo, Punt de guió, Defecte lleu, llindars i bonus temporals.
- **Repetir amb 1 proesa**: a les targetes de tirada fallada dels PJ (habilitats, atacs, màgia i Resistències) es pot repetir els daus triats gastant 1 proesa (no pot fer crític; una sola repetició; una pífia continua sent pífia). Els PNJ no tenen proeses ni poden repetir.
- **Defectes (DJ)**: botons a la targeta de tirada perquè el DJ active el defecte **greu** (repetició amb −1D i +1 proesa, sense límit) o **lleu** (repetició amb el mateix nombre de daus i condicions, 1/sessió). La tirada queda marcada com a repetida i no admet repeticions amb proesa; els crítics originals s'anul·len.
- **Altres usos de proeses**: bonus temporal de +3 a Agilitat/Defensa, Aplom o Perspicàcia per 1 proesa (fins a *Final de torn*); **convertir un crític en fallada simple** gastant totes les proeses del PJ objectiu; proeses en dany (1D6 explosiu per proesa, màx. 2 o 3 amb armes de foc, descomptades automàticament i limitades a les proeses disponibles del PJ).
- **Punt de guió**: botó amb els tres usos (contacte útil, recurs dramàtic ambiental, objecte físic útil) que publica una targeta al xat.
- **Opcional**: casella *Permetre crítics i pifies* al diàleg de Resistència amb la taula del manual (2/3 sisos i 2/3 uns, amb ajustos automàtics de Salut/Estabilitat i estats).

### Salut, Estabilitat, pànic i estats
- **Llindars de Resistència Física** (Salut: 16, 11, 7, 4, 2) i **Mental** (Estabilitat: 16, 11, 7, 4, 2): en baixar per primera vegada de cada llindar a la sessió s'anuncia al xat i s'ofereix la tirada corresponent (una per llindar; diverses si se'n creuen diversos d'un cop). Les caselles de llindar s'auto-marquen. Si la Salut o l'Estabilitat cauen directament a 0, els llindars travessats es marquen però no es demanen tirades intermèdies: s'aplica directament *Mort* o *Embogit*.
- **Conseqüències automàtiques**: RF fallada → estat *Inconscient*; RM fallada → targeta amb la durada de la crisi de bogeria temporal (1D minuts/hores/dies/setmanes segons la pèrdua d'Estabilitat) i estat *Crisi de bogeria*; 0 Salut → estat *Mort*; 0 Estabilitat → estat *Embogit*.
- **Tirades de pànic (DJ)**: botó *Pànic* a la fitxa (gravetat 1–7D, mode PJ o PNJ 2D, +3 Aplom per perfil); anuncia la tirada i la resol amb botó al xat, restant Estabilitat automàticament si escau.
- **Estats propis**: Sorprès, Immobilitzat, Crisi de bogeria, Embogit, Arma caiguda, Arma encasquetada (més els estats del nucli Inconscient, Mort i Estès).

### Combat
- **Atacar** (objectiu seleccionat): Lluita (DES) o Punteria (PER) contra la **Defensa** de l'objectiu (Agilitat + escut); crítics i pífies.
  - **Apuntar**: daus sacrificats de la tirada d'atac; +1D de dany cadascun (+2D a distància, no exploten).
  - **Noquejar** (només Lluita, requereix 1D d'apuntar): dany fix a la meitat (mínim 1) i botó per tirar la **RF de l'objectiu amb 2D** (si falla, cau inconscient).
  - **Ràfega** (només Punteria amb arma *Auto.*): dispara a tots els objectius seleccionats (1–5), +2 a la Defensa de cadascun per blanc, tirades independents i tirada de munició (1D: 1–2 buida el carregador). Si es gasta una proeza, cal tenir-ne una per objectiu (es descompta una per tirada); el Recuerdo quan… només s'aplica a la primera tirada.
  - **Cobertura** (Punteria): +0/+3/+6/+12 a la Defensa de l'objectiu; **Foscor**: +5 a la Defensa efectiva; **Sorprès/Immobilitzat**: Defensa a la meitat.
  - **Pifia**: la targeta anuncia l'efecte i s'aplica l'estat corresponent (arma caiguda, encasquetada o personatge estès); l'estat es pot llevar manualment quan el personatge resolgui la pifia. Una repetició amb proesa no pot fer crític, però si torna a sortir pífia es continua aplicant.
  - **Botó «Dany»** a la targeta d'atac que impacta o és crític, amb l'objectiu, el crític i els daus apuntats precarregats; el dany es resta automàticament de la Salut i el botó només es pot usar una vegada per atac.
- **Accions de combat**: Defensar-se completament (+1D Agilitat i nota d'iniciativa), Immobilitzar (Lluita vs Agilitat+3; estat *Immobilitzat*), Zafar-se (Força bruta vs Agilitat+3; lleva l'estat), Fugir (targeta amb atac d'oportunitat), Ajudar amb Agilitat (1D/2D; resta de la teva Agilitat i suma a la de l'aliat seleccionat; no permet aplicar-lo a enemics).
- **Iniciativa**: 1D6 + DES + INT (fitxa i Combat Tracker); el Combat Tracker ordena pels desempates del reglament (DES > INT > PER > Agilitat > menor edat) i deixa els *sorpresos* al final (iniciativa 0).

### Màgia i poders
- **Llançar poder** amb selector del poder de la fitxa (o mode manual): omple DC i atribut, calcula i **descompta el cost de Poder** (2/4/6 segons DC + cost extraordinari), bloqueja si el Poder és 0 i aplica **−1D a totes les tirades** amb Poder 0. Si el cost supera el Poder actual, el Poder queda a 0 (el manual només exigeix tenir punts de Poder en el moment del llançament).
- **Valor passiu de l'objectiu** (Agilitat/Aplom/Perspicàcia si supera la DC) i **dany fix** del poder amb botó *Aplicar dany* (ignora armadura; el DJ ho pot ajustar manualment).
- *Recuperar Poder*: 8 h (100 %) o 4 h (50 %). Els actors existents reben el Poder inicial (3 × Magia + Perspicàcia) automàticament la primera vegada.

### Talentos (objectes + compendi)
- Nou tipus d'objecte **Talent** (`talento`) amb fitxa pròpia (nom, imatge, categoria, descripció) per crear-ne de nous lliurement.
- **Compendi «Talentos»** amb 64 talents del manual (noms originals; descripcions resumides en català), arrossegables a la fitxa de PJ o PNJ. Actualment són descriptius: la seua mecànica es pot automatitzar més endavant.
- Per afegir-ne de nous al compendi: obre el compendi, desbloqueja'l (icona del cadenat) i crea-hi objectes de tipus *Talent*; també es poden crear a la carpeta d'Objectes del món i arrossegar-los a la fitxa.

### Estructura del projecte

```
system.json            Manifest del sistema (id, versió, compatibilitat, manifest, download, packs…)
lang/ca.json           Diccionari català
lang/es.json           Diccionari espanyol
scripts/ysystem3.mjs   Punt d'entrada (init, ajustos, helpers, API, migració de Poder)
scripts/i18n.mjs       Càrrega i aplicació d'idiomes
scripts/config.mjs     Constants, habilitats, opcions, foscor i càlculs
scripts/data-models.mjs Model de dades d'Actor (PJ/PNJ) i d'Item (Talent)
scripts/actor-sheet.mjs Fitxa ApplicationV2 (PJ i PNJ) i accions
scripts/item-sheet.mjs Fitxa ApplicationV2 d'Item (Talent)
scripts/rolls.mjs      Diàlegs, tirades, combat, iniciativa, màgia, targetes i botons
scripts/mechanics.mjs  Llindars, pànic, estats, recursos de sessió i accions de combat
templates/             Plantilles Handlebars (fitxes, targeta de xat, avís i talent)
packs/talentos/        Compendi LevelDB de talents
styles/ysystem3.css    Estils de la fitxa, diàlegs i targetes
```

## Proves realitzades (Foundry 13.351)
- Càrrega, migració de Poder i compendi de 64 talents; creació d'actors PJ/PNJ.
- Fitxes PJ/PNJ, pestanyes, edició de tots els camps, arrossegament de talents, fitxa de talent editable.
- Tirades, crític/pifia, comptabilitat de proeses/Recuerdo/Poder, repetició amb proesa (habilitats, atacs, màgia i Resistències), defectes greu/lleu amb botons del DJ, foscor, ajuda, opcional de Resistència.
- Llindars RF/RM amb avisos i botons, estats, pànic, inici/final de torn, punt de guió, inici de sessió.
- Combat: apuntar, noquejar (dany meitat + RF 2D), ràfega (multiobjectiu i munició), cobertures, foscor, sorpresa, pifia amb estat, conversió de crític, accions de combat, desempat d'iniciativa.
- Màgia: selector de poder, cost descomptat, víctima passiva, dany del poder, Poder 0, recuperació, màgia en PNJ.
- **Correccions v1.1.1**: proeses en dany validades i descomptades; Recuerdo + proeza sense doble despesa; botó *Dany* d'un sol ús; pífia després de repetir amb proesa; PNJ sense repeticions de proesa; ràfega amb cost de proesa validat; Ajudar amb Agilitat només a aliats; DC recordada per client; noms escapats als diàlegs.
- Interfície completa en català i espanyol, canvi d'idioma en calent i persistència.

## Limitacions
- No hi ha compendis d'armes/proteccions/poders ni inventari estructurat (són files de la fitxa).
- Els talents són descriptius (sense mecànica automatitzada).
- Fora d'abast en aquesta versió: curació, persecucions, aprenentatge/experiència, explosius/TASER, altres fonts de dany i automatització d'efectes lliures dels poders.

## Llicència i avís legal
- El **codi** d'aquest sistema es publica sota llicència **MIT** (veure `LICENSE`).
- **Ysystem3** i les seves regles, textos i marques són propietat de **Walhalla Ediciones**. Aquest sistema és un projecte no oficial de fans per a Foundry VTT, sense afiliació ni suport de Walhalla Ediciones, i no inclou ni reprodueix el text del manual (les descripcions del compendi de talents són resums propis).
