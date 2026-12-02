import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import {
  addToGoal, getMeta, listAccounts, listGoals, saveGoal, softDelete, type Goal,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { DatePicker } from '@/lib/Calendar';
import { confirm, toast } from '@/lib/feedback';
import { formatDate, formatMoney, parseAmount, toInput, todayIso } from '@/lib/money';
import { radius, space, type, useColors } from '@/lib/theme';
import {
  Button, Card, Chip, Divider, Empty, Enter, Foot, Input, Label, Meta, Num,
  Progress, SectionTitle, Title, Value,
} from '@/lib/ui';

type Draft = {
  id?: string; name: string; target: string; due: string | null;
  /** Which account this money is already sitting in. */
  accountId: string | null;
};

export default function Goals() {
  const c = useColors();
  const db = useSQLiteContext();
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [moving, setMoving] = useState<{ goal: Goal; amount: string; out: boolean } | null>(null);
  const [picking, setPicking] = useState(false);

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const goals = useQuery((db) => listGoals(db), [tick]) ?? [];
  const accounts = useQuery((db) => listAccounts(db), [tick]) ?? [];
  const refresh = () => setTick((t) => t + 1);

  const saved = goals.reduce((n, g) => n + g.saved_minor, 0);
  const target = goals.reduce((n, g) => n + g.target_minor, 0);

  function save() {
    if (!draft) return;
    const minor = parseAmount(draft.target);
    if (!minor || !draft.name.trim()) return;
    saveGoal(db, {
      id: draft.id, name: draft.name, target_minor: minor,
      due: draft.due, account_id: draft.accountId,
    });
    setDraft(null);
    refresh();
    toast(draft.id ? 'Goal saved' : `${draft.name.trim()} added`);
  }

  function move() {
    if (!moving) return;
    const minor = parseAmount(moving.amount);
    if (!minor) return;
    addToGoal(db, moving.goal.id, moving.out ? -minor : minor);
    setMoving(null);
    refresh();
    toast(moving.out ? `Took out ${formatMoney(minor, symbol)}` : `Put in ${formatMoney(minor, symbol)}`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}
        showsVerticalScrollIndicator={false}
      >
        <Enter>
          <Label>
            A goal is a number you are working towards. Tabi does not move any money for you —
            you decide what you have set aside, and this keeps count.
          </Label>
        </Enter>

        {goals.length > 0 && (
          <Enter delay={40}>
            <Card>
              <Meta style={{ color: c.subtleFg }}>Set aside</Meta>
              <Num style={{ fontSize: 26, marginTop: 2 }}>{formatMoney(saved, symbol)}</Num>
              <View style={{ marginTop: space.md }}>
                <Progress ratio={target > 0 ? saved / target : 0} color={c.success} />
              </View>
              <Foot>
                <Meta style={{ color: c.subtleFg }}>of {formatMoney(target, symbol)}</Meta>
                <Meta style={{ color: c.subtleFg }}>
                  {target > 0 ? Math.round((saved / target) * 100) : 0}%
                </Meta>
              </Foot>
            </Card>
          </Enter>
        )}

        <View>
          <SectionTitle count={goals.length}>Goals</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            {goals.length === 0 ? (
              <Empty icon="flag-outline" title="No goals yet" hint="A laptop, a trip, three months of rent." />
            ) : (
              goals.map((g, i) => {
                const ratio = g.target_minor > 0 ? g.saved_minor / g.target_minor : 0;
                const done = g.saved_minor >= g.target_minor;
                return (
                  <Enter key={g.id} delay={Math.min(i, 8) * 25}>
                    {i > 0 && <Divider />}
                    <View style={{ paddingVertical: 12, gap: 9 }}>
                      <Pressable
                        onPress={() => setDraft({
                          id: g.id, name: g.name, target: toInput(g.target_minor),
                          due: g.due, accountId: g.account_id,
                        })}
                        onLongPress={() => confirm({
                          title: `Delete ${g.name}?`,
                          message: 'You cannot undo this.',
                          actions: [
                            { label: 'Cancel', cancel: true },
                            {
                              label: 'Delete', destructive: true,
                              onPress: () => { softDelete(db, 'goals', g.id); refresh(); toast('Goal deleted'); },
                            },
                          ],
                        })}
                        style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1, gap: 2 })}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                          <Value style={{ flex: 1 }}>{g.name}</Value>
                          <Num style={{ color: done ? c.success : c.fg }}>
                            {formatMoney(g.saved_minor, symbol)}
                          </Num>
                        </View>
                        <Meta style={{ color: c.subtleFg }}>
                          {done ? 'reached' : `of ${formatMoney(g.target_minor, symbol)}`}
                          {g.account_id
                            ? ` · in ${accounts.find((a) => a.id === g.account_id)?.name ?? 'an account'}`
                            : ''}
                          {g.due ? ` · by ${formatDate(g.due)}` : ''}
                        </Meta>
                      </Pressable>
                      <Progress ratio={ratio} color={done ? c.success : c.primary} />
                      <View style={{ flexDirection: 'row', gap: space.sm }}>
                        <Button
                          title="Put in"
                          variant="outline"
                          onPress={() => setMoving({ goal: g, amount: '', out: false })}
                          style={{ flex: 1 }}
                        />
                        <Button
                          title="Take out"
                          variant="ghost"
                          onPress={() => setMoving({ goal: g, amount: '', out: true })}
                          style={{ flex: 1 }}
                        />
                      </View>
                    </View>
                  </Enter>
                );
              })
            )}
          </Card>
          {goals.length > 0 && (
            <Label style={{ marginTop: space.sm, paddingHorizontal: space.xs }}>
              Tap a goal to edit it, hold it to delete it.
            </Label>
          )}
        </View>

        <Button
          title="Add a goal"
          icon="add"
          onPress={() => setDraft({
            name: '', target: '', due: null, accountId: accounts[0]?.id ?? null,
          })}
        />
      </ScrollView>

      {/* Edit or add */}
      <Modal visible={!!draft} transparent animationType="fade" onRequestClose={() => setDraft(null)}>
        <Pressable
          onPress={() => setDraft(null)}
          style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: space.xl }}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <Card style={{ gap: space.md }}>
              <Title style={{ textAlign: 'center' }}>{draft?.id ? 'Edit goal' : 'New goal'}</Title>
              <Input
                placeholder="What for?"
                value={draft?.name ?? ''}
                onChangeText={(name) => setDraft((d) => (d ? { ...d, name } : d))}
                autoFocus={!draft?.id}
              />
              <Input
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={draft?.target ?? ''}
                onChangeText={(target) => setDraft((d) => (d ? { ...d, target } : d))}
                style={[type.num, { fontSize: 20 }]}
              />
              {accounts.length > 0 && (
                <View style={{ gap: space.sm }}>
                  <Meta style={{ color: c.subtleFg }}>Where the money already sits</Meta>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {accounts.map((a) => (
                      <Chip
                        key={a.id}
                        label={a.name}
                        on={draft?.accountId === a.id}
                        onPress={() => setDraft((d) => (d ? {
                          ...d, accountId: d.accountId === a.id ? null : a.id,
                        } : d))}
                      />
                    ))}
                  </View>
                  <Label>
                    The money does not move. That account will show this much as set
                    aside, and the rest as free.
                  </Label>
                </View>
              )}

              <Pressable
                onPress={() => setPicking(true)}
                style={({ pressed }) => ({
                  flexDirection: 'row', alignItems: 'center',
                  backgroundColor: c.fill, borderRadius: radius.md,
                  paddingHorizontal: space.lg, paddingVertical: 14, opacity: pressed ? 0.6 : 1,
                })}
              >
                <Value style={{ flex: 1 }}>{draft?.due ? formatDate(draft.due) : 'No date'}</Value>
                {draft?.due ? (
                  <Pressable hitSlop={10} onPress={() => setDraft((d) => (d ? { ...d, due: null } : d))}>
                    <Meta style={{ color: c.destructive }}>clear</Meta>
                  </Pressable>
                ) : (
                  <Meta style={{ color: c.subtleFg }}>set a date</Meta>
                )}
              </Pressable>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button title="Cancel" variant="outline" onPress={() => setDraft(null)} style={{ flex: 1 }} />
                <Button
                  title="Save"
                  onPress={save}
                  disabled={!draft?.name.trim() || !parseAmount(draft?.target ?? '')}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Put in / take out */}
      <Modal visible={!!moving} transparent animationType="fade" onRequestClose={() => setMoving(null)}>
        <Pressable
          onPress={() => setMoving(null)}
          style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: space.xl }}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <Card style={{ gap: space.md }}>
              <View style={{ alignItems: 'center' }}>
                <Meta style={{ color: c.subtleFg }}>{moving?.goal.name}</Meta>
                <Title style={{ marginTop: 2 }}>{moving?.out ? 'Take out' : 'Put in'}</Title>
              </View>
              <Input
                placeholder="0.00"
                keyboardType="decimal-pad"
                autoFocus
                value={moving?.amount ?? ''}
                onChangeText={(amount) => setMoving((m) => (m ? { ...m, amount } : m))}
                style={[type.num, { fontSize: 24, textAlign: 'center', paddingVertical: space.lg }]}
              />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button title="Cancel" variant="outline" onPress={() => setMoving(null)} style={{ flex: 1 }} />
                <Button
                  title={moving?.out ? 'Take out' : 'Put in'}
                  onPress={move}
                  disabled={!parseAmount(moving?.amount ?? '')}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          </Pressable>
        </Pressable>
      </Modal>

      <DatePicker
        visible={picking}
        value={draft?.due ?? todayIso()}
        onChange={(due) => setDraft((d) => (d ? { ...d, due } : d))}
        onClose={() => setPicking(false)}
      />
    </View>
  );
}
