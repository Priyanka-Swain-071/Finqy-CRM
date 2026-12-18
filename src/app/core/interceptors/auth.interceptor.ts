import { HttpContext, HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

export const SILENT_AUTH_CHECK = new HttpContextToken<boolean>(() => false);
const RETRY_AFTER_REFRESH = new HttpContextToken<boolean>(() => false);

let lastGlobalErrorToastAt = 0;
const GLOBAL_ERROR_DEBOUNCE_MS = 3000;

export function resetGlobalErrorToastThrottle(): void {
  lastGlobalErrorToastAt = 0;
}

function isAuthLifecycleUrl(url: string): boolean {
  return (
    url.includes('/auth/login') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/logout')
  );
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);

  const cloned = req.clone({ withCredentials: true });

  return next(cloned).pipe(
    catchError((err: HttpErrorResponse) => {
      const isSilent = req.context.get(SILENT_AUTH_CHECK);
      const alreadyRetried = req.context.get(RETRY_AFTER_REFRESH);

      if (!isSilent && (err.status === 0 || err.status >= 500)) {
        const now = Date.now();
        if (now - lastGlobalErrorToastAt >= GLOBAL_ERROR_DEBOUNCE_MS) {
          lastGlobalErrorToastAt = now;
          if (err.status === 0) {
            toast.error(
              'Server Unreachable',
              'Unable to reach the backend API. Check your network connection or ensure the server is running.'
            );
          } else {
            const serverMsg =
              (typeof err.error?.error === 'string' && err.error.error) ||
              'An unexpected server error occurred. Please try again shortly.';
            toast.error('Server Error', serverMsg);
          }
        }
        return throwError(() => err);
      }

      if (err.status !== 401 || isAuthLifecycleUrl(req.url) || isSilent) {
        return throwError(() => err);
      }

      if (alreadyRetried) {
        toast.warning('Session Expired', 'Please log in again to continue.');
        auth.clearSession(true);
        return throwError(() => err);
      }

      return from(auth.refreshSession()).pipe(
        switchMap((refreshed) => {
          if (refreshed) {
            const retried = cloned.clone({
              context: new HttpContext().set(RETRY_AFTER_REFRESH, true),
            });
            return next(retried);
          }
          toast.warning('Session Expired', 'Please log in again to continue.');
          auth.clearSession(true);
          return throwError(() => err);
        })
      );
    })
  );
};
