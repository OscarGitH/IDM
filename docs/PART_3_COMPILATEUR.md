# Partie 3 : Compilateur — rapport

Répartition : **Oscar → compilateur** (première version), **Andry → interpréteur**, puis corrections du compilateur.

Le compilateur traduit un programme SixSeven en programme Arduino (`.ino`) pour le robot à 4 roues omnidirectionnelles
du sujet (bibliothèque `Omni4WD`, voir `compiler/Arduino Example/`).

## Utilisation

```sh
cd SixSeven
node bin/cli.js parseAndValidate examples/square.SixSeven
node bin/cli.js compile examples/square.SixSeven [-d dossier]   # alias : generate ; par défaut dans examples/generated/
npx vitest run test/semantics/compiler.test.ts
```

Les exemples compilés sont dans `SixSeven/examples/generated/<nom>/<nom>.ino`, un dossier par sketch comme le veut l'IDE,
avec un `sketch.yaml` qui fixe la carte (Duemilanove ATmega328, voir plus bas) et le port `/dev/ttyUSB0`.
Pour en régénérer un : `node bin/cli.js compile examples/square.SixSeven -d examples/generated/square`.

Puis ouvrir le `.ino` dans l'IDE Arduino → **Verify**. Il faut d'abord copier dans `~/Arduino/libraries` les bibliothèques
du robot : `MotorWheel`, `PinChangeInt` et `PID_Beta6` de `compiler/Arduino Example/lib/`. Ne **pas** copier `Wire`, `EEPROM`
et `Firmata` : ce sont des versions d'avant Arduino 1.0, qui remplaceraient celles de l'IDE et ne compilent plus.

## Structure du code généré

| Partie | Contenu |
|---|---|
| En-tête | `#include` et déclaration des 4 roues, repris de l'exemple du sujet |
| Globales | `speedMMPS` (vitesse courante, 30 mm/s par défaut), `debutProgramme` (pour `getTimestamp()`), `DISTANCE_SIMULEE_CM` (valeur fixe de `getDistance()`) |
| `attendre(ms)` | attente pendant un mouvement, via `Omni.delayMS` |
| Fonctions du programme | prototypes puis définitions, noms préfixés `ss_` |
| `setup()` | initialisation (PWM, PID), puis le corps de **`entry`**, puis arrêt du robot |
| `loop()` | vide |

## Traduction

| SixSeven | Arduino |
|---|---|
| `int` / `long` | `int` (16 bits sur Arduino : déborde à 32767) / `long` (32 bits) |
| `double`, `bool`, `string` | `double`, `bool`, `String` |
| `let T f(...)` / `var T x = e` | `T ss_f(...)` / `T ss_x = e;` |
| `loop c { }` / `if c { } else { }` | `while (c) { }` / `if (c) { } else { }` |
| `a ^ b` (booléens) | `a != b` |
| `a % b` avec un `double` | `fmod(a, b)` |
| `Forward` / `Backward` / `Left` / `Right d` | `mouvement(&Omni4WD::setCarAdvance / setCarBackoff / setCarLeft / setCarRight, \|d\| × calibration)` ; d < 0 → sens opposé |
| `Clock a` | `mouvement(&Omni4WD::setCarRotateRight` (a > 0) ou `setCarRotateLeft, \|a\| × rayon × CALIBRATION_ROTATION)` (rayon = √2 × empattement / 2, comme `Omni4WD`) |
| `setSpeed(v in mm)` | `speedMMPS = v` (`cm` : × 10) |
| `getTimestamp()` | `millis() - debutProgramme` |
| `getDistance() in cm` | `DISTANCE_SIMULEE_CM`, valeur fixe de 5 cm (`mm` : `DISTANCE_SIMULEE_CM * 10L`) |

Les unités par défaut sont les mêmes que dans l'interpréteur : **cm** pour les distances, **degrés** pour les angles.

## Enchaînement des mouvements (comme l'exemple du sujet)

Chaque mouvement suit `Omni.demoActions()`, appelé par l'exemple fourni `RB0021_Omni4WD_PID.ino` (`demoActions(30, 1500, 500)`) :

```cpp
(Omni.*action)(0);                       // sens du mouvement, vitesse 0
Omni.setCarSpeedMMPS(vitesse, RAMPE_MS); // montée en vitesse sur 500 ms (régulée par le PID)
attendre(palierMs);                      // vitesse constante
Omni.setCarSlow2Stop(RAMPE_MS);          // ralentissement jusqu'à 0 sur 500 ms
```

Chaque rampe parcourt `vitesse × RAMPE_MS / 2`, donc `distance = vitesse × (palier + RAMPE_MS)` et
`palier = distance / vitesse − RAMPE_MS`. Si la distance est trop courte pour atteindre la vitesse, la vitesse est
réduite (`distance / RAMPE_MS`) et il n'y a pas de palier. À la fin de `entry`, comme `demoActions` :
`setCarStop()` puis `delayMS(ARRET_FIN_MS)`, sinon le PID n'applique pas l'arrêt.

Avant, le mouvement démarrait d'un coup à pleine vitesse et `setCarStop()` n'était jamais régulé : le robot
enchaînait les mouvements sans s'arrêter.

## Calibration sur le robot

⚠️ Les facteurs ci-dessous ont été mesurés **avant** l'enchaînement de `demoActions` : à remesurer.

Les durées calculées avec le modèle de `Omni4WD` ne donnent pas les bons mouvements sur le robot réel :
la bibliothèque suppose un empattement de 300 mm alors que le robot mesure ~20 cm × ~22 cm entre les roues
(roues de 60 mm, ce qui correspond bien à `CIRMM = 188`), et les roues mecanum glissent.
Le code généré multiplie donc chaque durée par un facteur mesuré (constantes en tête de `compiler.ts` et du `.ino`) :

| Constante | Valeur | Mesure (square, 150 mm/s) |
|---|---|---|
| `CALIBRATION_ROTATION` | 0,275 | théorie : `CALIBRATION_DISTANCE` × 210 / 300 = 0,35 (empattement réel ~210 mm au lieu de 300) ; réglé sur le robot : 0,35 puis 0,31 tournaient encore trop |
| `CALIBRATION_DISTANCE` | 0,5 | réglé sur le robot avec l'enchaînement de `demoActions` (16/12) |

Pour réajuster : nouvelle valeur = ancienne × voulu / mesuré. Ces facteurs ont été mesurés à 150 mm/s : à une autre
vitesse, la régulation PID (montée en vitesse) peut les faire varier.

## Le capteur de distance (provisoire : valeur fixe)

Sur le robot, le capteur à ultrasons ne répond pas : aucun écho n'a été détecté sur les broches libres (6 et 13),
quel que soit le branchement essayé, et le sujet ne donne ni le modèle du capteur ni ses broches.

En attendant, **`getDistance()` renvoie une valeur fixe** : `DISTANCE_SIMULEE_CM = 5` (5 cm, ou 50 en mm), sans aucun
code de lecture (Oscar, commit `d5864eb`). Une première version lisait un capteur trigger / echo de type HC-SR04
(`pulseIn`, 4 m sans écho, comme le simulateur) : elle a été retirée puisqu'elle ne mesurait rien sur ce robot.

**Conséquence** : le robot et le simulateur ne se comportent plus pareil pour les programmes qui lisent le capteur.
Le simulateur mesure vraiment la distance (capteur fixé à l'avant, cône de 15°, portée 4 m, voir PART_3_INTERPRETEUR.md),
alors que le robot lit toujours 5 cm, comme s'il avait toujours un obstacle juste devant :

- `capteurs.SixSeven` (seuil de 20 cm) tourne sans arrêt au lieu d'avancer ;
- `example.SixSeven` (`Forward dist - 25 in cm`) recule de 20 cm à chaque tour.

Quand les broches seront connues, il suffira de rétablir une fonction de lecture dans `compileRuntime()` et de la
renvoyer depuis `visitGetDistance` (même convention que le simulateur : distance depuis l'avant, 4 m sans écho).

## Problèmes trouvés et corrigés

La première version générait du code qui ne compilait que pour 2 exemples sur 6.

| Problème | Conséquence | Correction |
|---|---|---|
| Appel de fonction utilisé comme instruction sans `;` | `square` (l'exemple du sujet) ne compilait pas | `;` ajouté dans `visitBloc` |
| `getDistance()` générait un commentaire | `int dist = // ...;` : `capteurs` et `example` ne compilaient pas | lecture du capteur, puis valeur fixe (voir « Le capteur de distance ») |
| Attente avec `delay()` | avec le PID activé, la vitesse n'est appliquée aux roues que dans `PIDRegulate()`, appelé par `Omni.delayMS()` : **le robot ne bougeait pas** | `attendre()` → `Omni.delayMS()`, découpé car il prend un `unsigned int` de 16 bits |
| `entry` dans `loop()` | `loop()` est rappelée à l'infini : le programme recommençait sans fin | `entry` dans `setup()` |
| Unité par défaut en mm | `Forward 30` : 3 cm sur le robot, 30 cm dans le simulateur | cm par défaut |
| Distance négative à l'exécution ignorée | `Forward dist - 25` ne faisait rien si `dist < 25` | sens opposé |
| `%` sur des `double` | erreur C++ | `fmod` |
| Noms du programme utilisés tels quels | une fonction `setup` ou un paramètre `delay` cassait la compilation | préfixe `ss_` |
| `1.0` généré `1` | `1.0 / 2` valait 0 (division entière) | `1.0` |
| Degrés × 0,0175 | erreur de 0,3 % | `PI / 180` |
| `getTimestamp()` = `millis()` | compté depuis l'allumage de la carte | depuis le début de `entry` |
| Une ligne vide entre chaque ligne d'en-tête | lisibilité | en-tête groupé |

## Tests (`test/semantics/compiler.test.ts`)

- **Le code compile** : chaque exemple est compilé avec **g++ et les vrais en-têtes** de `compiler/Arduino Example/lib`
  (un faux `Arduino.h` minimal est dans `test/semantics/arduino/`). L'exemple du sujet passe aussi, ce qui valide l'outil.
  Cas particuliers : appel comme instruction, `%` sur des `double`, noms `setup` / `delay` / `Omni`.
  Ignoré si g++ n'est pas installé.
- **Sémantique commune avec l'interpréteur** : `getDistance()` renvoie la valeur fixe sans code capteur, attentes avec `Omni.delayMS`, cm par défaut, conversion
  exacte des degrés, `entry` exécuté une fois, `int` → `int` et `long` → `long`, distance négative.

**Verify Arduino** (14/12) : l'exemple du sujet et les 6 exemples compilés passent avec `arduino-cli compile
--fqbn arduino:avr:uno` (celui de l'IDE 2) : environ 11,5 Ko de programme (36 %) et 800 octets de RAM (39 %), comme l'exemple
du sujet. La carte du robot est une **Nexus duino** (clone Arduino Duemilanove, ATmega328, USB FTDI) : choisir
« Arduino Duemilanove or Diecimila », processeur ATmega328P (pas « Uno », le téléversement échouerait). Les 6 exemples compilent pour elle.

## Limites connues

- **Rotation** : sur le robot, sa durée dépend de `setSpeed` (vitesse des roues) ; dans le simulateur elle est fixe (90 °/s).
- **Pas de détection de collision** : le robot réel s'arrête contre un obstacle, mais le programme continue d'attendre.
- **Division par zéro** : erreur d'exécution dans l'interpréteur, comportement indéfini sur Arduino.
- **Capteur non branché** : `getDistance()` renvoie toujours 5 cm sur le robot (voir plus haut).
