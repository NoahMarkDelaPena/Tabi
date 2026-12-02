import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import {
  getMeta, listPeople, listUtang, savePerson, saveUtang, settlePerson, softDelete,
  utangTotals, type PersonRow, type UtangKind,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { DatePicker } from '@/lib/Calendar';
import { confirm, toast } from '@/lib/feedback';
import { formatDate, formatMoney, parseAmount, todayIso } from '@/lib/money';
import { radius, space, type, useColors } from '@/lib/theme';
import {
  Button, Card, CategoryIcon, Divider, Empty, Enter, Foot, Input, Label, Meta,
  Num, SectionTitle, Segmented, Title, Value,
} from '@/lib/ui';

const LABEL: Record<UtangKind, string> = {
  lent: 'You lent',
  repaid_to_me: 'They paid back',
  borrowed: 'You borrowed',
  repaid_by_me: 'You paid back',
};

export default function Utang() {
  const c = useColors();
  const db = useSQLiteContext();
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<PersonRow | null>(null);
  const [newName, setNewName] = useState('');
  const [kind, setKind] = useState<UtangKind>('lent');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayIso());
  const [picking, setPicking] = useState(false);

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const people = useQuery((db) => listPeople(db), [tick]) ?? [];
  const totals = useQuery((db) => utangTotals(db), [tick]) ?? { owed_to_you: 0, you_owe: 0 };
  const entries = useQuery((db) => (open ? listUtang(db, open.id) : []), [open?.id, tick]) ?? [];
  const refresh = () => setTick((t) => t + 1);

  // The open person is re-read so the balance in the sheet follows an entry.
  const current = people.find((p) => p.id === open?.id) ?? open;

  function addEntry() {
    const minor = parseAmount(amount);
    if (!minor || !current) return;
    saveUtang(db, { person_id: current.id, kind, amount_minor: minor, date, note: note.trim() });
    setAmount('');
    setNote('');
    refresh();
    toast(`${LABEL[kind]} ${formatMoney(minor, symbol)}`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}
        showsVerticalScrollIndicator={false}
      >
        <Enter>
          <Label>
            Lending is not spending, so none of this touches your month totals or your budgets.
            It is a ledger of who is square with whom.
          </Label>
        </Enter>

        <Enter delay={40}>
          <Card>
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Meta style={{ color: c.subtleFg }}>Owed to you</Meta>
                <Num style={{ color: c.success, fontSize: 20 }}>
                  {formatMoney(totals.owed_to_you, symbol)}
                </Num>
              </View>
              <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
                <Meta style={{ color: c.subtleFg }}>You owe</Meta>
                <Num style={{ color: totals.you_owe > 0 ? c.destructive : c.fg, fontSize: 20 }}>
                  {formatMoney(totals.you_owe, symbol)}
                </Num>
              </View>
            </View>
          </Card>
        </Enter>

        <View>
          <SectionTitle count={people.length}>People</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            {people.length === 0 ? (
              <Empty icon="people-outline" title="Nobody yet" hint="Add the first person you lent to or borrowed from." />
            ) : (
              people.map((p, i) => {
                const owesYou = p.balance_minor > 0;
                const square = p.balance_minor === 0;
                return (
                  <View key={p.id}>
                    {i > 0 && <Divider inset={56} />}
                    <Pressable
                      onPress={() => setOpen(p)}
                      style={({ pressed }) => ({
                        flexDirection: 'row', alignItems: 'center', gap: space.md,
                        paddingVertical: 12, opacity: pressed ? 0.55 : 1,
                      })}
                    >
                      <CategoryIcon name={square ? 'checkmark-circle-outline' : 'person'} />
                      <View style={{ flex: 1, gap: 1 }}>
                        <Value>{p.name}</Value>
                        <Meta style={{ color: c.subtleFg }}>
                          {square ? 'all square' : owesYou ? 'owes you' : 'you owe'}
                          {` · ${p.entries} ${p.entries === 1 ? 'entry' : 'entries'}`}
                        </Meta>
                      </View>
                      <Num style={{ color: square ? c.subtleFg : owesYou ? c.success : c.destructive }}>
                        {formatMoney(Math.abs(p.balance_minor), symbol)}
                      </Num>
                    </Pressable>
                  </View>
                );
              })
            )}
          </Card>
        </View>

        <Enter delay={80}>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Input placeholder="New person" value={newName} onChangeText={setNewName} style={{ flex: 1 }} />
            <Button
              title="Add"
              variant="outline"
              disabled={!newName.trim()}
              onPress={() => {
                savePerson(db, { name: newName });
                toast(`${newName.trim()} added`);
                setNewName('');
                refresh();
              }}
            />
          </View>
        </Enter>
      </ScrollView>

      <Modal visible={!!open} animationType="slide" onRequestClose={() => setOpen(null)}>
        <ScrollView
          style={{ backgroundColor: c.background }}
          contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingTop: 64, paddingBottom: space.xxl }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable onPress={() => setOpen(null)} hitSlop={12}>
              <Value style={{ color: c.mutedFg }}>Close</Value>
            </Pressable>
            <Pressable
              hitSlop={12}
              onPress={() => current && confirm({
                title: `Remove ${current.name}?`,
                message: 'Their entries go with them. You cannot undo this.',
                actions: [
                  { label: 'Cancel', cancel: true },
                  {
                    label: 'Remove', destructive: true,
                    onPress: () => {
                      softDelete(db, 'people', current.id);
                      setOpen(null);
                      refresh();
                      toast(`${current.name} removed`);
                    },
                  },
                ],
              })}
            >
              <Meta style={{ color: c.destructive }}>Remove</Meta>
            </Pressable>
          </View>

          <View style={{ alignItems: 'center', gap: space.xs }}>
            <Title>{current?.name}</Title>
            <Num style={{
              fontSize: 32,
              color: !current || current.balance_minor === 0 ? c.subtleFg
                : current.balance_minor > 0 ? c.success : c.destructive,
            }}>
              {formatMoney(Math.abs(current?.balance_minor ?? 0), symbol)}
            </Num>
            <Meta style={{ color: c.subtleFg }}>
              {!current || current.balance_minor === 0 ? 'all square'
                : current.balance_minor > 0 ? 'owes you' : 'you owe'}
            </Meta>
          </View>

          {!!current?.balance_minor && (
            <Button
              title="Settle up"
              variant="outline"
              icon="checkmark-done-outline"
              onPress={() => {
                settlePerson(db, current.id, todayIso());
                refresh();
                toast(`${current.name} is square`);
              }}
            />
          )}

          <Card style={{ gap: space.md }}>
            <SectionTitle>Add an entry</SectionTitle>
            <Segmented<UtangKind>
              value={kind}
              onChange={setKind}
              options={[
                { value: 'lent', label: 'Lent' },
                { value: 'borrowed', label: 'Borrowed' },
              ]}
            />
            <Segmented<UtangKind>
              value={kind}
              onChange={setKind}
              options={[
                { value: 'repaid_to_me', label: 'They paid' },
                { value: 'repaid_by_me', label: 'You paid' },
              ]}
            />
            <Input
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              placeholder="0.00"
              style={[type.num, { fontSize: 22, paddingVertical: space.md }]}
            />
            <Input value={note} onChangeText={setNote} placeholder="What for?" />
            <Pressable
              onPress={() => setPicking(true)}
              style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', gap: space.md,
                backgroundColor: c.fill, borderRadius: radius.md,
                paddingHorizontal: space.lg, paddingVertical: 14, opacity: pressed ? 0.6 : 1,
              })}
            >
              <Value style={{ flex: 1 }}>{formatDate(date)}</Value>
              <Meta style={{ color: c.subtleFg }}>change</Meta>
            </Pressable>
            <Button title="Add entry" onPress={addEntry} disabled={!parseAmount(amount)} />
          </Card>

          <View>
            <SectionTitle count={entries.length}>History</SectionTitle>
            <Card style={{ paddingVertical: space.sm }}>
              {entries.length === 0 ? (
                <Empty icon="time-outline" title="Nothing yet" />
              ) : (
                entries.map((e, i) => {
                  const up = e.kind === 'lent' || e.kind === 'repaid_by_me';
                  return (
                    <View key={e.id}>
                      {i > 0 && <Divider />}
                      <Pressable
                        onLongPress={() => {
                          softDelete(db, 'utang', e.id);
                          refresh();
                          toast('Entry removed');
                        }}
                        style={({ pressed }) => ({
                          flexDirection: 'row', alignItems: 'center',
                          paddingVertical: 11, gap: space.md, opacity: pressed ? 0.55 : 1,
                        })}
                      >
                        <View style={{ flex: 1, gap: 1 }}>
                          <Value>{LABEL[e.kind]}</Value>
                          <Meta style={{ color: c.subtleFg }}>
                            {formatDate(e.date)}{e.note ? ` · ${e.note}` : ''}
                          </Meta>
                        </View>
                        <Num style={{ color: up ? c.success : c.destructive }}>
                          {up ? '+' : '−'}{formatMoney(e.amount_minor, symbol)}
                        </Num>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </Card>
            {entries.length > 0 && (
              <Label style={{ marginTop: space.sm, paddingHorizontal: space.xs }}>
                Hold an entry to remove it.
              </Label>
            )}
          </View>
        </ScrollView>

        <DatePicker visible={picking} value={date} onChange={setDate} onClose={() => setPicking(false)} />
      </Modal>
    </View>
  );
}
