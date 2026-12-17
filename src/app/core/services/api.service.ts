import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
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

  // Dashboard
  getDashboardSummary() {
    return firstValueFrom(
      this.http.get<{ stats: DashboardSummary; charts?: DashboardCharts }>('/api/dashboard/summary')
    );
  }

  // Users
  getUsers(query: Record<string, string | number | boolean | undefined>) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return firstValueFrom(this.http.get<PaginatedResponse<UserRecord>>('/api/users', { params }));
  }

  getUsersByRole(roleId: number) {
    return firstValueFrom(
      this.http.get<{ items: { id: number; name: string; email: string; isActive: boolean; roleName: string }[] }>(
        `/api/users/by-role/${roleId}`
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
      }>(`/api/users/reporting-candidates/${roleId}`)
    );
  }

  createUser(payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.post<{ message: string; user: UserRecord }>('/api/users', payload)
    );
  }

  updateUser(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.put<{ message: string; user: UserRecord }>(`/api/users/${id}`, payload)
    );
  }

  toggleUserStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string; user: UserRecord }>(`/api/users/${id}/status`, { isActive })
    );
  }

  // Locations (States, Hubs, Cities)
  getStates() {
    return firstValueFrom(this.http.get<{ items: StateRecord[] }>('/api/locations/states'));
  }

  createState(payload: { name: string; code?: string }) {
    return firstValueFrom(this.http.post<{ message: string }>('/api/locations/states', payload));
  }

  updateState(id: number, payload: { name: string; code?: string }) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`/api/locations/states/${id}`, payload)
    );
  }

  toggleStateStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string }>(`/api/locations/states/${id}/status`, { isActive })
    );
  }

  getLocations() {
    return firstValueFrom(this.http.get<{ items: LocationHubRecord[] }>('/api/locations/hubs'));
  }

  createLocation(payload: { name: string; description?: string }) {
    return firstValueFrom(this.http.post<{ message: string }>('/api/locations/hubs', payload));
  }

  updateLocation(id: number, payload: { name: string; description?: string }) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`/api/locations/hubs/${id}`, payload)
    );
  }

  toggleLocationStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string }>(`/api/locations/hubs/${id}/status`, { isActive })
    );
  }

  getCities() {
    return firstValueFrom(this.http.get<{ items: CityRecord[] }>('/api/locations/cities'));
  }

  createCity(payload: { name: string; stateId: number; locationId: number }) {
    return firstValueFrom(this.http.post<{ message: string }>('/api/locations/cities', payload));
  }

  updateCity(id: number, payload: { name: string; stateId: number; locationId: number }) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`/api/locations/cities/${id}`, payload)
    );
  }

  toggleCityStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string }>(`/api/locations/cities/${id}/status`, { isActive })
    );
  }

  // Roles & Hierarchy
  getRoles() {
    return firstValueFrom(
      this.http.get<{ items: RoleRecord[]; permissionCatalog?: PermissionCatalogItem[] }>('/api/roles')
    );
  }

  getRolesTree() {
    return firstValueFrom(
      this.http.get<{
        roots: RoleTreeNode[];
        flat: RoleRecord[];
        permissionCatalog?: PermissionCatalogItem[];
      }>('/api/roles/tree')
    );
  }

  updateRolePermissions(id: number, permissions: RolePermissions) {
    return firstValueFrom(
      this.http.patch<{ message: string; role: RoleRecord; roles: RoleRecord[] }>(
        `/api/roles/${id}/permissions`,
        { permissions }
      )
    );
  }

  createRole(payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.post<{ message: string; role: RoleRecord; roles: RoleRecord[] }>(
        '/api/roles',
        payload
      )
    );
  }

  updateRole(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.put<{ message: string; role: RoleRecord; roles: RoleRecord[] }>(
        `/api/roles/${id}`,
        payload
      )
    );
  }

  toggleRoleStatus(id: number, isActive: boolean) {
    return firstValueFrom(
      this.http.patch<{ message: string }>(`/api/roles/${id}/status`, { isActive })
    );
  }

  // Team visibility
  getMyTeam(query: Record<string, string | number | undefined> = {}) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return firstValueFrom(this.http.get<MyTeamResponse>('/api/team/my-team', { params }));
  }

  getTeamUserDetail(userId: number) {
    return firstValueFrom(
      this.http.get<{
        user: TeamMember;
        directReports: TeamMember[];
        totalSubordinates: number;
      }>(`/api/team/users/${userId}`)
    );
  }

  // Leads & Visibility Lookup
  getLeads() {
    return firstValueFrom(
      this.http.get<{
        leads: LeadRecord[];
        salesUsers: LeadSalesUserSummary[];
        assignableSalesUsers: LeadSalesUserSummary[];
        cities: LeadCityOption[];
      }>('/api/leads')
    );
  }

  lookupLeadVisibility(salesUserId: number, cityId?: number | null) {
    let params = new HttpParams();
    if (cityId) params = params.set('cityId', String(cityId));
    return firstValueFrom(
      this.http.get<LeadVisibilityLookup>(`/api/leads/visibility-lookup/${salesUserId}`, { params })
    );
  }

  createLead(payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.post<{ message: string; leadId: number; lead: LeadRecord }>('/api/leads', payload)
    );
  }

  updateLead(id: number, payload: Record<string, unknown>) {
    return firstValueFrom(
      this.http.put<{ message: string; lead: LeadRecord }>(`/api/leads/${id}`, payload)
    );
  }

  deleteLead(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`/api/leads/${id}`));
  }

  performLeadOpsAction(
    leadId: number,
    payload: { action: 'rto_verify' | 'checker_approve' | 'reject'; remark?: string }
  ) {
    return firstValueFrom(
      this.http.patch<{ message: string; lead: LeadRecord }>(
        `/api/leads/${leadId}/ops-action`,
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
      }>('/api/activation-requests/eligible-users')
    );
  }

  getMyActivationRequests() {
    return firstValueFrom(
      this.http.get<{ items: ActivationRequest[] }>('/api/activation-requests/my-requests')
    );
  }

  raiseActivationRequest(payload: { targetUserId: number; reason: string }) {
    return firstValueFrom(
      this.http.post<{ message: string; request: ActivationRequest }>(
        '/api/activation-requests',
        payload
      )
    );
  }

  getHrQueue(query: Record<string, string | undefined> = {}) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v) params = params.set(k, v);
    }
    return firstValueFrom(
      this.http.get<{ items: ActivationRequest[] }>('/api/activation-requests/hr-queue', { params })
    );
  }

  decideActivationRequest(id: number, payload: { decision: 'Approved' | 'Rejected'; remark: string }) {
    return firstValueFrom(
      this.http.post<{ message: string; request: ActivationRequest }>(
        `/api/activation-requests/${id}/decide`,
        payload
      )
    );
  }

  // Notifications
  getNotifications() {
    return firstValueFrom(
      this.http.get<{ unreadCount: number; items: NotificationItem[] }>('/api/notifications')
    );
  }

  markNotificationRead(id: number) {
    return firstValueFrom(this.http.patch<{ message: string }>(`/api/notifications/${id}/read`, {}));
  }

  markAllNotificationsRead() {
    return firstValueFrom(this.http.patch<{ message: string }>('/api/notifications/read-all', {}));
  }
}

