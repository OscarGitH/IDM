import { DefaultValueConverter, type CstNode, type GrammarAST, type ValueType } from 'langium';

/**
 * Convertit le texte des terminaux en valeurs.
 * Langium sait convertir INT (`Number("123")`), mais pas `30000L` : on retire le suffixe L.
 */
export class SixSevenValueConverter extends DefaultValueConverter {

    protected override runConverter(rule: GrammarAST.AbstractRule, input: string, cstNode: CstNode): ValueType {
        if (rule.name === 'LONG') {
            return Number(input.slice(0, -1));
        }
        return super.runConverter(rule, input, cstNode);
    }
}
