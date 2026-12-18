export interface AppEnvironment {
  production: boolean;
  apiBaseUrl: string;
  enablePersonaSwitcher: boolean;
  prefillDemoLogin: boolean;
}

export const environment: AppEnvironment = {
  production: false,
  apiBaseUrl: '/api',
  enablePersonaSwitcher: true,
  prefillDemoLogin: true,
};
