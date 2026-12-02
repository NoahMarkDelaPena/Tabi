import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import {
  accountBalances, accountSplit, accountTxns, getAccount, getMeta, saveAccount,
  softDelete, undelete,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { confirm, toast } from '@/lib/feedback';
import { formatMoney, parseSigned, toInput } from '@/lib/money';
import { NumberFlow } from '@/lib/NumberFlow';
import { radius, space, type, useColors } from '@/lib/theme';
import {
  Button, Card, Divider, Empty, Enter, Foot, Input, Label, Meta, SectionTitle,
  Title, TxnItem, Value,
} from '@/lib/ui';

export default function Account() {
  const c = useColors();
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tick, setTick] = useState(0);
  const [edit, setEdit] = useState<{ name: string; opening: string } | null>(null);

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const account = useQuery((db) => accountBalances(db).find((a) => a.id === id) ?? null, [id, tick]);
  const rows = useQuery((db) => (id ? accountTxns(db, id) : []), [id, tick]) ?? [];
  const others = useQuery((db) => accountBalances(db).length, [tick]) ?? 1;
  const refresh = () => setTick((t) => t + 1);

  const opening = useQuery((db) => (id ? getAccount(db, id)?.opening_minor ?? 0 : 0), [id, tick]) ?? 0;
  const split = useQuery((db) => accountSplit(db, id), [id, tick])
    ?? { balance_minor: 0, set_aside_minor: 0, free_minor: 0 };
  const moved = (account?.balance_minor ?? 0) - opening;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}
        showsVerticalScrollIndicator={false}
      >
        <Enter style={{ alignItems: 'center' }}>
          <Label>{account?.name ?? 'Account'}</Label>
          <View style={{ marginTop: space.xs }}>
            <NumberFlow
              value={formatMoney(account?.balance_minor ?? 0, symbol)}
              size={40}
              color={(account?.balance_minor ?? 0) < 0 ? c.destructive : c.fg}
            />
          </View>
        </Enter>

        <Enter delay={40}>
          <Card>
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Meta style={{ color: c.subtleFg }}>Opening</Meta>
                <Value>{formatMoney(opening, symbol)}</Value>
              </View>
              <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
                <Meta style={{ color: c.subtleFg }}>Since then</Meta>
                <Value style={{ color: moved < 0 ? c.destructive : c.success }}>
                  {moved >= 0 ? '+' : ''}{formatMoney(moved, symbol)}
                </Value>
              </View>
            </View>
            {split.set_aside_minor > 0 && (
              <Foot>
                <View style={{ flex: 1, gap: 2 }}>
                  <Meta style={{ color: c.subtleFg }}>Set aside for goals</Meta>
                  <Value>{formatMoney(split.set_aside_minor, symbol)}</Value>
                </View>
                <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
                  <Meta style={{ color: c.subtleFg }}>Free</Meta>
                  <Value style={{ color: split.free_minor < 0 ? c.destructive : c.success }}>
                    {formatMoney(split.free_minor, symbol)}
                  </Value>
                </View>
              </Foot>
            )}
            {split.free_minor < 0 && (
              <Label style={{ color: c.destructive, marginTop: space.sm }}>
                Your goals claim more than this account holds.
              </Label>
            )}
            <Foot>
              <Meta style={{ color: c.subtleFg }}>
                {rows.length} {rows.length === 1 ? 'record' : 'records'}
              </Meta>
              <Pressable
                hitSlop={10}
                onPress={() => account && setEdit({ name: account.name, opening: toInput(opening) })}
              >
                <Meta style={{ color: c.fg }}>Edit</Meta>
              </Pressable>
            </Foot>
          </Card>
        </Enter>

        <View>
          <SectionTitle count={rows.length}>Everything through it</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            {rows.length === 0 ? (
              <Empty icon="receipt-outline" title="Nothing yet" hint="Records on this account show up here." />
            ) : (
              rows.map((t, i) => (
                <View key={t.id}>
                  {i > 0 && <Divider inset={52} />}
                  <TxnItem row={t} symbol={symbol} onPress={() => router.push(`/txn?id=${t.id}`)} />
                </View>
              ))
            )}
          </Card>
        </View>
      </ScrollView>

      <Modal visible={!!edit} transparent animationType="fade" onRequestClose={() => setEdit(null)}>
        <Pressable
          onPress={() => setEdit(null)}
          style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: space.xl }}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <Card style={{ gap: space.md }}>
              <Title style={{ textAlign: 'center' }}>Edit account</Title>
              <Input
                placeholder="Name"
                value={edit?.name ?? ''}
                onChangeText={(name) => setEdit((e) => (e ? { ...e, name } : e))}
              />
              <View>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Input
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    value={edit?.opening ?? ''}
                    onChangeText={(opening) => setEdit((e) => (e ? { ...e, opening } : e))}
                    style={[type.num, { flex: 1, fontSize: 20 }]}
                  />
                  {/* decimal-pad has no minus key on Android. */}
                  <Pressable
                    onPress={() => setEdit((e) => (e ? {
                      ...e,
                      opening: e.opening.startsWith('-') ? e.opening.slice(1) : `-${e.opening}`,
                    } : e))}
                    style={({ pressed }) => ({
                      width: 56, borderRadius: radius.md, backgroundColor: c.fill,
                      alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Value style={{ fontSize: 20 }}>±</Value>
                  </Pressable>
                </View>
                <Label style={{ marginTop: space.sm }}>
                  Opening balance: what this account held before Tabi.
                  A card you owe on is negative.
                </Label>
              </View>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {others > 1 && (
                  <Button
                    title="Delete"
                    variant="outline"
                    style={{ flex: 1 }}
                    onPress={() => confirm({
                      title: `Delete ${account?.name}?`,
                      message: 'Its records stay, but they lose the account they were on.',
                      actions: [
                        { label: 'Cancel', cancel: true },
                        {
                          label: 'Delete', destructive: true,
                          onPress: () => {
                            softDelete(db, 'accounts', id);
                            setEdit(null);
                            router.back();
                            toast('Account deleted', undefined, 'done', {
                              label: 'Undo',
                              onPress: () => undelete(db, 'accounts', id),
                            });
                          },
                        },
                      ],
                    })}
                  />
                )}
                <Button
                  title="Save"
                  disabled={!edit?.name.trim()}
                  style={{ flex: 1 }}
                  onPress={() => {
                    if (!edit?.name.trim() || !account) return;
                    saveAccount(db, {
                      id,
                      name: edit.name,
                      type: getAccount(db, id)?.type ?? 'bank',
                      // An empty field means zero, not "invalid".
                      opening_minor: parseSigned(edit.opening) ?? 0,
                    });
                    setEdit(null);
                    refresh();
                    toast('Account saved');
                  }}
                />
              </View>
            </Card>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
