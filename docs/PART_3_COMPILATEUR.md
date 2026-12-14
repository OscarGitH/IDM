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

Puis ouvrir le `.ino` dans l'IDE Arduino (après avoir copié `compiler/Arduino Example/lib/*` dans ses `libraries`) → **Verify**.

## Structure du code généré

| Partie | Contenu |
|---|---|
| En-tête | `#include` et déclaration des 4 roues, repris de l'exemple du sujet |
| Globales | `speedMMPS` (vitesse courante, 30 mm/s par défaut), `debutProgramme` (pour `getTimestamp()`) |
| `attendre(ms)` | attente pendant un mouvement, via `Omni.delayMS` |
| `lireDistanceMM()` | lecture du capteur à ultrasons |
| Fonctions du programme | prototypes puis définitions, noms préfixés `ss_` |
| `setup()` | initialisation (PWM, PID, broches du capteur), puis le corps de **`entry`**, puis arrêt du robot |
| `loop()` | vide |

## Traduction

| SixSeven | Arduino |
|---|---|
| `int`, `long` | `long` (un `int` Arduino fait 16 bits) ; littéraux entiers suffixés `L` |
| `double`, `bool`, `string` | `double`, `bool`, `String` |
| `let T f(...)` / `var T x = e` | `T ss_f(...)` / `T ss_x = e;` |
| `loop c { }` / `if c { } else { }` | `while (c) { }` / `if (c) { } else { }` |
| `a ^ b` (booléens) | `a != b` |
| `a % b` avec un `double` | `fmod(a, b)` |
| `Forward` / `Backward` / `Left` / `Right d` | `Omni.setCarAdvance` / `setCarBackoff` / `setCarLeft` / `setCarRight`, attente `\|d\| / vitesse`, `setCarStop()` ; d < 0 → sens opposé |
| `Clock a` | `setCarRotateRight` (a > 0) ou `setCarRotateLeft`, attente `\|a\| × rayon / vitesse` (rayon = √2 × empattement / 2, comme `Omni4WD`) |
| `setSpeed(v in mm)` | `speedMMPS = v` (`cm` : × 10) |
| `getTimestamp()` | `millis() - debutProgramme` |
| `getDistance() in cm` | `lround(lireDistanceMM() / 10.0)` (`mm` : sans division) |

Les unités par défaut sont les mêmes que dans l'interpréteur : **cm** pour les distances, **degrés** pour les angles.

## Le capteur à ultrasons

Le sujet ne donne ni le modèle du capteur ni ses broches. `lireDistanceMM()` est écrite pour un capteur à deux broches
(trigger / echo, type HC-SR04) : impulsion de 10 µs sur trigger, durée de l'écho avec `pulseIn`, distance = durée × 0,343 / 2 mm.
Sans écho (rien devant, timeout de 30 ms), elle renvoie 10 m.

**Note** : les broches `ULTRASON_TRIG = 6` et `ULTRASON_ECHO = 13` sont provisoires.
Pour un autre type de capteur, seul le corps de `lireDistanceMM()` (dans `compileRuntime()`) est à réécrire.

## Problèmes trouvés et corrigés

La première version générait du code qui ne compilait que pour 2 exemples sur 6.

| Problème | Conséquence | Correction |
|---|---|---|
| Appel de fonction utilisé comme instruction sans `;` | `square` (l'exemple du sujet) ne compilait pas | `;` ajouté dans `visitBloc` |
| `getDistance()` générait un commentaire | `int dist = // ...;` : `capteurs` et `example` ne compilaient pas | `lireDistanceMM()` |
| Attente avec `delay()` | avec le PID activé, la vitesse n'est appliquée aux roues que dans `PIDRegulate()`, appelé par `Omni.delayMS()` : **le robot ne bougeait pas** | `attendre()` → `Omni.delayMS()`, découpé car il prend un `unsigned int` de 16 bits |
| `entry` dans `loop()` | `loop()` est rappelée à l'infini : le programme recommençait sans fin | `entry` dans `setup()` |
| `int` SixSeven → `int` Arduino (16 bits) | `int time = millis()` déborde après 32 s et `time < 60000` est toujours vrai : `example` ne s'arrêtait jamais | `long` |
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
- **Sémantique commune avec l'interpréteur** : capteur lu, attentes avec `Omni.delayMS`, cm par défaut, conversion
  exacte des degrés, `entry` exécuté une fois, `int` → `long`, distance négative.

g++ vérifie la syntaxe et les types avec les vraies bibliothèques, mais ne compile pas pour la carte (tailles des
types différentes) : le « Verify » de l'IDE Arduino reste à faire avant de tester sur le robot.

## Limites connues

- **Rotation** : sur le robot, sa durée dépend de `setSpeed` (vitesse des roues) ; dans le simulateur elle est fixe (90 °/s).
- **Pas de détection de collision** : le robot réel s'arrête contre un obstacle, mais le programme continue d'attendre.
- **Division par zéro** : erreur d'exécution dans l'interpréteur, comportement indéfini sur Arduino.
- Le capteur bloque jusqu'à 30 ms par lecture (`pulseIn`), pendant lesquelles le PID n'est pas régulé.
