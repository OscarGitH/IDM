import type { ValidationChecks } from 'langium';
import type { SixSevenAstType } from './generated/ast.js';
import type { SixSevenServices } from './six-seven-module.js';

/**
 * Register custom validation checks.
 */
export function registerValidationChecks(services: SixSevenServices) {
    const registry = services.validation.ValidationRegistry;
    const validator = services.validation.SixSevenValidator;
    const checks: ValidationChecks<SixSevenAstType> = {
        // TODO : ajouter 2-3 règles de validation (partie 2)
    };
    registry.register(checks, validator);
}

/**
 * Implementation of custom validations.
 */
export class SixSevenValidator {
}
