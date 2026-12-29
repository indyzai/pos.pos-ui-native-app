import { Platform } from 'react-native';
import { appStorageKeys } from '@indyzai/pos-auth/storage-keys';
import { createRuntimeEnvironmentManager, type ApiEnvironment } from '@indyzai/pos-api/runtime-env';

export type { ApiEnvironment };

// Development builds default to the local stack (switchable in device settings) and installed release
// apps always use production. A web build follows EXPO_PUBLIC_API_ENVIRONMENT.
const selected = process.env.EXPO_PUBLIC_API_ENVIRONMENT;
const manager = createRuntimeEnvironmentManager({
  storageKey: appStorageKeys.admin.apiEnvironment,
  development:
    selected === 'production' ? false : Platform.OS === 'web' && selected === 'local' ? true : undefined,
});

export const getApiEnvironment = manager.getApiEnvironment;
export const setApiEnvironment = manager.setApiEnvironment;
export const getRuntimeApiUrls = manager.getRuntimeApiUrls;
