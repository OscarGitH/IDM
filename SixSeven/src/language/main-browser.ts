import { DocumentState, EmptyFileSystem, URI, type LangiumDocument } from 'langium';
import { startLanguageServer } from 'langium/lsp';
import { BrowserMessageReader, BrowserMessageWriter, createConnection, DiagnosticSeverity } from 'vscode-languageserver/browser.js';
import { createSixSevenServices } from './six-seven-module.js';
import type { Program } from './generated/ast.js';
import { ErreurExecution, interpreter } from '../semantics/interpreter.js';
import { creerScene, sceneVersJson } from '../web/simulator/scene.js';

declare const self: DedicatedWorkerGlobalScope;

const messageReader = new BrowserMessageReader(self);
const messageWriter = new BrowserMessageWriter(self);

const connection = createConnection(messageReader, messageWriter);

const { shared } = createSixSevenServices({ connection, ...EmptyFileSystem });

startLanguageServer(shared);

// ------------------------------------------------------------------------------------------------
// Notifications échangées avec la page web (voir src/web/setup.ts)
//
//   client → serveur              serveur → client
//   custom/parseAndValidate (uri) custom/validationResult { erreurs: [{ ligne, message }] }
//   custom/execute { uri, scene } custom/simulation (SceneJson)   ou   custom/error { message, erreurs }
//   (scene : un nom de SCENES, dans src/web/simulator/scene.ts)

/** Erreur à afficher dans la page : `ligne` commence à 1. */
interface ErreurDocument {
    ligne: number;
    message: string;
}

/**
 * Document correspondant à `uri`, une fois analysé, lié et validé.
 * La notification peut arriver juste après une frappe dans l'éditeur : on attend la fin de la validation
 * pour ne pas lire une version périmée.
 */
async function documentValide(uri: string): Promise<LangiumDocument | undefined> {
    const documentUri = URI.parse(uri);
    await shared.workspace.DocumentBuilder.waitUntil(DocumentState.Validated, documentUri);
    return shared.workspace.LangiumDocuments.getDocument(documentUri);
}

/** Les erreurs du document : syntaxe, liens et règles du validateur (les avertissements sont ignorés). */
function erreursDe(document: LangiumDocument): ErreurDocument[] {
    return (document.diagnostics ?? [])
        .filter(d => d.severity === DiagnosticSeverity.Error)
        .map(d => ({ ligne: d.range.start.line + 1, message: d.message }));
}

/** Le programme du document, ou `undefined` s'il contient des erreurs (fonction proposée par le sujet). */
function getModelFromUri(document: LangiumDocument | undefined): Program | undefined {
    if (document && erreursDe(document).length === 0) {
        return document.parseResult.value as Program;
    }
    return undefined;
}

connection.onNotification('custom/parseAndValidate', async (uri: string) => {
    const document = await documentValide(uri);
    const erreurs = document ? erreursDe(document) : [{ ligne: 1, message: 'Document introuvable.' }];
    connection.sendNotification('custom/validationResult', { erreurs });
});

connection.onNotification('custom/execute', async (demande: { uri: string, scene?: string }) => {
    const document = await documentValide(demande.uri);
    const program = getModelFromUri(document);
    if (!program) {
        const erreurs = document ? erreursDe(document) : [];
        connection.sendNotification('custom/error', {
            message: 'Le programme contient des erreurs : corrigez-les avant de lancer la simulation.',
            erreurs,
        });
        return;
    }
    try {
        const scene = interpreter(program, creerScene(demande.scene));
        connection.sendNotification('custom/simulation', sceneVersJson(scene));
    } catch (erreur) {
        const message = erreur instanceof ErreurExecution ? `Erreur d'exécution, ${erreur.message}` : String(erreur);
        connection.sendNotification('custom/error', { message, erreurs: [] });
    }
});
