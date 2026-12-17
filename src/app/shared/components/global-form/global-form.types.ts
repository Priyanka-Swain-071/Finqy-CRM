import { ValidatorFn } from '@angular/forms';
import { PermissionCatalogItem } from '../../../core/models/types';

export type GlobalFieldType =
  | 'text'
  | 'email'
  | 'password'
  | 'tel'
  | 'number'
  | 'select'
  | 'multiselect'
  | 'permissions'
  | 'textarea'
  | 'toggle'
  | 'date';

export interface SelectOption {
  label: string;
  value: string | number | boolean;
  hint?: string;
  badge?: string;
  disabled?: boolean;
}

export interface GlobalFormField {
  key: string;
  label: string;
  type: GlobalFieldType;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  patternMessage?: string;
  validators?: ValidatorFn[];
  options?: SelectOption[];
  permissionModules?: PermissionCatalogItem[];
  emptyOptionLabel?: string;
  colSpan?: 1 | 2;
  rows?: number;
  defaultValue?: unknown;
  hidden?: (value: Record<string, unknown>) => boolean;
  disabled?: (value: Record<string, unknown>) => boolean;
}

export interface FormFieldChangeEvent {
  key: string;
  value: unknown;
  formValue: Record<string, unknown>;
}

