import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { shareReplay } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  ActivationRequest,
  CityRecord,
  DashboardCharts,
  DashboardSummary,
  LeadCityOption,
  LeadRecord,
  LeadSalesUserSummary,
  LeadVisibilityLookup,
  LocationHubRecord,
  MyTeamResponse,
  NotificationItem,
  PaginatedResponse,
  PermissionCatalogItem,
  RolePermissions,
  RoleRecord,
  RoleTreeNode,
  StateRecord,
  TeamMember,
  UserRecord,
} from '../models/types';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  // Dashboard
  getDashboardSummary$(): Observable<{ stats: DashboardSummary; charts?: DashboardCharts }> {
    return this.http
      .get<{ stats: DashboardSummary; charts?: DashboardCharts }>(this.url('/dashboard/summary'))
      .pipe(shareReplay({ bufferSize: 1, refCount: true }));
  }

  getDashboardSummary() {
    return firstValueFrom(this.getDashboardSummary$());
  }

  // Users
  getUsers$(
    query: Record<string, string | number | boolean | undefined>
  ): Observable<PaginatedResponse<UserRecord>> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return this.http.get<PaginatedResponse<UserRecord>>(this.url('/users'), { params });
  }

  getUsers(query: Record<string, string | number | boolean | undefined>) {
    return firstValueFrom(this.getUsers$(query));
  }

  getUsersByRole(roleId: number) {
    return firstValueFrom(
      this.http.get<{ items: { id: number; name: string; email: string; isActive: boolean; roleName: string }[] }>(
        `${this.baseUrl}/users/by-role/${roleId}`
      )
    );
  }

  getReportingCandidatesForRole(roleId: number) {
    return firstValueFrom(
      this.http.get<{
        items: {
          id: number;
          name: string;
          email: string;
          isActive: boolean;
          roleId: number;
          roleName: string;
          isSameRole: boolean;
        }[];
      }>(`${this.baseUrl}/users/reporting-candidates/${roleId}`)
    );
  }

  createUser(payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.post<{ message: string; user: UserRecord }>(this.url('/users'), payload)
    );
  }

  updateUser(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.put<{ message: string; user: UserRecord }>(`${this.baseUrl}/users/${id}`, payload)
    );
  }

  toggleUserStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string; user: UserRecord }>(`${this.baseUrl}/users/${id}/status`, { isActive })
    );
  }

  // Locations (States, Hubs, Cities)
  getStates() {
    return firstValueFrom(this.http.get<{ items: StateRecord[] }>(this.url('/locations/states')));
  }

  createState(payload: { name: string; code?: string }) {
    return firstValueFrom(this.http.post<{ message: string }>(this.url('/locations/states'), payload));
  }

  updateState(id: number, payload: { name: string; code?: string }) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`${this.baseUrl}/locations/states/${id}`, payload)
    );
  }

  toggleStateStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string }>(`${this.baseUrl}/locations/states/${id}/status`, { isActive })
    );
  }

  getLocations() {
    return firstValueFrom(this.http.get<{ items: LocationHubRecord[] }>(this.url('/locations/hubs')));
  }

  createLocation(payload: { name: string; description?: string }) {
    return firstValueFrom(this.http.post<{ message: string }>(this.url('/locations/hubs'), payload));
  }

  updateLocation(id: number, payload: { name: string; description?: string }) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`${this.baseUrl}/locations/hubs/${id}`, payload)
    );
  }

  toggleLocationStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string }>(`${this.baseUrl}/locations/hubs/${id}/status`, { isActive })
    );
  }

  getCities() {
    return firstValueFrom(this.http.get<{ items: CityRecord[] }>(this.url('/locations/cities')));
  }

  createCity(payload: { name: string; stateId: number; locationId: number }) {
    return firstValueFrom(this.http.post<{ message: string }>(this.url('/locations/cities'), payload));
  }

  updateCity(id: number, payload: { name: string; stateId: number; locationId: number }) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`${this.baseUrl}/locations/cities/${id}`, payload)
    );
  }

  toggleCityStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string }>(`${this.baseUrl}/locations/cities/${id}/status`, { isActive })
    );
  }

  // Roles & Hierarchy
  getRoles() {
    return firstValueFrom(
      this.http.get<{ items: RoleRecord[]; permissionCatalog?: PermissionCatalogItem[] }>(this.url('/roles'))
    );
  }

  getRolesTree() {
    return firstValueFrom(
      this.http.get<{
        roots: RoleTreeNode[];
        flat: RoleRecord[];
        permissionCatalog?: PermissionCatalogItem[];
      }>(this.url('/roles/tree'))
    );
  }

  updateRolePermissions(id: number, permissions: RolePermissions) {
    return firstValueFrom(
      this.http.patch<{ message: string; role: RoleRecord; roles: RoleRecord[] }>(
        `${this.baseUrl}/roles/${id}/permissions`,
        { permissions }
      )
    );
  }

  createRole(payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.post<{ message: string; role: RoleRecord; roles: RoleRecord[] }>(
        this.url('/roles'),
        payload
      )
    );
  }

  updateRole(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.put<{ message: string; role: RoleRecord; roles: RoleRecord[] }>(
        `${this.baseUrl}/roles/${id}`,
        payload
      )
    );
  }

  swapRoleWithParent(id: number, reassignments?: Record<number, number>) {
    return firstValueFrom(
      this.http.post<{ message: string; role: RoleRecord; roles: RoleRecord[] }>(
        `${this.baseUrl}/roles/${id}/swap-with-parent`,
        reassignments ? { reassignments } : {}
      )
    );
  }

  toggleRoleStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string }>(`${this.baseUrl}/roles/${id}/status`, { isActive })
    );
  }

  // Team visibility
  getMyTeam$(query: Record<string, string | number | undefined> = {}): Observable<MyTeamResponse> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return this.http.get<MyTeamResponse>(this.url('/team/my-team'), { params });
  }

  getMyTeam(query: Record<string, string | number | undefined> = {}) {
    return firstValueFrom(this.getMyTeam$(query));
  }

  getTeamUserDetail$(userId: number): Observable<{
    user: TeamMember;
    directReports: TeamMember[];
    totalSubordinates: number;
  }> {
    return this.http.get<{
      user: TeamMember;
      directReports: TeamMember[];
      totalSubordinates: number;
    }>(`${this.baseUrl}/team/users/${userId}`);
  }

  getTeamUserDetail(userId: number) {
    return firstValueFrom(this.getTeamUserDetail$(userId));
  }

  // Leads & Visibility Lookup
  getLeads() {
    return firstValueFrom(
      this.http.get<{
        leads: LeadRecord[];
        salesUsers: LeadSalesUserSummary[];
        assignableSalesUsers: LeadSalesUserSummary[];
        cities: LeadCityOption[];
      }>(this.url('/leads'))
    );
  }

  lookupLeadVisibility$(salesUserId: number, cityId?: number | null): Observable<LeadVisibilityLookup> {
    let params = new HttpParams();
    if (cityId) params = params.set('cityId', String(cityId));
    return this.http.get<LeadVisibilityLookup>(`${this.baseUrl}/leads/visibility-lookup/${salesUserId}`, {
      params,
    });
  }

  lookupLeadVisibility(salesUserId: number, cityId?: number | null) {
    return firstValueFrom(this.lookupLeadVisibility$(salesUserId, cityId));
  }

  createLead(payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.post<{ message: string; leadId: number; lead: LeadRecord }>(this.url('/leads'), payload)
    );
  }

  updateLead(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.put<{ message: string; lead: LeadRecord }>(`${this.baseUrl}/leads/${id}`, payload)
    );
  }

  deleteLead(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.baseUrl}/leads/${id}`));
  }

  performLeadOpsAction(
    leadId: number,
    payload: { action: 'rto_verify' | 'checker_approve' | 'reject'; remark?: string }
  ) {
    return firstValueFrom(
      this.http.patch<{ message: string; lead: LeadRecord }>(
        `${this.baseUrl}/leads/${leadId}/ops-action`,
        payload
      )
    );
  }

  // Portal Activation Requests
  getEligibleUsersForActivation() {
    return firstValueFrom(
      this.http.get<{
        items: Array<{
          id: number;
          name: string;
          email: string;
          phone: string;
          roleName: string;
          team: string;
          mappedLabel: string;
          hasPendingRequest: boolean;
        }>;
      }>(this.url('/activation-requests/eligible-users'))
    );
  }

  getMyActivationRequests() {
    return firstValueFrom(
      this.http.get<{ items: ActivationRequest[] }>(this.url('/activation-requests/my-requests'))
    );
  }

  raiseActivationRequest(payload: { targetUserId: number; reason: string }) {
    return firstValueFrom(
      this.http.post<{ message: string; request: ActivationRequest }>(
        this.url('/activation-requests'),
        payload
      )
    );
  }

  getHrQueue$(query: Record<string, string | undefined> = {}): Observable<{ items: ActivationRequest[] }> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v) params = params.set(k, v);
    }
    return this.http.get<{ items: ActivationRequest[] }>(this.url('/activation-requests/hr-queue'), {
      params,
    });
  }

  getHrQueue(query: Record<string, string | undefined> = {}) {
    return firstValueFrom(this.getHrQueue$(query));
  }

  decideActivationRequest(id: number, payload: { decision: 'Approved' | 'Rejected'; remark: string }) {
    return firstValueFrom(
      this.http.post<{ message: string; request: ActivationRequest }>(
        `${this.baseUrl}/activation-requests/${id}/decide`,
        payload
      )
    );
  }

  // Notifications
  getNotifications$(): Observable<{ unreadCount: number; items: NotificationItem[] }> {
    return this.http.get<{ unreadCount: number; items: NotificationItem[] }>(this.url('/notifications'));
  }

  getNotifications() {
    return firstValueFrom(this.getNotifications$());
  }

  markNotificationRead(id: number) {
    return firstValueFrom(this.http.patch<{ message: string }>(`${this.baseUrl}/notifications/${id}/read`, {}));
  }

  markAllNotificationsRead() {
    return firstValueFrom(this.http.patch<{ message: string }>(this.url('/notifications/read-all'), {}));
  }
}

