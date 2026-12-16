import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { EmptyFileSystem } from "langium";
import { parseHelper } from "langium/test";
import { createSixSevenServices } from "../../src/language/six-seven-module.js";
import type { Program } from "../../src/language/generated/ast.js";
import { compileToArduino } from "../../src/semantics/compiler.js";

// Tests du compilateur Arduino (src/semantics/compiler.ts).
//
// 1. Le code généré doit être du C++ valide pour les bibliothèques du robot : on le vérifie avec g++ (-fsyntax-only),
//    avec les VRAIS en-têtes de compiler/Arduino Example/lib et un faux Arduino.h (test/semantics/arduino/).
//    C'est l'équivalent du bouton « Verify » de l'IDE Arduino demandé par le sujet. Ignoré si g++ est absent.
// 2. Le code généré doit respecter la sémantique commune avec l'interpréteur (docs/PART_3_INTERPRETEUR.md).

const EXEMPLES = join(__dirname, "../../examples");
const LIBS = join(__dirname, "../../../compiler/Arduino Example/lib");
const STUB = join(__dirname, "arduino");
const GPP = spawnSync("g++", ["--version"]).status === 0;

let parse: (texte: string) => ReturnType<ReturnType<typeof parseHelper<Program>>>;
let dossier: string;

beforeAll(() => {
    const doParse = parseHelper<Program>(createSixSevenServices(EmptyFileSystem).SixSeven);
    parse = texte => doParse(texte, { validation: true });
    dossier = mkdtempSync(join(tmpdir(), "sixseven-ino-"));
});
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

/** Valide le programme (il doit être sans erreur), puis le compile en code Arduino. */
async function compiler(code: string): Promise<string> {
    const document = await parse(code);
    const erreurs = [
        ...document.parseResult.parserErrors.map(e => e.message),
        ...(document.diagnostics ?? []).filter(d => d.severity === 1).map(d => d.message),
    ];
    expect(erreurs).toEqual([]);
    return compileToArduino(document.parseResult.value);
}

/** Vérifie le code avec g++ ; renvoie les erreurs du compilateur C++ (chaîne vide si tout va bien). */
function verifierCpp(nom: string, ino: string): string {
    const fichier = join(dossier, `${nom}.ino`);
    writeFileSync(fichier, ino);
    try {
        execFileSync("g++", [
            "-std=gnu++11", "-fsyntax-only", "-w", "-x", "c++",
            "-include", join(STUB, "Arduino.h"), `-I${STUB}`,
            ...["MotorWheel", "PinChangeInt", "PID_Beta6", "EEPROM"].map(lib => `-I${join(LIBS, lib)}`),
            fichier,
        ], { stdio: "pipe" });
        return "";
    } catch (e) {
        return String((e as { stderr?: Buffer }).stderr ?? e).split("\n").filter(l => l.includes("error")).join("\n");
    }
}

/** Le corps d'une fonction C++ du code généré (`void loop()`, `void setup()`...), accolades comprises. */
function corps(ino: string, signature: string): string {
    const debut = ino.indexOf(signature);
    expect(debut, `${signature} absent du code généré`).toBeGreaterThanOrEqual(0);
    let profondeur = 0;
    for (let i = ino.indexOf("{", debut); i < ino.length; i++) {
        if (ino[i] === "{") profondeur++;
        if (ino[i] === "}" && --profondeur === 0) return ino.slice(debut, i + 1);
    }
    return ino.slice(debut);
}

const entry = (corpsEntry: string, fonctions = "") => `let void entry() {\n${corpsEntry}\n}\n${fonctions}`;

describe.skipIf(!GPP)("le code généré compile (g++ avec les bibliothèques du robot)", () => {

    test("l'outil de vérification accepte l'exemple fourni par le sujet", () => {
        const exemple = join(LIBS, "../program/RB0021_Omni4WD_PID/RB0021_Omni4WD_PID.ino");
        expect(verifierCpp("exemple-sujet", readFileSync(exemple, "utf-8"))).toBe("");
    });

    const exemples = readdirSync(EXEMPLES).filter(f => f.endsWith(".SixSeven") && f !== "erreurs.SixSeven").sort();
    test.each(exemples)("examples/%s", async fichier => {
        const ino = await compiler(readFileSync(join(EXEMPLES, fichier), "utf-8"));
        expect(verifierCpp(fichier, ino)).toBe("");
    });

    test("appel de fonction utilisé comme instruction", async () => {
        const ino = await compiler(entry("    avancer()", "let void avancer() {\n    Forward 10 in cm\n}"));
        expect(verifierCpp("appel", ino)).toBe("");
    });

    test("modulo sur des double (C++ : fmod)", async () => {
        const ino = await compiler(entry("    var double x = 5.5 % 2.0\n    Forward x in cm"));
        expect(verifierCpp("modulo", ino)).toBe("");
    });

    test("noms qui existent déjà côté Arduino (setup, delay, Omni)", async () => {
        const ino = await compiler(entry("    var int Omni = 3\n    setup(Omni)",
            "let void setup(int delay) {\n    Forward delay in cm\n}"));
        expect(verifierCpp("noms", ino)).toBe("");
    });
});

describe("sémantique commune avec l'interpréteur", () => {

    test("getDistance() renvoie une distance fixe sans code capteur", async () => {
        const ino = await compiler(entry("    var int d = getDistance() in cm\n    var int dMm = getDistance() in mm"));
        expect(ino).toMatch(/const long DISTANCE_SIMULEE_CM = 5;/);
        expect(ino).toMatch(/int ss_d = DISTANCE_SIMULEE_CM;/);
        expect(ino).toMatch(/int ss_dMm = \(DISTANCE_SIMULEE_CM \* 10L\);/);
        expect(ino).not.toMatch(/ULTRASON|lireDistanceMM|pulseIn|pinMode/);
    });

    test("les attentes passent par Omni.delayMS (sinon le PID ne régule pas et les roues ne tournent pas)", async () => {
        const ino = await compiler(entry("    Forward 10 in cm\n    Clock 90"));
        expect(ino).toMatch(/Omni\.delayMS\(/);
        expect(ino).not.toMatch(/\/\/|\/\*/);
        expect(ino).not.toMatch(/[^.\w]delay\(/);
    });

    test("distance sans unité : cm (Forward 30 = 300 mm)", async () => {
        const ino = await compiler(entry("    Forward 30"));
        expect(ino).toMatch(/10(\.0)? \* \(?30\)?/);
    });

    // (setSpeed n'a pas de cas « sans unité » : la grammaire impose `setSpeed(v in mm)` ou `setSpeed(v cm)`)

    test("conversion des degrés exacte (pas 0.0175)", async () => {
        const ino = await compiler(entry("    Clock 90"));
        expect(ino).not.toMatch(/0\.0175/);
    });

    test("entry n'est exécuté qu'une fois (loop() d'Arduino est rappelée à l'infini)", async () => {
        const ino = await compiler(entry("    Forward 10 in cm"));
        const dansSetup = corps(ino, "void setup()").includes("setCarAdvance");
        const loopArrete = /while\s*\(\s*(true|1)\s*\)|for\s*\(\s*;\s*;\s*\)/.test(corps(ino, "void loop()"));
        expect(dansSetup || loopArrete).toBe(true);
    });

    test("int compilé en int, long compilé en long", async () => {
        const ino = await compiler(entry("    var int t = 3\n    var long l = getTimestamp()\n    Forward t in cm"));
        expect(ino).toMatch(/\bint ss_t = 3;/);
        expect(ino).toMatch(/long ss_l = /);
    });

    test("mouvements comme dans l'exemple du sujet (Omni.demoActions) : rampe de montée, palier, rampe de descente", async () => {
        const ino = await compiler(entry("    Forward 30 in cm\n    Clock 90"));
        const mouvement = corps(ino, "void mouvement(");
        expect(mouvement).toMatch(/\(Omni\.\*action\)\(0\);\s*Omni\.setCarSpeedMMPS\([^;]*RAMPE_MS\);\s*attendre\([^;]*\);\s*Omni\.setCarSlow2Stop\(RAMPE_MS\);/);
        const setup = corps(ino, "void setup()");
        expect(setup).toMatch(/mouvement\(&Omni4WD::setCarAdvance, /);
        expect(setup).toMatch(/mouvement\(&Omni4WD::setCarRotateRight, /);
        expect(setup).toMatch(/Omni\.setCarStop\(\);\s*Omni\.delayMS\(ARRET_FIN_MS\);\s*\}$/);   // arrêt final régulé
    });

    test("distance négative calculée à l'exécution : le robot va dans l'autre sens", async () => {
        const ino = await compiler(entry("    var int d = 10 - 20\n    Forward d in cm"));
        expect(ino).toMatch(/setCarBackoff/);
    });
});
