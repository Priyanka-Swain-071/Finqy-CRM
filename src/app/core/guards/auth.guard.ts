import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { PermissionAction } from '../models/types';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isLoggedIn()) return true;
  return router.createUrlTree(['/login']);
};

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
  if (auth.isAdmin()) return true;

  toast.error('Access Denied', 'Only administrators can open that admin panel section.');
  return router.createUrlTree(['/dashboard']);
};

export function permissionGuard(moduleName: string, action: PermissionAction = 'View'): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const toast = inject(ToastService);
    const router = inject(Router);

    if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
    if (auth.hasPermission(moduleName, action)) return true;

    toast.error('Permission Denied', `Your role lacks "${moduleName}:${action}" permission.`);
    return router.createUrlTree(['/dashboard']);
  };
}

export const hrGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
  if (auth.isHr() || auth.isAdmin()) return true;
  return router.createUrlTree(['/activation-requests']);
};

export const teamAccessGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
  if (auth.canViewTeam()) return true;

  toast.info('No Team Downline', 'Your role level does not have a reporting team.');
  return router.createUrlTree(['/dashboard']);
};

