grammar SixSeven
import 'Terminals'
import 'robot-types'

entry Program returns Program:
    'Program' '{' ('fonctions' '{' fonctions+=Fonction  ("," fonctions+=Fonction  )* '}' )? 'entry' entry=Bloc  '}'  
;

Instruction returns Instruction:
    VarDecl | Affectation | If | Loop | Return | Appel | Deplacement | Clock | SetSpeed 
;

Expression returns Expression:
    Appel | GetDistance | GetTimestamp | VarRef | IntLiteral | LongLiteral | DoubleLiteral | BoolLiteral | StringLiteral | ArithUnaryExpr | LogicUnaryExpr | ArithBinaryExpr | LogicBinaryExpr | CompareExpr 
;

Variable returns Variable:
    Param | VarDecl 
;

BoolExpression returns BoolExpression:
    BoolLiteral | LogicUnaryExpr | LogicBinaryExpr | CompareExpr 
;

Fonction returns Fonction:
    'Fonction' '{' ('name' name=EString  )? ('typeRet' typeRet=Type  )? ('params' '{' params+=Param  ("," params+=Param  )* '}' )? 'bloc' bloc=Bloc  '}'  
;

Bloc returns Bloc:
    {Bloc} 'Bloc' '{' ('instrs' '{' instrs+=Instruction  ("," instrs+=Instruction  )* '}' )? '}'  
;

EString returns string:
    STRING | ID 
;

Type returns Type:
    Type_T_STRING | Type_T_INT | Type_T_BOOL | Type_T_LONG | Type_T_DOUBLE | Type_T_VOID
;
Type_T_STRING returns Type_T_STRING: 'T_STRING' ;
Type_T_INT returns Type_T_INT: 'T_INT' ;
Type_T_BOOL returns Type_T_BOOL: 'T_BOOL' ;
Type_T_LONG returns Type_T_LONG: 'T_LONG' ;
Type_T_DOUBLE returns Type_T_DOUBLE: 'T_DOUBLE' ;
Type_T_VOID returns Type_T_VOID: 'T_VOID' ;

Param returns Param:
    {Param} 'Param' '{' ('name' name=EString  )? ('type' ^type=Type  )? '}'  
;

VarDecl returns VarDecl:
    'VarDecl' '{' ('name' name=EString  )? ('type' ^type=Type  )? 'init' init=Expression  '}'  
;

Affectation returns Affectation:
    'Affectation' '{' 'variable' variable=[Variable:EString ] 'valeur' valeur=Expression  '}'  
;

If returns If:
    'If' '{' 'cond' cond=BoolExpression  'ifBloc' ifBloc=Bloc  ('elseBloc' elseBloc=Bloc  )? '}'  
;

Loop returns Loop:
    'Loop' '{' 'cond' cond=BoolExpression  'bloc' bloc=Bloc  '}'  
;

Return returns Return:
    {Return} 'Return' '{' ('valeur' valeur=Expression  )? '}'  
;

Appel returns Appel:
    'Appel' '{' 'fonction' fonction=[Fonction:EString ] ('args' '{' args+=Expression  ("," args+=Expression  )* '}' )? '}'  
;

Deplacement returns Deplacement:
    'Deplacement' '{' ('dir' dir=Direction  )? ('unit' unit=UnitDist  )? 'distance' distance=Expression  '}'  
;

Clock returns Clock:
    'Clock' '{' ('unit' unit=UnitDeg  )? 'angle' angle=Expression  '}'  
;

SetSpeed returns SetSpeed:
    'SetSpeed' '{' ('unit' unit=UnitDist  )? 'vitesse' vitesse=Expression  '}'  
;

GetDistance returns GetDistance:
    {GetDistance} 'GetDistance' '{' ('unit' unit=UnitDist  )? '}'  
;

GetTimestamp returns GetTimestamp:
    {GetTimestamp} 'GetTimestamp'  
;

VarRef returns VarRef:
    'VarRef' '{' 'variable' variable=[Variable:EString ] '}'  
;

IntLiteral returns IntLiteral:
    {IntLiteral} 'IntLiteral' '{' ('valeur' valeur=EInt  )? '}'  
;

LongLiteral returns LongLiteral:
    {LongLiteral} 'LongLiteral' '{' ('valeur' valeur=ELong  )? '}'  
;

DoubleLiteral returns DoubleLiteral:
    {DoubleLiteral} 'DoubleLiteral' '{' ('valeur' valeur=EDouble  )? '}'  
;

BoolLiteral returns BoolLiteral:
    {BoolLiteral} (valeur?='valeur' )? 'BoolLiteral'  
;

StringLiteral returns StringLiteral:
    {StringLiteral} 'StringLiteral' '{' ('valeur' valeur=EString  )? '}'  
;

ArithUnaryExpr returns ArithUnaryExpr:
    'ArithUnaryExpr' '{' ('op' op=ArithUnaryOp  )? 'operand' operand=Expression  '}'  
;

LogicUnaryExpr returns LogicUnaryExpr:
    'LogicUnaryExpr' '{' ('op' op=LogicUnaryOp  )? 'operand' operand=BoolExpression  '}'  
;

ArithBinaryExpr returns ArithBinaryExpr:
    'ArithBinaryExpr' '{' ('op' op=ArithBinaryOp  )? 'left' left=Expression  'right' right=Expression  '}'  
;

LogicBinaryExpr returns LogicBinaryExpr:
    'LogicBinaryExpr' '{' ('op' op=LogicBinaryOp  )? 'left' left=BoolExpression  'right' right=BoolExpression  '}'  
;

CompareExpr returns CompareExpr:
    'CompareExpr' '{' ('op' op=CompareOp  )? 'left' left=Expression  'right' right=Expression  '}'  
;

UnitDist returns UnitDist:
    UnitDist_CM | UnitDist_MM
;
UnitDist_CM returns UnitDist_CM: 'CM' ;
UnitDist_MM returns UnitDist_MM: 'MM' ;

EInt returns number:
    '-'? INT  
;

ELong returns number:
    '-'? INT  
;

EDouble returns number:
    '-'? INT? '.' INT (('E' | 'e' )'-'? INT )?  
;

EBoolean returns boolean:
    'true' | 'false' 
;

ArithUnaryOp returns ArithUnaryOp:
    ArithUnaryOp_NEG | ArithUnaryOp_PLUS
;
ArithUnaryOp_NEG returns ArithUnaryOp_NEG: 'NEG' ;
ArithUnaryOp_PLUS returns ArithUnaryOp_PLUS: 'PLUS' ;

LogicUnaryOp returns LogicUnaryOp:
    LogicUnaryOp_NOT
;
LogicUnaryOp_NOT returns LogicUnaryOp_NOT: 'NOT' ;

ArithBinaryOp returns ArithBinaryOp:
    ArithBinaryOp_ADD | ArithBinaryOp_SUB | ArithBinaryOp_MUL | ArithBinaryOp_DIV | ArithBinaryOp_MOD
;
ArithBinaryOp_ADD returns ArithBinaryOp_ADD: 'ADD' ;
ArithBinaryOp_SUB returns ArithBinaryOp_SUB: 'SUB' ;
ArithBinaryOp_MUL returns ArithBinaryOp_MUL: 'MUL' ;
ArithBinaryOp_DIV returns ArithBinaryOp_DIV: 'DIV' ;
ArithBinaryOp_MOD returns ArithBinaryOp_MOD: 'MOD' ;

LogicBinaryOp returns LogicBinaryOp:
    LogicBinaryOp_AND | LogicBinaryOp_OR | LogicBinaryOp_XOR
;
LogicBinaryOp_AND returns LogicBinaryOp_AND: 'AND' ;
LogicBinaryOp_OR returns LogicBinaryOp_OR: 'OR' ;
LogicBinaryOp_XOR returns LogicBinaryOp_XOR: 'XOR' ;

CompareOp returns CompareOp:
    CompareOp_EQ | CompareOp_NEQ | CompareOp_LT | CompareOp_LE | CompareOp_GT | CompareOp_GE
;
CompareOp_EQ returns CompareOp_EQ: 'EQ' ;
CompareOp_NEQ returns CompareOp_NEQ: 'NEQ' ;
CompareOp_LT returns CompareOp_LT: 'LT' ;
CompareOp_LE returns CompareOp_LE: 'LE' ;
CompareOp_GT returns CompareOp_GT: 'GT' ;
CompareOp_GE returns CompareOp_GE: 'GE' ;

Direction returns Direction:
    Direction_HORIZ | Direction_VERT
;
Direction_HORIZ returns Direction_HORIZ: 'HORIZ' ;
Direction_VERT returns Direction_VERT: 'VERT' ;

UnitDeg returns UnitDeg:
    UnitDeg_RADIAN | UnitDeg_DEG
;
UnitDeg_RADIAN returns UnitDeg_RADIAN: 'RADIAN' ;
UnitDeg_DEG returns UnitDeg_DEG: 'DEG' ;

