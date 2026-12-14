import { Entities } from "../simulator/entities.js";
import { SceneJson } from "../simulator/scene.js";
import { Robot } from "./robot.js";

export type CustomWindow = typeof window & {
    entities: Entities[],               // en pratique les Wall / Block de lib/ (dessinés par sketch.ts)
    time: number,
    lastTimestamp: number,
    scene: SceneJson | undefined,       // scène reçue du serveur (voir sceneVersJson)
    p5robot: Robot,
    setup: () => void
    resetSimulation: () => void
    parseAndValidate: () => void        // bouton « Parse and Validate »
    execute: () => void                 // bouton « Execute Simulation »
};
