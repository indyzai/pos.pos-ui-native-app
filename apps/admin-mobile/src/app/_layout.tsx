import { Stack, usePathname, useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { startClarity } from '../config/clarity';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@indyzai/pos-state';
import { useAppTheme } from '@indyzai/pos-ui-native';
import { StartupBrandGate } from '@indyzai/feature-organization/StartupBrandGate';
import * as SplashScreen from 'expo-splash-screen';
import { AuthSessionProvider, useAuthSession } from '../auth/AuthSessionContext';
import { DatabaseProvider } from '../providers/DatabaseProvider';
import { Platform, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '../shared/components/layout/AppHeader';
import { GlobalDataLoader } from '../shared/components/layout/GlobalDataLoader';
import { AppHeaderProvider } from '@indyzai/pos-ui-native';
import { TabletNavigationPane } from '../shared/components/navigation/TabletNavigationPane';
import { SnackbarProvider } from '@indyzai/pos-ui-native/snackbar';
import { AppPaperProvider } from '@indyzai/pos-ui-native';
import {
  visibleNavigationItems,
  primaryNavigationItems,
  moreNavigationItems,
  isNavigationRouteAllowed,
} from '../shared/navigation/routes';
import { useFeatureToggles } from '@indyzai/feature-flags/react';

if (Platform.OS !== 'web') void SplashScreen.preventAutoHideAsync().catch(() => undefined);
const hideNativeSplash = () => {
  if (Platform.OS !== 'web') void SplashScreen.hideAsync().catch(() => undefined);
};

export default function RootLayout() {
  useEffect(() => {
    void startClarity();
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StartupBrandGate surface="admin" onReady={hideNativeSplash}>
          <AppPaperProvider>
            <ThemedSnackbarProvider>
              <AuthSessionProvider>
                <DatabaseProvider>
                  <AppHeaderProvider>
                    <RootNavigator />
                  </AppHeaderProvider>
                </DatabaseProvider>
              </AuthSessionProvider>
            </ThemedSnackbarProvider>
          </AppPaperProvider>
        </StartupBrandGate>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function ThemedSnackbarProvider({ children }: { children: ReactNode }) {
  const { themeColors } = useAppTheme();
  return <SnackbarProvider colors={themeColors}>{children}</SnackbarProvider>;
}

function RootNavigator() {
  const { isDark, themeColors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const [navigationCollapsed, setNavigationCollapsed] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { authenticated, initializing, session } = useAuthSession();
  const { flags } = useFeatureToggles();
  useEffect(() => {
    const publicRoutes = ['/', '/login', '/signup', '/auth/callback', '/device-setup'];
    const normalizedPath = pathname.replace(/\/$/, '') || '/';
    if (!initializing && !authenticated && !publicRoutes.includes(normalizedPath)) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.location.replace('/login');
      } else {
        router.replace('/login');
      }
      return;
    }
    // Without the store's details its switches look off: judge a page once they are here.
    if (
      !initializing &&
      authenticated &&
      session?.organization &&
      !publicRoutes.includes(normalizedPath) &&
      normalizedPath !== '/profile'
    ) {
      const allowed = isNavigationRouteAllowed(
        normalizedPath,
        visibleNavigationItems(
          [...primaryNavigationItems, ...moreNavigationItems],
          flags,
          session.tenant.role,
          session.user.role,
          session.organization?.permissions,
        ),
      );
      if (!allowed && normalizedPath !== '/billing') router.replace('/settings');
    }
  }, [authenticated, initializing, pathname, router, flags, session]);
  const headerHidden = ['/', '/login', '/signup', '/auth/callback', '/device-setup'].includes(pathname);
  const showLeftNavigation = !headerHidden && width >= 700 && width > height;
  return (
    <View style={{ flex: 1, backgroundColor: themeColors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={{ flex: 1, position: 'relative' }}>
        {!headerHidden && <GlobalDataLoader />}
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {showLeftNavigation && (
            <SafeAreaView edges={['top', 'left']} style={{ backgroundColor: themeColors.shell }}>
              <TabletNavigationPane collapsed={navigationCollapsed} />
            </SafeAreaView>
          )}
          <View style={{ flex: 1 }}>
            {!headerHidden && (
              <SafeAreaView
                edges={showLeftNavigation ? ['top', 'right'] : ['top', 'left', 'right']}
                style={{ backgroundColor: themeColors.background }}
              >
                <AppHeader
                  onMenuToggle={
                    showLeftNavigation ? () => setNavigationCollapsed((value) => !value) : undefined
                  }
                  navigationCollapsed={navigationCollapsed}
                />
              </SafeAreaView>
            )}
            <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="login" />
              <Stack.Screen name="signup" />
              <Stack.Screen name="reports" />
              <Stack.Screen name="orders" />
              <Stack.Screen name="inventory" />
              <Stack.Screen name="customers" />
              <Stack.Screen name="team" />
              <Stack.Screen name="billing" />
              <Stack.Screen name="inventory-reconciliation" />
              <Stack.Screen name="attention" />
              <Stack.Screen name="profile" />
              <Stack.Screen name="device-setup" />
              <Stack.Screen name="settings" />
              <Stack.Screen name="purchases" />
            </Stack>
          </View>
        </View>
      </View>
    </View>
  );
}
