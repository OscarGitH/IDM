import { MonacoLanguageClient } from 'monaco-languageclient';
import type { SceneJson } from './simulator/scene.js';
import { Wall } from './lib/wall.js';
import { Block } from './lib/block.js';
import { Robot } from './lib/robot.js';
import { CustomWindow } from './lib/utils.js';
import type { Entities } from './simulator/entities.js';
import p5 from "./lib/sketch.js";

/** Erreur renvoyée par le serveur : `ligne` commence à 1. */
interface ErreurDocument {
    ligne: number;
    message: string;
}

/**
 * Function to setup the simulator and the different notifications exchanged between the client and the server.
 * Appelée à la fin de executeClassic (src/setupClassic.ts).
 *
 *   client → serveur              serveur → client
 *   custom/parseAndValidate (uri) custom/validationResult { erreurs }
 *   custom/execute { uri, scene } custom/simulation (SceneJson)   ou   custom/error { message, erreurs }
 *
 * @param client the Monaco client, used to send and listen notifications.
 * @param uri the URI of the document, useful for the server to know which document is currently being edited.
 */
export function setup(client: MonacoLanguageClient, uri: string) {
    const win = window as CustomWindow;

    // ---------------------------------------------------------------- fenêtres (modals)
    const errorModal = document.getElementById("errorModal")! as HTMLElement;
    const validModal = document.getElementById("validModal")! as HTMLElement;
    const closeError = document.querySelector("#errorModal .close")! as HTMLElement;
    const closeValid = document.querySelector("#validModal .close")! as HTMLElement;
    closeError.onclick = () => { errorModal.style.display = "none"; };
    closeValid.onclick = () => { validModal.style.display = "none"; };
    window.onclick = (event) => {
        if (event.target == validModal) validModal.style.display = "none";
        if (event.target == errorModal) errorModal.style.display = "none";
    };

    /** Affiche la fenêtre rouge, avec un titre, un message et la liste des erreurs (ligne : message). */
    function afficherErreurs(titre: string, message: string, erreurs: ErreurDocument[]) {
        errorModal.querySelector("h2")!.textContent = titre;
        const corps = errorModal.querySelector(".modal-body")! as HTMLElement;
        corps.replaceChildren();
        if (message) {
            const p = document.createElement("p");
            p.textContent = message;
            corps.appendChild(p);
        }
        if (erreurs.length > 0) {
            const liste = document.createElement("ul");
            for (const erreur of erreurs) {
                const item = document.createElement("li");
                item.className = "error";
                item.textContent = `ligne ${erreur.ligne} : ${erreur.message}`;
                liste.appendChild(item);
            }
            corps.appendChild(liste);
        }
        validModal.style.display = "none";
        errorModal.style.display = "block";
    }

    // ---------------------------------------------------------------- Parse and Validate
    // BONUS du sujet (« Implement new semantics for typechecking ») : les erreurs affichées sont celles
    // du validateur, qui vérifie les types (partie 2).
    const typecheck = (resultat: { erreurs: ErreurDocument[] }) => {
        console.info('typechecking current code...');
        if (resultat.erreurs.length > 0) {
            afficherErreurs("RoboML Type checking errors", "", resultat.erreurs);
        } else {
            errorModal.style.display = "none";
            validModal.style.display = "block";
        }
    };

    // ---------------------------------------------------------------- Execute Simulation
    const execute = (scene: SceneJson) => {
        console.info(`simulation reçue : ${scene.timestamps.length} timestamps, ${(scene.time / 1000).toFixed(1)} s`);
        setupSimulator(scene);
    };

    const erreurExecution = (erreur: { message: string, erreurs: ErreurDocument[] }) => {
        afficherErreurs("RoboML execution error", erreur.message, erreur.erreurs);
    };

    function setupSimulator(scene: SceneJson) {
        const wideSide = Math.max(scene.size.x, scene.size.y);
        const factor = 1000 / wideSide;   // le canvas fait 1000 × 1000 pixels

        // repartir de zéro si une simulation a déjà été jouée
        win.entities = [];
        win.time = 0;
        win.lastTimestamp = 0;
        win.scene = scene;

        scene.entities.forEach((entity) => {
            if (entity.type === "Wall") {
                // un mur va de pos à size (ce sont ses deux extrémités)
                win.entities.push(<Entities><unknown> new Wall(
                    entity.pos.x * factor,
                    entity.pos.y * factor,
                    entity.size.x * factor,
                    entity.size.y * factor,
                    p5
                ));
            }
            if (entity.type === "Block") {
                // un bloc est un rectangle : coin pos, dimensions size
                win.entities.push(<Entities><unknown> new Block(
                    entity.pos.x * factor,
                    entity.pos.y * factor,
                    entity.size.x * factor,
                    entity.size.y * factor,
                    p5
                ));
            }
        });

        win.p5robot = new Robot(
            factor,
            scene.robot.pos.x,
            scene.robot.pos.y,
            scene.robot.size.x * factor,
            scene.robot.size.y * factor,
            scene.robot.rad,
            p5
        );
    }

    // ---------------------------------------------------------------- branchements
    // Réponses du serveur
    client.onNotification('custom/validationResult', typecheck);
    client.onNotification('custom/simulation', execute);
    client.onNotification('custom/error', erreurExecution);

    // Boutons de index.html : ils envoient l'URI du document, le serveur relit son contenu à jour
    win.parseAndValidate = () => client.sendNotification('custom/parseAndValidate', uri);
    win.execute = () => {
        // scène choisie dans la liste déroulante de index.html (noms de SCENES, src/web/simulator/scene.ts)
        const choix = document.getElementById("scene") as HTMLSelectElement | null;
        client.sendNotification('custom/execute', { uri, scene: choix?.value ?? "vide" });
    };
}
