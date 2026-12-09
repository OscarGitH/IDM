// Syntaxe abstraite : interfaces issues du métamodèle (eclipse/robot.ecore).
// Les valeurs des enums sont les mots-clés de la syntaxe concrète
// (correspondance avec les littéraux Ecore indiquée en commentaire).

type Type = 'number' | 'int' | 'long' | 'double' | 'bool' | 'string' | 'void';
// number -> nombre générique (pas d'équivalent Ecore, alias de T_DOUBLE)
// int -> T_INT, long -> T_LONG, double -> T_DOUBLE, bool -> T_BOOL, string -> T_STRING, void -> T_VOID

type Direction = 'Forward' | 'Backward' | 'Left' | 'Right';
// Ecore : VERT (Forward / Backward = distance négative), HORIZ (Right / Left = distance négative)

type UnitDist = 'cm' | 'mm';                  // CM, MM
type UnitDeg = 'deg' | 'rad';                 // DEG, RADIAN
type ArithUnaryOp = '-' | '+';                // NEG, PLUS
type LogicUnaryOp = '!';                      // NOT
type ArithBinaryOp = '+' | '-' | '*' | '/' | '%';          // ADD, SUB, MUL, DIV, MOD
type LogicBinaryOp = '&&' | '||' | '^';                    // AND, OR, XOR
type CompareOp = '==' | '!=' | '<' | '<=' | '>' | '>=';    // EQ, NEQ, LT, LE, GT, GE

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

interface Variable {
	name?: string
	^type?: Type
}

interface Param extends Variable {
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
	cond: Expression   // BoolExpression dans l'Ecore : vérifié par le validateur
	ifBloc: Bloc
	elseBloc?: Bloc
}

interface Loop extends Instruction {
	cond: Expression   // BoolExpression dans l'Ecore : vérifié par le validateur
	bloc: Bloc
}

interface Return extends Instruction {
	valeur?: Expression
}

interface Appel extends Instruction, Expression {
	fonction: @Fonction
	args: Expression[]
}

interface Action extends Instruction {
}

interface Deplacement extends Action {
	dir?: Direction
	distance: Expression
	unit?: UnitDist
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
	operand: Expression   // BoolExpression dans l'Ecore
}

interface ArithBinaryExpr extends Expression {
	op?: ArithBinaryOp
	left: Expression
	right: Expression
}

interface LogicBinaryExpr extends BoolExpression {
	op?: LogicBinaryOp
	left: Expression    // BoolExpression dans l'Ecore
	right: Expression   // BoolExpression dans l'Ecore
}

interface CompareExpr extends BoolExpression {
	op?: CompareOp
	left: Expression
	right: Expression
}
