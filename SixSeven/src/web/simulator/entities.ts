import { Vector, Ray } from './utils.js';
import { Scene } from "./scene.js"

export interface Entities {
    type:string;
    pos:Vector;
    size:Vector;

    intersect(ray: Ray) : Vector[];
}

export class Robot implements Entities{
    type:string = "Robot";
    scene:Scene;
    pos:Vector;
    size:Vector;
    rad:number; // stored in radian
    speed:number // vitesse de déplacement, en mm/s

    /** Vitesse de rotation, en rad/s (90 °/s) : une rotation prend du temps, comme un déplacement. */
    static readonly VITESSE_ROTATION = Math.PI / 2;

    /** Écart maximal, en mm, entre deux rayons de détection de collision (voir distanceObstacle). */
    static readonly ESPACEMENT_RAYONS = 25;

    // Capteur à ultrasons (HC-SR04 sur le vrai robot), fixé au milieu de la face avant.
    /** Ouverture totale du cône du capteur, en radians (15°). */
    static readonly ANGLE_CAPTEUR = 15 * Math.PI / 180;
    /** Nombre de rayons lancés en éventail dans le cône. */
    static readonly RAYONS_CAPTEUR = 7;
    /** Portée du capteur, en mm : au-delà, il ne voit rien et renvoie cette valeur (comme le code Arduino). */
    static readonly PORTEE_CAPTEUR = 4000;

    constructor(pos:Vector, size:Vector, angle:number, speed:number, scene:Scene) {
        this.pos = pos;
        this.size = size;
        this.rad = angle * Math.PI / 180;
        this.speed = speed;
        this.scene = scene;
    }
  
    intersect(ray :Ray) : Vector[] {
        return [] as Vector[];
    }

    /**
     * Tourne sur place de `angle` radians : > 0 sens horaire à l'écran (l'axe y du canvas pointe vers le bas),
     * < 0 sens anti-horaire.
     * `rad` n'est pas ramené dans [0, 2π[ : le rejeu interpole entre deux timestamps, et passer de 350° à 10°
     * ferait tourner le robot de 340° dans le mauvais sens.
     */
    turn(angle:number) : void {
        this.rad += angle;
        this.enregistrer(Math.abs(angle) / Robot.VITESSE_ROTATION * 1000);
    }

    /**
     * Avance de `dist` mm dans la direction du robot (recule si `dist` < 0).
     * S'arrête contre un mur ou un bloc : renvoie la distance réellement parcourue (signée comme `dist`).
     */
    move(dist:number) : number {
        return this.deplacer(this.rad, dist, true);
    }

    /**
     * Se déplace de côté de `dist` mm sans tourner : > 0 vers la droite du robot, < 0 vers sa gauche.
     * S'arrête contre un mur ou un bloc : renvoie la distance réellement parcourue (signée comme `dist`).
     */
    side(dist:number) : number {
        return this.deplacer(this.rad + Math.PI / 2, dist, false);
    }

    /**
     * Capteur à ultrasons : distance, en mm, entre la FACE AVANT du robot (où est fixé le capteur) et le premier
     * obstacle dans son cône de 15°, ou PORTEE_CAPTEUR s'il n'y a rien à portée.
     * Comme le vrai HC-SR04, il ne voit qu'un cône étroit : un bloc qui ne touche qu'un coin du robot peut l'arrêter
     * sans être vu (la physique, elle, teste toute la largeur : voir distanceObstacle).
     */
    distanceDevant() : number {
        const origine = this.pos.plus(Vector.fromAngle(this.rad, this.size.x / 2));   // milieu de la face avant
        let distance = Infinity;
        for (let i = 0; i < Robot.RAYONS_CAPTEUR; i++) {
            const angle = this.rad - Robot.ANGLE_CAPTEUR / 2 + i * Robot.ANGLE_CAPTEUR / (Robot.RAYONS_CAPTEUR - 1);
            const poi = new Ray(origine, Vector.fromAngle(angle, 10000)).intersect(this.scene.entities);
            if (poi) {
                distance = Math.min(distance, origine.minus(poi).norm());   // l'écho le plus proche
            }
        }
        return Math.min(distance, Robot.PORTEE_CAPTEUR);
    }

    /** Rayon partant du centre du robot, vers l'avant (code fourni ; le capteur utilise distanceDevant). */
    getRay(){
        // Le code fourni faisait `.scale(-1)` pour compenser un signe inversé dans Ray.getPoiFinder (corrigé).
        return new Ray(this.pos, Vector.fromAngle(this.rad, 10000));
    }

    /**
     * Déplacement en ligne droite selon l'axe `axe` (en radians), sans changer l'orientation du robot.
     * `dansLAxe` : vrai pour move (axe du robot), faux pour side (axe perpendiculaire).
     */
    private deplacer(axe:number, dist:number, dansLAxe:boolean) : number {
        if (this.speed <= 0) {   // vérifié avant de bouger : sinon le robot bougerait sans timestamp
            throw new Error(`Vitesse invalide (${this.speed} mm/s) : le robot ne peut pas se déplacer.`);
        }
        const sens = dist < 0 ? axe + Math.PI : axe;
        const demiAvant = (dansLAxe ? this.size.x : this.size.y) / 2;   // du centre à la face qui avance
        const libre = Math.max(0, this.distanceObstacle(sens, dansLAxe) - demiAvant);
        const parcouru = Math.min(Math.abs(dist), libre);
        this.pos = this.pos.plus(Vector.fromAngle(sens, parcouru));
        // Durée de la distance DEMANDÉE, même si un obstacle a arrêté le robot : les moteurs tournent quand même
        // (comme sur l'Arduino). Sinon un déplacement bloqué ne prendrait aucun temps et une boucle sur
        // getTimestamp() ne finirait jamais.
        this.enregistrer(Math.abs(dist) / this.speed * 1000);
        return dist < 0 ? -parcouru : parcouru;
    }

    /**
     * Distance, comptée depuis le centre du robot, du premier obstacle dans la direction `sens` (`Infinity` si aucun).
     * Le robot est un rectangle centré sur `pos` : `size.x` dans l'axe de sa direction, `size.y` en largeur.
     * On lance des rayons parallèles dans la direction du déplacement, répartis sur toute la largeur du robot
     * (du bord gauche au bord droit, au plus ESPACEMENT_RAYONS mm d'écart) : un obstacle étroit qui ne toucherait
     * qu'une partie de la face avant est ainsi détecté lui aussi.
     */
    private distanceObstacle(sens:number, dansLAxe:boolean) : number {
        const demiLarge = (dansLAxe ? this.size.y : this.size.x) / 2;   // du centre aux côtés
        const cote = Vector.fromAngle(sens + Math.PI / 2, 1);
        let distance = Infinity;
        const intervalles = Math.max(1, Math.ceil(2 * demiLarge / Robot.ESPACEMENT_RAYONS));
        for (let i = 0; i <= intervalles; i++) {
            const decalage = -demiLarge + i * (2 * demiLarge / intervalles);
            const origine = this.pos.plus(cote.scale(decalage));
            const poi = new Ray(origine, Vector.fromAngle(sens, 10000)).intersect(this.scene.entities);
            if (poi) {
                distance = Math.min(distance, origine.minus(poi).norm());
            }
        }
        return distance;
    }

    /** Fait avancer le temps de la scène, puis enregistre l'état du robot pour le rejeu dans la page web. */
    private enregistrer(dureeMs:number) : void {
        this.scene.time += dureeMs;
        this.scene.timestamps.push(new Timestamp(this.scene.time, this));
    }
}

export class Timestamp extends Robot{
    time:number;

    constructor(time:number, robot:Robot){
        super(robot.pos.scale(1), robot.size.scale(1), robot.rad, robot.speed, robot.scene);
        this.rad = robot.rad;
        this.time = time;
    }
}

export class Block implements Entities{
    type:string = "Block";
    pos:Vector;
    size:Vector;
  
    constructor(pos:Vector, size:Vector) {
        this.pos = pos;
        this.size = size;
    }  
  
    intersect(ray :Ray) : Vector[] {

        let getPOI = ray.getPoiFinder()  
        let pois:(Vector|undefined)[] = new Array(4);
        pois[0] = getPOI(this.pos,                            this.pos.plus(this.size.projX()));
        pois[1] = getPOI(this.pos,                            this.pos.plus(this.size.projY()));
        pois[2] = getPOI(this.pos.plus(this.size.projX()),    this.pos.plus(this.size));
        pois[3] = getPOI(this.pos.plus(this.size.projY()),    this.pos.plus(this.size));

        return pois.filter(x => x !== undefined) as Vector[];
    }
}

export class Wall implements Entities{
    type:string = "Wall";
    pos:Vector;
    size:Vector;

    constructor(p1:Vector, p2:Vector) {
        this.pos = p1;
        this.size = p2;
    }
      
    intersect(ray:Ray) : Vector[] {
        const poi = ray.getPoiFinder()(this.pos, this.size);
        return poi ? ([poi] as Vector[]) : ([] as Vector[]);
    }
}