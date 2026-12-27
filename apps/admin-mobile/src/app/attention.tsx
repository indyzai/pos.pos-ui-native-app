import { BottomNavigationProvider } from '@indyzai/pos-ui-native';
import { AttentionScreen } from '../features/attention/AttentionScreen';
import { BottomNavigation } from '../shared/components/navigation/BottomNavigation';
export default function AttentionRoute() {
  return (
    <BottomNavigationProvider>
      <AttentionScreen />
      <BottomNavigation />
    </BottomNavigationProvider>
  );
}
