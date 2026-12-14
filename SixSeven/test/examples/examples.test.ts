import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { AstUtils, EmptyFileSystem, type LangiumDocument } from "langium";
import { parseHelper } from "langium/test";
import { createSixSevenServices } from "../../src/language/six-seven-module.js";
import * as ast from "../../src/language/generated/ast.js";

// Vérifie que tous les programmes de examples/ s'analysent et se valident :
// sans aucune erreur, sauf erreurs.SixSeven qui doit en produire une par ligne marquée "ERREUR".

const DOSSIER = join(__dirname, "../../examples");
const fichiers = readdirSync(DOSSIER).filter(f => f.endsWith(".SixSeven")).sort();

let parse: (texte: string) => Promise<LangiumDocument<ast.Program>>;

beforeAll(() => {
    const doParse = parseHelper<ast.Program>(createSixSevenServices(EmptyFileSystem).SixSeven);
    parse = texte => doParse(texte, { validation: true });
});

function erreurs(document: LangiumDocument): string[] {
    return [
        ...document.parseResult.lexerErrors.map(e => `lexer: ${e.message}`),
        ...document.parseResult.parserErrors.map(e => `syntaxe: ${e.message}`),
        ...(document.diagnostics ?? []).filter(d => d.severity === 1).map(d => `ligne ${d.range.start.line + 1}: ${d.message}`),
    ];
}

describe("examples/", () => {

    test("le dossier contient les exemples", () => {
        expect(fichiers.length).toBeGreaterThanOrEqual(7);
    });

    test.each(fichiers.filter(f => f !== "erreurs.SixSeven"))("%s : aucune erreur", async fichier => {
        const document = await parse(readFileSync(join(DOSSIER, fichier), "utf-8"));
        expect(erreurs(document)).toEqual([]);
    });

    test("erreurs.SixSeven : une erreur sur chaque ligne marquée ERREUR, et nulle part ailleurs", async () => {
        const texte = readFileSync(join(DOSSIER, "erreurs.SixSeven"), "utf-8");
        const document = await parse(texte);
        const attendues = texte.split("\n")
            .map((ligne, i) => ligne.includes("// ERREUR") ? i + 1 : 0)
            .filter(n => n > 0);
        const obtenues = [...new Set((document.diagnostics ?? []).filter(d => d.severity === 1).map(d => d.range.start.line + 1))].sort((a, b) => a - b);
        expect(document.parseResult.parserErrors).toEqual([]);
        expect(obtenues).toEqual(attendues);
    });

    test("toutes les constructions de la grammaire sont utilisées par au moins un exemple", async () => {
        const types = new Set<string>();
        for (const fichier of fichiers) {
            const document = await parse(readFileSync(join(DOSSIER, fichier), "utf-8"));
            AstUtils.streamAst(document.parseResult.value).forEach(n => types.add(n.$type));
        }
        // toutes les classes concrètes du métamodèle (partie 1)
        const concretes = ast.reflection.getAllTypes().filter(t =>
            !["Action", "Expression", "BoolExpression", "Instruction", "Variable"].includes(t));
        expect(concretes.filter(t => !types.has(t))).toEqual([]);
    });
});
