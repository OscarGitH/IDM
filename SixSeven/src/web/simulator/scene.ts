import * as Entities from "./entities.js"
import { Vector } from "./utils.js"

export interface Scene{
    size:Vector;
    entities:Entities.Entities[];
    robot: Entities.Robot;
    time:number;
    timestamps:Array<Entities.Timestamp>;
}

export class BaseScene{
    size:Vector;
    entities:Entities.Entities[] = [];
    robot: Entities.Robot;
    time:number = 0;
    timestamps:Array<Entities.Timestamp> = [];

    constructor(size:Vector = new Vector(10000,10000)){
        this.size = size;
        this.robot = new Entities.Robot(this.size.scale(0.5), new Vector(250,250), 0, 30, this)
        this.entities.push(new Entities.Wall(Vector.null(), this.size.projX()));
        this.entities.push(new Entities.Wall(Vector.null(), this.size.projY()));
        this.entities.push(new Entities.Wall(this.size,     this.size.projY()));
        this.entities.push(new Entities.Wall(this.size,     this.size.projX()));
        this.timestamps.push(new Entities.Timestamp(0, this.robot));
    }
}

// You can add new Scenes here

/**
 * Scène de 10 m × 10 m avec quatre blocs, pour montrer le capteur de distance (examples/capteurs.SixSeven).
 * Le robot part du centre, tourné vers la droite : le premier bloc est 1,5 m devant lui.
 */
export class SceneObstacles extends BaseScene {
    constructor() {
        super();
        this.entities.push(new Entities.Block(new Vector(6500, 4000), new Vector(500, 2000)));   // devant le robot
        this.entities.push(new Entities.Block(new Vector(2000, 2000), new Vector(1000, 1000)));  // en haut à gauche
        this.entities.push(new Entities.Block(new Vector(4000, 7500), new Vector(2500, 400)));   // en bas
        this.entities.push(new Entities.Block(new Vector(1500, 6000), new Vector(600, 1500)));   // à gauche
    }
}

/** Scènes proposées dans la page web (liste déroulante) et par `node bin/cli.js interpret --scene <nom>`. */
export const SCENES = {
    vide: () => new BaseScene(),
    obstacles: () => new SceneObstacles(),
} satisfies Record<string, () => BaseScene>;

export type NomScene = keyof typeof SCENES;

/** La scène demandée, ou la scène vide si le nom est inconnu. */
export function creerScene(nom: string | undefined): BaseScene {
    return (SCENES[nom as NomScene] ?? SCENES.vide)();
}

// ---------------------------------------------------------------------------------------------
// Envoi de la scène du serveur (interpréteur) au client (page web).
// La scène ne peut pas être envoyée telle quelle : robot.scene contient la scène, qui contient le robot,
// et JSON.stringify échoue sur cette référence circulaire. On n'envoie que les données utiles au rejeu.

export interface PointJson { x: number; y: number; }
export interface EntiteJson { type: string; pos: PointJson; size: PointJson; }
export interface RobotJson extends EntiteJson { rad: number; speed: number; }
export interface TimestampJson extends RobotJson { time: number; }
export interface SceneJson {
    size: PointJson;
    entities: EntiteJson[];
    robot: RobotJson;       // état INITIAL du robot (le rejeu part de là)
    time: number;
    timestamps: TimestampJson[];
}

export function sceneVersJson(scene: Scene): SceneJson {
    const point = (v: Vector): PointJson => ({ x: v.x, y: v.y });
    const entite = (e: Entities.Entities): EntiteJson => ({ type: e.type, pos: point(e.pos), size: point(e.size) });
    const robot = (r: Entities.Robot): RobotJson => ({ ...entite(r), rad: r.rad, speed: r.speed });
    return {
        size: point(scene.size),
        entities: scene.entities.map(entite),
        robot: robot(scene.timestamps[0] ?? scene.robot),
        time: scene.time,
        timestamps: scene.timestamps.map(t => ({ ...robot(t), time: t.time })),
    };
}
