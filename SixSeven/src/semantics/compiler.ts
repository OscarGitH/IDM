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
import type { Program } from '../language/generated/ast.js';
import { isProgram, type SixSevenVisitor } from './six-seven-visitor.js';

const INDENT = '    ';
const DEGREES_TO_RADIANS = 0.0175;

export class ArduinoCompiler implements SixSevenVisitor {
    private temporaryIndex = 0;
    private level = 0;

    compile(program: Program): string {
        this.temporaryIndex = 0;
        if (!isProgram(program)) {
            throw new Error('Le visiteur Langium n’est pas disponible sur ce programme.');
        }
        return this.visitAtLevel(program, 0);
    }

    visitProgram(node: VisitorProgram): string {
        const prototypes = node.fonctions.map(fonction => this.compileFunctionPrototype(fonction));
        const functions = node.fonctions.map(fonction => this.visitAtLevel(fonction, 0));
        const entry = `void loop() {\n${this.visitAtLevel(node.entry, 1)}\n}`;

        return [
            '#include <math.h>',
            '#include <PinChangeInt.h>',
            '#include <PinChangeIntConfig.h>',
            '#include <EEPROM.h>',
            '#define _NAMIKI_MOTOR',
            '#include <fuzzy_table.h>',
            '#include <PID_Beta6.h>',
            '#include <MotorWheel.h>',
            '#include <Omni4WD.h>',
            '',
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
            'long speedMMPS = 100;',
            '',
            'void setup() {',
            '    TCCR1B = TCCR1B & 0xf8 | 0x01;',
            '    TCCR2B = TCCR2B & 0xf8 | 0x01;',
            '    Omni.PIDEnable(0.31, 0.01, 0, 10);',
            '}',
            ...prototypes,
            ...functions,
            entry
        ].filter(Boolean).join('\n\n') + '\n';
    }

    visitBloc(node: Bloc): string {
        return node.instrs.map(instruction =>
            `${this.indent(this.level)}${this.visitAtLevel(instruction, this.level)}`
        ).join('\n');
    }

    visitFonction(node: Fonction): string {
        const signature = `${this.compileType(node.typeRet)} ${this.required(node.name, 'nom de fonction')}(${node.params.map(param => this.visitParam(param)).join(', ')})`;
        return `${signature} {\n${this.visitAtLevel(node.bloc, 1)}\n}`;
    }

    visitParam(node: Param): string {
        return `${this.compileType(node.type)} ${this.required(node.name, 'nom de paramètre')}`;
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
        return `${this.required(node.variable.$refText, 'variable affectée')} = ${this.render(node.valeur)};`;
    }

    visitAppel(node: Appel): string {
        const name = this.required(node.fonction.$refText, 'fonction appelée');
        return `${name}(${node.args.map(argument => this.render(argument)).join(', ')})`;
    }

    visitArithBinaryExpr(node: ArithBinaryExpr): string {
        return `((${this.render(node.left)}) ${node.op} (${this.render(node.right)}))`;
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
        return String(this.required(node.valeur, 'valeur numérique'));
    }

    visitIntLiteral(node: IntLiteral): string {
        return String(this.required(node.valeur, 'valeur numérique'));
    }

    visitLongLiteral(node: LongLiteral): string {
        return String(this.required(node.valeur, 'valeur numérique'));
    }

    visitStringLiteral(node: StringLiteral): string {
        return JSON.stringify(this.required(node.valeur, 'chaîne de caractères'));
    }

    visitVarRef(node: VarRef): string {
        return this.required(node.variable.$refText, 'variable référencée');
    }

    visitGetDistance(_node: GetDistance): string {
        // throw new Error("La compilation de getDistance() n'est pas encore prise en charge.");
        return '// La compilation de getDistance() n\'est pas encore prise en charge';
    }

    visitGetTimestamp(_node: GetTimestamp): string {
        return 'millis()';
    }

    visitClock(node: Clock): string {
        const level = this.level;
        const angle = this.nextTemporary('angle');
        const angleMultiplier = node.unit === 'rad' ? 1 : DEGREES_TO_RADIANS;
        const angleInRadians = angleMultiplier === 1
            ? `(${this.render(node.angle)})`
            : `(${DEGREES_TO_RADIANS} * (${this.render(node.angle)}))`;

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
            `${this.indent(level + 2)}delay(static_cast<unsigned long>(fabs(${angle}) * rotationRadius * 1000.0 / speedMMPS));`,
            `${this.indent(level + 1)}}`,
            `${this.indent(level + 1)}Omni.setCarStop();`,
            `${this.indent(level)}}`
        ].join('\n');
    }

    visitDeplacement(node: Deplacement): string {
        const method = {
            Forward: 'setCarAdvance',
            Backward: 'setCarBackoff',
            Left: 'setCarLeft',
            Right: 'setCarRight'
        }[node.dir];
        const level = this.level;
        const distance = this.nextTemporary('distance');
        const distanceInMillimeters = node.unit === 'cm'
            ? `(10.0 * (${this.render(node.distance)}))`
            : `(${this.render(node.distance)})`;

        return [
            '{',
            `${this.indent(level + 1)}const double ${distance} = ${distanceInMillimeters};`,
            `${this.indent(level + 1)}if (${distance} > 0 && speedMMPS > 0) {`,
            `${this.indent(level + 2)}Omni.${method}(static_cast<int>(speedMMPS));`,
            `${this.indent(level + 2)}delay(static_cast<unsigned long>(${distance} * 1000.0 / speedMMPS));`,
            `${this.indent(level + 1)}}`,
            `${this.indent(level + 1)}Omni.setCarStop();`,
            `${this.indent(level)}}`
        ].join('\n');
    }

    visitSetSpeed(node: SetSpeed): string {
        const multiplier = node.unit === 'cm' ? 10 : 1;
        const value = this.render(node.vitesse);
        return `speedMMPS = ${multiplier === 1 ? `(${value})` : `(10.0 * (${value}))`};`;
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
        return `${this.compileType(this.required(node.type, 'type de variable'))} ${this.required(node.name, 'nom de variable')} = ${this.render(node.init)};`;
    }

    private compileFunctionPrototype(node: Fonction): string {
        const parameters = node.params.map(param => this.visitParam(param)).join(', ');
        return `${this.compileType(node.typeRet)} ${this.required(node.name, 'nom de fonction')}(${parameters});`;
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

export function compileToArduino(program: Program): string {
    return new ArduinoCompiler().compile(program);
}
