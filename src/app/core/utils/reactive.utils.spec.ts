import { Component, signal } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { debouncedSignal } from './reactive.utils';

@Component({
  standalone: true,
  template: '',
})
class TestHostComponent {
  readonly query = signal('initial');
  readonly debounced = debouncedSignal(this.query, 200);
}

describe('debouncedSignal', () => {
  it('should debounce rapid signal updates and emit the latest value after delay', fakeAsync(() => {
    const fixture = TestBed.createComponent(TestHostComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.debounced()).toBe('initial');

    comp.query.set('a');
    fixture.detectChanges();
    tick(100);
    expect(comp.debounced()).toBe('initial');

    comp.query.set('ab');
    fixture.detectChanges();
    tick(100);
    expect(comp.debounced()).toBe('initial');

    tick(100);
    expect(comp.debounced()).toBe('ab');
  }));
});
