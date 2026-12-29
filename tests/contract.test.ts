import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { compareGaps, unsupportedOperations } from '../vendor/pos-ui-shared/contract/checkOperations.mjs';
import contract from '../vendor/pos-ui-shared/contract/pos-contract.json';
import knownGaps from './known-gaps.json';

const root = join(import.meta.dir, '..');

// known-gaps.json lists the operations the API cannot answer yet. It may only shrink.
test('the apps send only operations the API supports, apart from the known gaps', () => {
  const gaps = unsupportedOperations(
    [
      join(root, 'apps'),
      join(root, 'vendor/pos-ui-shared/packages'),
      join(root, 'vendor/pos-ui-shared/packages-native'),
    ],
    contract,
  );
  expect(compareGaps(gaps, knownGaps)).toEqual({ added: [], fixed: [] });
});
