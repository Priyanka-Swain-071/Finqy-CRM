import { TestBed } from '@angular/core/testing';
import { ToastContainerComponent } from './toast-container.component';
import { ToastService } from '../../../core/services/toast.service';

describe('ToastContainerComponent', () => {
  let toastService: ToastService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ToastContainerComponent],
    }).compileComponents();

    toastService = TestBed.inject(ToastService);
  });

  it('should render active toasts and dismiss when close button is clicked', () => {
    const fixture = TestBed.createComponent(ToastContainerComponent);
    toastService.success('Saved', 'Changes applied', 0);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.toast-card').length).toBe(1);
    expect(el.querySelector('.toast-title')?.textContent?.trim()).toBe('Saved');
    expect(el.querySelector('.toast-message')?.textContent?.trim()).toBe('Changes applied');

    const closeBtn = el.querySelector('.toast-close') as HTMLButtonElement;
    closeBtn.click();
    fixture.detectChanges();

    expect(el.querySelectorAll('.toast-card').length).toBe(0);
  });
});
