import { afterEach, beforeAll, describe, expect, test } from "vitest";
import { AstUtils, EmptyFileSystem, type LangiumDocument } from "langium";
import { expandToString as s } from "langium/generate";
import { clearDocuments, parseHelper } from "langium/test";
import { createSixSevenServices } from "../../src/language/six-seven-module.js";
import { Program, isAffectation, isAppel, isProgram, isVarRef } from "../../src/language/generated/ast.js";
import { SQUARE } from "../helpers/examples.js";

let services: ReturnType<typeof createSixSevenServices>;
let parse:    ReturnType<typeof parseHelper<Program>>;
let document: LangiumDocument<Program> | undefined;

beforeAll(async () => {
    services = createSixSevenServices(EmptyFileSystem);
    parse = parseHelper<Program>(services.SixSeven);
});

afterEach(async () => {
    document && clearDocuments(services.shared, [ document ]);
});

describe('Linking tests', () => {

    test('variables et fonctions de l\'exemple 1 résolues', async () => {
        document = await parse(SQUARE);

        expect(
            checkDocumentValid(document) || references(document).join('\n')
        ).toBe(s`
            count -> VarDecl count
            count -> VarDecl count
            count -> VarDecl count
            square -> Fonction square
        `);
    });

    test('un paramètre est visible dans sa fonction', async () => {
        document = await parse(`
            let void entry() { avance(10) }
            let void avance(int d) { Forward d in cm }
        `);

        expect(checkDocumentValid(document) || references(document).join('\n')).toBe(s`
            avance -> Fonction avance
            d -> Param d
        `);
    });

    test('variable inconnue', async () => {
        document = await parse(`
            let void entry() { y = 2 }
        `);

        expect(checkDocumentValid(document) || references(document).join('\n'))
            .toContain("Could not resolve reference to Variable named 'y'.");
    });

    test('un paramètre n\'est pas visible hors de sa fonction', async () => {
        document = await parse(`
            let void entry() { x = 1 }
            let void f(int x) { x = 2 }
        `);

        expect(checkDocumentValid(document) || references(document)[0])
            .toBe("x -> Could not resolve reference to Variable named 'x'.");
    });

    test('fonction inconnue', async () => {
        document = await parse(`
            let void entry() { foo() }
        `);

        expect(checkDocumentValid(document) || references(document).join('\n'))
            .toBe("foo -> Could not resolve reference to Fonction named 'foo'.");
    });
});

/** Toutes les références du document, dans l'ordre : `nom -> Type cible` ou le message d'erreur. */
function references(document: LangiumDocument<Program>): string[] {
    return AstUtils.streamAst(document.parseResult.value).toArray().flatMap(node => {
        const ref = isVarRef(node) || isAffectation(node) ? node.variable : isAppel(node) ? node.fonction : undefined;
        if (!ref) return [];
        return [`${ref.$refText} -> ${ref.ref ? `${ref.ref.$type} ${ref.ref.name}` : ref.error?.message}`];
    });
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
