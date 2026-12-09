
type Type = Type_T_STRING | Type_T_INT | Type_T_BOOL | Type_T_LONG | Type_T_DOUBLE | Type_T_VOID;
type Type_T_STRING = 'T_STRING';
type Type_T_INT = 'T_INT';
type Type_T_BOOL = 'T_BOOL';
type Type_T_LONG = 'T_LONG';
type Type_T_DOUBLE = 'T_DOUBLE';
type Type_T_VOID = 'T_VOID';

type Direction = Direction_HORIZ | Direction_VERT;
type Direction_HORIZ = 'HORIZ';
type Direction_VERT = 'VERT';

type UnitDist = UnitDist_CM | UnitDist_MM;
type UnitDist_CM = 'CM';
type UnitDist_MM = 'MM';

type UnitDeg = UnitDeg_RADIAN | UnitDeg_DEG;
type UnitDeg_RADIAN = 'RADIAN';
type UnitDeg_DEG = 'DEG';

type ArithUnaryOp = ArithUnaryOp_NEG | ArithUnaryOp_PLUS;
type ArithUnaryOp_NEG = 'NEG';
type ArithUnaryOp_PLUS = 'PLUS';

type LogicUnaryOp = LogicUnaryOp_NOT;
type LogicUnaryOp_NOT = 'NOT';

type ArithBinaryOp = ArithBinaryOp_ADD | ArithBinaryOp_SUB | ArithBinaryOp_MUL | ArithBinaryOp_DIV | ArithBinaryOp_MOD;
type ArithBinaryOp_ADD = 'ADD';
type ArithBinaryOp_SUB = 'SUB';
type ArithBinaryOp_MUL = 'MUL';
type ArithBinaryOp_DIV = 'DIV';
type ArithBinaryOp_MOD = 'MOD';

type LogicBinaryOp = LogicBinaryOp_AND | LogicBinaryOp_OR | LogicBinaryOp_XOR;
type LogicBinaryOp_AND = 'AND';
type LogicBinaryOp_OR = 'OR';
type LogicBinaryOp_XOR = 'XOR';

type CompareOp = CompareOp_EQ | CompareOp_NEQ | CompareOp_LT | CompareOp_LE | CompareOp_GT | CompareOp_GE;
type CompareOp_EQ = 'EQ';
type CompareOp_NEQ = 'NEQ';
type CompareOp_LT = 'LT';
type CompareOp_LE = 'LE';
type CompareOp_GT = 'GT';
type CompareOp_GE = 'GE';

interface Program {
	fonctions: Fonction[]
	entry: Bloc
}

interface Fonction {
	name?: string
	typeRet?: Type
	params: Param[]
	bloc: Bloc
}

interface Param extends Variable {
}

interface Variable {
	name?: string
	^type?: Type
}

interface Bloc {
	instrs: Instruction[]
}

interface Instruction {
}

interface Expression {
}

interface BoolExpression extends Expression {
}

interface VarDecl extends Variable, Instruction {
	init: Expression
}

interface Affectation extends Instruction {
	variable: @Variable
	valeur: Expression
}

interface If extends Instruction {
	cond: BoolExpression
	ifBloc: Bloc
	elseBloc?: Bloc
}

interface Loop extends Instruction {
	cond: BoolExpression
	bloc: Bloc
}

interface Return extends Instruction {
	valeur?: Expression
}

interface Appel extends Instruction, Expression {
	fonction: @Fonction
	args: Expression[]
}

interface Deplacement extends Action {
	dir?: Direction
	distance: Expression
	unit?: UnitDist
}

interface Action extends Instruction {
}

interface Clock extends Action {
	angle: Expression
	unit?: UnitDeg
}

interface SetSpeed extends Action {
	vitesse: Expression
	unit?: UnitDist
}

interface GetDistance extends Expression {
	unit?: UnitDist
}

interface GetTimestamp extends Expression {
}

interface VarRef extends Expression {
	variable: @Variable
}

interface IntLiteral extends Expression {
	valeur?: number
}

interface LongLiteral extends Expression {
	valeur?: number
}

interface DoubleLiteral extends Expression {
	valeur?: number
}

interface BoolLiteral extends BoolExpression {
	valeur: boolean
}

interface StringLiteral extends Expression {
	valeur?: string
}

interface ArithUnaryExpr extends Expression {
	op?: ArithUnaryOp
	operand: Expression
}

interface LogicUnaryExpr extends BoolExpression {
	op?: LogicUnaryOp
	operand: BoolExpression
}

interface ArithBinaryExpr extends Expression {
	op?: ArithBinaryOp
	left: Expression
	right: Expression
}

interface LogicBinaryExpr extends BoolExpression {
	op?: LogicBinaryOp
	left: BoolExpression
	right: BoolExpression
}

interface CompareExpr extends BoolExpression {
	op?: CompareOp
	left: Expression
	right: Expression
}

