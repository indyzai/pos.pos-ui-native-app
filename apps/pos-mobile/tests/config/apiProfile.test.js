import { expect, test } from 'bun:test';
import { resolveMobileApiProfile } from '../../src/config/apiProfile';

test('web local profile uses the local gateway POS and auth APIs', () => {
  expect(resolveMobileApiProfile({ environment: 'local' })).toEqual({
    environment: 'local',
    posApiUrl: 'https://api.indyzai.local/pos/graphql',
    posBaseUrl: 'https://api.indyzai.local/pos/api',
    authApiUrl: 'https://api.indyzai.local/auth/api/v1',
  });
});
test('production is the default and supports configured public URLs', () => {
  expect(resolveMobileApiProfile({}).posApiUrl).toBe('https://api.indyzai.com/pos/api/graphql');
  expect(
    resolveMobileApiProfile({ environment: 'production', posApiUrl: 'https://example.test/graphql' })
      .posApiUrl,
  ).toBe('https://example.test/graphql');
});
test('local profile supports emulator or physical device hosts', () => {
  expect(
    resolveMobileApiProfile({ environment: 'local', posApiUrl: 'http://10.0.2.2:3501/api/graphql' })
      .posApiUrl,
  ).toBe('http://10.0.2.2:3501/api/graphql');
});

for (const platform of ['android', 'ios']) {
  test(`${platform} release build uses production even with local Expo values`, () => {
    expect(
      resolveMobileApiProfile({
        platform,
        environment: 'local',
        posApiUrl: 'http://localhost:3501/api/graphql',
        posBaseUrl: 'http://localhost:3501/api',
        authApiUrl: 'http://localhost:3504/api/v1',
      }),
    ).toEqual({
      environment: 'production',
      posApiUrl: 'https://api.indyzai.com/pos/api/graphql',
      posBaseUrl: 'https://api.indyzai.com/pos/api',
      authApiUrl: 'https://api.indyzai.com/auth/api/v1',
    });
  });
}

for (const platform of ['android', 'ios']) {
  test(`${platform} development build defaults to the local stack`, () => {
    expect(resolveMobileApiProfile({ platform, development: true }).posApiUrl).toBe(
      'https://api.indyzai.local/pos/graphql',
    );
  });
  test(`${platform} development build honours overrides and the production profile`, () => {
    expect(
      resolveMobileApiProfile({ platform, development: true, posApiUrl: 'http://10.0.2.2:9201/graphql' })
        .posApiUrl,
    ).toBe('http://10.0.2.2:9201/graphql');
    expect(
      resolveMobileApiProfile({ platform, development: true, environment: 'production' }).authApiUrl,
    ).toBe('https://api.indyzai.com/auth/api/v1');
  });
}
