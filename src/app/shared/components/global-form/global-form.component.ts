import {
  Component,
  OnChanges,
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
import { FormFieldChangeEvent, GlobalFormField } from './global-form.types';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-global-form',
  standalone: true,
  imports: [ReactiveFormsModule, IconComponent],
  template: `
    <form [formGroup]="form" (ngSubmit)="onSubmit()" class="global-form" novalidate>
      <div class="form-grid">
        @for (field of fields(); track field.key) {
          @if (!isHidden(field)) {
            <div
              class="form-field"
              [class.col-span-2]="field.colSpan === 2"
              [class.has-error]="hasError(field.key)"
            >
              @if (field.type !== 'toggle') {
                <label class="field-label" [attr.for]="'gf-' + field.key">
                  {{ field.label }}
                  @if (isRequired(field)) {
                    <span class="req">*</span>
                  }
                </label>
              }

              @switch (field.type) {
                @case ('select') {
                  <select
                    [id]="'gf-' + field.key"
                    class="field-input"
                    [formControlName]="field.key"
                  >
                    <option [ngValue]="null">
                      {{ field.emptyOptionLabel || ('Select ' + field.label) }}
                    </option>
                    @for (opt of field.options || []; track opt.value) {
                      <option [ngValue]="opt.value" [disabled]="opt.disabled">
                        {{ opt.label }}
                      </option>
                    }
                  </select>
                }

                @case ('multiselect') {
                  <div class="multiselect-box">
                    @if ((field.options || []).length === 0) {
                      <div class="multiselect-empty">No options available</div>
                    } @else {
                      @for (opt of field.options || []; track opt.value) {
                        <label class="checkbox-pill" [class.checked]="isMultiSelected(field.key, opt.value)">
                          <input
                            type="checkbox"
                            [checked]="isMultiSelected(field.key, opt.value)"
                            (change)="toggleMultiValue(field.key, opt.value)"
                          />
                          <span>{{ opt.label }}</span>
                        </label>
                      }
                    }
                  </div>
                }

                @case ('permissions') {
                  <div class="perm-matrix-wrap">
                    <table class="perm-table">
                      <thead>
                        <tr>
                          <th>Module</th>
                          <th>Create</th>
                          <th>View</th>
                          <th>Update</th>
                          <th>Delete</th>
                          <th>All</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (mod of field.permissionModules || []; track mod.module) {
                          <tr>
                            <td>
                              <div class="perm-mod-name">{{ mod.label }}</div>
                              @if (mod.description) {
                                <div class="perm-mod-desc">{{ mod.description }}</div>
                              }
                            </td>
                            @for (act of permActions; track act) {
                              <td class="perm-check-cell">
                                @if (mod.actions.includes(act)) {
                                  <input
                                    type="checkbox"
                                    [checked]="hasPermAction(field.key, mod.module, act)"
                                    (change)="togglePermAction(field.key, mod.module, act, mod.actions)"
                                  />
                                } @else {
                                  <span class="perm-na">—</span>
                                }
                              </td>
                            }
                            <td class="perm-check-cell">
                              <input
                                type="checkbox"
                                [checked]="hasAllPermActions(field.key, mod.module, mod.actions)"
                                (change)="toggleAllPermActions(field.key, mod.module, mod.actions)"
                              />
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                    <div class="perm-json-preview">
                      <div class="perm-json-head">Permission JSON (module → actions)</div>
                      <pre>{{ formatPermissionsJson(field.key) }}</pre>
                    </div>
                  </div>
                }

                @case ('textarea') {
                  <textarea
                    [id]="'gf-' + field.key"
                    class="field-input field-textarea"
                    [formControlName]="field.key"
                    [rows]="field.rows || 3"
                    [placeholder]="field.placeholder || ''"
                  ></textarea>
                }

                @case ('password') {
                  <div class="password-wrap">
                    <input
                      [id]="'gf-' + field.key"
                      [type]="revealedPasswords()[field.key] ? 'text' : 'password'"
                      class="field-input"
                      [formControlName]="field.key"
                      [placeholder]="field.placeholder || ''"
                      autocomplete="new-password"
                    />
                    <button
                      type="button"
                      class="pwd-toggle"
                      (click)="togglePasswordVisibility(field.key)"
                      [attr.aria-label]="revealedPasswords()[field.key] ? 'Hide password' : 'Show password'"
                    >
                      <app-icon
                        [name]="revealedPasswords()[field.key] ? 'eye-off' : 'eye'"
                        [size]="16"
                      />
                    </button>
                  </div>
                }

                @case ('toggle') {
                  <label class="toggle-row" [attr.for]="'gf-' + field.key">
                    <div class="toggle-copy">
                      <span class="toggle-title">{{ field.label }}</span>
                      @if (field.hint) {
                        <span class="toggle-hint">{{ field.hint }}</span>
                      }
                    </div>
                    <input
                      [id]="'gf-' + field.key"
                      type="checkbox"
                      class="toggle-checkbox"
                      [formControlName]="field.key"
                    />
                    <span class="toggle-track">
                      <span class="toggle-thumb"></span>
                    </span>
                  </label>
                }

                @default {
                  <input
                    [id]="'gf-' + field.key"
                    [type]="field.type"
                    class="field-input"
                    [formControlName]="field.key"
                    [placeholder]="field.placeholder || ''"
                  />
                }
              }

              @if (hasError(field.key)) {
                <div class="field-error">{{ getErrorMessage(field) }}</div>
              } @else if (field.hint && field.type !== 'toggle') {
                <div class="field-hint">{{ field.hint }}</div>
              }
            </div>
          }
        }
      </div>

      <div class="form-footer">
        @if (showCancel()) {
          <button
            type="button"
            class="btn btn-secondary"
            (click)="cancelled.emit()"
            [disabled]="submitting()"
          >
            {{ cancelLabel() }}
          </button>
        }
        <button type="submit" class="btn btn-primary" [disabled]="submitting()">
          @if (submitting()) {
            <span class="spinner"></span>
            Saving...
          } @else {
            {{ submitLabel() }}
          }
        </button>
      </div>
    </form>
  `,
  styles: `
    .global-form {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }

    @media (max-width: 640px) {
      .form-grid {
        grid-template-columns: 1fr;
      }
      .col-span-2 {
        grid-column: span 1 !important;
      }
    }

    .col-span-2 {
      grid-column: span 2;
    }

    .form-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .field-label {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--text-main);
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .req {
      color: var(--danger);
    }

    .field-input {
      width: 100%;
      padding: 10px 12px;
      font-family: var(--font-sans);
      font-size: 0.875rem;
      color: var(--text-main);
      background: var(--bg-surface);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;

      &:focus {
        border-color: var(--primary);
        box-shadow: 0 0 0 3px var(--primary-ring);
      }

      &:disabled {
        background: var(--bg-subtle);
        color: var(--text-muted);
        cursor: not-allowed;
      }
    }

    .has-error .field-input {
      border-color: var(--danger);
      &:focus {
        box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.18);
      }
    }

    .field-textarea {
      resize: vertical;
      min-height: 82px;
    }

    .password-wrap {
      position: relative;
      display: flex;
      align-items: center;

      .field-input {
        padding-right: 40px;
      }
    }

    .pwd-toggle {
      position: absolute;
      right: 8px;
      background: transparent;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      padding: 6px;
      border-radius: 6px;
      display: flex;
      align-items: center;

      &:hover {
        color: var(--text-main);
        background: var(--bg-hover);
      }
    }

    .multiselect-box {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 10px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      max-height: 160px;
      overflow-y: auto;
    }

    .multiselect-empty {
      font-size: 0.82rem;
      color: var(--text-muted);
    }

    .perm-matrix-wrap {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      overflow: hidden;
      background: var(--bg-surface);
    }

    .perm-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.82rem;

      th {
        background: var(--bg-subtle);
        padding: 8px 10px;
        text-align: center;
        font-weight: 700;
        color: var(--text-muted);
        border-bottom: 1px solid var(--border);
        font-size: 0.74rem;
        text-transform: uppercase;

        &:first-child {
          text-align: left;
        }
      }

      td {
        padding: 8px 10px;
        border-bottom: 1px solid var(--border);
      }

      tr:last-child td {
        border-bottom: none;
      }
    }

    .perm-mod-name {
      font-weight: 700;
      color: var(--text-main);
    }

    .perm-mod-desc {
      font-size: 0.72rem;
      color: var(--text-muted);
    }

    .perm-check-cell {
      text-align: center;

      input {
        width: 16px;
        height: 16px;
        accent-color: var(--primary);
        cursor: pointer;
      }
    }

    .perm-na {
      color: var(--text-muted);
    }

    .perm-json-preview {
      border-top: 1px solid var(--border);
      background: #0f172a;
      color: #e2e8f0;
      padding: 10px 12px;

      pre {
        margin: 4px 0 0;
        font-family: var(--font-mono);
        font-size: 0.74rem;
        line-height: 1.4;
        white-space: pre-wrap;
        word-break: break-word;
      }
    }

    .perm-json-head {
      font-size: 0.69rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #94a3b8;
    }

    .checkbox-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      background: var(--bg-surface);
      border: 1px solid var(--border-strong);
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 500;
      cursor: pointer;
      user-select: none;
      transition: all 0.14s ease;

      input {
        accent-color: var(--primary);
      }

      &.checked {
        background: var(--primary-soft);
        border-color: var(--primary);
        color: var(--primary-hover);
        font-weight: 600;
      }
    }

    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      cursor: pointer;
      user-select: none;
    }

    .toggle-copy {
      display: flex;
      flex-direction: column;
    }

    .toggle-title {
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--text-main);
    }

    .toggle-hint {
      font-size: 0.76rem;
      color: var(--text-muted);
    }

    .toggle-checkbox {
      position: absolute;
      opacity: 0;
      pointer-events: none;
    }

    .toggle-track {
      position: relative;
      width: 42px;
      height: 24px;
      background: #cbd5e1;
      border-radius: 999px;
      flex-shrink: 0;
      transition: background 0.18s ease;
    }

    .toggle-thumb {
      position: absolute;
      top: 3px;
      left: 3px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
      transition: transform 0.18s ease;
    }

    .toggle-checkbox:checked + .toggle-track {
      background: var(--primary);
      .toggle-thumb {
        transform: translateX(18px);
      }
    }

    .field-hint {
      font-size: 0.76rem;
      color: var(--text-muted);
    }

    .field-error {
      font-size: 0.76rem;
      font-weight: 500;
      color: var(--danger);
    }

    .form-footer {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }

    .spinner {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(255, 255, 255, 0.35);
      border-top-color: #ffffff;
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  `,
})
export class GlobalFormComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);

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
  private subs: Subscription[] = [];
  private builtKeys = '';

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
      return `Must be at least ${errors['minlength'].requiredLength} characters.`;
    }
    if (errors['maxlength']) {
      return `Cannot exceed ${errors['maxlength'].requiredLength} characters.`;
    }
    if (errors['pattern']) {
      return field.patternMessage || `Invalid ${field.label.toLowerCase()} format.`;
    }
    return `Invalid ${field.label.toLowerCase()}.`;
  }

  togglePasswordVisibility(key: string): void {
    this.revealedPasswords.update((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  isMultiSelected(key: string, value: unknown): boolean {
    const arr = this.form.get(key)?.value;
    return Array.isArray(arr) && arr.includes(value);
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

