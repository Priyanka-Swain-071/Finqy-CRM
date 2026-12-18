import { FormControl } from '@angular/forms';
import { evaluatePasswordStrength, strongPasswordValidator } from './password.utils';

describe('password.utils', () => {
  it('should reject weak passwords and report missing rules', () => {
    const weak = evaluatePasswordStrength('abc');
    expect(weak.isValid).toBeFalse();
    expect(weak.label).toBe('Weak');
    expect(weak.checks.minLength).toBeFalse();
    expect(weak.checks.upper).toBeFalse();
    expect(weak.checks.number).toBeFalse();
    expect(weak.checks.special).toBeFalse();
  });

  it('should accept strong passwords meeting all 5 criteria without spaces', () => {
    const strong = evaluatePasswordStrength('Strong@123');
    expect(strong.isValid).toBeTrue();
    expect(strong.label).toBe('Strong');
    expect(strong.percent).toBe(100);
  });

  it('should reject passwords containing whitespace', () => {
    const withSpace = evaluatePasswordStrength('Strong @123');
    expect(withSpace.isValid).toBeFalse();
    expect(withSpace.checks.noSpaces).toBeFalse();
  });

  it('strongPasswordValidator should return error for weak values and null for strong values', () => {
    const ctrl = new FormControl('weak123', [strongPasswordValidator]);
    expect(ctrl.valid).toBeFalse();
    expect(ctrl.errors?.['weakPassword']).toBeTruthy();

    ctrl.setValue('ValidPass#99');
    expect(ctrl.valid).toBeTrue();
    expect(ctrl.errors).toBeNull();
  });
});
