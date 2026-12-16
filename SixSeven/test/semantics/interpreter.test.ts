import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { EmptyFileSystem } from "langium";
import { parseHelper } from "langium/test";
import { createSixSevenServices } from "../../src/language/six-seven-module.js";
import type { Program } from "../../src/language/generated/ast.js";
import { ErreurExecution, interpreter } from "../../src/semantics/interpreter.js";
import { BaseScene, SceneObstacles } from "../../src/web/simulator/scene.js";
import { Block } from "../../src/web/simulator/entities.js";
import { Vector } from "../../src/web/simulator/utils.js";

// Scène par défaut : robot au centre (5000, 5000), tourné vers +x (rad = 0), vitesse 30 mm/s.
// Les valeurs calculées par le programme sont vérifiées à travers les déplacements du robot.

const EXEMPLES = join(__dirname, "../../examples");
let parse: (texte: string) => ReturnType<ReturnType<typeof parseHelper<Program>>>;

beforeAll(() => {
    const doParse = parseHelper<Program>(createSixSevenServices(EmptyFileSystem).SixSeven);
    parse = texte => doParse(texte, { validation: true });
});

/** Valide le programme (il doit être sans erreur), puis l'exécute. */
async function executer(code: string, scene?: BaseScene): Promise<BaseScene> {
    const document = await parse(code);
    const erreurs = [
        ...document.parseResult.parserErrors.map(e => e.message),
        ...(document.diagnostics ?? []).filter(d => d.severity === 1).map(d => d.message),
    ];
    expect(erreurs).toEqual([]);
    return interpreter(document.parseResult.value, scene);
}

const entry = (corps: string, fonctions = "") => `let void entry() { ${corps} } ${fonctions}`;

describe("exemples du sujet", () => {

    test("capteur étroit : un bloc sur le coin bloque le robot sans être vu, mais le programme se termine", async () => {
        // Le capteur (cône de 15° à l'avant) ne voit pas ce bloc, que la physique (toute la largeur) heurte :
        // le robot reste coincé, comme le vrai robot. Le temps avance quand même (déplacement bloqué = durée
        // demandée), donc la boucle sur getTimestamp() se termine.
        const scene = new BaseScene();
        scene.entities.push(new Block(new Vector(5300, 5090), new Vector(100, 25)));
        const fin = await executer(entry(`setSpeed(100 mm)
            var long debut = getTimestamp()
            loop getTimestamp() - debut < 5000L {
                if getDistance() < 20 { Clock 90 } else { Forward 10 in cm }
            }`), scene);
        expect(fin.robot.pos.x).toBeCloseTo(5175);            // arrêté contre le bloc
        expect(fin.robot.rad).toBe(0);                         // n'a jamais tourné : le capteur ne l'a pas vu
        expect(fin.time).toBeGreaterThanOrEqual(5000);
    });

    test("capteurs.SixSeven sur la scène à obstacles : 30 s sans jamais traverser un bloc", async () => {
        const scene = await executer(readFileSync(join(EXEMPLES, "capteurs.SixSeven"), "utf-8"), new SceneObstacles());
        expect(scene.time).toBeCloseTo(30000, -2);
        const blocs = scene.entities.filter((e): e is Block => e instanceof Block);
        expect(blocs.length).toBeGreaterThan(0);
        // capteurs ne tourne que de 90° : le robot (250 × 250) reste aligné sur les axes, donc un carré de ±125 mm
        for (const t of scene.timestamps) {
            for (const b of blocs) {
                const chevauche = t.pos.x + 125 > b.pos.x + 1e-6 && t.pos.x - 125 < b.pos.x + b.size.x - 1e-6
                               && t.pos.y + 125 > b.pos.y + 1e-6 && t.pos.y - 125 < b.pos.y + b.size.y - 1e-6;
                expect(chevauche, `robot en (${t.pos.x}, ${t.pos.y}) dans le bloc en (${b.pos.x}, ${b.pos.y})`).toBe(false);
            }
        }
    });

    test("square.SixSeven : 5 carrés, retour au point de départ", async () => {
        const scene = await executer(readFileSync(join(EXEMPLES, "square.SixSeven"), "utf-8"));
        expect(scene.robot.pos.x).toBeCloseTo(5000);
        expect(scene.robot.pos.y).toBeCloseTo(5000);
        expect(scene.timestamps).toHaveLength(41);           // 1 initial + 5 carrés × 8 actions
        expect(scene.robot.speed).toBe(150);
    });

    test("example.SixSeven : s'arrête après 60 s simulées, sans toucher les murs", async () => {
        const scene = await executer(readFileSync(join(EXEMPLES, "example.SixSeven"), "utf-8"));
        expect(scene.time).toBeGreaterThanOrEqual(60000);
        // 1er tour : mur à 487,5 cm de la face avant, hors de portée (4 m) → 400 cm, avance de 375 cm ;
        // 2e tour, tourné vers le bas : idem
        expect(scene.timestamps[1].pos.x).toBeCloseTo(8750);
        expect(scene.timestamps[3].pos.y).toBeCloseTo(8750);
    });

    test.each(readdirSync(EXEMPLES).filter(f => f.endsWith(".SixSeven") && f !== "erreurs.SixSeven"))
    ("%s s'exécute sans erreur", async fichier => {
        const scene = await executer(readFileSync(join(EXEMPLES, fichier), "utf-8"));
        expect(scene.timestamps.length).toBeGreaterThan(1);
    });
});

describe("actions du robot", () => {

    test("unités : cm par défaut, mm", async () => {
        const scene = await executer(entry("Forward 10  Forward 10 in cm  Forward 10 in mm"));
        expect(scene.robot.pos.x).toBeCloseTo(5210);
    });

    test("Forward / Backward", async () => {
        const scene = await executer(entry("Forward 100 in mm  Backward 30 in mm"));
        expect(scene.robot.pos.x).toBeCloseTo(5070);
    });

    test("Right / Left : déplacement latéral sans tourner", async () => {
        const droite = await executer(entry("Right 10 in mm"));
        expect(droite.robot.pos.y).toBeCloseTo(5010);
        expect(droite.robot.rad).toBe(0);
        const gauche = await executer(entry("Left 10 in mm"));
        expect(gauche.robot.pos.y).toBeCloseTo(4990);
    });

    test("Clock > 0 tourne dans le sens horaire, Clock < 0 dans l'autre sens", async () => {
        const horaire = await executer(entry("Clock 90  Forward 10 in mm"));
        expect(horaire.robot.pos.y).toBeCloseTo(5010);        // l'axe y de l'écran pointe vers le bas
        const antihoraire = await executer(entry("Clock -90  Forward 10 in mm"));
        expect(antihoraire.robot.pos.y).toBeCloseTo(4990);
    });

    test("Clock en radians", async () => {
        const scene = await executer(entry("Clock 3.14 in rad"));
        expect(scene.robot.rad).toBeCloseTo(3.14);
    });

    test("setSpeed change la durée des déplacements", async () => {
        const scene = await executer(entry("setSpeed(100 mm)  Forward 100 in mm  setSpeed(5 in cm)  Forward 100 in mm"));
        const [, t1, t2] = scene.timestamps.map(t => t.time);
        expect(t1).toBeCloseTo(1000);                         // 100 mm à 100 mm/s
        expect(t2 - t1).toBeCloseTo(2000);                    // 100 mm à 50 mm/s
    });

    test("getDistance mesure devant le robot, en cm par défaut", async () => {
        const scene = await executer(entry("Forward 100 in cm  var int d = getDistance()  Backward d in mm"));
        expect(scene.robot.pos.x).toBeCloseTo(5612);          // mur à 387,5 cm de la face avant → 388 → recule de 388 mm
    });

    test("getTimestamp donne le temps simulé en ms", async () => {
        const scene = await executer(entry("setSpeed(100 mm)  Forward 100 in mm  var long t = getTimestamp()  Forward t / 100 in mm"));
        expect(scene.robot.pos.x).toBeCloseTo(5110);          // t = 1000 → avance de 10 mm
    });
});

describe("expressions", () => {

    test("division entière tronquée, comme en C ; division réelle avec un double", async () => {
        const entiere = await executer(entry("Forward 7 / 2 in mm"));
        expect(entiere.robot.pos.x).toBeCloseTo(5003);
        const reelle = await executer(entry("Forward 7 / 2.0 in mm"));
        expect(reelle.robot.pos.x).toBeCloseTo(5003.5);
        const negative = await executer(entry("var int n = 0 - 7  Forward 0 - n / 2 in mm"));
        expect(negative.robot.pos.x).toBeCloseTo(5003);       // -7 / 2 = -3 (vers 0, pas -4)
    });

    test("priorités et modulo", async () => {
        const scene = await executer(entry("Forward 2 + 3 * 4 - 10 % 4 in mm"));   // 2 + 12 - 2
        expect(scene.robot.pos.x).toBeCloseTo(5012);
    });

    test("conditions, if / else", async () => {
        const scene = await executer(entry(`
            var int a = 5
            if a > 3 && !(a == 4) { Forward 10 in mm } else { Backward 10 in mm }
            if true ^ true { Forward 100 in mm }
        `));
        expect(scene.robot.pos.x).toBeCloseTo(5010);
    });

    test("&& et || sont court-circuités : le côté droit n'est pas évalué si inutile", async () => {
        const scene = await executer(entry(
            "if false && bouge() { }  if true || bouge() { }",
            "let bool bouge() { Forward 10 in mm return true }"));
        expect(scene.robot.pos.x).toBe(5000);
    });

    test("loop et affectation", async () => {
        const scene = await executer(entry("var int i = 0  loop i < 4 { Forward 10 in mm  i = i + 1 }"));
        expect(scene.robot.pos.x).toBeCloseTo(5040);
    });
});

describe("fonctions", () => {

    test("valeur de retour et récursion : factorielle(4) = 24", async () => {
        const scene = await executer(entry(
            "Forward factorielle(4) in mm",
            "let int factorielle(int n) { if n <= 1 { return 1 } return n * factorielle(n - 1) }"));
        expect(scene.robot.pos.x).toBeCloseTo(5024);
    });

    test("paramètres et variables locales propres à chaque appel", async () => {
        const scene = await executer(entry(
            "var int x = 100  avance(10)  Forward x in mm",
            "let void avance(int x) { var int y = x * 2  Forward y in mm }"));
        expect(scene.robot.pos.x).toBeCloseTo(5120);           // 20 puis 100 : le x de entry n'a pas changé
    });

    test("return arrête la fonction", async () => {
        const scene = await executer(entry(
            "f()",
            "let void f() { Forward 10 in mm  return  Forward 100 in mm }"));
        expect(scene.robot.pos.x).toBeCloseTo(5010);
    });

    test("return dans entry arrête le programme", async () => {
        const scene = await executer(entry("Forward 10 in mm  return  Forward 100 in mm"));
        expect(scene.robot.pos.x).toBeCloseTo(5010);
    });

    test("return dans une boucle", async () => {
        const scene = await executer(entry(
            "Forward premierMultiple(7, 5) in mm",
            "let int premierMultiple(int n, int min) { var int i = 1 loop true { if n * i >= min { return n * i } i = i + 1 } return 0 }"));
        expect(scene.robot.pos.x).toBeCloseTo(5007);
    });
});

describe("erreurs d'exécution", () => {

    test("boucle infinie : arrêtée par le garde-fou", async () => {
        await expect(executer(entry("loop true { }"))).rejects.toThrow(/ne termine pas/);
    });

    test("récursion infinie", async () => {
        await expect(executer(entry("f()", "let void f() { f() }"))).rejects.toThrow(ErreurExecution);
    });

    test("division par zéro, avec la ligne", async () => {
        await expect(executer("let void entry() {\n  var int z = 0\n  Forward 10 / z in mm\n}"))
            .rejects.toThrow("ligne 3 : division par zéro");
    });

    test("vitesse nulle", async () => {
        await expect(executer(entry("var int v = 0  setSpeed(v mm)"))).rejects.toThrow(/vitesse doit être positive/);
    });
});
