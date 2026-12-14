# Partie 2 : grammaire Langium et éditeur VS Code

Le projet Langium est dans `SixSeven/`.

## Fichiers
| Fichier | Rôle |
|---|---|
| `src/language/robot-types.langium` | Syntaxe abstraite : les 31 classes et les 9 enums de `eclipse/robot.ecore`, en `interface` / `type` |
| `src/language/six-seven.langium` | Syntaxe concrète (règles de grammaire), celle des exemples du sujet |
| `src/language/Terminals.langium` | `ID`, `INT`, `STRING`, commentaires, espaces |
| `src/language/six-seven-validator.ts` | Règles de validation |
| `src/language/default-xtext2langium/` | Ancienne grammaire générée depuis l'Ecore (Xtext → Langium), gardée pour référence |
| `examples/*.SixSeven` | Les deux programmes du sujet (`square`, `example`), `deplacements`, `fonctions`, `conditions`, `capteurs`, et `erreurs` (volontairement faux, pour la démo) |
| `src/language/six-seven-value-converter.ts` | Convertit les littéraux `long` (`30000L` → 30000) |
| `test/` | Tests vitest : analyse, liens, validation, et `test/examples/`, qui valide tous les exemples et vérifie qu'ils utilisent toutes les classes du métamodèle |

## Syntaxe concrète
```
let void entry () {                 // point d'entrée
    setSpeed(150 in mm)             // vitesse en mm/s (le "in" est optionnel)
    var int count = 0               // types : int long double bool string void
    loop count < 5 {                // if cond { … } else { … }
        count = count + 1
        square()
    }
}

let void square() {
    Forward 30 in cm                // Forward / Backward / Left / Right, unité cm ou mm
    Clock 90                        // angle > 0 : horaire, < 0 : anti-horaire ; unité deg (défaut) ou rad
    var int d = getDistance() in cm // capteurs : getDistance(), getTimestamp()
}
```
Opérateurs, du moins au plus prioritaire : `||`, `^`, `&&`, comparaisons (`== != < <= > >=`),
`+ -`, `* / %`, unaires `- + !`.

## Correspondance avec l'Ecore
- Chaque classe Ecore a une `interface` du même nom, avec les mêmes attributs.
- Les enums sont écrits avec leur mot-clé : `int` ↔ `T_INT`, `Forward` ↔ `FORWARD`, `cm` ↔ `CM`, `+` ↔ `ADD`…
- Seul écart : `If.cond`, `Loop.cond` et les opérandes de `LogicBinaryExpr` / `LogicUnaryExpr` sont typés
  `BoolExpression` dans l'Ecore et `Expression` dans Langium. Une grammaire à priorités ne peut pas
  garantir ce typage : la règle 2 du validateur le vérifie à la place.

## Règles de validation (`six-seven-validator.ts`)
| # | Règle | Exemple refusé |
|---|---|---|
| 1 | Nombre d'arguments d'un appel | `square(2)` avec `let void square()` |
| 2 | Conditions et opérandes de `&&` `\|\|` `^` `!` booléens | `loop count { … }`, `1 && true` |
| 3 | Noms uniques : fonctions, paramètres, variables d'un même bloc ou d'un bloc englobant | deux `var int x`, `var int x` dans `f(int x)` |
| 4 | Variable utilisée après sa déclaration | `x = 1  var int x = 0`, `var int x = x + 1` |
| 5 | `void` réservé au type de retour | `let void f(void x)`, `var void x = 0` |
| 6 | Types compatibles : initialisation, affectation, arguments, `return` | `var int x = true`, `f(true)` avec `f(int d)` |
| 7 | `return` cohérent avec le type de la fonction | `return 3` dans une fonction `void`, fonction `int` sans `return` |
| 8 | Opérandes numériques pour `+ - * / %` et `< <= > >=` ; types comparables pour `==` `!=` | `"a" + 1`, `true < 3`, `1 == true` |
| 9 | Distance, angle et vitesse numériques | `Forward true in cm`, `Clock "a"` |
| 10 | Distance et vitesse constantes positives | `Forward -5 in cm` (suggère `Backward 5`) |

### Règles de typage
- `int` et `long` sont interchangeables : l'exemple du sujet écrit `var int time = getTimestamp()`, et `getTimestamp()` est un `long`.
- Un `double` accepte un entier, mais un entier refuse un `double`, pour éviter de perdre la partie décimale sans le voir.
- `getDistance()` est un `int`. Les comparaisons et les opérateurs logiques donnent un `bool`.
- Un calcul est `double` si un de ses opérandes est `double`, sinon `long` si un opérande est `long`, sinon `int`.
- Quand un type est inconnu (référence non résolue, opérande déjà en erreur), aucune erreur de type n'est ajoutée, pour qu'une faute ne produise qu'un seul message.
- Un même nom de variable est permis dans deux blocs voisins (`if { var int x … } else { var int x … }`), comme en C.

## Commandes
```sh
cd SixSeven
npm install
npm run langium:generate     # après une modification d'un .langium
npm run build
npm test                     # 75 tests
node bin/cli.js generate examples/square.SixSeven   # affiche les erreurs de validation, s'il y en a
```

## Tester l'extension dans VS Code
1. Ouvrir le dossier `SixSeven/` dans VS Code, puis appuyer sur F5 (« Run Extension »).
2. Dans la fenêtre « Hôte de développement d'extension », ouvrir `examples/square.SixSeven`.
3. Vérifier :
   - la coloration des mots-clés ;
   - aucune erreur sur les exemples ;
   - Ctrl+clic sur `count` ou `square()` mène à leur déclaration ;
   - Ctrl+Espace propose les variables, les fonctions et les mots-clés.
4. Écrire `square(2)`, `loop 3 { }` ou `Forward -5 in cm` : l'erreur s'affiche, soulignée en rouge.
