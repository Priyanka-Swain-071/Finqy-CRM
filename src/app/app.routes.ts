import { Routes } from '@angular/router';
import { authGuard, permissionGuard, teamAccessGuard } from './core/guards/auth.guard';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'users',
        loadComponent: () => import('./features/users/users.component').then((m) => m.UsersComponent),
        canActivate: [permissionGuard('Users', 'View')],
      },
      {
        path: 'locations',
        loadComponent: () =>
          import('./features/locations/locations.component').then((m) => m.LocationsComponent),
        canActivate: [permissionGuard('Locations', 'View')],
      },
      {
        path: 'roles',
        loadComponent: () => import('./features/roles/roles.component').then((m) => m.RolesComponent),
        canActivate: [permissionGuard('Roles', 'View')],
      },
      {
        path: 'my-team',
        loadComponent: () =>
          import('./features/my-team/my-team.component').then((m) => m.MyTeamComponent),
        canActivate: [teamAccessGuard, permissionGuard('Team', 'View')],
      },
      {
        path: 'my-team/:id',
        loadComponent: () =>
          import('./features/my-team/my-team.component').then((m) => m.MyTeamComponent),
        canActivate: [teamAccessGuard, permissionGuard('Team', 'View')],
      },
      {
        path: 'leads',
        loadComponent: () => import('./features/leads/leads.component').then((m) => m.LeadsComponent),
        canActivate: [permissionGuard('Lead', 'View')],
      },
      {
        path: 'activation-requests',
        loadComponent: () =>
          import('./features/activation-requests/activation-requests.component').then(
            (m) => m.ActivationRequestsComponent
          ),
        canActivate: [permissionGuard('ActivationRequests', 'View')],
      },
      {
        path: 'api-docs',
        loadComponent: () =>
          import('./features/api-docs/api-docs.component').then((m) => m.ApiDocsComponent),
      },
    ],
  },
  {
    path: '**',
    loadComponent: () =>
      import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
