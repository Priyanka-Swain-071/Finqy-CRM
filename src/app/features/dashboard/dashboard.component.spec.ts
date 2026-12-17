import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { DashboardComponent } from './dashboard.component';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { DashboardCharts, DashboardSummary } from '../../core/models/types';

describe('DashboardComponent', () => {
  let apiSpy: jasmine.SpyObj<ApiService>;

  const mockStats: DashboardSummary = {
    totalUsers: 20,
    activeUsers: 15,
    inactiveUsers: 5,
    totalRoles: 6,
    totalStates: 4,
    totalCities: 10,
    totalLocations: 3,
    pendingActivations: 2,
    totalLeads: 40,
  };

  const mockCharts: DashboardCharts = {
    last30Days: [
      { date: '2026-12-01', label: '01 Dec', newUsers: 2, activeUsers: 2, newLeads: 5 },
      { date: '2026-12-02', label: '02 Dec', newUsers: 6, activeUsers: 5, newLeads: 12 },
    ],
    last30DaysSummary: { newUsers30d: 8, activeUsers30d: 7, newLeads30d: 17 },
    usersByTeam: [
      { team: 'Sales', total: 10, active: 8, inactive: 2 },
      { team: 'Operation', total: 10, active: 7, inactive: 3 },
    ],
    leadsByOpsStatus: [{ status: 'Pending RTO', count: 12 }],
  };

  beforeEach(async () => {
    apiSpy = jasmine.createSpyObj<ApiService>('ApiService', ['getDashboardSummary']);
    apiSpy.getDashboardSummary.and.resolveTo({ stats: mockStats, charts: mockCharts });

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: apiSpy },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(null),
            isAdmin: signal(true),
            isHr: signal(false),
            canViewTeam: signal(true),
            hasPermission: () => true,
          },
        },
      ],
    }).compileComponents();
  });

  it('should load dashboard stats and charts on init and compute chart max values', async () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    const comp = fixture.componentInstance;

    await comp.ngOnInit();

    expect(comp.stats()).toEqual(mockStats);
    expect(comp.charts()).toEqual(mockCharts);
    expect(comp.maxUsers30d()).toBe(6);
    expect(comp.maxLeads30d()).toBe(12);
    expect(comp.maxTeamTotal()).toBe(10);
  });

  it('should compute pieSlices for team mode and status mode', async () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    const comp = fixture.componentInstance;
    await comp.ngOnInit();

    expect(comp.pieMode()).toBe('team');
    expect(comp.pieSlices().length).toBe(2);
    expect(comp.pieSlices()[0].pct).toBe(50);
    expect(comp.pieTotal()).toBe(20);

    comp.pieMode.set('status');
    expect(comp.pieSlices().map((s) => s.label)).toEqual(['Active Users', 'Inactive Users']);
    expect(comp.pieSlices()[0].pct).toBe(75);
    expect(comp.pieSlices()[1].pct).toBe(25);
  });

  it('should calculate barHeightPct with minimum visible height of 8%', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    const comp = fixture.componentInstance;

    expect(comp.barHeightPct(0, 10)).toBe(0);
    expect(comp.barHeightPct(1, 100)).toBe(8);
    expect(comp.barHeightPct(50, 100)).toBe(50);
  });

  it('should render only leads KPI & lead charts for leaf role (e.g. TM)', async () => {
    const authService = TestBed.inject(AuthService) as unknown as {
      currentUser: ReturnType<typeof signal>;
      isAdmin: ReturnType<typeof signal>;
      canViewTeam: ReturnType<typeof signal>;
    };
    authService.currentUser.set({
      id: 8,
      name: 'Arjun Patel (TM1)',
      roleName: 'TM',
      team: 'Sales',
      roleLevel: 1,
      isAdmin: false,
      isHr: false,
    });
    authService.isAdmin.set(false);
    authService.canViewTeam.set(false);

    const fixture = TestBed.createComponent(DashboardComponent);
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(text).toContain('My Visible Leads');
    expect(text).toContain('Last 30 Days Leads');
    expect(text).toContain('Leads by Ops Status');
    expect(text).not.toContain('Total Users');
    expect(text).not.toContain('Location Master');
    expect(text).not.toContain('All Users Pie Chart');
  });
});
