import { beforeEach, describe, expect, test } from "vitest";
import { BaseScene } from "../../src/web/simulator/scene.js";
import { Block, Robot } from "../../src/web/simulator/entities.js";
import { Vector } from "../../src/web/simulator/utils.js";

// Scène par défaut : 10000 × 10000 mm, robot au centre (5000, 5000), rad = 0 (tourné vers +x), vitesse 30 mm/s.
let scene: BaseScene;
let robot: Robot;

beforeEach(() => {
    scene = new BaseScene();
    robot = scene.robot;
});

describe("Robot : move / side / turn", () => {

    test("move avance dans la direction du robot et enregistre un timestamp", () => {
        robot.move(100);
        expect(robot.pos.x).toBeCloseTo(5100);
        expect(robot.pos.y).toBeCloseTo(5000);
        expect(scene.timestamps).toHaveLength(2);           // l'état initial + celui-ci
        expect(scene.time).toBeCloseTo(100 / 30 * 1000);     // 100 mm à 30 mm/s
        expect(scene.timestamps[1].time).toBe(scene.time);
        expect(scene.timestamps[1].pos.x).toBeCloseTo(5100);
    });

    test("move avec une distance négative recule, en prenant le même temps", () => {
        robot.move(-100);
        expect(robot.pos.x).toBeCloseTo(4900);
        expect(scene.time).toBeCloseTo(100 / 30 * 1000);
    });

    test("side > 0 va vers la droite du robot (vers le bas de l'écran) sans tourner", () => {
        robot.side(100);
        expect(robot.pos.x).toBeCloseTo(5000);
        expect(robot.pos.y).toBeCloseTo(5100);
        expect(robot.rad).toBe(0);
        robot.side(-300);
        expect(robot.pos.y).toBeCloseTo(4800);
    });

    test("turn > 0 tourne dans le sens horaire : avancer va ensuite vers le bas", () => {
        robot.turn(Math.PI / 2);
        expect(scene.time).toBeCloseTo(1000);                // 90° à 90 °/s
        robot.move(100);
        expect(robot.pos.x).toBeCloseTo(5000);
        expect(robot.pos.y).toBeCloseTo(5100);
    });

    test("un carré ramène le robot à son point de départ", () => {
        for (let i = 0; i < 4; i++) {
            robot.move(300);
            robot.turn(Math.PI / 2);
        }
        expect(robot.pos.x).toBeCloseTo(5000);
        expect(robot.pos.y).toBeCloseTo(5000);
        expect(robot.rad).toBeCloseTo(2 * Math.PI);          // pas ramené à 0 (voir turn)
        expect(scene.timestamps).toHaveLength(9);
    });

    test("chaque timestamp garde sa propre copie de la position", () => {
        robot.move(100);
        robot.move(100);
        expect(scene.timestamps.map(t => Math.round(t.pos.x))).toEqual([5000, 5100, 5200]);
    });

    test("une vitesse nulle est refusée", () => {
        robot.speed = 0;
        expect(() => robot.move(10)).toThrow("Vitesse invalide");
        expect(() => robot.side(10)).toThrow("Vitesse invalide");
        expect(robot.pos.x).toBe(5000);                      // le robot n'a pas bougé
        expect(robot.pos.y).toBe(5000);
        expect(scene.timestamps).toHaveLength(1);
    });
});

describe("Robot : capteur de distance (distanceDevant)", () => {

    test("mesure depuis le centre jusqu'au mur devant le robot", () => {
        expect(robot.distanceDevant()).toBeCloseTo(5000);
    });

    test("le rayon part vers l'avant : la distance diminue quand on avance", () => {
        robot.move(1000);
        expect(robot.distanceDevant()).toBeCloseTo(4000);   // 6000 si le rayon visait l'arrière
        robot.turn(Math.PI);
        expect(robot.distanceDevant()).toBeCloseTo(6000);   // demi-tour : le mur de gauche est à 6000
    });

    test("suit l'orientation du robot", () => {
        robot.move(1000);
        robot.turn(Math.PI / 2);                             // tourné vers le bas
        expect(robot.distanceDevant()).toBeCloseTo(5000);
    });

    test("détecte un bloc avant le mur", () => {
        scene.entities.push(new Block(new Vector(6000, 4900), new Vector(200, 200)));
        expect(robot.distanceDevant()).toBeCloseTo(1000);
    });

    test("voit un bloc qui ne touche qu'un coin du robot (capteur sur toute la largeur)", () => {
        // 30 mm de large, entre le centre (y = 5000) et le bord droit (y = 5125) : le rayon central le manque
        scene.entities.push(new Block(new Vector(6000, 5080), new Vector(100, 30)));
        expect(robot.distanceDevant()).toBeCloseTo(1000);
    });

    test("ignore un bloc qui n'est pas devant", () => {
        scene.entities.push(new Block(new Vector(6000, 7000), new Vector(200, 200)));
        expect(robot.distanceDevant()).toBeCloseTo(5000);
    });
});

describe("Robot : collisions", () => {
    // le robot fait 250 × 250 mm : son centre s'arrête à 125 mm d'un obstacle

    test("s'arrête contre le mur au lieu de le traverser", () => {
        const parcouru = robot.move(10000);
        expect(parcouru).toBeCloseTo(4875);
        expect(robot.pos.x).toBeCloseTo(9875);
        expect(scene.time).toBeCloseTo(10000 / 30 * 1000);  // le temps est celui de la distance demandée (moteurs)
        expect(robot.move(100)).toBeCloseTo(0);              // déjà contre le mur
        expect(scene.time).toBeCloseTo(10100 / 30 * 1000);  // bloqué, mais le temps avance quand même
        expect(robot.move(-100)).toBeCloseTo(-100);          // mais peut reculer
    });

    test("en reculant et de côté aussi", () => {
        expect(robot.move(-10000)).toBeCloseTo(-4875);
        expect(robot.pos.x).toBeCloseTo(125);
        expect(robot.side(10000)).toBeCloseTo(4875);
        expect(robot.pos.y).toBeCloseTo(9875);
    });

    test("s'arrête devant un bloc", () => {
        scene.entities.push(new Block(new Vector(6000, 4900), new Vector(200, 200)));
        robot.move(2000);
        expect(robot.pos.x).toBeCloseTo(5875);
    });

    test("détecte un bloc étroit qui ne touche qu'une partie de la face avant", () => {
        // 30 mm de large, entre le centre (y = 5000) et le bord droit (y = 5125) du robot
        scene.entities.push(new Block(new Vector(6000, 5080), new Vector(100, 30)));
        robot.move(2000);
        expect(robot.pos.x).toBeCloseTo(5875);
    });

    test("passe à côté d'un bloc qui n'est pas sur sa trajectoire", () => {
        scene.entities.push(new Block(new Vector(6000, 5200), new Vector(100, 100)));   // au-delà du bord droit (5125)
        robot.move(2000);
        expect(robot.pos.x).toBeCloseTo(7000);
    });
});
