import { TestBed } from '@angular/core/testing';
import { GlobalFormComponent } from './global-form.component';
import { GlobalFormField } from './global-form.types';
import { ToastService } from '../../../core/services/toast.service';

describe('GlobalFormComponent', () => {
  let toastSpy: jasmine.SpyObj<ToastService>;

  const fields: GlobalFormField[] = [
    { key: 'name', label: 'Full Name', type: 'text', required: true, minLength: 3 },
    { key: 'email', label: 'Email', type: 'email', required: true },
    { key: 'phone', label: 'Mobile', type: 'tel', required: true },
    {
      key: 'tags',
      label: 'Tags',
      type: 'multiselect',
      options: [
        { label: 'Sales', value: 1, badge: 'Dept' },
        { label: 'Ops', value: 2, hint: 'Operations' },
      ],
    },
    {
      key: 'permissions',
      label: 'Permissions',
      type: 'permissions',
      permissionModules: [{ module: 'Lead', label: 'Leads', actions: ['Create', 'View', 'Update'] }],
    },
  ];

  beforeEach(async () => {
    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['error', 'success', 'info', 'warning']);

    await TestBed.configureTestingModule({
      imports: [GlobalFormComponent],
      providers: [{ provide: ToastService, useValue: toastSpy }],
    }).compileComponents();
  });

  it('should build form controls, validate fields, and show error toast on invalid submit', () => {
    const fixture = TestBed.createComponent(GlobalFormComponent);
    const submittedSpy = jasmine.createSpy('submitted');
    fixture.componentInstance.submitted.subscribe(submittedSpy);

    fixture.componentRef.setInput('fields', fields);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.onSubmit();

    expect(submittedSpy).not.toHaveBeenCalled();
    expect(toastSpy.error).toHaveBeenCalledWith(
      'Validation Error',
      'Please fix the 3 highlighted fields before submitting.'
    );
    expect(comp.hasError('name')).toBeTrue();
    expect(comp.getErrorMessage(fields[0])).toBe('Full Name is required.');

    // When only 1 field is invalid, show its clean error message without repeating the label
    toastSpy.error.calls.reset();
    comp.form.patchValue({ email: 'arjun@company.com', phone: '9800000001' });
    comp.onSubmit();
    expect(toastSpy.error).toHaveBeenCalledWith('Validation Error', 'Full Name is required.');
  });

  it('should emit submitted payload when form is valid', () => {
    const fixture = TestBed.createComponent(GlobalFormComponent);
    const submittedSpy = jasmine.createSpy('submitted');
    fixture.componentInstance.submitted.subscribe(submittedSpy);

    fixture.componentRef.setInput('fields', fields);
    fixture.componentRef.setInput('initialValue', {
      name: 'Arjun Patel',
      email: 'arjun@company.com',
      phone: '9800000001',
    });
    fixture.detectChanges();

    fixture.componentInstance.onSubmit();
    expect(submittedSpy).toHaveBeenCalledTimes(1);
    const payload = submittedSpy.calls.mostRecent().args[0];
    expect(payload['name']).toBe('Arjun Patel');
    expect(payload['email']).toBe('arjun@company.com');
    expect(payload['phone']).toBe('9800000001');
  });

  it('should support multiselect toggle, search filtering, and clearing', () => {
    const fixture = TestBed.createComponent(GlobalFormComponent);
    fixture.componentRef.setInput('fields', fields);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.toggleMultiValue('tags', 1);
    comp.toggleMultiValue('tags', 2);
    expect(comp.isMultiSelected('tags', 1)).toBeTrue();
    expect(comp.multiSelectedCount('tags')).toBe(2);

    comp.setMultiSearch('tags', 'operations');
    expect(comp.filteredMultiOptions(fields[3]).length).toBe(1);
    expect(comp.filteredMultiOptions(fields[3])[0].label).toBe('Ops');

    comp.clearMultiValue('tags');
    expect(comp.multiSelectedCount('tags')).toBe(0);
  });

  it('should toggle individual and all permission actions cleanly', () => {
    const fixture = TestBed.createComponent(GlobalFormComponent);
    fixture.componentRef.setInput('fields', fields);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.togglePermAction('permissions', 'Lead', 'View', ['Create', 'View', 'Update']);
    expect(comp.hasPermAction('permissions', 'Lead', 'View')).toBeTrue();
    expect(comp.hasAllPermActions('permissions', 'Lead', ['Create', 'View', 'Update'])).toBeFalse();

    comp.toggleAllPermActions('permissions', 'Lead', ['Create', 'View', 'Update']);
    expect(comp.hasAllPermActions('permissions', 'Lead', ['Create', 'View', 'Update'])).toBeTrue();

    comp.toggleAllPermActions('permissions', 'Lead', ['Create', 'View', 'Update']);
    expect(comp.hasPermAction('permissions', 'Lead', 'View')).toBeFalse();
  });

  it('should sanitize non-digit characters on tel input', () => {
    const fixture = TestBed.createComponent(GlobalFormComponent);
    fixture.componentRef.setInput('fields', fields);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    const mockInput = { value: '98a-7654321999' } as HTMLInputElement;
    comp.onTelInput('phone', { target: mockInput } as unknown as Event, 10);

    expect(mockInput.value).toBe('9876543219');
    expect(comp.form.get('phone')?.value).toBe('9876543219');
  });
});
