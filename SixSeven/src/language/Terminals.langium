terminal ID returns string: /\^?[a-zA-Z_][a-zA-Z_0-9]*/;
// LONG avant INT : le lexer prend le premier terminal qui correspond, sinon 30000L serait lu INT + ID
terminal LONG returns number: /[0-9]+[lL]/;   // 30000L (converti par SixSevenValueConverter)
terminal INT returns number: /[0-9]+/;
terminal STRING returns string: /"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/;

hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\//;
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/;
hidden terminal WS: /\s+/;
