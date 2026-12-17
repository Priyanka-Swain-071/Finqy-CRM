import { Routes } from '@angular/router';
import { authGuard, adminGuard } from './core/guards/auth.guard';
import { ShellComponent } from './layout/shell.component';
import { LoginComponent } from './features/login/login.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { UsersComponent } from './features/users/users.component';
import { LocationsComponent } from './features/locations/locations.component';
import { RolesComponent } from './features/roles/roles.component';
import { MyTeamComponent } from './features/my-team/my-team.component';
import { LeadsComponent } from './features/leads/leads.component';
import { ActivationRequestsComponent } from './features/activation-requests/activation-requests.component';
import { ApiDocsComponent } from './features/api-docs/api-docs.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', component: DashboardComponent },
      { path: 'users', component: UsersComponent, canActivate: [adminGuard] },
      { path: 'locations', component: LocationsComponent, canActivate: [adminGuard] },
      { path: 'roles', component: RolesComponent, canActivate: [adminGuard] },
      { path: 'my-team', component: MyTeamComponent },
      { path: 'my-team/:id', component: MyTeamComponent },
      { path: 'leads', component: LeadsComponent },
      { path: 'activation-requests', component: ActivationRequestsComponent },
      { path: 'api-docs', component: ApiDocsComponent },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
