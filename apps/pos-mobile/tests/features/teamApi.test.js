import { afterEach, expect, mock, test } from 'bun:test';
import { setActiveDatabase } from '@indyzai/pos-database';

mock.module('@indyzai/pos-database/client', () => ({
  hasNativeDatabase: false,
  getDatabase: () => undefined,
}));
mock.module('@indyzai/pos-database/migrations', () => ({ initializeDatabase: () => undefined }));
const { createTeamApi } = await import('@indyzai/feature-organization/team-api');

const scope = {
  tenantId: 'tenant',
  userId: 'user',
  role: 'manager',
  storeIds: ['store'],
  deviceId: 'device',
};
function database() {
  const tables = new Map();
  return {
    scope,
    transaction: async (_tables, work) => work(),
    collection(name) {
      const rows = tables.get(name) ?? new Map();
      tables.set(name, rows);
      return {
        list: async () => [...rows.values()],
        get: async (id) => rows.get(id),
        put: async (record) => {
          rows.set(record.id, record);
        },
        putMany: async (records) => {
          for (const record of records) rows.set(record.id, record);
        },
        replace: async (records) => {
          rows.clear();
          for (const record of records) rows.set(record.id, record);
        },
      };
    },
  };
}
afterEach(() => setActiveDatabase(null));

test('staff are created on the server at once, then the list is refreshed; the PIN is never stored', async () => {
  const db = database();
  setActiveDatabase(db);
  const calls = [];
  let members = [{ id: '1', name: 'Manager', email: 'manager@example.com', role: 'manager', isActive: true }];
  const api = createTeamApi({
    getContext: () => ({ database: db, scope: 'scope', tenant: 'tenant', token: 'token' }),
    request: async (_token, _tenant, query, variables) => {
      calls.push({ query, variables });
      if (query.includes('createDeviceUser')) {
        members = [
          ...members,
          {
            id: '2',
            name: 'Cashier',
            phone: '9876543210',
            role: 'cashier',
            isActive: true,
            isDeviceUser: true,
          },
        ];
        return { createDeviceUser: members.at(-1) };
      }
      return { teamMembers: members };
    },
  });
  await api.refresh();
  expect((await db.collection('users').list()).map((row) => row.payload.role)).toEqual(['manager']);
  const created = await api.create(
    { name: 'Cashier', phone: '9876543210', pin: '1234', role: 'cashier' },
    'request-1',
  );
  expect(created).toEqual({ id: '2' });
  expect(calls[1].variables.details).toEqual({
    clientRequestId: 'request-1',
    name: 'Cashier',
    email: undefined,
    phone: '9876543210',
    pin: '1234',
    role: 'cashier',
  });
  expect(await db.collection('sync_outbox').list()).toEqual([]);
  expect((await db.collection('users').list()).some((row) => 'pin' in row.payload)).toBe(false);
  expect((await db.collection('users').list()).map((row) => row.payload.role).sort()).toEqual([
    'cashier',
    'manager',
  ]);
});

test('without a connection nothing is saved and the reason is shown', async () => {
  const db = database();
  setActiveDatabase(db);
  const sent = [];
  const api = createTeamApi({
    getContext: () => ({ database: db, scope: 'scope', tenant: 'tenant', token: 'token' }),
    request: async (_token, _tenant, _query, variables) => {
      sent.push(variables.details);
      throw new Error('Network request failed');
    },
  });
  await expect(
    api.create({ name: 'Priya', email: ' Priya@External.Test ', pin: '1234', role: 'cashier' }, 'request-1'),
  ).rejects.toThrow('Network request failed');
  expect(sent).toHaveLength(1);
  expect(sent[0].email).toBe('priya@external.test');
  expect(sent[0].phone).toBeUndefined();
  expect(await db.collection('users').list()).toEqual([]);
  expect(await db.collection('sync_outbox').list()).toEqual([]);
});

test('contact validation rejects an empty identity before contacting the server', async () => {
  const db = database();
  setActiveDatabase(db);
  const api = createTeamApi({
    getContext: () => ({ database: db, scope: 'scope', tenant: 'tenant', token: 'token' }),
    request: async () => {
      throw new Error('Unexpected request');
    },
  });
  await expect(api.create({ name: 'Priya', pin: '1234', role: 'cashier' }, 'r')).rejects.toThrow(
    'email address or mobile',
  );
  expect(await db.collection('sync_outbox').list()).toEqual([]);
});
