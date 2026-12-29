export type ApiProfile = 'local' | 'production';
export function resolveMobileApiProfile(values: {
  platform?: string;
  /** Metro development build (`__DEV__`). Installed release apps pass false. */
  development?: boolean;
  environment?: string;
  posApiUrl?: string;
  posBaseUrl?: string;
  authApiUrl?: string;
}) {
  const native = values.platform === 'android' || values.platform === 'ios';
  // A release app on a phone always talks to production, whatever .env was bundled with it.
  const release = native && !values.development;
  const selected = values.environment ?? (values.development ? 'local' : 'production');
  const environment: ApiProfile = !release && selected === 'local' ? 'local' : 'production';
  const defaults =
    environment === 'local'
      ? {
          posApiUrl: 'https://api.indyzai.local/pos/graphql',
          posBaseUrl: 'https://api.indyzai.local/pos/api',
          authApiUrl: 'https://api.indyzai.local/auth/api/v1',
        }
      : {
          posApiUrl: 'https://api.indyzai.com/pos/api/graphql',
          posBaseUrl: 'https://api.indyzai.com/pos/api',
          authApiUrl: 'https://api.indyzai.com/auth/api/v1',
        };
  return {
    environment,
    posApiUrl: (!release && values.posApiUrl) || defaults.posApiUrl,
    posBaseUrl: (!release && values.posBaseUrl) || defaults.posBaseUrl,
    authApiUrl: (!release && values.authApiUrl) || defaults.authApiUrl,
  };
}
