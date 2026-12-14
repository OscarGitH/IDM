# Partie 3 : plan de l'interpréteur

Répartition : **Andry → interpréteur** (simulateur web), **Oscar → compilateur** (Arduino).
Le code va dans `SixSeven/src/semantics/`, et le sujet impose le patron visiteur.

---

## Étape 0 : à faire ensemble, avant de se séparer

### 0.1 Le visiteur (une seule personne, un seul commit)
Les deux parties en ont besoin. Si chacun l'installe de son côté, on aura des conflits dans
`package.json`, `package-lock.json` et `six-seven-module.ts`.
1. Dans `SixSeven/`, lancer `npm i -D langium-visitor`. Le script `langium:visitor` est déjà dans `package.json` (ajouté par Oscar).
2. Lancer `npm run langium:visitor`. Le visiteur est généré à partir de la grammaire compilée par `langium:generate`.
3. Le brancher comme l'indique le README de [langium-visitor](https://github.com/theogiraudet/langium-visitor).
4. Vérifier `npm run build` et `npm test`, **commiter et pousser**, puis seulement ensuite se séparer.

À chaque modification d'un `.langium`, il faudra relancer `langium:generate` **puis** `langium:visitor`.

### 0.2 La sémantique commune
L'interpréteur et le compilateur doivent faire **la même chose** du même programme.
À décider ensemble, puis à ne plus changer sans prévenir l'autre :

| Question | Proposition |
|---|---|
| Unité interne des distances | **mm** (la scène fait 10000 × 10000, le robot 250 × 250) : `cm` × 10 |
| Distance sans unité (`Forward 10`) | **cm** |
| Angle sans unité (`Clock 90`) | **degrés** ; `rad` converti |
| Sens de `Clock` | angle > 0 = **horaire**, angle < 0 = anti-horaire |
| `Forward` / `Backward` | avance / recule de la distance |
| `Left` / `Right` | **déplacement latéral** sans tourner (`side` du simulateur) |
| `setSpeed(v in mm)` | vitesse en **mm/s** ; `cm` × 10 |
| Vitesse de rotation | à fixer (ex. 90 °/s), pour que les rotations prennent du temps |
| `int / int` | **division entière tronquée**, comme en C (`7 / 2 = 3`) ; `7 / 2.0 = 3.5` |
| `long` | même comportement que `int` côté interpréteur (nombre JS entier) |
| `getTimestamp()` | temps **simulé** en ms depuis le début (pas l'horloge réelle) |
| `getDistance() in cm` | distance au premier obstacle devant le robot, dans l'unité demandée (cm par défaut), **arrondie à l'entier** (c'est un `int`) |

### 0.3 Les fichiers partagés
`package.json`, `six-seven-module.ts` et `src/cli/main.ts` (Oscar y ajoute `compile`) seront modifiés par les deux.
Faire des petits commits, et `git pull` avant de commencer à travailler.

---

## Étape 1 : le simulateur

Fichiers fournis : `interpreter/src/web/simulator/` (`entities.ts`, `scene.ts`, `utils.ts`).
Les copier dans `SixSeven/src/web/simulator/`.

Dans `entities.ts`, `Robot.turn`, `move` et `side` sont vides (« To implement »). Chaque action doit :
1. mettre à jour `pos` et `rad` (`move` : le long de `Vector.fromAngle(rad)` ; `side` : perpendiculaire) ;
2. avancer le temps de la scène : `scene.time += durée`, avec durée = distance / vitesse (ou angle / vitesse de rotation) ;
3. **enregistrer l'état** : `scene.timestamps.push(new Timestamp(scene.time, this))`.
   La page web rejoue la simulation à partir de ces timestamps (`sketch.ts` interpole entre deux timestamps).

En option : arrêter le robot quand il touche un mur ou un bloc (`Ray.intersect`).

**Tests** (vitest, sans navigateur) : après `move(100)`, le robot a avancé de 100 dans la bonne direction,
et il y a un timestamp de plus ; quatre fois `move` + `turn(90°)` ramènent le robot au point de départ.

---

## Étape 2 : l'interpréteur (`src/semantics/interpreter.ts`)

Un visiteur qui exécute le programme sur une `BaseScene`, et qui renvoie la scène finale, avec ses timestamps.

| Concept | Sémantique |
|---|---|
| `Program` | crée la scène, exécute `entry` |
| `Bloc` | exécute les instructions dans l'ordre |
| `VarDecl` / `Affectation` / `VarRef` | lit et écrit dans l'environnement |
| `If` / `Loop` | évalue la condition (toujours un `bool`, garanti par le validateur) |
| `Appel` | nouveau cadre de pile, lie les paramètres aux arguments, exécute le bloc, renvoie la valeur du `return` |
| `Return` | interrompt la fonction (exception interne ou signal renvoyé) |
| `Deplacement` / `Clock` / `SetSpeed` | convertit les unités (tableau 0.2), puis appelle `move`, `side` ou `turn`, ou change `robot.speed` |
| `GetDistance` | `robot.getRay().intersect(scene.entities)` → distance → unité demandée → entier |
| `GetTimestamp` | `scene.time` |
| Expressions | arithmétique (division entière si les deux opérandes sont entiers), logique, comparaisons |

Conseils :
- **Environnement indexé par le nœud de l'AST, pas par le nom.** Prendre une `Map<Variable, valeur>` par cadre de pile,
  où la clé est `varRef.variable.ref` (le `VarDecl` ou le `Param`). Langium a déjà résolu la portée, donc il n'y a aucune recherche par nom à écrire.
- **Le type d'une division** : `typeDe()` est exporté par `six-seven-validator.ts`. Si les deux opérandes sont `int` ou `long`, utiliser `Math.trunc`.
- **Garde-fou contre les boucles infinies** : `loop getTimestamp() < 60000 { x = 1 }` ne fait jamais avancer le temps.
  Arrêter avec une erreur au-delà d'un nombre maximum d'instructions, ou d'un temps simulé maximum.
- **Le programme est valide quand on l'exécute** (sinon on ne l'exécute pas), donc pas besoin de revérifier les types.

**Tests** (vitest, sans navigateur), avec les programmes de `examples/` :
- `square.SixSeven` : le robot revient à sa position de départ ;
- `fonctions.SixSeven` : `factorielle(4)` vaut 24, `plusGrand(3, 5)` vaut 5 ;
- `conditions.SixSeven` : `7 / 2` vaut 3 ;
- `capteurs.SixSeven` : s'arrête après 30 s simulées ; `getDistance()` diminue quand on avance vers un mur.

En option : une commande `node bin/cli.js interpret <fichier>` qui affiche la position finale et le nombre de timestamps.
Elle permet de déboguer sans navigateur.

---

## Étape 3 : la page web

1. **Fichiers** :
   - `interpreter/index.html` **remplace** `SixSeven/index.html` ;
   - `interpreter/static/styles.css` est **fusionné** avec `SixSeven/static/` ;
   - `interpreter/src/web/` est copié dans `SixSeven/src/web/`.
2. **P5** : `npm i p5@1.11.3` et `npm i -D @types/p5@1.7.6`.
3. **Côté client** (`src/setupClassic.ts`), à la fin de `executeClassic` : récupérer le client et appeler `setup(client, uri)`
   (code dans le README, section Interpretation).
4. **Côté serveur** (`src/language/main-browser.ts`) : ajouter `getModelFromUri` (README) et deux notifications :
   - `custom/parseAndValidate` → renvoie les erreurs du document, ou « correct » ;
   - `custom/execute` → `getModelFromUri` → interpréteur → renvoie la scène.
5. **Corriger `setup.ts`**, qui est fourni incomplet :
   - `typecheck` utilise une variable `errors` qui n'existe pas ;
   - `win.execute = typecheck` écrase `win.execute = execute` (« TODO : to adapt ») ;
   - le bouton « Parse and Validate » appelle `window.hello()`.
6. Mettre `square.SixSeven` comme code par défaut de l'éditeur (`code:` dans `setupClassic.ts`).
7. Lancer `npm run serve`, ouvrir l'URL affichée, puis tester « Parse and Validate » et « Execute Simulation ».

La scène passe du serveur au client en **JSON** : elle perd ses méthodes, mais le client n'utilise que les champs
(`pos.x`, `size.x`, `rad`, `time`, `type`), donc ça fonctionne.

---

## Étape 4 : finitions et démo
- Une scène avec des obstacles (`Block`) dans `scene.ts` (« You can add new Scenes here »), pour montrer `capteurs.SixSeven`.
- Un `docs/PART_3.md` : la sémantique choisie (tableau 0.2), les commandes, ce qui a été testé.
- Démo : les exemples de `examples/` dans le navigateur.

---

## Points d'attention dans le code fourni
- **`Robot.getRay()`** fait `Vector.fromAngle(rad, 10000).scale(-1)`. Le rayon part donc **vers l'arrière**, alors que `lib/robot.ts`
  dessine l'avant du robot dans la direction `+fromAngle(rad)`. À vérifier avec un test avant de s'en servir pour `getDistance`.
- **`Ray.intersect`** contient un `console.log` à chaque appel : ça va inonder la console dans une boucle de capteurs.
- **`lib/robot.ts` `turn()`** mélange degrés (`+= 360`) et radians (`cos(angle)`). Elle n'est pas utilisée pour le rejeu,
  qui lit `rad` dans les timestamps, mais il ne faut pas s'en servir.
- **Le canvas a l'axe y vers le bas** : un `rad` qui augmente fait tourner le robot dans le sens **horaire** à l'écran,
  ce qui va bien avec `Clock` > 0 = horaire.
