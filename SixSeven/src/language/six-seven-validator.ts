import { AstUtils, type AstNode, type ValidationAcceptor, type ValidationChecks } from 'langium';
import {
    isAppel, isArithBinaryExpr, isArithUnaryExpr, isBloc, isBoolLiteral, isCompareExpr, isDoubleLiteral, isFonction,
    isGetDistance, isGetTimestamp, isIntLiteral, isLogicBinaryExpr, isLongLiteral, isLogicUnaryExpr, isReturn, isStringLiteral,
    isVarDecl, isVarRef,
    type Affectation, type Appel, type ArithBinaryExpr, type ArithUnaryExpr, type Clock, type CompareExpr,
    type Deplacement, type Direction, type Expression, type Fonction, type If, type Instruction, type LogicBinaryExpr,
    type LogicUnaryExpr, type Loop, type Param, type Program, type Return, type SetSpeed, type SixSevenAstType,
    type Type, type VarDecl, type VarRef,
} from './generated/ast.js';
import type { SixSevenServices } from './six-seven-module.js';

/**
 * Register custom validation checks.
 */
export function registerValidationChecks(services: SixSevenServices) {
    const registry = services.validation.ValidationRegistry;
    const v = services.validation.SixSevenValidator;
    const checks: ValidationChecks<SixSevenAstType> = {
        Program:         v.checkFonctionsUniques,
        Fonction:        [v.checkParametresUniques, v.checkRetourPresent],
        Param:           v.checkVariableNonVoid,
        VarDecl:         [v.checkVariableNonVoid, v.checkDeclarationUnique, v.checkTypeInitialisation],
        Affectation:     [v.checkDeclareeAvant, v.checkTypeAffectation],
        VarRef:          v.checkDeclareeAvant,
        Appel:           [v.checkNombreArguments, v.checkTypeArguments],
        Return:          v.checkTypeRetour,
        If:              v.checkConditionBooleenne,
        Loop:            v.checkConditionBooleenne,
        LogicBinaryExpr: v.checkOperandesBooleens,
        LogicUnaryExpr:  v.checkOperandesBooleens,
        ArithBinaryExpr: v.checkOperandesNumeriques,
        ArithUnaryExpr:  v.checkOperandesNumeriques,
        CompareExpr:     v.checkOperandesComparaison,
        Deplacement:     [v.checkDistanceNumerique, v.checkDistancePositive],
        Clock:           v.checkAngleNumerique,
        SetSpeed:        [v.checkVitesseNumerique, v.checkVitessePositive],
    };
    registry.register(checks, v);
}

const DIRECTION_OPPOSEE: Record<Direction, Direction> = {
    Forward: 'Backward', Backward: 'Forward', Left: 'Right', Right: 'Left',
};

/**
 * Implementation of custom validations.
 */
export class SixSevenValidator {

    // ------------------------------------------------------------------ noms et déclarations

    /** Deux fonctions `let void square()` dans le même programme. */
    checkFonctionsUniques(program: Program, accept: ValidationAcceptor): void {
        const vus = new Set<string>();
        for (const fonction of program.fonctions) {
            if (!fonction.name) continue;
            if (vus.has(fonction.name)) {
                accept('error', `La fonction '${fonction.name}' est déjà définie.`, { node: fonction, property: 'name' });
            }
            vus.add(fonction.name);
        }
    }

    /** `let void f(int x, int x)`. */
    checkParametresUniques(fonction: Fonction, accept: ValidationAcceptor): void {
        const vus = new Set<string>();
        for (const param of fonction.params) {
            if (!param.name) continue;
            if (vus.has(param.name)) {
                accept('error', `Le paramètre '${param.name}' est déjà défini.`, { node: param, property: 'name' });
            }
            vus.add(param.name);
        }
    }

    /** `let void f(void x)`, `var void x = 0` : `void` n'est valable que comme type de retour. */
    checkVariableNonVoid(variable: Param | VarDecl, accept: ValidationAcceptor): void {
        if (variable.type === 'void') {
            const quoi = isVarDecl(variable) ? 'Une variable' : 'Un paramètre';
            accept('error', `${quoi} ne peut pas être de type 'void'.`, { node: variable, property: 'type' });
        }
    }

    /**
     * `var int x = 0  var int x = 1`, ou `var int x` qui masque le paramètre `x`.
     * Le même nom reste permis dans deux blocs voisins (`if { var int x … } else { var int x … }`).
     */
    checkDeclarationUnique(decl: VarDecl, accept: ValidationAcceptor): void {
        let enfant: AstNode = decl;
        let parent: AstNode | undefined = decl.$container;
        while (parent) {
            if (isBloc(parent)) {
                const avant = parent.instrs.slice(0, parent.instrs.indexOf(enfant as Instruction));
                if (avant.some(i => isVarDecl(i) && i.name === decl.name)) {
                    accept('error', `La variable '${decl.name}' est déjà déclarée.`, { node: decl, property: 'name' });
                    return;
                }
            }
            if (isFonction(parent) && parent.params.some(p => p.name === decl.name)) {
                accept('error', `La variable '${decl.name}' porte le nom d'un paramètre de '${parent.name}'.`, { node: decl, property: 'name' });
                return;
            }
            enfant = parent;
            parent = parent.$container;
        }
    }

    /** `x = 1  var int x = 0`, ou `var int x = x + 1`. */
    checkDeclareeAvant(node: VarRef | Affectation, accept: ValidationAcceptor): void {
        const decl = node.variable.ref;
        if (isVarDecl(decl) && decl.$cstNode && node.$cstNode && node.$cstNode.offset < decl.$cstNode.end) {
            accept('error', `La variable '${decl.name}' est utilisée avant sa déclaration.`, { node, property: 'variable' });
        }
    }

    // ------------------------------------------------------------------ fonctions

    /** `square(1)` alors que `square` n'a aucun paramètre. */
    checkNombreArguments(appel: Appel, accept: ValidationAcceptor): void {
        const fonction = appel.fonction.ref;
        if (!fonction) return; // référence non résolue : déjà signalée par Langium
        const attendus = fonction.params.length;
        const recus = appel.args.length;
        if (attendus !== recus) {
            accept('error',
                `La fonction '${fonction.name}' attend ${attendus} argument(s), mais en reçoit ${recus}.`,
                { node: appel, property: 'fonction' });
        }
    }

    /** `avance(true)` alors que `avance(int d)`. */
    checkTypeArguments(appel: Appel, accept: ValidationAcceptor): void {
        const params = appel.fonction.ref?.params ?? [];
        appel.args.slice(0, params.length).forEach((arg, index) => {
            const recu = typeIncompatible(params[index].type, arg);
            if (recu) {
                accept('error',
                    `L'argument ${index + 1} de '${appel.fonction.ref?.name}' doit être de type '${params[index].type}', mais il est de type '${recu}'.`,
                    { node: appel, property: 'args', index });
            }
        });
    }

    /** `return 3` dans une fonction void, `return` sans valeur ou de mauvais type dans une fonction int… */
    checkTypeRetour(ret: Return, accept: ValidationAcceptor): void {
        const fonction = AstUtils.getContainerOfType(ret, isFonction);
        const nom = fonction ? `La fonction '${fonction.name}'` : `Le point d'entrée`;
        const attendu = fonction?.typeRet ?? 'void'; // entry est void
        if (attendu === 'void') {
            if (ret.valeur) {
                accept('error', `${nom} est 'void' : 'return' ne doit pas avoir de valeur.`, { node: ret, property: 'valeur' });
            }
        } else if (!ret.valeur) {
            accept('error', `${nom} doit retourner une valeur de type '${attendu}'.`, { node: ret });
        } else {
            const recu = typeIncompatible(attendu, ret.valeur);
            if (recu) {
                accept('error', `${nom} doit retourner une valeur de type '${attendu}', mais retourne une valeur de type '${recu}'.`,
                    { node: ret, property: 'valeur' });
            }
        }
    }

    /** `let int f() { Clock 90 }` : une fonction non void doit contenir au moins un `return`. */
    checkRetourPresent(fonction: Fonction, accept: ValidationAcceptor): void {
        if (fonction.typeRet && fonction.typeRet !== 'void' && !AstUtils.streamAllContents(fonction.bloc).some(isReturn)) {
            accept('error', `La fonction '${fonction.name}' doit retourner une valeur de type '${fonction.typeRet}'.`,
                { node: fonction, property: 'name' });
        }
    }

    // ------------------------------------------------------------------ variables

    /** `var int x = true`. */
    checkTypeInitialisation(decl: VarDecl, accept: ValidationAcceptor): void {
        const recu = typeIncompatible(decl.type, decl.init);
        if (recu) {
            accept('error', `La variable '${decl.name}' est de type '${decl.type}', mais reçoit une valeur de type '${recu}'.`,
                { node: decl, property: 'init' });
        }
    }

    /** `x = "a"` alors que `var int x`. */
    checkTypeAffectation(affectation: Affectation, accept: ValidationAcceptor): void {
        const variable = affectation.variable.ref;
        const recu = typeIncompatible(variable?.type, affectation.valeur);
        if (variable && recu) {
            accept('error', `La variable '${variable.name}' est de type '${variable.type}', mais reçoit une valeur de type '${recu}'.`,
                { node: affectation, property: 'valeur' });
        }
    }

    // ------------------------------------------------------------------ expressions

    /** `loop count { … }` : la condition d'un if / loop doit être booléenne. */
    checkConditionBooleenne(instr: If | Loop, accept: ValidationAcceptor): void {
        const type = typeDe(instr.cond);
        if (type !== undefined && type !== 'bool') {
            accept('error', `La condition doit être booléenne, mais elle est de type '${type}'.`, { node: instr, property: 'cond' });
        }
    }

    /** `1 && true`, `!5` : les opérandes de &&, ||, ^ et ! doivent être booléens. */
    checkOperandesBooleens(expr: LogicBinaryExpr | LogicUnaryExpr, accept: ValidationAcceptor): void {
        const verifier = (operande: Expression, signaler: (message: string) => void) => {
            const type = typeDe(operande);
            if (type !== undefined && type !== 'bool') {
                signaler(`L'opérateur '${expr.op}' attend un booléen, mais reçoit une valeur de type '${type}'.`);
            }
        };
        if (isLogicBinaryExpr(expr)) {
            verifier(expr.left, m => accept('error', m, { node: expr, property: 'left' }));
            verifier(expr.right, m => accept('error', m, { node: expr, property: 'right' }));
        } else {
            verifier(expr.operand, m => accept('error', m, { node: expr, property: 'operand' }));
        }
    }

    /** `"a" + 1`, `-true` : les opérandes de + - * / % doivent être des nombres. */
    checkOperandesNumeriques(expr: ArithBinaryExpr | ArithUnaryExpr, accept: ValidationAcceptor): void {
        const verifier = (operande: Expression, signaler: (message: string) => void) => {
            const type = typeDe(operande);
            if (type !== undefined && !estNumerique(type)) {
                signaler(`L'opérateur '${expr.op}' attend un nombre, mais reçoit une valeur de type '${type}'.`);
            }
        };
        if (isArithBinaryExpr(expr)) {
            verifier(expr.left, m => accept('error', m, { node: expr, property: 'left' }));
            verifier(expr.right, m => accept('error', m, { node: expr, property: 'right' }));
        } else {
            verifier(expr.operand, m => accept('error', m, { node: expr, property: 'operand' }));
        }
    }

    /** `true < 3` (ordre entre nombres seulement), `1 == true` (types différents). */
    checkOperandesComparaison(expr: CompareExpr, accept: ValidationAcceptor): void {
        const gauche = typeDe(expr.left);
        const droite = typeDe(expr.right);
        if (gauche === undefined || droite === undefined) return;
        if (expr.op === '==' || expr.op === '!=') {
            const comparables = gauche !== 'void' && (gauche === droite || (estNumerique(gauche) && estNumerique(droite)));
            if (!comparables) {
                accept('error', `Impossible de comparer une valeur de type '${gauche}' et une valeur de type '${droite}' avec '${expr.op}'.`,
                    { node: expr, property: 'op' });
            }
        } else {
            if (!estNumerique(gauche)) {
                accept('error', `L'opérateur '${expr.op}' attend un nombre, mais reçoit une valeur de type '${gauche}'.`, { node: expr, property: 'left' });
            }
            if (!estNumerique(droite)) {
                accept('error', `L'opérateur '${expr.op}' attend un nombre, mais reçoit une valeur de type '${droite}'.`, { node: expr, property: 'right' });
            }
        }
    }

    // ------------------------------------------------------------------ actions du robot

    /** `Forward true in cm`. */
    checkDistanceNumerique(deplacement: Deplacement, accept: ValidationAcceptor): void {
        const type = typeNonNumerique(deplacement.distance);
        if (type) accept('error', `La distance doit être un nombre, mais elle est de type '${type}'.`, { node: deplacement, property: 'distance' });
    }

    /** `Clock "a"`. */
    checkAngleNumerique(clock: Clock, accept: ValidationAcceptor): void {
        const type = typeNonNumerique(clock.angle);
        if (type) accept('error', `L'angle doit être un nombre, mais il est de type '${type}'.`, { node: clock, property: 'angle' });
    }

    /** `setSpeed(f() mm)` avec `f` void. */
    checkVitesseNumerique(setSpeed: SetSpeed, accept: ValidationAcceptor): void {
        const type = typeNonNumerique(setSpeed.vitesse);
        if (type) accept('error', `La vitesse doit être un nombre, mais elle est de type '${type}'.`, { node: setSpeed, property: 'vitesse' });
    }

    /** `Forward -10` est interdit : le sens est donné par la direction, la distance doit être positive. */
    checkDistancePositive(deplacement: Deplacement, accept: ValidationAcceptor): void {
        const valeur = evaluerConstante(deplacement.distance);
        if (valeur !== undefined && valeur < 0 && deplacement.dir) {
            accept('error',
                `La distance doit être positive : utilisez '${DIRECTION_OPPOSEE[deplacement.dir]} ${-valeur}' au lieu de '${deplacement.dir} ${valeur}'.`,
                { node: deplacement, property: 'distance' });
        }
    }

    /** `setSpeed(-10 mm)` est interdit. */
    checkVitessePositive(setSpeed: SetSpeed, accept: ValidationAcceptor): void {
        const valeur = evaluerConstante(setSpeed.vitesse);
        if (valeur !== undefined && valeur < 0) {
            accept('error', 'La vitesse doit être positive.', { node: setSpeed, property: 'vitesse' });
        }
    }
}

// ====================================================================== typage

export function estNumerique(type: Type | undefined): boolean {
    return type === 'int' || type === 'long' || type === 'double';
}

/**
 * Une valeur de type `source` peut-elle être rangée dans une variable de type `cible` ?
 * - `int` et `long` sont interchangeables (`var int t = getTimestamp()` dans l'exemple du sujet) ;
 * - un `double` accepte un entier, mais un entier refuse un `double` (perte de la partie décimale) ;
 * - rien n'est compatible avec `void`.
 */
export function compatible(cible: Type, source: Type): boolean {
    if (cible === 'void' || source === 'void') return false;
    if (cible === source) return true;
    if (cible === 'double') return estNumerique(source);
    return (cible === 'int' || cible === 'long') && (source === 'int' || source === 'long');
}

/**
 * Type de `expr` s'il est incompatible avec `attendu`, sinon `undefined`.
 * Rien n'est signalé si l'un des deux types est inconnu, ou si `attendu` est `void`
 * (cette erreur-là est déjà signalée par checkVariableNonVoid).
 */
function typeIncompatible(attendu: Type | undefined, expr: Expression | undefined): Type | undefined {
    const recu = typeDe(expr);
    if (!attendu || attendu === 'void' || !recu) return undefined;
    return compatible(attendu, recu) ? undefined : recu;
}

/** Type de `expr` s'il est connu et n'est pas numérique, sinon `undefined`. */
function typeNonNumerique(expr: Expression | undefined): Type | undefined {
    const type = typeDe(expr);
    return type !== undefined && !estNumerique(type) ? type : undefined;
}

/**
 * Type d'une expression, ou `undefined` s'il est inconnu (référence non résolue, opérande mal typé…) :
 * dans ce cas aucune erreur de type n'est signalée, pour ne pas doubler l'erreur d'origine.
 */
export function typeDe(expr: Expression | undefined): Type | undefined {
    if (isBoolLiteral(expr) || isCompareExpr(expr) || isLogicBinaryExpr(expr) || isLogicUnaryExpr(expr)) return 'bool';
    if (isIntLiteral(expr) || isGetDistance(expr)) return 'int';
    if (isLongLiteral(expr) || isGetTimestamp(expr)) return 'long';   // millisecondes, comme millis() en Arduino
    if (isDoubleLiteral(expr)) return 'double';
    if (isStringLiteral(expr)) return 'string';
    if (isVarRef(expr)) return expr.variable.ref?.type;
    if (isAppel(expr)) return expr.fonction.ref?.typeRet;
    if (isArithUnaryExpr(expr)) {
        const type = typeDe(expr.operand);
        return estNumerique(type) ? type : undefined;
    }
    if (isArithBinaryExpr(expr)) {
        const gauche = typeDe(expr.left);
        const droite = typeDe(expr.right);
        if (!estNumerique(gauche) || !estNumerique(droite)) return undefined;
        if (gauche === 'double' || droite === 'double') return 'double';
        if (gauche === 'long' || droite === 'long') return 'long';
        return 'int';
    }
    return undefined;
}

/**
 * Valeur d'une expression numérique constante (`-90`, `10 - 30`, `2 * (3 + 4)`…),
 * ou `undefined` si elle dépend d'une variable, d'un capteur ou d'un appel :
 * dans ce cas le signe n'est connu qu'à l'exécution.
 */
export function evaluerConstante(expr: Expression | undefined): number | undefined {
    if (isIntLiteral(expr) || isLongLiteral(expr) || isDoubleLiteral(expr)) {
        return expr.valeur;
    }
    if (isArithUnaryExpr(expr)) {
        const v = evaluerConstante(expr.operand);
        return v === undefined ? undefined : expr.op === '-' ? -v : v;
    }
    if (isArithBinaryExpr(expr)) {
        const g = evaluerConstante(expr.left);
        const d = evaluerConstante(expr.right);
        if (g === undefined || d === undefined) return undefined;
        switch (expr.op) {
            case '+': return g + d;
            case '-': return g - d;
            case '*': return g * d;
            case '/': return d === 0 ? undefined : g / d;
            case '%': return d === 0 ? undefined : g % d;
        }
    }
    return undefined;
}
