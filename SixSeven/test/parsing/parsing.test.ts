import { beforeAll, describe, expect, test } from "vitest";
import { EmptyFileSystem, type LangiumDocument } from "langium";
import { expandToString as s } from "langium/generate";
import { parseHelper } from "langium/test";
import { createSixSevenServices } from "../../src/language/six-seven-module.js";
import * as ast from "../../src/language/generated/ast.js";
import { Program, isProgram, type Expression, type Instruction } from "../../src/language/generated/ast.js";
import { SQUARE, TIMESTAMP } from "../helpers/examples.js";

let services: ReturnType<typeof createSixSevenServices>;
let parse:    ReturnType<typeof parseHelper<Program>>;
let document: LangiumDocument<Program> | undefined;

beforeAll(async () => {
    services = createSixSevenServices(EmptyFileSystem);
    parse = parseHelper<Program>(services.SixSeven);
});

describe('Parsing tests', () => {

    test('exemple 1 du sujet (square)', async () => {
        document = await parse(SQUARE);

        expect(
            checkDocumentValid(document) || s`
                Fonctions: ${document.parseResult.value.fonctions.map(f => `${f.typeRet} ${f.name}`).join(', ')}
                Entry: ${document.parseResult.value.entry.instrs.map(i => i.$type).join(', ')}
            `
        ).toBe(s`
            Fonctions: void square
            Entry: SetSpeed, VarDecl, Loop
        `);
    });

    test('exemple 2 du sujet (getTimestamp / getDistance)', async () => {
        document = await parse(TIMESTAMP);

        const loop = document.parseResult.value?.entry?.instrs[2];
        expect(
            checkDocumentValid(document) || (ast.isLoop(loop) ? loop.bloc.instrs.map(show).join('\n') : 'pas de Loop')
        ).toBe(s`
            VarDecl int dist = getDistance() in cm
            Forward (dist - 25) in cm
            Clock 90
            time = getTimestamp()
        `);
    });

    test('priorité des opérateurs', async () => {
        document = await parse(`
            let void entry() {
                var int x = 1 + 2 * 3
                var int y = x - 1 - 2
                var bool b = x < 5 && !(x == 2) || true
                var int z = -x * (2 + 3)
            }
        `);

        expect(
            checkDocumentValid(document) || document.parseResult.value.entry.instrs.map(show).join('\n')
        ).toBe(s`
            VarDecl int x = (1 + (2 * 3))
            VarDecl int y = ((x - 1) - 2)
            VarDecl bool b = (((x < 5) && !(x == 2)) || true)
            VarDecl int z = (-x * (2 + 3))
        `);
    });

    test('fonction avec paramètres, if/else et return', async () => {
        document = await parse(`
            let void entry() {
                var int d = carre(3)
                if d > 5 { Backward d in cm } else { Left 10 in mm }
                Clock 3.14 in rad
            }
            let int carre(int x) { return x * x }
        `);

        expect(checkDocumentValid(document)).toBeUndefined();
        const carre = document.parseResult.value.fonctions[0];
        expect(`${carre.typeRet} ${carre.name}(${carre.params.map(p => `${p.type} ${p.name}`).join(', ')})`).toBe('int carre(int x)');
    });

    test('directions de déplacement et rotations (angle négatif = anti-horaire)', async () => {
        document = await parse(`
            let void entry() {
                Forward 10 in cm
                Backward 20 in mm
                Left 30 in cm
                Right 40 in cm
                Clock 90
                Clock -90
                Clock 1.57 in rad
            }
        `);

        expect(
            checkDocumentValid(document) || document.parseResult.value.entry.instrs.map(show).join('\n')
        ).toBe(s`
            Forward 10 in cm
            Backward 20 in mm
            Left 30 in cm
            Right 40 in cm
            Clock 90
            Clock -90
            Clock 1.57 in rad
        `);
    });

    test('littéral long (suffixe L)', async () => {
        document = await parse(`let void entry() { var long t = 30000L + 5 }`);
        const decl = document.parseResult.value.entry.instrs[0];
        expect(checkDocumentValid(document) || (ast.isVarDecl(decl) && show(decl.init))).toBe('(30000L + 5)');
        const somme = ast.isVarDecl(decl) ? decl.init : undefined;
        expect(ast.isArithBinaryExpr(somme) && ast.isLongLiteral(somme.left) && somme.left.valeur).toBe(30000);
    });

    test('erreur de syntaxe', async () => {
        document = await parse(`
            let void entry() { Forward in cm }
        `);

        expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
    });

    test('entry obligatoire', async () => {
        document = await parse(`
            let void square() { Forward 1 in cm }
        `);

        expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
    });
});

/** Représentation textuelle compacte d'une instruction ou d'une expression. */
function show(node: Instruction | Expression | undefined): string {
    if (!node) return '?';
    if (ast.isVarDecl(node)) return `VarDecl ${node.type} ${node.name} = ${show(node.init)}`;
    if (ast.isAffectation(node)) return `${node.variable.$refText} = ${show(node.valeur)}`;
    if (ast.isDeplacement(node)) return `${node.dir} ${show(node.distance)}${node.unit ? ` in ${node.unit}` : ''}`;
    if (ast.isClock(node)) return `Clock ${show(node.angle)}${node.unit ? ` in ${node.unit}` : ''}`;
    if (ast.isGetDistance(node)) return `getDistance()${node.unit ? ` in ${node.unit}` : ''}`;
    if (ast.isGetTimestamp(node)) return 'getTimestamp()';
    if (ast.isVarRef(node)) return node.variable.$refText;
    if (ast.isLongLiteral(node)) return `${node.valeur}L`;
    if (ast.isIntLiteral(node) || ast.isDoubleLiteral(node) || ast.isBoolLiteral(node)) return String(node.valeur);
    if (ast.isArithUnaryExpr(node) || ast.isLogicUnaryExpr(node)) return `${node.op}${show(node.operand)}`;
    if (ast.isArithBinaryExpr(node) || ast.isLogicBinaryExpr(node) || ast.isCompareExpr(node))
        return `(${show(node.left)} ${node.op} ${show(node.right)})`;
    return node.$type;
}

function checkDocumentValid(document: LangiumDocument): string | undefined {
    return document.parseResult.parserErrors.length && s`
        Parser errors:
          ${document.parseResult.parserErrors.map(e => e.message).join('\n  ')}
    `
        || document.parseResult.value === undefined && `ParseResult is 'undefined'.`
        || !isProgram(document.parseResult.value) && `Root AST object is a ${document.parseResult.value.$type}, expected a '${Program}'.`
        || undefined;
}
