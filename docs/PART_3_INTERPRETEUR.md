# Partie 3 : Interpréteur — rapport

Répartition : **Andry → interpréteur** (simulateur web), **Oscar → compilateur** (Arduino).

Le programme SixSeven est exécuté dans le navigateur : le serveur de langage (un *web worker*) valide le programme,
l'interprète sur une scène simulée, puis envoie la suite des positions du robot à la page, qui la rejoue avec P5.

```
éditeur Monaco ──custom/execute──▶ main-browser.ts ──▶ interpreter.ts ──▶ simulator/ (Robot, Scene)
      ▲                                                                         │
      └───────── setup.ts + lib/sketch.ts (P5) ◀──custom/simulation (JSON)──────┘
```

## Utilisation

```sh
cd SixSeven
npm run serve                                  # page web : http://localhost:5173
node bin/cli.js interpret examples/square.SixSeven [--scene obstacles] [-t]
npm test                                       # 141 tests
```

Dans la page : **Parse and Validate** (affiche les erreurs du validateur, ligne par ligne),
**Execute Simulation**, **Restart Simulation**, et une liste pour choisir la scène (vide ou avec obstacles).

## Sémantique (commune avec le compilateur)

| Question | Choix |
|---|---|
| Unité interne | **mm** (scène 10 m × 10 m, robot 250 × 250 mm au centre, tourné vers la droite) |
| `Forward 10` sans unité | **cm** |
| `Clock 90` sans unité | **degrés** (`rad` accepté) ; > 0 **horaire**, < 0 anti-horaire |
| `Left` / `Right` | déplacement **latéral** sans tourner (4 roues indépendantes) |
| `setSpeed(v)` | **mm/s** (30 mm/s par défaut) ; rotation fixe à **90 °/s** |
| Durée d'un déplacement | distance **demandée** / vitesse, même si un obstacle arrête le robot |
| Collisions | le robot s'arrête contre un mur ou un bloc ; la rotation sur place ne les teste pas |
| `int / int` | **tronqué** comme en C (`7 / 2 = 3`) ; division ou modulo par 0 → erreur d'exécution |
| `getTimestamp()` | temps **simulé** en ms (`long`) |
| `getDistance()` | distance du **centre** du robot au premier obstacle devant lui, sur **toute sa largeur**, arrondie (cm par défaut) |

⚠️ Pour Oscar : sur Arduino un `int` fait 16 bits, `getTimestamp()` déborde au bout de 32 s s'il est stocké dans un `int`.

## Choix techniques

- **Visiteur généré** (`langium-visitor`) : `SixSevenInterpreter implements SixSevenVisitor`, une méthode `visitX` par concept.
  `accept` est ajouté aux nœuds par `SixSevenAcceptWeaver` seulement si le document n'a pas d'erreur : on n'interprète donc
  que des programmes validés (typage de la partie 2).
- **Variables** : une pile de cadres `Map<nœud de déclaration, valeur>`. La clé est le nœud `VarDecl`/`Param` résolu par Langium,
  pas le nom : pas de confusion entre deux variables homonymes dans des fonctions différentes.
- **`return`** : levé comme une exception (`RetourSignal`) et rattrapé par l'appel de fonction, ce qui sort proprement des boucles.
- **Erreurs d'exécution** (`ErreurExecution`) : avec le numéro de ligne de l'instruction en cours. Boucle ou récursion infinie
  détectée au-delà de 1 000 000 tours/appels, plutôt que de bloquer le navigateur.
- **Typage `int`/`long` vs `double`** : l'interpréteur relit le type statique (`typeDe` du validateur) pour savoir s'il doit tronquer.
- **Exécution côté serveur, rejeu côté client** : l'interprétation est instantanée ; la page ne reçoit que des timestamps
  (position, angle, temps) et interpole entre eux. `sceneVersJson` n'envoie que ces données.
- **Scènes** : `SCENES` dans `scene.ts` (vide, obstacles), partagé par la page et le CLI (`--scene`).
- **CLI `interpret`** : permet de tester l'interpréteur sans navigateur (position finale, temps, timestamps).

## Problèmes rencontrés

| Problème | Cause | Correction |
|---|---|---|
| Le capteur ne voyait que les obstacles **derrière** le robot | signe de `u` inversé dans `Ray.getPoiFinder`, compensé par un `.scale(-1)` dans `getRay()` | les deux corrigés à la source, testés |
| Un bloc étroit traversé par le robot | collision testée avec un seul rayon central | rayons parallèles tous les 25 mm sur la largeur du robot |
| `capteurs` en boucle infinie sur la scène à obstacles | un bloc touchant un coin du robot l'arrête sans être vu par le capteur central ; le déplacement bloqué durait 0 ms, donc `getTimestamp()` n'avançait plus | capteur sur toute la largeur + durée = distance demandée / vitesse |
| Robot déplacé sans timestamp | vitesse ≤ 0 vérifiée après le déplacement | vérifiée avant |
| Angle qui « fait le tour » dans l'animation | `rad` ramené dans [0, 2π[ : de 350° à 10° l'interpolation tourne de 340° à l'envers | `rad` jamais normalisé |
| `false` lu comme `undefined` | Langium ne stocke pas un booléen faux | `valeur ?? false` |
| La scène ne pouvait pas être envoyée à la page | référence circulaire robot → scène → robot | `sceneVersJson` |
| Le robot ne bougeait pas dans la page | `win.deltaTime` n'existe pas en mode instance P5 | `p.deltaTime` |
| `setup.ts` fourni non fonctionnel | variable `errors` inexistante, `execute` écrasé par `typecheck`, blocs dessinés comme des murs, état non remis à zéro | réécrit |
| p5 installé à la racine du dépôt | `npm install` lancé au mauvais endroit | réinstallé dans `SixSeven/` avec version exacte |
| Le littéral `long` n'avait pas de syntaxe | concept du métamodèle sans règle de grammaire (détecté par le test de couverture des exemples) | terminal `LONG` (`30000L`) + `ValueConverter` |

## Compilateur

Voir [PART_3_COMPILATEUR.md](PART_3_COMPILATEUR.md) : traduction, capteur à ultrasons, bugs corrigés et tests.

## Tests

- `test/simulator/robot.test.ts` : déplacements, rotations, capteur, collisions.
- `test/semantics/compiler.test.ts` : le code généré compile (g++), et suit la sémantique commune.
- `test/semantics/interpreter.test.ts` : exemples du sujet (`square` revient au départ, `example` s'arrête à 60 s),
  unités, sens de rotation, division entière, court-circuit, portée des variables, récursion, erreurs d'exécution,
  `capteurs` sur la scène à obstacles sans jamais traverser un bloc.
- Testé à la main dans Chrome : validation, erreurs affichées, simulation sur les deux scènes.

## Limites connues

- La rotation sur place ne teste pas les collisions (un robot collé à un mur peut tourner « dedans »).
- Le canvas fait 1000 × 1000 px : il dépasse l'écran d'un portable.
- L'animation est en temps réel (`square` dure 60 s).
