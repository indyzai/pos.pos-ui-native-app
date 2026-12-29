import { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  ATTENTION_QUERY,
  DECIDE_ATTENTION,
  attentionActionLabel,
  attentionDecisions,
  attentionReference,
  attentionTitle,
  type AttentionDecision,
  type AttentionItem,
} from '@indyzai/pos-sync';
import { usePermissions } from '@indyzai/pos-auth/permissions';
import { getActiveAuthSession, useAuthSession } from '@indyzai/pos-auth/session';
import { AppPressable, showSnackbar, useAppTheme } from '@indyzai/pos-ui-native';
import { translateUI } from '@indyzai/pos-ui-native/i18n';
import { requestPos } from '../../core/api/posApi';

function send<T>(query: string, variables?: Record<string, unknown>) {
  const session = getActiveAuthSession();
  if (!session) throw new Error('Sign in first.');
  return requestPos<T>(session.token, String(session.tenant.id), query, variables);
}

/** Work of every till in the branch that a manager has to settle. It needs the server. */
export function AttentionScreen() {
  const { themeColors: c } = useAppTheme();
  const { can } = usePermissions('admin');
  const { session } = useAuthSession();
  const tenant = session?.tenant.id;
  const allowed = can('manager.actions');
  const [items, setItems] = useState<AttentionItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems((await send<{ attentionItems: AttentionItem[] }>(ATTENTION_QUERY)).attentionItems);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load the list.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    setItems([]);
    if (allowed && tenant) void load();
  }, [allowed, tenant, load]);

  async function decide(item: AttentionItem, decision: AttentionDecision) {
    setBusy(true);
    try {
      await send(DECIDE_ATTENTION, { id: item.id, decision, reason: reasons[item.id]?.trim() });
      await load();
    } catch (reason) {
      showSnackbar('Not settled', reason instanceof Error ? reason.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[s.screen, { backgroundColor: c.background }]}>
      <Text style={[s.title, { color: c.text }]}>{translateUI('Needs a manager')}</Text>
      <FlatList
        data={allowed ? items : []}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={() => void load()}
        contentContainerStyle={{ gap: 12, paddingVertical: 16 }}
        ListEmptyComponent={
          <Text style={{ color: error ? c.error : c.textSecondary }}>
            {!allowed
              ? 'Manager access required.'
              : error || (loading ? '' : 'Nothing needs your attention.')}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={[s.card, { backgroundColor: c.surface, borderColor: c.outline }]}>
            <Text style={{ color: c.text, fontWeight: '700' }}>
              {[attentionTitle(item), attentionReference(item)].filter(Boolean).join(' · ')}
            </Text>
            <Text style={{ color: c.textSecondary }}>{new Date(item.createdAt).toLocaleString()}</Text>
            <Text style={{ color: c.textSecondary }}>{item.reason}</Text>
            <TextInput
              accessibilityLabel={`Reason for ${attentionTitle(item)}`}
              placeholder="Reason"
              placeholderTextColor={c.textSecondary}
              maxLength={200}
              value={reasons[item.id] ?? ''}
              onChangeText={(reason) => setReasons((all) => ({ ...all, [item.id]: reason }))}
              style={[s.input, { color: c.text, borderColor: c.outline }]}
            />
            <View style={s.actions}>
              {attentionDecisions(item).map((decision) => {
                const disabled = busy || (decision !== 'RETRY' && !reasons[item.id]?.trim());
                return (
                  <AppPressable
                    key={decision}
                    accessibilityRole="button"
                    disabled={disabled}
                    onPress={() => void decide(item, decision)}
                    style={[s.button, { opacity: disabled ? 0.4 : 1 }]}
                  >
                    <Text style={{ color: decision === 'VOID' ? c.error : c.primary, fontWeight: '700' }}>
                      {translateUI(attentionActionLabel[decision])}
                    </Text>
                  </AppPressable>
                );
              })}
            </View>
          </View>
        )}
      />
    </View>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, padding: 18, paddingBottom: 100 },
  title: { fontSize: 26, fontWeight: '800' },
  card: { padding: 16, borderWidth: 1, borderRadius: 14, gap: 8 },
  input: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderRadius: 12 },
  actions: { flexDirection: 'row', gap: 8 },
  button: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
});
