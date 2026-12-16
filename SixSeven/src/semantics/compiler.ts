import type {
    Action,
    Affectation,
    Appel,
    ArithBinaryExpr,
    ArithUnaryExpr,
    Bloc,
    BoolExpression,
    BoolLiteral,
    Clock,
    CompareExpr,
    Deplacement,
    DoubleLiteral,
    Expression,
    Fonction,
    GetDistance,
    GetTimestamp,
    If,
    Instruction,
    IntLiteral,
    LogicBinaryExpr,
    LogicUnaryExpr,
    LongLiteral,
    Loop,
    Param,
    Program as VisitorProgram,
    Return,
    SetSpeed,
    StringLiteral,
    VarDecl,
    VarRef,
    Variable
} from './six-seven-visitor.js';
import type * as AST from '../language/generated/ast.js';
import { isProgram, type SixSevenVisitor } from './six-seven-visitor.js';
import { typeDe } from '../language/six-seven-validator.js';

// Compilateur SixSeven -> Arduino (robot Omni4WD du sujet, voir compiler/Arduino Example).
// La sémantique est la même que celle de l'interpréteur (docs/PART_3_INTERPRETEUR.md) :
//   - distances en cm par défaut, angles en degrés par défaut, Clock > 0 = sens horaire ;
//   - une distance négative va dans l'autre sens ; durée d'un déplacement = distance / vitesse ;
//   - `entry` est exécuté UNE fois (dans setup()) ; getTimestamp() = ms depuis le début du programme ;
//   - int et long SixSeven -> long Arduino (un int Arduino fait 16 bits : déborde à 32767).

const INDENT = '    ';

/** Préfixe des noms venant du programme : évite les conflits avec Arduino et C++ (setup, delay, Omni, new...). */
const PREFIXE = 'ss_';

/** Vitesse par défaut, comme celle du simulateur (BaseScene). */
const VITESSE_DEFAUT_MMPS = 30;

/**
 * Calibration mesurée sur le robot (14/12, square à 150 mm/s) : les durées calculées avec le modèle de Omni4WD
 * ne donnent pas les bons mouvements (empattement réel ~21 cm au lieu des 30 cm supposés, glissement des roues
 * mecanum, régulation PID). On multiplie donc chaque durée par un facteur mesuré :
 *   - rotation : `Clock 90` tournait de ~240° sans correction (180° avec 0,75)  -> 90 / 240 = 0,375 ;
 *   - avant / arrière : `Forward 30 in cm` parcourait ~15 cm                    -> 300 / 150 = 2 ;
 *   - côté : pas encore mesuré, on suppose le même facteur qu'en ligne droite.
 * Pour réajuster : nouvelle valeur = ancienne × voulu / mesuré.
 */
const CALIBRATION_ROTATION = 0.375;
const CALIBRATION_DISTANCE = 2.0;
const CALIBRATION_LATERAL = 2.0;

/** Portée du capteur, en mm : sans écho, ou au-delà, il renvoie cette valeur (comme le simulateur, Robot.PORTEE_CAPTEUR). */
const PORTEE_CAPTEUR_MM = 4000;

export class ArduinoCompiler implements SixSevenVisitor {
    private temporaryIndex = 0;
    private level = 0;

    compile(program: AST.Program): string {
        this.temporaryIndex = 0;
        if (!isProgram(program)) {
            throw new Error('Le visiteur Langium n’est pas disponible sur ce programme.');
        }
        return this.visitAtLevel(program, 0);
    }

    visitProgram(node: VisitorProgram): string {
        const prototypes = node.fonctions.map(fonction => this.compileFunctionPrototype(fonction));
        const functions = node.fonctions.map(fonction => this.visitAtLevel(fonction, 0));
        const entry = this.visitAtLevel(node.entry, 1);

        return [
            [
                '#include <math.h>',
                '#include <PinChangeInt.h>',
                '#include <PinChangeIntConfig.h>',
                '#include <EEPROM.h>',
                '#define _NAMIKI_MOTOR',
                '#include <fuzzy_table.h>',
                '#include <PID_Beta6.h>',
                '#include <MotorWheel.h>',
                '#include <Omni4WD.h>',
            ].join('\n'),
            [
                'irqISR(irq1, isr1);',
                'MotorWheel wheel1(3, 2, 4, 5, &irq1);',
                'irqISR(irq2, isr2);',
                'MotorWheel wheel2(11, 12, 14, 15, &irq2);',
                'irqISR(irq3, isr3);',
                'MotorWheel wheel3(9, 8, 16, 17, &irq3);',
                'irqISR(irq4, isr4);',
                'MotorWheel wheel4(10, 7, 18, 19, &irq4);',
                '',
                'Omni4WD Omni(&wheel1, &wheel2, &wheel3, &wheel4);',
                '',
                `long speedMMPS = ${VITESSE_DEFAUT_MMPS};          // setSpeed`,
                'unsigned long debutProgramme = 0; // getTimestamp() compte depuis le début de entry',
                '',
                '// Calibration mesurée sur le robot : facteurs appliqués aux durées des mouvements.',
                '// Pour réajuster : nouvelle valeur = ancienne × voulu / mesuré (voir docs/PART_3_COMPILATEUR.md).',
                `const double CALIBRATION_ROTATION = ${CALIBRATION_ROTATION};  // Clock 90 tournait de ~240°`,
                `const double CALIBRATION_DISTANCE = ${CALIBRATION_DISTANCE.toFixed(1)};    // Forward 30 cm parcourait ~15 cm`,
                `const double CALIBRATION_LATERAL = ${CALIBRATION_LATERAL.toFixed(1)};     // Left / Right : non mesuré`,
            ].join('\n'),
            ...this.compileRuntime(),
            ...prototypes,
            ...functions,
            [
                '// entry : exécuté une seule fois (loop() est rappelée à l\'infini par l\'Arduino)',
                'void setup() {',
                '    TCCR1B = TCCR1B & 0xf8 | 0x01;',
                '    TCCR2B = TCCR2B & 0xf8 | 0x01;',
                '    Omni.PIDEnable(0.31, 0.01, 0, 10);',
                '    pinMode(ULTRASON_TRIG, OUTPUT);',
                '    pinMode(ULTRASON_ECHO, INPUT);',
                '',
                '    debutProgramme = millis();',
                entry,
                '    Omni.setCarStop();',
                '}',
            ].join('\n'),
            'void loop() {\n    // rien : le programme est terminé\n}'
        ].filter(Boolean).join('\n\n') + '\n';
    }

    /** Fonctions d'aide utilisées par le code généré : attente avec régulation PID, capteur à ultrasons. */
    private compileRuntime(): string[] {
        return [
            [
                '// Attente pendant que les moteurs tournent. Omni.delayMS (et pas delay) : c\'est lui qui appelle',
                '// PIDRegulate(), sans quoi la vitesse demandée n\'est jamais appliquée aux roues.',
                '// delayMS prend un unsigned int (16 bits) : on découpe les longues attentes.',
                'void attendre(unsigned long ms) {',
                '    while (ms > 60000UL) {',
                '        Omni.delayMS(60000U);',
                '        ms -= 60000UL;',
                '    }',
                '    Omni.delayMS(static_cast<unsigned int>(ms));',
                '}',
            ].join('\n'),
            [
                '// Capteur à ultrasons, à l\'avant du robot.',
                '// TODO : modèle et broches à confirmer avec l\'enseignant. Écrit pour un capteur à deux broches',
                '// (trigger / echo, type HC-SR04) ; seules les constantes et lireDistanceMM() sont à adapter.',
                'const int ULTRASON_TRIG = 6;',
                'const int ULTRASON_ECHO = 13;',
                'const unsigned long ULTRASON_TIMEOUT_US = 30000UL; // ~5 m aller-retour',
                '',
                '// Distance en mm jusqu\'au premier obstacle devant le robot',
                `// (${PORTEE_CAPTEUR_MM} mm, la portée, s'il n'y a pas d'écho ou plus loin : comme le simulateur).`,
                'double lireDistanceMM() {',
                '    digitalWrite(ULTRASON_TRIG, LOW);',
                '    delayMicroseconds(2);',
                '    digitalWrite(ULTRASON_TRIG, HIGH);',
                '    delayMicroseconds(10);',
                '    digitalWrite(ULTRASON_TRIG, LOW);',
                '    unsigned long duree = pulseIn(ULTRASON_ECHO, HIGH, ULTRASON_TIMEOUT_US);',
                '    double distance = duree * 0.343 / 2.0; // son : 0,343 mm/µs, aller-retour',
                `    if (duree == 0 || distance > ${PORTEE_CAPTEUR_MM}.0) return ${PORTEE_CAPTEUR_MM}.0;`,
                '    return distance;',
                '}',
            ].join('\n'),
        ];
    }

    visitBloc(node: Bloc): string {
        return node.instrs.map(instruction => {
            const code = this.visitAtLevel(instruction, this.level);
            // un appel de fonction est une expression : utilisé comme instruction, il lui faut un `;`
            const fin = instruction.$type === 'Appel' ? ';' : '';
            return `${this.indent(this.level)}${code}${fin}`;
        }).join('\n');
    }

    visitFonction(node: Fonction): string {
        const signature = `${this.compileType(node.typeRet)} ${this.nom(node.name)}(${node.params.map(param => this.visitParam(param)).join(', ')})`;
        return `${signature} {\n${this.visitAtLevel(node.bloc, 1)}\n}`;
    }

    visitParam(node: Param): string {
        return `${this.compileType(node.type)} ${this.nom(node.name)}`;
    }

    visitInstruction(node: Instruction): string {
        return this.render(node);
    }

    visitAction(node: Action): string {
        return this.render(node);
    }

    visitExpression(node: Expression): string {
        return this.render(node);
    }

    visitBoolExpression(node: BoolExpression): string {
        return this.render(node);
    }

    visitVariable(node: Variable): string {
        return this.render(node);
    }

    visitAffectation(node: Affectation): string {
        return `${this.nom(node.variable.$refText)} = ${this.render(node.valeur)};`;
    }

    visitAppel(node: Appel): string {
        return `${this.nom(node.fonction.$refText)}(${node.args.map(argument => this.render(argument)).join(', ')})`;
    }

    visitArithBinaryExpr(node: ArithBinaryExpr): string {
        const left = this.render(node.left);
        const right = this.render(node.right);
        // `%` n'existe pas en C++ pour les double : fmod
        if (node.op === '%' && (this.estDouble(node.left) || this.estDouble(node.right))) {
            return `fmod(${left}, ${right})`;
        }
        return `((${left}) ${node.op} (${right}))`;
    }

    visitArithUnaryExpr(node: ArithUnaryExpr): string {
        return `(${node.op}(${this.render(node.operand)}))`;
    }

    visitBoolLiteral(node: BoolLiteral): string {
        return node.valeur ? 'true' : 'false';
    }

    visitCompareExpr(node: CompareExpr): string {
        return `((${this.render(node.left)}) ${node.op} (${this.render(node.right)}))`;
    }

    visitLogicBinaryExpr(node: LogicBinaryExpr): string {
        const operator = node.op === '^' ? '!=' : node.op;
        return `((${this.render(node.left)}) ${operator} (${this.render(node.right)}))`;
    }

    visitLogicUnaryExpr(node: LogicUnaryExpr): string {
        return `(${node.op}(${this.render(node.operand)}))`;
    }

    visitDoubleLiteral(node: DoubleLiteral): string {
        // `1.0` est lu 1 par Langium : sans le `.0`, C++ en ferait un entier et 1.0 / 2 vaudrait 0
        const texte = String(this.required(node.valeur, 'valeur numérique'));
        return /[.eE]/.test(texte) ? texte : `${texte}.0`;
    }

    visitIntLiteral(node: IntLiteral): string {
        // suffixe L : les calculs se font en long (32 bits), pas en int Arduino (16 bits)
        return `${this.required(node.valeur, 'valeur numérique')}L`;
    }

    visitLongLiteral(node: LongLiteral): string {
        return `${this.required(node.valeur, 'valeur numérique')}L`;
    }

    visitStringLiteral(node: StringLiteral): string {
        return JSON.stringify(this.required(node.valeur, 'chaîne de caractères'));
    }

    visitVarRef(node: VarRef): string {
        return this.nom(node.variable.$refText);
    }

    visitGetDistance(node: GetDistance): string {
        // arrondi à l'entier, en cm par défaut (comme l'interpréteur)
        return node.unit === 'mm' ? 'lround(lireDistanceMM())' : 'lround(lireDistanceMM() / 10.0)';
    }

    visitGetTimestamp(_node: GetTimestamp): string {
        return '((long) (millis() - debutProgramme))';
    }

    visitClock(node: Clock): string {
        const level = this.level;
        const angle = this.nextTemporary('angle');
        const angleInRadians = node.unit === 'rad'
            ? `(${this.render(node.angle)})`
            : `((${this.render(node.angle)}) * PI / 180.0)`;

        // Omni4WD fait tourner les roues à speedMMPS sur un cercle de rayon sqrt(2) * empattement / 2 :
        // la rotation dure angle * rayon / vitesse, corrigée par la calibration mesurée sur le robot.
        return [
            '{',
            `${this.indent(level + 1)}const double ${angle} = ${angleInRadians};`,
            `${this.indent(level + 1)}if (${angle} != 0 && speedMMPS > 0) {`,
            `${this.indent(level + 2)}if (${angle} > 0) {`,
            `${this.indent(level + 3)}Omni.setCarRotateRight(static_cast<int>(speedMMPS));`,
            `${this.indent(level + 2)}} else {`,
            `${this.indent(level + 3)}Omni.setCarRotateLeft(static_cast<int>(speedMMPS));`,
            `${this.indent(level + 2)}}`,
            `${this.indent(level + 2)}const double rotationRadius = sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0);`,
            `${this.indent(level + 2)}attendre(static_cast<unsigned long>(fabs(${angle}) * rotationRadius * 1000.0 / speedMMPS * CALIBRATION_ROTATION));`,
            `${this.indent(level + 1)}}`,
            `${this.indent(level + 1)}Omni.setCarStop();`,
            `${this.indent(level)}}`
        ].join('\n');
    }

    visitDeplacement(node: Deplacement): string {
        // sens demandé, et sens opposé pour une distance négative (calculée à l'exécution)
        const [method, opposite] = {
            Forward: ['setCarAdvance', 'setCarBackoff'],
            Backward: ['setCarBackoff', 'setCarAdvance'],
            Left: ['setCarLeft', 'setCarRight'],
            Right: ['setCarRight', 'setCarLeft']
        }[node.dir];
        const calibration = node.dir === 'Left' || node.dir === 'Right' ? 'CALIBRATION_LATERAL' : 'CALIBRATION_DISTANCE';
        const level = this.level;
        const distance = this.nextTemporary('distance');
        const distanceInMillimeters = node.unit === 'mm'
            ? `(${this.render(node.distance)})`
            : `(10.0 * (${this.render(node.distance)}))`;   // cm par défaut

        return [
            '{',
            `${this.indent(level + 1)}const double ${distance} = ${distanceInMillimeters};`,
            `${this.indent(level + 1)}if (${distance} != 0 && speedMMPS > 0) {`,
            `${this.indent(level + 2)}if (${distance} > 0) {`,
            `${this.indent(level + 3)}Omni.${method}(static_cast<int>(speedMMPS));`,
            `${this.indent(level + 2)}} else {`,
            `${this.indent(level + 3)}Omni.${opposite}(static_cast<int>(speedMMPS));`,
            `${this.indent(level + 2)}}`,
            `${this.indent(level + 2)}attendre(static_cast<unsigned long>(fabs(${distance}) * 1000.0 / speedMMPS * ${calibration}));`,
            `${this.indent(level + 1)}}`,
            `${this.indent(level + 1)}Omni.setCarStop();`,
            `${this.indent(level)}}`
        ].join('\n');
    }

    visitSetSpeed(node: SetSpeed): string {
        const value = this.render(node.vitesse);
        return `speedMMPS = ${node.unit === 'cm' ? `(10.0 * (${value}))` : `(${value})`};`;
    }

    visitIf(node: If): string {
        const level = this.level;
        const ifBlock = `if (${this.render(node.cond)}) {\n${this.visitAtLevel(node.ifBloc, level + 1)}\n${this.indent(level)}}`;
        if (!node.elseBloc) {
            return ifBlock;
        }
        return `${ifBlock} else {\n${this.visitAtLevel(node.elseBloc, level + 1)}\n${this.indent(level)}}`;
    }

    visitLoop(node: Loop): string {
        const level = this.level;
        return `while (${this.render(node.cond)}) {\n${this.visitAtLevel(node.bloc, level + 1)}\n${this.indent(level)}}`;
    }

    visitReturn(node: Return): string {
        return node.valeur
            ? `return ${this.render(node.valeur)};`
            : 'return;';
    }

    visitVarDecl(node: VarDecl): string {
        return `${this.compileType(this.required(node.type, 'type de variable'))} ${this.nom(node.name)} = ${this.render(node.init)};`;
    }

    private compileFunctionPrototype(node: Fonction): string {
        const parameters = node.params.map(param => this.visitParam(param)).join(', ');
        return `${this.compileType(node.typeRet)} ${this.nom(node.name)}(${parameters});`;
    }

    private compileType(type: string): string {
        switch (type) {
            case 'bool':
                return 'bool';
            case 'double':
                return 'double';
            case 'int':      // un int Arduino fait 16 bits : getTimestamp() ou 60000 n'y tiennent pas
            case 'long':
                return 'long';
            case 'string':
                return 'String';
            case 'void':
                return 'void';
            default:
                throw new Error(`Type non pris en charge : ${type}`);
        }
    }

    /** Nom C++ d'une fonction, d'un paramètre ou d'une variable du programme (`^` d'échappement Langium retiré). */
    private nom(name: string | undefined): string {
        return PREFIXE + this.required(name, 'nom').replace(/^\^/, '');
    }

    private estDouble(node: Expression): boolean {
        return typeDe(node as unknown as AST.Expression) === 'double';
    }

    private render(node: { accept(visitor: SixSevenVisitor): unknown }): string {
        return String(node.accept(this));
    }

    private visitAtLevel(node: { accept(visitor: SixSevenVisitor): unknown }, level: number): string {
        const previousLevel = this.level;
        this.level = level;
        try {
            return this.render(node);
        } finally {
            this.level = previousLevel;
        }
    }

    private nextTemporary(prefix: string): string {
        return `_${prefix}${this.temporaryIndex++}`;
    }

    private indent(level: number): string {
        return INDENT.repeat(level);
    }

    private required<T>(value: T | undefined, description: string): T {
        if (value === undefined) {
            throw new Error(`Valeur manquante dans l'AST : ${description}.`);
        }
        return value;
    }
}

export function compileToArduino(program: AST.Program): string {
    return new ArduinoCompiler().compile(program);
}
