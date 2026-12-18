import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Subscription } from 'rxjs';
import { PermissionAction, RolePermissions } from '../../../core/models/types';
import { ToastService } from '../../../core/services/toast.service';
import { FormFieldChangeEvent, GlobalFormField } from './global-form.types';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-global-form',
  standalone: true,
  imports: [ReactiveFormsModule, IconComponent],
  templateUrl: './global-form.component.html',
  styleUrl: './global-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GlobalFormComponent implements OnChanges, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly fields = input.required<GlobalFormField[]>();
  readonly initialValue = input<Record<string, unknown>>({});
  readonly submitLabel = input<string>('Save');
  readonly cancelLabel = input<string>('Cancel');
  readonly showCancel = input<boolean>(true);
  readonly submitting = input<boolean>(false);

  readonly submitted = output<Record<string, unknown>>();
  readonly cancelled = output<void>();
  readonly fieldChange = output<FormFieldChangeEvent>();

  form: FormGroup = this.fb.group({});
  readonly permActions: PermissionAction[] = ['Create', 'View', 'Update', 'Delete'];
  readonly revealedPasswords = signal<Record<string, boolean>>({});
  readonly multiSearch = signal<Record<string, string>>({});
  readonly openSelectKey = signal<string | null>(null);
  private subs: Subscription[] = [];
  private builtKeys = '';

  @HostListener('document:click')
  closeSelectDropdown(): void {
    if (this.openSelectKey() !== null) {
      this.openSelectKey.set(null);
    }
  }

  toggleSelectDropdown(key: string, event: Event): void {
    event.stopPropagation();
    if (this.form.get(key)?.disabled) return;
    this.openSelectKey.update((cur) => (cur === key ? null : key));
  }

  selectOptionValue(key: string, value: unknown): void {
    const ctrl = this.form.get(key);
    if (!ctrl || ctrl.disabled) return;
    ctrl.setValue(value);
    ctrl.markAsDirty();
    ctrl.markAsTouched();
    this.openSelectKey.set(null);
  }

  isSelectOptionSelected(key: string, value: unknown): boolean {
    const current = this.form.get(key)?.value;
    return current === value;
  }

  selectedOptionLabel(field: GlobalFormField): string {
    const current = this.form.get(field.key)?.value;
    if (current !== null && current !== undefined && current !== '') {
      const match = (field.options || []).find((o) => o.value === current);
      if (match) return match.label;
    }
    return field.emptyOptionLabel || `Select ${field.label}`;
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
    this.subs = [];
  }

  ngOnChanges(changes: SimpleChanges): void {
    const structureKeys = this.fields()
      .map((f) => `${f.key}:${f.type}`)
      .join('|');

    let rebuiltWithInitial = false;

    if (changes['fields']) {
      if (structureKeys !== this.builtKeys) {
        this.rebuildForm(!changes['initialValue']);
        this.builtKeys = structureKeys;
        rebuiltWithInitial = Boolean(changes['initialValue']);
      } else {
        this.refreshValidators();
      }
    }

    if (changes['initialValue'] && (!changes['fields'] || !rebuiltWithInitial)) {
      this.patchValues();
    }

    if (changes['fields'] || changes['initialValue']) {
      this.syncDynamicFieldStates();
    }
  }

  private refreshValidators(): void {
    for (const field of this.fields()) {
      const ctrl = this.form.get(field.key);
      if (!ctrl) continue;
      ctrl.setValidators(this.buildValidators(field));
      ctrl.updateValueAndValidity({ emitEvent: false });
    }
  }

  private rebuildForm(preserveCurrentValues = false): void {
    const prevRaw = preserveCurrentValues ? this.form.getRawValue() : {};
    this.subs.forEach((s) => s.unsubscribe());
    this.subs = [];

    const group: Record<string, FormControl> = {};
    const init = this.initialValue() || {};

    for (const field of this.fields()) {
      const val =
        preserveCurrentValues && Object.prototype.hasOwnProperty.call(prevRaw, field.key)
          ? prevRaw[field.key]
          : init[field.key] !== undefined
            ? init[field.key]
            : field.defaultValue !== undefined
              ? field.defaultValue
              : field.type === 'toggle'
                ? false
                : field.type === 'multiselect'
                  ? []
                  : field.type === 'permissions'
                    ? {}
                    : null;

      const validators = this.buildValidators(field);
      const ctrl = new FormControl(val, validators);
      group[field.key] = ctrl;

      const sub = ctrl.valueChanges.subscribe((nextVal) => {
        this.syncDynamicFieldStates();
        this.fieldChange.emit({
          key: field.key,
          value: nextVal,
          formValue: this.form.getRawValue(),
        });
      });
      this.subs.push(sub);
    }

    this.form = this.fb.group(group);
    this.syncDynamicFieldStates();
  }

  private patchValues(): void {
    const init = this.initialValue() || {};
    const patch: Record<string, unknown> = {};
    for (const field of this.fields()) {
      patch[field.key] =
        init[field.key] !== undefined
          ? init[field.key]
          : field.defaultValue !== undefined
            ? field.defaultValue
            : field.type === 'toggle'
              ? false
              : field.type === 'multiselect'
                ? []
                : field.type === 'permissions'
                  ? {}
                  : null;
    }
    this.form.patchValue(patch, { emitEvent: false });
    this.form.markAsPristine();
    this.form.markAsUntouched();
    this.syncDynamicFieldStates();
  }

  private buildValidators(field: GlobalFormField): ValidatorFn[] {
    const v: ValidatorFn[] = [];
    if (field.required) {
      v.push(field.type === 'toggle' ? Validators.requiredTrue : Validators.required);
    }
    if (field.type === 'email') v.push(Validators.email);
    if (field.type === 'tel' && !field.pattern) {
      v.push(Validators.pattern(/^\d{10}$/));
    }
    if (field.minLength) v.push(Validators.minLength(field.minLength));
    if (field.maxLength) v.push(Validators.maxLength(field.maxLength));
    if (field.pattern) v.push(Validators.pattern(field.pattern));
    if (field.validators) v.push(...field.validators);
    return v;
  }

  private syncDynamicFieldStates(): void {
    const raw = this.form.getRawValue();
    for (const field of this.fields()) {
      const ctrl = this.form.get(field.key);
      if (!ctrl) continue;

      const hidden = field.hidden ? field.hidden(raw) : false;
      const disabled = field.disabled ? field.disabled(raw) : false;

      if (hidden || disabled) {
        if (ctrl.enabled) ctrl.disable({ emitEvent: false });
      } else {
        if (ctrl.disabled) ctrl.enable({ emitEvent: false });
      }
    }
  }

  isHidden(field: GlobalFormField): boolean {
    return field.hidden ? field.hidden(this.form.getRawValue()) : false;
  }

  isRequired(field: GlobalFormField): boolean {
    return Boolean(field.required);
  }

  hasError(key: string): boolean {
    const ctrl = this.form.get(key);
    return Boolean(ctrl && ctrl.invalid && (ctrl.touched || ctrl.dirty));
  }

  getErrorMessage(field: GlobalFormField): string {
    const errors = this.form.get(field.key)?.errors;
    if (!errors) return '';
    if (errors['required']) return `${field.label} is required.`;
    if (errors['email']) return 'Please enter a valid email address.';
    if (errors['minlength']) {
      return `${field.label} must be at least ${errors['minlength'].requiredLength} characters.`;
    }
    if (errors['maxlength']) {
      return `${field.label} cannot exceed ${errors['maxlength'].requiredLength} characters.`;
    }
    if (errors['pattern']) {
      if (field.patternMessage) return field.patternMessage;
      if (field.type === 'tel') return `${field.label} must be 10 digits (numbers only).`;
      return `Invalid ${field.label.toLowerCase()} format.`;
    }
    return `Invalid ${field.label.toLowerCase()}.`;
  }

  togglePasswordVisibility(key: string): void {
    this.revealedPasswords.update((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  onTelKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const allowedKeys = [
      'Backspace',
      'Delete',
      'Tab',
      'Escape',
      'Enter',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
    ];
    if (allowedKeys.includes(event.key)) return;
    if (!/^\d$/.test(event.key)) {
      event.preventDefault();
    }
  }

  onTelInput(key: string, event: Event, maxLen = 10): void {
    const input = event.target as HTMLInputElement;
    const digitsOnly = input.value.replace(/\D+/g, '').slice(0, maxLen);
    if (input.value !== digitsOnly) {
      input.value = digitsOnly;
    }
    const ctrl = this.form.get(key);
    if (ctrl && ctrl.value !== digitsOnly) {
      ctrl.setValue(digitsOnly, { emitEvent: false });
      ctrl.updateValueAndValidity({ emitEvent: false });
    }
  }

  isMultiSelected(key: string, value: unknown): boolean {
    const arr = this.form.get(key)?.value;
    return Array.isArray(arr) && arr.includes(value);
  }

  multiSelectedCount(key: string): number {
    const arr = this.form.get(key)?.value;
    return Array.isArray(arr) ? arr.length : 0;
  }

  setMultiSearch(key: string, term: string): void {
    this.multiSearch.update((prev) => ({ ...prev, [key]: term }));
  }

  filteredMultiOptions(field: GlobalFormField) {
    const opts = field.options || [];
    const q = (this.multiSearch()[field.key] || '').trim().toLowerCase();
    if (!q) return opts;
    return opts.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.hint && o.hint.toLowerCase().includes(q)) ||
        (o.badge && o.badge.toLowerCase().includes(q))
    );
  }

  clearMultiValue(key: string): void {
    const ctrl = this.form.get(key);
    if (!ctrl) return;
    ctrl.setValue([]);
    ctrl.markAsDirty();
  }

  toggleMultiValue(key: string, value: unknown): void {
    const ctrl = this.form.get(key);
    if (!ctrl) return;
    const current = Array.isArray(ctrl.value) ? [...ctrl.value] : [];
    const idx = current.indexOf(value);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(value);
    }
    ctrl.setValue(current);
    ctrl.markAsDirty();
  }

  private getPermObj(key: string): RolePermissions {
    const raw = this.form.get(key)?.value;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return raw as RolePermissions;
  }

  hasPermAction(key: string, moduleName: string, action: PermissionAction): boolean {
    const actions = this.getPermObj(key)[moduleName];
    return Array.isArray(actions) && actions.includes(action);
  }

  hasAllPermActions(key: string, moduleName: string, allowed: PermissionAction[]): boolean {
    const actions = this.getPermObj(key)[moduleName] || [];
    return allowed.length > 0 && allowed.every((a) => actions.includes(a));
  }

  togglePermAction(
    key: string,
    moduleName: string,
    action: PermissionAction,
    allowed: PermissionAction[]
  ): void {
    const ctrl = this.form.get(key);
    if (!ctrl) return;
    const next: RolePermissions = { ...this.getPermObj(key) };
    const existing = new Set<PermissionAction>(Array.isArray(next[moduleName]) ? next[moduleName] : []);
    if (existing.has(action)) {
      existing.delete(action);
    } else {
      existing.add(action);
    }
    const ordered = allowed.filter((a) => existing.has(a));
    if (ordered.length > 0) {
      next[moduleName] = ordered;
    } else {
      delete next[moduleName];
    }
    ctrl.setValue(next);
    ctrl.markAsDirty();
  }

  toggleAllPermActions(key: string, moduleName: string, allowed: PermissionAction[]): void {
    const ctrl = this.form.get(key);
    if (!ctrl) return;
    const next: RolePermissions = { ...this.getPermObj(key) };
    if (this.hasAllPermActions(key, moduleName, allowed)) {
      delete next[moduleName];
    } else {
      next[moduleName] = [...allowed];
    }
    ctrl.setValue(next);
    ctrl.markAsDirty();
  }

  formatPermissionsJson(key: string): string {
    return JSON.stringify(this.getPermObj(key), null, 2);
  }

  onSubmit(): void {
    this.syncDynamicFieldStates();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const invalidFields = this.fields().filter((f) => {
        if (this.isHidden(f)) return false;
        const c = this.form.get(f.key);
        return Boolean(c && c.invalid);
      });
      const msg =
        invalidFields.length === 1
          ? this.getErrorMessage(invalidFields[0])
          : invalidFields.length > 1
            ? `Please fix the ${invalidFields.length} highlighted fields before submitting.`
            : 'Please fill in all required fields before submitting.';
      this.toast.error('Validation Error', msg);
      return;
    }
    this.submitted.emit(this.form.getRawValue());
  }

  setFieldValue(key: string, value: unknown): void {
    const ctrl = this.form.get(key);
    if (ctrl) {
      ctrl.setValue(value, { emitEvent: false });
      this.syncDynamicFieldStates();
    }
  }
}

