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

const INDENT = '    ';

const PREFIXE = 'ss_';

const VITESSE_DEFAUT_MMPS = 30;

const CALIBRATION_ROTATION = 0.275;
const CALIBRATION_DISTANCE = 0.5;

const RAMPE_MS = 500;
const ARRET_FIN_MS = 1500;

const DISTANCE_SIMULEE_CM = 5;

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
                `long speedMMPS = ${VITESSE_DEFAUT_MMPS};`,
                'unsigned long debutProgramme = 0;',
                '',
                `const double CALIBRATION_ROTATION = ${CALIBRATION_ROTATION};`,
                `const double CALIBRATION_DISTANCE = ${CALIBRATION_DISTANCE.toFixed(1)};`,
                `const long DISTANCE_SIMULEE_CM = ${DISTANCE_SIMULEE_CM};`,
                '',
                `const unsigned int RAMPE_MS = ${RAMPE_MS};`,
                `const unsigned int ARRET_FIN_MS = ${ARRET_FIN_MS};`,
            ].join('\n'),
            ...this.compileRuntime(),
            ...prototypes,
            ...functions,
            [
                'void setup() {',
                '    TCCR1B = TCCR1B & 0xf8 | 0x01;',
                '    TCCR2B = TCCR2B & 0xf8 | 0x01;',
                '    Omni.PIDEnable(0.31, 0.01, 0, 10);',
                '',
                '    debutProgramme = millis();',
                entry,
                '    Omni.setCarStop();',
                '    Omni.delayMS(ARRET_FIN_MS);',
                '}',
            ].join('\n'),
            'void loop() {}'
        ].filter(Boolean).join('\n\n') + '\n';
    }

    private compileRuntime(): string[] {
        return [[
            'void attendre(unsigned long ms) {',
            '    while (ms > 60000UL) {',
            '        Omni.delayMS(60000U);',
            '        ms -= 60000UL;',
            '    }',
            '    Omni.delayMS(static_cast<unsigned int>(ms));',
            '}',
        ].join('\n'), [
            'void mouvement(int (Omni4WD::*action)(int), double mm) {',
            '    if (mm <= 0 || speedMMPS <= 0) {',
            '        return;',
            '    }',
            '    double vitesse = speedMMPS;',
            '    double palierMs = mm * 1000.0 / vitesse - RAMPE_MS;',
            '    if (palierMs < 0) {',
            '        vitesse = mm * 1000.0 / RAMPE_MS;',
            '        palierMs = 0;',
            '    }',
            '    (Omni.*action)(0);',
            '    Omni.setCarSpeedMMPS(static_cast<int>(vitesse), RAMPE_MS);',
            '    attendre(static_cast<unsigned long>(palierMs));',
            '    Omni.setCarSlow2Stop(RAMPE_MS);',
            '}',
        ].join('\n')];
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
        const texte = String(this.required(node.valeur, 'valeur numérique'));
        return /[.eE]/.test(texte) ? texte : `${texte}.0`;
    }

    visitIntLiteral(node: IntLiteral): string {
        return `${this.required(node.valeur, 'valeur numérique')}`;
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
        return node.unit === 'mm'
            ? '(DISTANCE_SIMULEE_CM * 10L)'
            : 'DISTANCE_SIMULEE_CM';
    }

    visitGetTimestamp(_node: GetTimestamp): string {
        return '((long) (millis() - debutProgramme))';
    }

    visitClock(node: Clock): string {
        const level = this.level;
        const angle = this.nextTemporary('angle');
        const arc = this.nextTemporary('arc');
        const angleInRadians = node.unit === 'rad'
            ? `(${this.render(node.angle)})`
            : `((${this.render(node.angle)}) * PI / 180.0)`;

        return [
            '{',
            `${this.indent(level + 1)}const double ${angle} = ${angleInRadians};`,
            `${this.indent(level + 1)}const double ${arc} = fabs(${angle}) * sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0) * CALIBRATION_ROTATION;`,
            `${this.indent(level + 1)}if (${angle} > 0) {`,
            `${this.indent(level + 2)}mouvement(&Omni4WD::setCarRotateRight, ${arc});`,
            `${this.indent(level + 1)}} else {`,
            `${this.indent(level + 2)}mouvement(&Omni4WD::setCarRotateLeft, ${arc});`,
            `${this.indent(level + 1)}}`,
            `${this.indent(level)}}`
        ].join('\n');
    }

    visitDeplacement(node: Deplacement): string {
        const [method, opposite] = {
            Forward: ['setCarAdvance', 'setCarBackoff'],
            Backward: ['setCarBackoff', 'setCarAdvance'],
            Left: ['setCarLeft', 'setCarRight'],
            Right: ['setCarRight', 'setCarLeft']
        }[node.dir];
        const calibration = node.dir === 'Left' || node.dir === 'Right' ? '' : ' * CALIBRATION_DISTANCE';
        const level = this.level;
        const distance = this.nextTemporary('distance');
        const distanceInMillimeters = node.unit === 'mm'
            ? `(${this.render(node.distance)})`
            : `(10.0 * (${this.render(node.distance)}))`;   // cm par défaut

        return [
            '{',
            `${this.indent(level + 1)}const double ${distance} = ${distanceInMillimeters};`,
            `${this.indent(level + 1)}if (${distance} > 0) {`,
            `${this.indent(level + 2)}mouvement(&Omni4WD::${method}, ${distance}${calibration});`,
            `${this.indent(level + 1)}} else {`,
            `${this.indent(level + 2)}mouvement(&Omni4WD::${opposite}, -${distance}${calibration});`,
            `${this.indent(level + 1)}}`,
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
            case 'int':
                return 'int';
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
