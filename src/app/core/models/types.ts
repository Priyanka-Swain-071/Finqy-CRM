export type TeamType = 'Sales' | 'Operation' | 'System';

export type PermissionAction = 'Create' | 'View' | 'Update' | 'Delete';
export type RolePermissions = Record<string, PermissionAction[]>;

export interface PermissionCatalogItem {
  module: string;
  label: string;
  description?: string;
  actions: PermissionAction[];
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  phone: string;
  roleId: number;
  roleName: string;
  team: TeamType;
  roleLevel: number;
  reportsToRoleId: number | null;
  reportingToId: number | null;
  reportingToName: string | null;
  cityId: number | null;
  cityName: string | null;
  locationId: number | null;
  locationName: string | null;
  isActive: boolean;
  isAdmin: boolean;
  isHr: boolean;
  permissions?: RolePermissions;
}

export interface DemoAccount {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  roleName: string;
  team: TeamType;
  isAdmin: boolean;
  isHr: boolean;
  cityName: string | null;
  locationName: string | null;
}

export interface UserRecord extends AuthUser {
  stateName?: string | null;
  derivedLocationName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface StateRecord {
  id: number;
  name: string;
  code: string | null;
  isActive: boolean;
  cityCount: number;
  createdAt?: string;
}

export interface LocationHubRecord {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
  cityCount: number;
  userCount: number;
  cities: { id: number; name: string }[];
  createdAt?: string;
}

export interface CityRecord {
  id: number;
  name: string;
  stateId: number;
  stateName: string;
  locationId: number;
  locationName: string;
  isActive: boolean;
  userCount: number;
  createdAt?: string;
}

export interface RoleRecord {
  id: number;
  name: string;
  team: TeamType;
  reportsToRoleId: number | null;
  reportsToRoleName: string | null;
  level: number;
  isAdmin: boolean;
  isHr: boolean;
  isSingleUser?: boolean;
  isActive: boolean;
  permissions: RolePermissions;
  userCount: number;
  createdAt?: string;
}

export interface RoleTreeNode extends RoleRecord {
  children: RoleTreeNode[];
}

export interface TeamMember {
  id: number;
  name: string;
  email: string;
  phone: string;
  roleId: number;
  roleName: string;
  team: TeamType;
  roleLevel: number;
  reportingToId: number | null;
  reportingToName: string | null;
  cityId: number | null;
  cityName: string | null;
  locationId: number | null;
  locationName: string | null;
  resolvedLocationId: number | null;
  resolvedLocationName: string | null;
  mappedLabel: string;
  isActive: boolean;
  matchesFilter?: boolean;
  children?: TeamMember[];
}

export interface RoleHeadcount {
  roleId: number;
  roleName: string;
  team: TeamType;
  level: number;
  total: number;
  active: number;
  inactive: number;
}

export interface MyTeamResponse {
  scopeRootUserId: number;
  isAdminScope: boolean;
  tree: TeamMember[];
  flatList: TeamMember[];
  counts: {
    total: number;
    active: number;
    inactive: number;
    byRole: RoleHeadcount[];
  };
}

export type LeadOpsStatus = 'Pending RTO' | 'Pending Checker' | 'Checker Approved' | 'Rejected';

export interface LeadRecord {
  id: number;
  lead_code: string;
  customer_name: string;
  customer_phone: string;
  vehicle_number: string | null;
  product_name: string;
  amount: number;
  stage: string;
  ops_status: LeadOpsStatus;
  owner_user_id: number;
  owner_name: string;
  owner_role_name: string;
  city_id: number | null;
  city_name: string | null;
  state_name: string | null;
  location_id: number | null;
  location_name: string | null;
  created_by_name?: string | null;
  rto_actor_name?: string | null;
  rto_action_at?: string | null;
  rto_remark?: string | null;
  checker_actor_name?: string | null;
  checker_action_at?: string | null;
  checker_remark?: string | null;
  visibilityReason: string;
  created_at: string;
}

export interface LeadSalesUserSummary {
  id: number;
  name: string;
  email: string;
  roleName: string;
  roleLevel?: number;
  reportingToName?: string | null;
  cityId: number | null;
  cityName: string | null;
  locationId?: number | null;
  locationName: string | null;
  isActive: boolean;
}

export interface LeadCityOption {
  id: number;
  name: string;
  stateName: string;
  locationId: number;
  locationName: string;
}

export interface LeadVisibilityLookup {
  salesUser: {
    id: number;
    name: string;
    email: string;
    roleName: string;
    team: TeamType;
    cityId: number | null;
    cityName: string | null;
    isActive: boolean;
  } | null;
  salesReportingChain: Array<{
    id: number;
    name: string;
    email: string;
    roleName: string;
    team: TeamType;
    cityName: string | null;
    isActive: boolean;
  }>;
  city: {
    id: number;
    name: string;
    stateId: number;
    stateName: string;
  } | null;
  location: {
    id: number;
    name: string;
  } | null;
  visibleOperationUsers: Array<{
    id: number;
    name: string;
    email: string;
    role_name: string;
    location_name: string;
    is_active: number;
  }>;
  hiddenOperationUsers: Array<{
    id: number;
    name: string;
    email: string;
    role_name: string;
    location_name: string;
    is_active: number;
    reason: string;
  }>;
}

export interface ActivationAuditEntry {
  id: number;
  action: 'RAISED' | 'APPROVED' | 'REJECTED';
  remark: string | null;
  actedAt: string;
  actorName: string;
  actorEmail: string;
  actorRoleName: string;
}

export interface ActivationRequest {
  id: number;
  targetUserId: number;
  targetUserName: string;
  targetUserEmail: string;
  targetUserPhone: string;
  targetUserIsActive: boolean;
  targetRoleName: string;
  targetTeam: TeamType;
  targetMappedLabel: string;
  raisedByUserId: number;
  raisedByName: string;
  raisedByEmail: string;
  raisedByRoleName: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  decidedByUserId: number | null;
  decidedByName: string | null;
  decidedByEmail: string | null;
  hrRemark: string | null;
  raisedAt: string;
  decidedAt: string | null;
  auditTrail: ActivationAuditEntry[];
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  relatedRequestId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface DashboardSummary {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  totalRoles: number;
  totalStates: number;
  totalCities: number;
  totalLocations: number;
  pendingActivations: number;
  totalLeads: number;
}

export interface DashboardDayPoint {
  date: string;
  label: string;
  newUsers: number;
  activeUsers: number;
  newLeads: number;
}

export interface DashboardCharts {
  last30Days: DashboardDayPoint[];
  last30DaysSummary: {
    newUsers30d: number;
    activeUsers30d: number;
    newLeads30d: number;
  };
  usersByTeam: Array<{
    team: TeamType;
    total: number;
    active: number;
    inactive: number;
  }>;
  leadsByOpsStatus: Array<{
    status: string;
    count: number;
  }>;
}

