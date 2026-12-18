import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { NotFoundComponent } from './not-found.component';
import { AuthService } from '../../core/services/auth.service';

describe('NotFoundComponent', () => {
  let isLoggedInSig = signal(true);
  let locationSpy: jasmine.SpyObj<Location>;

  beforeEach(async () => {
    isLoggedInSig = signal(true);
    locationSpy = jasmine.createSpyObj<Location>('Location', ['back']);

    await TestBed.configureTestingModule({
      imports: [NotFoundComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isLoggedIn: isLoggedInSig } },
        { provide: Location, useValue: locationSpy },
      ],
    }).compileComponents();
  });

  it('should show Back to Dashboard link when user is logged in', () => {
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('404');
    expect(el.textContent).toContain('Back to Dashboard');
    expect(el.textContent).not.toContain('Go to Sign In');
  });

  it('should show Go to Sign In link when user is logged out', () => {
    isLoggedInSig.set(false);
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('Go to Sign In');
    expect(el.textContent).not.toContain('Back to Dashboard');
  });

  it('should navigate back when Go Back is clicked', () => {
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.componentInstance.goBack();
    expect(locationSpy.back).toHaveBeenCalled();
  });
});
