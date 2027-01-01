import { useEffect, useState } from 'react';
import { kvStore } from '@indyzai/pos-storage-native';
import { getActiveAuthSession } from '@indyzai/pos-auth/session';
import { appStorageKeys } from '@indyzai/pos-auth/storage-keys';
import type { StoreModifierGroup } from '@indyzai/feature-billing/domain/restaurantModifiers';
import { requestPos } from '../../core/api/posApi';

const QUERY = `query BillingModifierGroups {
  modifierGroups { id name selection sortOrder modifiers { id name priceDelta sortOrder } }
}`;

/** The store's modifier groups: the saved ones at once, then the server's when it can be reached. */
export function useModifierGroups(): StoreModifierGroup[] {
  const [groups, setGroups] = useState<StoreModifierGroup[]>([]);
  useEffect(() => {
    const session = getActiveAuthSession();
    if (!session) return;
    let active = true;
    const tenantId = String(session.tenant.id);
    const key = appStorageKeys.pos.modifierGroups(tenantId);
    void (async () => {
      const saved = await kvStore.get(key);
      if (saved && active) setGroups(JSON.parse(saved) as StoreModifierGroup[]);
    })()
      .catch(() => undefined)
      .then(async () => {
        const data = await requestPos<{ modifierGroups: StoreModifierGroup[] }>(
          session.token,
          tenantId,
          QUERY,
        );
        if (active) setGroups(data.modifierGroups);
        await kvStore.set(key, JSON.stringify(data.modifierGroups));
      })
      // Offline: the saved groups stay.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return groups;
}
