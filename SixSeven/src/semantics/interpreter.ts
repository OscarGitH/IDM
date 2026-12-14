import type { AstNode } from 'langium';
import type * as AST from '../language/generated/ast.js';
import { typeDe } from '../language/six-seven-validator.js';
import { BaseScene } from '../web/simulator/scene.js';
import type * as V from './six-seven-visitor.js';

/** Valeur d'une expression SixSeven à l'exécution. */
export type Valeur = number | boolean | string | undefined;

/** Erreur d'exécution, avec la ligne du programme où elle s'est produite (1 = première ligne). */
export class ErreurExecution extends Error {
    constructor(message: string, readonly ligne?: number) {
        super(ligne ? `ligne ${ligne} : ${message}` : message);
        this.name = 'ErreurExecution';
    }
}

/** Nombre maximal de tours de boucle et d'appels de fonction avant de considérer que le programme ne termine pas. */
export const MAX_ETAPES = 1_000_000;

/**
 * Exécute `program` sur `scene` (une scène vide par défaut) et renvoie la scène finale :
 * la position du robot, et les timestamps que la page web rejoue.
 * Le programme doit avoir été validé sans erreur par Langium (c'est aussi ce qui ajoute les méthodes `accept`).
 */
export function interpreter(program: AST.Program, scene: BaseScene = new BaseScene()): BaseScene {
    const interpreteur = new SixSevenInterpreter(scene);
    try {
        (program as unknown as V.Program).accept(interpreteur);
    } catch (erreur) {
        if (erreur instanceof ErreurExecution) throw erreur;
        const ligne = ligneDe(interpreteur.instructionCourante);
        if (erreur instanceof RangeError) {
            throw new ErreurExecution('récursion trop profonde (une fonction s\'appelle sans fin ?)', ligne);
        }
        throw new ErreurExecution(erreur instanceof Error ? erreur.message : String(erreur), ligne);
    }
    return scene;
}

/** Lancé par `return` et attrapé par l'appel de fonction (ou par le programme, pour un `return` dans `entry`). */
class RetourSignal {
    constructor(readonly valeur: Valeur) {}
}

/**
 * Interpréteur SixSeven : un visiteur dont chaque méthode donne la sémantique d'un concept du langage.
 * Les instructions agissent sur le robot de la scène ; les expressions renvoient leur valeur.
 */
export class SixSevenInterpreter implements V.SixSevenVisitor {

    /**
     * Pile d'appels : un cadre par appel de fonction (le premier est celui de `entry`).
     * Les variables sont indexées par leur nœud de déclaration (VarDecl ou Param), pas par leur nom :
     * Langium a déjà résolu la portée (`variable.ref`), et deux variables homonymes ne se confondent jamais.
     */
    private readonly pile: Array<Map<AstNode, Valeur>> = [new Map()];
    private etapes = 0;

    /** Dernière instruction commencée : sert à situer une erreur venue du simulateur. */
    instructionCourante?: AstNode;

    constructor(readonly scene: BaseScene) {}

    private get robot() {
        return this.scene.robot;
    }

    private get cadre(): Map<AstNode, Valeur> {
        return this.pile[this.pile.length - 1];
    }

    /** Garde-fou : appelé à chaque tour de boucle et à chaque appel de fonction. */
    private compterEtape(node: AstNode): void {
        if (++this.etapes > MAX_ETAPES) {
            throw new ErreurExecution(
                `le programme ne termine pas (plus de ${MAX_ETAPES} tours de boucle ou appels : boucle infinie ?)`, ligneDe(node));
        }
    }

    // ------------------------------------------------------------------ structure du programme

    visitProgram(node: V.Program): Valeur {
        try {
            node.entry.accept(this);
        } catch (signal) {
            if (!(signal instanceof RetourSignal)) throw signal;   // `return` dans entry : fin du programme
        }
        return undefined;
    }

    visitBloc(node: V.Bloc): Valeur {
        for (const instruction of node.instrs) {
            this.instructionCourante = instruction;
            instruction.accept(this);
        }
        return undefined;
    }

    // Les fonctions et leurs paramètres ne s'exécutent pas seuls : c'est visitAppel qui s'en charge.
    visitFonction(node: V.Fonction): Valeur {
        throw new ErreurExecution(`la fonction '${node.name}' ne s'exécute que lorsqu'elle est appelée`, ligneDe(node));
    }

    // Un paramètre se lit toujours à travers un VarRef (visitVarRef).
    visitParam(node: V.Param): Valeur {
        return abstrait(node);
    }

    // ------------------------------------------------------------------ variables

    visitVarDecl(node: V.VarDecl): Valeur {
        this.cadre.set(node, node.init.accept(this));
        return undefined;
    }

    visitAffectation(node: V.Affectation): Valeur {
        const declaration = node.variable.ref;
        if (!declaration || !this.cadre.has(declaration)) {
            throw new ErreurExecution(`la variable '${node.variable.$refText}' n'est pas déclarée`, ligneDe(node));
        }
        this.cadre.set(declaration, node.valeur.accept(this));
        return undefined;
    }

    visitVarRef(node: V.VarRef): Valeur {
        return this.lire(node.variable.ref, node);
    }

    private lire(declaration: AstNode | undefined, node: AstNode): Valeur {
        if (!declaration || !this.cadre.has(declaration)) {
            throw new ErreurExecution(`la variable '${(declaration as AST.Variable | undefined)?.name}' n'a pas de valeur`, ligneDe(node));
        }
        return this.cadre.get(declaration);
    }

    // ------------------------------------------------------------------ structures de contrôle

    visitIf(node: V.If): Valeur {
        if (node.cond.accept(this)) {
            node.ifBloc.accept(this);
        } else {
            node.elseBloc?.accept(this);
        }
        return undefined;
    }

    visitLoop(node: V.Loop): Valeur {
        while (node.cond.accept(this)) {
            this.compterEtape(node);
            node.bloc.accept(this);
        }
        return undefined;
    }

    // ------------------------------------------------------------------ fonctions

    visitAppel(node: V.Appel): Valeur {
        const fonction = node.fonction.ref;
        if (!fonction) {
            throw new ErreurExecution(`la fonction '${node.fonction.$refText}' n'existe pas`, ligneDe(node));
        }
        this.compterEtape(node);
        // les arguments sont évalués dans le cadre de l'appelant, avant d'empiler celui de la fonction
        const valeurs = node.args.map(arg => arg.accept(this));
        const cadre = new Map<AstNode, Valeur>();
        fonction.params.forEach((param, i) => cadre.set(param, valeurs[i]));

        const appelant = this.instructionCourante;
        this.pile.push(cadre);
        try {
            fonction.bloc.accept(this);
            return undefined;                       // fonction void arrivée au bout de son bloc
        } catch (signal) {
            if (signal instanceof RetourSignal) return signal.valeur;
            throw signal;
        } finally {
            this.pile.pop();
            this.instructionCourante = appelant;
        }
    }

    visitReturn(node: V.Return): Valeur {
        // `valeur` est absente pour `return` seul (le type généré la déclare à tort obligatoire)
        throw new RetourSignal(node.valeur ? node.valeur.accept(this) : undefined);
    }

    // ------------------------------------------------------------------ actions du robot

    visitDeplacement(node: V.Deplacement): Valeur {
        const mm = enMillimetres(this.nombre(node.distance), node.unit);
        switch (node.dir) {
            case 'Forward':  this.robot.move(mm);  break;
            case 'Backward': this.robot.move(-mm); break;
            case 'Right':    this.robot.side(mm);  break;
            case 'Left':     this.robot.side(-mm); break;
        }
        return undefined;
    }

    visitClock(node: V.Clock): Valeur {
        const angle = this.nombre(node.angle);
        this.robot.turn(node.unit === 'rad' ? angle : angle * Math.PI / 180);   // degrés par défaut
        return undefined;
    }

    visitSetSpeed(node: V.SetSpeed): Valeur {
        const vitesse = enMillimetres(this.nombre(node.vitesse), node.unit);
        if (!(vitesse > 0)) {
            throw new ErreurExecution(`la vitesse doit être positive (reçu ${vitesse} mm/s)`, ligneDe(node));
        }
        this.robot.speed = vitesse;
        return undefined;
    }

    visitGetDistance(node: V.GetDistance): Valeur {
        const mm = this.robot.distanceDevant();
        return Math.round(node.unit === 'mm' ? mm : mm / 10);   // cm par défaut ; c'est un int
    }

    visitGetTimestamp(_node: V.GetTimestamp): Valeur {
        return Math.floor(this.scene.time);                      // ms simulées depuis le début ; c'est un long
    }

    // ------------------------------------------------------------------ littéraux

    visitIntLiteral(node: V.IntLiteral): Valeur { return node.valeur; }
    visitLongLiteral(node: V.LongLiteral): Valeur { return node.valeur; }
    visitDoubleLiteral(node: V.DoubleLiteral): Valeur { return node.valeur; }
    visitStringLiteral(node: V.StringLiteral): Valeur { return node.valeur; }
    visitBoolLiteral(node: V.BoolLiteral): Valeur { return node.valeur ?? false; }   // `false` n'est pas stocké

    // ------------------------------------------------------------------ expressions

    visitArithBinaryExpr(node: V.ArithBinaryExpr): Valeur {
        const gauche = this.nombre(node.left);
        const droite = this.nombre(node.right);
        const entiers = estEntier(typeDe(node as unknown as AST.Expression));   // int ou long : calcul comme en C
        switch (node.op) {
            case '+': return gauche + droite;
            case '-': return gauche - droite;
            case '*': return gauche * droite;
            case '/':
                if (droite === 0) throw new ErreurExecution('division par zéro', ligneDe(node));
                return entiers ? Math.trunc(gauche / droite) : gauche / droite;
            case '%':
                if (droite === 0) throw new ErreurExecution('modulo par zéro', ligneDe(node));
                return gauche % droite;                          // même signe que le dividende, comme en C
            default:
                throw new ErreurExecution(`opérateur inconnu '${node.op}'`, ligneDe(node));
        }
    }

    visitArithUnaryExpr(node: V.ArithUnaryExpr): Valeur {
        const valeur = this.nombre(node.operand);
        return node.op === '-' ? -valeur : valeur;
    }

    visitLogicBinaryExpr(node: V.LogicBinaryExpr): Valeur {
        const gauche = node.left.accept(this);
        switch (node.op) {
            case '&&': return gauche ? node.right.accept(this) : false;   // court-circuit
            case '||': return gauche ? true : node.right.accept(this);    // court-circuit
            case '^':  return Boolean(gauche) !== Boolean(node.right.accept(this));
            default:
                throw new ErreurExecution(`opérateur inconnu '${node.op}'`, ligneDe(node));
        }
    }

    visitLogicUnaryExpr(node: V.LogicUnaryExpr): Valeur {
        return !node.operand.accept(this);
    }

    visitCompareExpr(node: V.CompareExpr): Valeur {
        const gauche = node.left.accept(this);
        const droite = node.right.accept(this);
        switch (node.op) {
            case '==': return gauche === droite;
            case '!=': return gauche !== droite;
            case '<':  return (gauche as number) <  (droite as number);
            case '<=': return (gauche as number) <= (droite as number);
            case '>':  return (gauche as number) >  (droite as number);
            case '>=': return (gauche as number) >= (droite as number);
            default:
                throw new ErreurExecution(`opérateur inconnu '${node.op}'`, ligneDe(node));
        }
    }

    /** Évalue une expression numérique (le validateur garantit le type ; on vérifie quand même). */
    private nombre(expr: V.Expression): number {
        const valeur = expr.accept(this);
        if (typeof valeur !== 'number' || Number.isNaN(valeur)) {
            throw new ErreurExecution(`un nombre était attendu, mais la valeur est ${JSON.stringify(valeur)}`, ligneDe(expr));
        }
        return valeur;
    }

    // ------------------------------------------------------------------ types abstraits
    // L'interface du visiteur les impose, mais un nœud a toujours un type concret : jamais appelées.

    visitExpression(node: V.Expression): Valeur { return abstrait(node); }
    visitBoolExpression(node: V.BoolExpression): Valeur { return abstrait(node); }
    visitInstruction(node: V.Instruction): Valeur { return abstrait(node); }
    visitAction(node: V.Action): Valeur { return abstrait(node); }
    visitVariable(node: V.Variable): Valeur { return abstrait(node); }
}

// ====================================================================== utilitaires

/** Distance (ou vitesse) en mm, depuis l'unité donnée : cm par défaut. */
function enMillimetres(valeur: number, unite: AST.UnitDist | undefined): number {
    return unite === 'mm' ? valeur : valeur * 10;
}

function estEntier(type: AST.Type | undefined): boolean {
    return type === 'int' || type === 'long';
}

function ligneDe(node: AstNode | undefined): number | undefined {
    const debut = node?.$cstNode?.range.start.line;
    return debut === undefined ? undefined : debut + 1;
}

function abstrait(node: AstNode): never {
    throw new ErreurExecution(`concept abstrait '${node.$type}' visité`, ligneDe(node));
}
