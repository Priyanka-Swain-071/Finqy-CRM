import { TestBed } from '@angular/core/testing';
import { LocationsComponent } from './locations.component';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { ModalService } from '../../core/services/modal.service';
import { CityRecord, LocationHubRecord, StateRecord } from '../../core/models/types';

describe('LocationsComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;
  let toastSpy: jasmine.SpyObj<ToastService>;
  let modalSpy: jasmine.SpyObj<ModalService>;

  const states: StateRecord[] = [{ id: 1, name: 'Maharashtra', code: 'MH', isActive: true, cityCount: 1 }];
  const locations: LocationHubRecord[] = [
    { id: 10, name: 'West Hub', description: 'MH & GJ', isActive: true, cityCount: 1, userCount: 2, cities: [{ id: 100, name: 'Mumbai' }] },
  ];
  const cities: CityRecord[] = [
    { id: 100, name: 'Mumbai', stateId: 1, stateName: 'Maharashtra', locationId: 10, locationName: 'West Hub', isActive: true, userCount: 3 },
  ];

  beforeEach(async () => {
    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', [
      'getStates',
      'getLocations',
      'getCities',
      'createState',
      'updateState',
      'createLocation',
      'updateLocation',
      'createCity',
      'updateCity',
      'toggleCityStatus',
      'toggleLocationStatus',
      'toggleStateStatus',
    ]);
    apiSpy.getStates.and.resolveTo({ items: states });
    apiSpy.getLocations.and.resolveTo({ items: locations });
    apiSpy.getCities.and.resolveTo({ items: cities });
    apiSpy.createCity.and.resolveTo({ message: 'City created' });
    apiSpy.createState.and.resolveTo({ message: 'State created' });
    apiSpy.toggleCityStatus.and.resolveTo({ message: 'City updated' });

    toastSpy = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);
    modalSpy = jasmine.createSpyObj<ModalService>('ModalService', ['confirm', 'alertBlocking', 'close']);

    await TestBed.configureTestingModule({
      imports: [LocationsComponent],
      providers: [
        { provide: ApiService, useValue: apiSpy },
        { provide: ToastService, useValue: toastSpy },
        { provide: ModalService, useValue: modalSpy },
      ],
    }).compileComponents();
  });

  it('should load states, locations, and cities on init', async () => {
    const fixture = TestBed.createComponent(LocationsComponent);
    const comp = fixture.componentInstance;

    await comp.ngOnInit();

    expect(comp.states().length).toBe(1);
    expect(comp.locations().length).toBe(1);
    expect(comp.cities().length).toBe(1);
  });

  it('should compute modalTitle and activeFormFields per activeTab', () => {
    const fixture = TestBed.createComponent(LocationsComponent);
    const comp = fixture.componentInstance;

    expect(comp.modalTitle()).toBe('Add City');
    comp.activeTab.set('states');
    expect(comp.modalTitle()).toBe('Add State');
    expect(comp.activeFormFields().map((f) => f.key)).toEqual(['name', 'code']);

    comp.activeTab.set('locations');
    expect(comp.modalTitle()).toBe('Add Location');
    expect(comp.activeFormFields().map((f) => f.key)).toEqual(['name', 'description']);
  });

  it('should show alertBlocking modal when city deactivation is blocked by mapped users', async () => {
    apiSpy.toggleCityStatus.and.rejectWith({
      error: {
        error: 'Mapped users exist',
        blockingUsers: [{ id: 1, name: 'TM1', email: 'tm1@company.com', isActive: true }],
      },
    });
    modalSpy.alertBlocking.and.resolveTo(true);

    const fixture = TestBed.createComponent(LocationsComponent);
    const comp = fixture.componentInstance;
    await comp.toggleCity(cities[0]);

    expect(modalSpy.alertBlocking).toHaveBeenCalled();
  });
});
