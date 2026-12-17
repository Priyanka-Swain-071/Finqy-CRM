import { TestBed } from '@angular/core/testing';
import { StatusBadgeComponent } from './status-badge.component';

describe('StatusBadgeComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatusBadgeComponent],
    }).compileComponents();
  });

  it('should render label, default neutral tone, and dot', () => {
    const fixture = TestBed.createComponent(StatusBadgeComponent);
    fixture.componentRef.setInput('label', 'Active');
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('.badge') as HTMLElement;
    expect(badge.textContent?.trim()).toBe('Active');
    expect(badge.classList.contains('badge-neutral')).toBeTrue();
    expect(badge.querySelector('.badge-dot')).not.toBeNull();
  });

  it('should apply custom tone and hide dot when dot=false', () => {
    const fixture = TestBed.createComponent(StatusBadgeComponent);
    fixture.componentRef.setInput('label', 'Rejected');
    fixture.componentRef.setInput('tone', 'danger');
    fixture.componentRef.setInput('dot', false);
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('.badge') as HTMLElement;
    expect(badge.classList.contains('badge-danger')).toBeTrue();
    expect(badge.querySelector('.badge-dot')).toBeNull();
  });
});
