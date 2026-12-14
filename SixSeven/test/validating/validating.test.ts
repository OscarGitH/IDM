import { beforeAll, describe, expect, test } from "vitest";
import { EmptyFileSystem, type LangiumDocument } from "langium";
import { expandToString as s } from "langium/generate";
import { parseHelper } from "langium/test";
import type { Diagnostic } from "vscode-languageserver-types";
import { createSixSevenServices } from "../../src/language/six-seven-module.js";
import { Program, isProgram } from "../../src/language/generated/ast.js";
import { SQUARE, TIMESTAMP } from "../helpers/examples.js";

let services: ReturnType<typeof createSixSevenServices>;
let parse:    ReturnType<typeof parseHelper<Program>>;
let document: LangiumDocument<Program> | undefined;

beforeAll(async () => {
    services = createSixSevenServices(EmptyFileSystem);
    const doParse = parseHelper<Program>(services.SixSeven);
    parse = (input: string) => doParse(input, { validation: true });
});

describe('Validating', () => {

    test('aucune erreur sur l\'exemple 1 du sujet', async () => {
        document = await parse(SQUARE);

        expect(
            checkDocumentValid(document) || document?.diagnostics?.map(diagnosticToString)?.join('\n')
        ).toHaveLength(0);
    });

    test('aucune erreur sur l\'exemple 2 du sujet', async () => {
        document = await parse(TIMESTAMP);

        expect(
            checkDocumentValid(document) || document?.diagnostics?.map(diagnosticToString)?.join('\n')
        ).toHaveLength(0);
    });

    test('référence non résolue signalée', async () => {
        document = await parse(`
            let void entry() { y = 2 }
        `);

        expect(
            checkDocumentValid(document) || document?.diagnostics?.map(diagnosticToString)?.join('\n')
        ).toEqual(expect.stringContaining(s`
            [1:31..1:32]: Could not resolve reference to Variable named 'y'.
        `));
    });

    describe('valeurs positives (distance, vitesse)', () => {

        test('distance négative', async () => {
            document = await parse(`let void entry() { Forward -10 in cm }`);
            expect(messages(document)).toContain("La distance doit être positive : utilisez 'Backward 10' au lieu de 'Forward -10'.");
        });

        test('distance négative calculée', async () => {
            document = await parse(`let void entry() { Left 10 - 30 in cm }`);
            expect(messages(document)).toContain("La distance doit être positive : utilisez 'Right 20' au lieu de 'Left -20'.");
        });

        test('angle négatif accepté (rotation anti-horaire)', async () => {
            document = await parse(`let void entry() { Clock -90 }`);
            expect(messages(document)).toHaveLength(0);
        });

        test('vitesse négative', async () => {
            document = await parse(`let void entry() { setSpeed(-5 in mm) }`);
            expect(messages(document)).toContain('La vitesse doit être positive.');
        });

        test('valeurs positives ou non constantes acceptées', async () => {
            document = await parse(`
                let void entry() {
                    var int d = 0 - 10
                    Forward d in cm
                    Backward 10 in cm
                    Clock 2 * 45
                    setSpeed(100 mm)
                }
            `);
            expect(messages(document)).toHaveLength(0);
        });
    });

    describe('nombre d\'arguments', () => {

        test('trop d\'arguments', async () => {
            document = await parse(`
                let void entry() { square(3) }
                let void square() { Clock 90 }
            `);
            expect(messages(document)).toContain("La fonction 'square' attend 0 argument(s), mais en reçoit 1.");
        });

        test('pas assez d\'arguments', async () => {
            document = await parse(`
                let void entry() { avance(10) }
                let void avance(int d, int v) { Forward d in cm }
            `);
            expect(messages(document)).toContain("La fonction 'avance' attend 2 argument(s), mais en reçoit 1.");
        });

        test('bon nombre d\'arguments', async () => {
            document = await parse(`
                let void entry() { avance(10, 2) }
                let void avance(int d, int v) { Forward d in cm }
            `);
            expect(messages(document)).toHaveLength(0);
        });
    });

    describe('conditions booléennes', () => {

        test('condition numérique dans un loop', async () => {
            document = await parse(`let void entry() { var int count = 0 loop count { count = count - 1 } }`);
            expect(messages(document)).toContain("La condition doit être booléenne, mais elle est de type 'int'.");
        });

        test('condition chaîne dans un if', async () => {
            document = await parse(`let void entry() { if "oui" { Clock 90 } }`);
            expect(messages(document)).toContain("La condition doit être booléenne, mais elle est de type 'string'.");
        });

        test('appel d\'une fonction int comme condition', async () => {
            document = await parse(`
                let void entry() { if distance() { Clock 90 } }
                let int distance() { return getDistance() in cm }
            `);
            expect(messages(document)).toContain("La condition doit être booléenne, mais elle est de type 'int'.");
        });

        test('opérandes non booléens de && et !', async () => {
            document = await parse(`let void entry() { if 1 && !2 { Clock 90 } }`);
            expect(messages(document)).toEqual(expect.arrayContaining([
                "L'opérateur '&&' attend un booléen, mais reçoit une valeur de type 'int'.",
                "L'opérateur '!' attend un booléen, mais reçoit une valeur de type 'int'.",
            ]));
        });

        test('conditions booléennes acceptées', async () => {
            document = await parse(`
                let void entry() {
                    var bool fini = false
                    var int count = 0
                    loop !fini && (count < 4 || estProche()) { count = count + 1 }
                    if true ^ fini { Clock 90 }
                }
                let bool estProche() { return getDistance() in cm < 10 }
            `);
            expect(messages(document)).toHaveLength(0);
        });
    });

    describe('typage', () => {

        // [programme refusé, message attendu]
        const erreurs: Array<[string, string, string]> = [
            ['paramètre void', `let void entry() { f(1) } let void f(void x) { }`, "Un paramètre ne peut pas être de type 'void'."],
            ['variable void', `let void entry() { var void x = 0 }`, "Une variable ne peut pas être de type 'void'."],
            ['int <- bool', `let void entry() { var int x = true }`, "La variable 'x' est de type 'int', mais reçoit une valeur de type 'bool'."],
            ['bool <- int', `let void entry() { var bool b = 3 }`, "La variable 'b' est de type 'bool', mais reçoit une valeur de type 'int'."],
            ['int <- double', `let void entry() { var int x = 1.5 }`, "La variable 'x' est de type 'int', mais reçoit une valeur de type 'double'."],
            ['bool <- long', `let void entry() { var bool b = 7L }`, "La variable 'b' est de type 'bool', mais reçoit une valeur de type 'long'."],
            ['int <- appel void', `let void entry() { var int x = f() } let void f() { }`, "La variable 'x' est de type 'int', mais reçoit une valeur de type 'void'."],
            ['affectation int <- string', `let void entry() { var int x = 0 x = "a" }`, "La variable 'x' est de type 'int', mais reçoit une valeur de type 'string'."],
            ['argument bool pour int', `let void entry() { f(true) } let void f(int d) { }`, "L'argument 1 de 'f' doit être de type 'int', mais il est de type 'bool'."],
            ['return avec valeur dans entry', `let void entry() { return 3 }`, "Le point d'entrée est 'void' : 'return' ne doit pas avoir de valeur."],
            ['return avec valeur dans une fonction void', `let void entry() { f() } let void f() { return 1 }`, "La fonction 'f' est 'void' : 'return' ne doit pas avoir de valeur."],
            ['return vide dans une fonction int', `let void entry() { f() } let int f() { return }`, "La fonction 'f' doit retourner une valeur de type 'int'."],
            ['return bool dans une fonction int', `let void entry() { f() } let int f() { return true }`, "La fonction 'f' doit retourner une valeur de type 'int', mais retourne une valeur de type 'bool'."],
            ['fonction int sans return', `let void entry() { f() } let int f() { Clock 90 }`, "La fonction 'f' doit retourner une valeur de type 'int'."],
            ['string + int', `let void entry() { var int x = "a" + 1 }`, "L'opérateur '+' attend un nombre, mais reçoit une valeur de type 'string'."],
            ['- bool', `let void entry() { var int x = -true }`, "L'opérateur '-' attend un nombre, mais reçoit une valeur de type 'bool'."],
            ['bool < int', `let void entry() { if true < 3 { } }`, "L'opérateur '<' attend un nombre, mais reçoit une valeur de type 'bool'."],
            ['int == bool', `let void entry() { if 1 == true { } }`, "Impossible de comparer une valeur de type 'int' et une valeur de type 'bool' avec '=='."],
            ['distance bool', `let void entry() { Forward true in cm }`, "La distance doit être un nombre, mais elle est de type 'bool'."],
            ['angle string', `let void entry() { Clock "a" }`, "L'angle doit être un nombre, mais il est de type 'string'."],
            ['vitesse void', `let void entry() { setSpeed(f() mm) } let void f() { }`, "La vitesse doit être un nombre, mais elle est de type 'void'."],
        ];

        test.each(erreurs)('%s', async (_nom, programme, message) => {
            document = await parse(programme);
            expect(messages(document)).toEqual([message]);
        });

        // programmes bien typés : aucune erreur
        const valides: Array<[string, string]> = [
            ['double <- int', `let void entry() { var double x = 1 }`],
            ['int <- getTimestamp() (long)', `let void entry() { var int t = getTimestamp() }`],
            ['long <- littéral long', `let void entry() { var long t = 30000L  var double d = t  var int i = 5L }`],
            ['string == string', `let void entry() { if "a" == "b" { } }`],
            ['int == double', `let void entry() { if 1 == 1.5 { } }`],
            ['return dans une fonction int', `let void entry() { var int y = f(2) } let int f(int x) { return x * 2 }`],
            ['return vide dans entry', `let void entry() { return }`],
            ['récursion', `let void entry() { var int r = fact(5) } let int fact(int n) { if n <= 1 { return 1 } return n * fact(n - 1) }`],
        ];

        test.each(valides)('valide : %s', async (_nom, programme) => {
            document = await parse(programme);
            expect(messages(document)).toHaveLength(0);
        });
    });

    describe('déclarations de variables', () => {

        test.each([
            ['variable redéclarée', `let void entry() { var int x = 0 var int x = 1 }`, "La variable 'x' est déjà déclarée."],
            ['redéclarée dans un bloc imbriqué', `let void entry() { var int x = 0 loop x < 3 { var int x = 1 } }`, "La variable 'x' est déjà déclarée."],
            ['même nom qu\'un paramètre', `let void entry() { f(1) } let void f(int x) { var int x = 2 }`, "La variable 'x' porte le nom d'un paramètre de 'f'."],
            ['utilisée avant sa déclaration', `let void entry() { x = 1 var int x = 0 }`, "La variable 'x' est utilisée avant sa déclaration."],
            ['utilisée dans sa propre déclaration', `let void entry() { var int x = x + 1 }`, "La variable 'x' est utilisée avant sa déclaration."],
        ])('%s', async (_nom, programme, message) => {
            document = await parse(programme);
            expect(messages(document)).toEqual([message]);
        });

        test('même nom dans deux blocs voisins accepté', async () => {
            document = await parse(`
                let void entry() {
                    if true { var int x = 0 } else { var int x = 1 }
                    var int i = 0
                    loop i < 3 { var int d = getDistance() in cm  Forward d in cm  i = i + 1 }
                }
            `);
            expect(messages(document)).toHaveLength(0);
        });
    });

    describe('noms uniques', () => {

        test('fonction définie deux fois', async () => {
            document = await parse(`
                let void entry() { square() }
                let void square() { Clock 90 }
                let void square() { Clock 45 }
            `);
            expect(messages(document)).toContain("La fonction 'square' est déjà définie.");
        });

        test('paramètre défini deux fois', async () => {
            document = await parse(`
                let void entry() { avance(1, 2) }
                let void avance(int d, int d) { Forward d in cm }
            `);
            expect(messages(document)).toContain("Le paramètre 'd' est déjà défini.");
        });
    });
});

function checkDocumentValid(document: LangiumDocument): string | undefined {
    return document.parseResult.parserErrors.length && s`
        Parser errors:
          ${document.parseResult.parserErrors.map(e => e.message).join('\n  ')}
    `
        || document.parseResult.value === undefined && `ParseResult is 'undefined'.`
        || !isProgram(document.parseResult.value) && `Root AST object is a ${document.parseResult.value.$type}, expected a '${Program}'.`
        || undefined;
}

/** Messages des diagnostics du document (erreurs de syntaxe comprises). */
function messages(document: LangiumDocument): string[] {
    return [...document.parseResult.parserErrors.map(e => e.message), ...(document.diagnostics ?? []).map(d => d.message)];
}

function diagnosticToString(d: Diagnostic) {
    return `[${d.range.start.line}:${d.range.start.character}..${d.range.end.line}:${d.range.end.character}]: ${d.message}`;
}
