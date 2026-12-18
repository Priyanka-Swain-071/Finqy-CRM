import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export interface PasswordStrengthReport {
  checks: {
    minLength: boolean;
    noSpaces: boolean;
    upper: boolean;
    lower: boolean;
    number: boolean;
    special: boolean;
  };
  score: number;
  maxScore: number;
  percent: number;
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  tone: 'danger' | 'warning' | 'info' | 'success';
  isValid: boolean;
}

export function evaluatePasswordStrength(password: string | null | undefined): PasswordStrengthReport {
  const pwd = String(password || '');
  const checks = {
    minLength: pwd.length >= 8,
    noSpaces: pwd.length > 0 && !/\s/.test(pwd),
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    number: /[0-9]/.test(pwd),
    special: /[^A-Za-z0-9\s]/.test(pwd),
  };

  const criteriaScore =
    Number(checks.minLength) +
    Number(checks.upper) +
    Number(checks.lower) +
    Number(checks.number) +
    Number(checks.special);

  const isValid = criteriaScore === 5 && checks.noSpaces;
  const maxScore = 5;
  const percent = Math.round((criteriaScore / maxScore) * 100);

  let label: PasswordStrengthReport['label'] = 'Weak';
  let tone: PasswordStrengthReport['tone'] = 'danger';
  if (isValid) {
    label = 'Strong';
    tone = 'success';
  } else if (criteriaScore >= 4) {
    label = 'Good';
    tone = 'info';
  } else if (criteriaScore >= 3) {
    label = 'Fair';
    tone = 'warning';
  }

  return {
    checks,
    score: criteriaScore,
    maxScore,
    percent,
    label,
    tone,
    isValid,
  };
}

export const strongPasswordValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = String(control.value || '');
  if (!value) return null; // Let Validators.required handle empty values
  const report = evaluatePasswordStrength(value);
  if (report.isValid) return null;
  return { weakPassword: report.checks };
};
