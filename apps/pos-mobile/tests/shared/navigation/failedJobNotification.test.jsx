import React from 'react';
import { act, create } from 'react-test-renderer';
import { expect, mock, test } from 'bun:test';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const shared = '../../../../../vendor/pos-ui-shared/packages-native/sync-native/src';
let listener;
const database = {
  collection: () => ({
    subscribe: (fn) => {
      listener = fn;
      return () => {
        listener = undefined;
      };
    },
  }),
};
let local = { database, status: 'ready' };
const reads = [];
mock.module('react-native', () => ({ Text: 'Text' }));
mock.module('@indyzai/pos-ui-native', () => ({
  AppPressable: 'AppPressable',
  AppFormDialog: 'AppFormDialog',
  AppFormField: 'AppFormField',
  useAppTheme: () => ({ themeColors: {} }),
}));
mock.module('@indyzai/pos-database', () => ({ useLocalDatabase: () => local }));
mock.module(`${shared}/SyncJobTree`, () => ({ SyncJobTree: () => null }));
mock.module(`${shared}/nativeRuntime`, () => ({ getActiveNativeSyncRuntime: () => undefined }));
mock.module(`${shared}/corrections`, () => ({
  listNativeSyncJobs: (database) =>
    new Promise((resolve, reject) => reads.push({ database, resolve, reject })),
  correctNativeJobFields: async () => {},
  nativeCorrectionInput: () => ({}),
}));
const { FailedJobCorrections } = await import(`${shared}/FailedJobCorrections`);
const failed = (id) => ({ id, status: 'failed', dependencies: [], error: { code: 'VALIDATION_FAILED' } });
test('the sync jobs view coalesces refreshes, excludes normal waits and isolates database changes', async () => {
  let view,
    attention = 0;
  const render = (open = false) => (
    <FailedJobCorrections open={open} onAttention={(count) => (attention = count)} />
  );
  await act(async () => {
    view = create(render());
  });
  expect(view.root.findAllByType('AppFormDialog')).toHaveLength(0);
  // The initial read becomes obsolete while another queue notification is pending.
  await act(async () => {
    listener();
    reads[0].resolve([failed('stale')]);
  });
  expect(reads).toHaveLength(2);
  await act(async () => {
    reads[1].resolve([{ id: 'waiting', status: 'pending', blockedReason: 'parent: pending' }]);
  });
  expect(attention).toBe(0);
  await act(async () => {
    listener();
  });
  await act(async () => {
    reads[2].resolve([
      failed('a'),
      { ...failed('b'), status: 'conflict' },
      { ...failed('cancelled'), error: { code: 'CANCELLED' } },
    ]);
  });
  expect(attention).toBe(2);
  await act(async () => {
    listener();
  });
  const nextDatabase = { ...database };
  local = { database: nextDatabase, status: 'ready' };
  await act(async () => {
    view.update(render());
  });
  expect(attention).toBe(0);
  await act(async () => {
    reads[3].resolve([failed('old-owner')]);
    reads[4].resolve([failed('new-owner')]);
  });
  expect(attention).toBe(1);
  await act(async () => view.update(render(true)));
  expect(view.root.findAllByType('AppFormDialog')).toHaveLength(1);
  await act(async () => view.unmount());
});
