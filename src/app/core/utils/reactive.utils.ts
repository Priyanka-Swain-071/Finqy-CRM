import { Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';

export function debouncedSignal<T>(source: Signal<T>, delayMs = 280): Signal<T> {
  return toSignal(
    toObservable(source).pipe(debounceTime(delayMs), distinctUntilChanged()),
    { initialValue: source() }
  );
}
