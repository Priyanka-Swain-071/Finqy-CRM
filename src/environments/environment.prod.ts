export interface AppEnvironment {
  production: boolean;
  apiBaseUrl: string;
  enablePersonaSwitcher: boolean;
  prefillDemoLogin: boolean;
}

export const environment: AppEnvironment = {
  production: true,
  apiBaseUrl: '/api',
  enablePersonaSwitcher: false,
  prefillDemoLogin: false,
};
