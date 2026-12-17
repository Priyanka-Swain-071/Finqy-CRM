import { TestBed } from '@angular/core/testing';
import { ModalComponent } from './modal.component';

describe('ModalComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ModalComponent],
    }).compileComponents();
  });

  it('should not render modal backdrop when open is false', () => {
    const fixture = TestBed.createComponent(ModalComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.modal-backdrop')).toBeNull();
  });

  it('should render title, subtitle, and size class when open is true', () => {
    const fixture = TestBed.createComponent(ModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('title', 'Create Role');
    fixture.componentRef.setInput('subtitle', 'Configure hierarchy');
    fixture.componentRef.setInput('size', 'lg');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.modal-title')?.textContent?.trim()).toBe('Create Role');
    expect(el.querySelector('.modal-subtitle')?.textContent?.trim()).toBe('Configure hierarchy');
    expect(el.querySelector('.modal-container')?.classList.contains('modal-lg')).toBeTrue();
  });

  it('should emit closed on backdrop click when closeOnBackdrop is true', () => {
    const fixture = TestBed.createComponent(ModalComponent);
    const closedSpy = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closedSpy);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    const backdrop = fixture.nativeElement.querySelector('.modal-backdrop') as HTMLElement;
    backdrop.click();
    expect(closedSpy).toHaveBeenCalledTimes(1);
  });

  it('should not emit closed on backdrop click when closeOnBackdrop is false', () => {
    const fixture = TestBed.createComponent(ModalComponent);
    const closedSpy = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closedSpy);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('closeOnBackdrop', false);
    fixture.detectChanges();

    const backdrop = fixture.nativeElement.querySelector('.modal-backdrop') as HTMLElement;
    backdrop.click();
    expect(closedSpy).not.toHaveBeenCalled();
  });

  it('should emit closed on Escape key only when open', () => {
    const fixture = TestBed.createComponent(ModalComponent);
    const closedSpy = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closedSpy);

    fixture.componentInstance.onEscape();
    expect(closedSpy).not.toHaveBeenCalled();

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    fixture.componentInstance.onEscape();
    expect(closedSpy).toHaveBeenCalledTimes(1);
  });
});
