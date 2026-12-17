import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  let service: ToastService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ToastService);
  });

  it('should be created with an empty toast list', () => {
    expect(service).toBeTruthy();
    expect(service.toasts()).toEqual([]);
  });

  it('should add toasts via helper methods and prepend newest first', () => {
    service.success('Saved', 'Record saved', 0);
    service.error('Failed', 'Something broke', 0);
    service.warning('Caution', 'Check inputs', 0);
    service.info('Notice', 'FYI', 0);

    const list = service.toasts();
    expect(list.length).toBe(4);
    expect(list[0].type).toBe('info');
    expect(list[0].title).toBe('Notice');
    expect(list[3].type).toBe('success');
    expect(list[3].title).toBe('Saved');
  });

  it('should keep at most 5 toasts at a time', () => {
    for (let i = 1; i <= 7; i++) {
      service.info(`Toast ${i}`, '', 0);
    }

    const list = service.toasts();
    expect(list.length).toBe(5);
    expect(list[0].title).toBe('Toast 7');
    expect(list[4].title).toBe('Toast 3');
  });

  it('should dismiss a toast manually by id', () => {
    service.success('First', '', 0);
    service.error('Second', '', 0);

    const idToRemove = service.toasts()[0].id;
    service.dismiss(idToRemove);

    expect(service.toasts().length).toBe(1);
    expect(service.toasts()[0].title).toBe('First');
  });

  it('should auto-dismiss a toast after durationMs', fakeAsync(() => {
    service.show('success', 'Auto', 'Disappears soon', 1500);
    expect(service.toasts().length).toBe(1);

    tick(1499);
    expect(service.toasts().length).toBe(1);

    tick(1);
    expect(service.toasts().length).toBe(0);
  }));
});
