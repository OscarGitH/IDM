grammar SixSeven
import 'Terminals'
import 'robot-types'

// ---------------------------------------------------------------------------
// Syntaxe concrète de RoboML (SixSeven).
// Les anciennes règles générées par xtext2langium sont dans default-xtext2langium/.
// ---------------------------------------------------------------------------

// Un programme = des fonctions + exactement une fonction d'entrée `let void entry()`.
entry Program returns Program:
    (fonctions+=Fonction)*
    'let' 'void' 'entry' '(' ')' entry=Bloc
    (fonctions+=Fonction)*
;

Fonction returns Fonction:
    'let' typeRet=Type name=ID '(' (params+=Param (',' params+=Param)*)? ')' bloc=Bloc
;

Param returns Param:
    ^type=Type name=ID
;

Bloc returns Bloc:
    {Bloc} '{' (instrs+=Instruction)* '}'
;

// ------------------------------- Instructions -------------------------------

Instruction returns Instruction:
    VarDecl | Affectation | If | Loop | Return | Appel | Deplacement | Clock | SetSpeed
;

// var int count = 0
VarDecl returns VarDecl:
    'var' ^type=Type name=ID '=' init=Expression
;

// count = count + 1
Affectation returns Affectation:
    variable=[Variable:ID] '=' valeur=Expression
;

// if cond { ... } else { ... }
If returns If:
    'if' cond=Expression ifBloc=Bloc ('else' elseBloc=Bloc)?
;

// loop cond { ... }
Loop returns Loop:
    'loop' cond=Expression bloc=Bloc
;

Return returns Return:
    {Return} 'return' (valeur=Expression)?
;

// square()   /   f(1, x)
Appel returns Appel:
    fonction=[Fonction:ID] '(' (args+=Expression (',' args+=Expression)*)? ')'
;

// ------------------------------ Actions robot -------------------------------

// Forward 30 in cm   /   Left dist - 25 in mm   (distance positive : vérifié par le validateur)
Deplacement returns Deplacement:
    dir=Direction distance=Expression ('in' unit=UnitDist)?
;

// Clock 90 (sens horaire)   /   Clock -90 (sens anti-horaire)   /   Clock 1.57 in rad
Clock returns Clock:
    'Clock' angle=Expression ('in' unit=UnitDeg)?
;

// setSpeed(150 in mm)   /   setSpeed(200 mm)
SetSpeed returns SetSpeed:
    'setSpeed' '(' vitesse=Expression 'in'? unit=UnitDist ')'
;

// ------------------------------- Expressions --------------------------------
// Priorités (de la plus faible à la plus forte) :
//   ||   ^   &&   comparaisons   + -   * / %   unaires (- + !)   primaires

Expression returns Expression:
    OrExpr
;

OrExpr returns Expression:
    XorExpr ({LogicBinaryExpr.left=current} op='||' right=XorExpr)*
;

XorExpr returns Expression:
    AndExpr ({LogicBinaryExpr.left=current} op='^' right=AndExpr)*
;

AndExpr returns Expression:
    CompareExpr ({LogicBinaryExpr.left=current} op='&&' right=CompareExpr)*
;

CompareExpr returns Expression:
    AddExpr ({CompareExpr.left=current} op=('==' | '!=' | '<=' | '>=' | '<' | '>') right=AddExpr)?
;

AddExpr returns Expression:
    MulExpr ({ArithBinaryExpr.left=current} op=('+' | '-') right=MulExpr)*
;

MulExpr returns Expression:
    UnaryExpr ({ArithBinaryExpr.left=current} op=('*' | '/' | '%') right=UnaryExpr)*
;

UnaryExpr returns Expression:
      {ArithUnaryExpr} op=('-' | '+') operand=UnaryExpr
    | {LogicUnaryExpr} op='!' operand=UnaryExpr
    | PrimaryExpr
;

PrimaryExpr returns Expression:
      '(' Expression ')'
    | DoubleLiteral
    | LongLiteral
    | IntLiteral
    | BoolLiteral
    | StringLiteral
    | GetDistance
    | GetTimestamp
    | Appel
    | VarRef
;

// getDistance() in cm
GetDistance returns GetDistance:
    {GetDistance} 'getDistance' '(' ')' ('in' unit=UnitDist)?
;

GetTimestamp returns GetTimestamp:
    {GetTimestamp} 'getTimestamp' '(' ')'
;

VarRef returns VarRef:
    variable=[Variable:ID]
;

IntLiteral returns IntLiteral:
    valeur=INT
;

// 30000L
LongLiteral returns LongLiteral:
    valeur=LONG
;

DoubleLiteral returns DoubleLiteral:
    valeur=EDouble
;

BoolLiteral returns BoolLiteral:
    {BoolLiteral} (valeur?='true' | 'false')
;

StringLiteral returns StringLiteral:
    valeur=STRING
;

EDouble returns number:
    INT '.' INT
;

// ------------------------- Mots-clés des enums ------------------------------

Type returns Type:
    'int' | 'long' | 'double' | 'bool' | 'string' | 'void'
;

Direction returns Direction:
    'Forward' | 'Backward' | 'Left' | 'Right'
;

UnitDist returns UnitDist:
    'cm' | 'mm'
;

UnitDeg returns UnitDeg:
    'deg' | 'rad'
;
