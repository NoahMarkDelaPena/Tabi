import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import {
  listAccounts, listCategories, listRules, runRecurring, saveRule, softDelete, uuid,
  type Kind, type Recurring,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { DatePicker } from '@/lib/Calendar';
import { confirm, toast } from '@/lib/feedback';
import { formatDate, formatMoney, parseAmount, toInput, todayIso } from '@/lib/money';
import { describeRule, nextDate, WEEKDAYS, type Every } from '@/lib/recurring';
import { radius, space, type, useColors } from '@/lib/theme';
import {
  Button, Card, CategoryIcon, Chip, Divider, Empty, Enter, Input, Label, Meta,
  Num, SectionTitle, Segmented, Value,
} from '@/lib/ui';
import Ionicons from '@expo/vector-icons/Ionicons';

type Draft = {
  id: string; kind: Kind; amount: string; categoryId: string | null;
  accountId: string | null; every: Every; day: number; note: string; start: string;
};

const blank = (): Draft => ({
  id: uuid(), kind: 'expense', amount: '', categoryId: null, accountId: null,
  every: 'month', day: Number(todayIso().slice(-2)), note: '', start: todayIso(),
});

export default function Rules() {
  const db = useSQLiteContext();
  const c = useColors();
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pickingDate, setPickingDate] = useState(false);

  const rules = useQuery(() => listRules(db), [tick]) ?? [];
  const accounts = useQuery(() => listAccounts(db), [tick]) ?? [];
  const categories = useQuery(() => listCategories(db, draft?.kind ?? 'expense'), [draft?.kind, tick]) ?? [];
  const refresh = () => setTick((t) => t + 1);

  function openNew() {
    const d = blank();
    d.accountId = accounts[0]?.id ?? null;
    setDraft(d);
  }

  function openEdit(r: Recurring) {
    setDraft({
      id: r.id, kind: r.kind, amount: toInput(r.amount_minor), categoryId: r.category_id,
      accountId: r.account_id, every: r.every, day: r.day, note: r.note, start: r.start_date,
    });
  }

  function save() {
    if (!draft) return;
    const minor = parseAmount(draft.amount);
    if (minor === null || !draft.accountId) return;
    saveRule(db, {
      id: draft.id, account_id: draft.accountId, category_id: draft.categoryId,
      amount_minor: minor, kind: draft.kind, note: draft.note.trim(),
      every: draft.every, day: draft.day, start_date: draft.start, last_run: null,
    });
    // Run at once, so a rule whose day already passed this month shows up now.
    const made = runRecurring(db);
    setDraft(null);
    refresh();
    toast('Rule saved', made > 0 ? `${made} ${made === 1 ? 'record' : 'records'} written` : undefined);
  }

  function remove(r: Recurring) {
    confirm({
      title: 'Stop this rule?',
      message: 'The records it already made stay.',
      actions: [
        { label: 'Cancel', cancel: true },
        {
          label: 'Stop', destructive: true,
          onPress: () => { softDelete(db, 'recurring', r.id); refresh(); toast('Rule stopped'); },
        },
      ],
    });
  }

  const valid = draft !== null && parseAmount(draft.amount) !== null && !!draft.accountId;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}
        showsVerticalScrollIndicator={false}
      >
        <Enter>
          <Label>
            A rule writes a record by itself. Tabi reads the rules each time you open the app,
            so a rule still works when you had no connection.
          </Label>
        </Enter>

        <Enter delay={40}>
          <SectionTitle count={rules.length}>Rules</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            {rules.length === 0 ? (
              <Empty icon="repeat-outline" title="No rules yet" hint="Add rent, salary, or a subscription." />
            ) : (
              rules.map((r, i) => (
                <View key={r.id}>
                  {i > 0 && <Divider inset={56} />}
                  <Pressable
                    onPress={() => openEdit(r)}
                    onLongPress={() => remove(r)}
                    style={({ pressed }) => ({
                      flexDirection: 'row', alignItems: 'center', gap: space.md,
                      paddingVertical: 12, opacity: pressed ? 0.55 : 1,
                    })}
                  >
                    <CategoryIcon name={r.icon} color={r.kind === 'income' ? c.success : c.fg} />
                    <View style={{ flex: 1, gap: 1 }}>
                      <Value numberOfLines={1}>{r.note || r.category_name || 'Record'}</Value>
                      <Meta style={{ color: c.subtleFg }}>
                        {describeRule(r)} · next {formatDate(nextDate(r))}
                      </Meta>
                    </View>
                    <Num style={{ color: r.kind === 'income' ? c.success : c.fg }}>
                      {r.kind === 'income' ? '+' : '−'}{formatMoney(r.amount_minor)}
                    </Num>
                  </Pressable>
                </View>
              ))
            )}
          </Card>
          {rules.length > 0 && (
            <Label style={{ marginTop: space.sm, paddingHorizontal: space.xs }}>Hold a rule to stop it.</Label>
          )}
        </Enter>

        <Enter delay={80}>
          <Button title="Add a rule" icon="add" onPress={openNew} />
        </Enter>
      </ScrollView>

      <Modal visible={!!draft} animationType="slide" onRequestClose={() => setDraft(null)}>
        <ScrollView
          style={{ backgroundColor: c.background }}
          contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingTop: 64, paddingBottom: space.xxl }}
          keyboardShouldPersistTaps="handled"
        >
          {draft && (
            <>
              <Segmented<Kind>
                value={draft.kind}
                onChange={(kind) => setDraft({ ...draft, kind, categoryId: null })}
                options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]}
              />

              <View>
                <SectionTitle>Amount</SectionTitle>
                <Input
                  value={draft.amount}
                  onChangeText={(amount) => setDraft({ ...draft, amount })}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  style={[type.num, { fontSize: 24, paddingVertical: space.lg }]}
                />
              </View>

              <View>
                <SectionTitle count={categories.length}>Category</SectionTitle>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {categories.map((cat) => {
                    const on = cat.id === draft.categoryId;
                    return (
                      <Chip
                        key={cat.id}
                        label={cat.name}
                        on={on}
                        onPress={() => setDraft({ ...draft, categoryId: cat.id })}
                        icon={<CategoryIcon name={cat.icon} size={11} tint="transparent"
                          color={on ? c.primaryFg : c.mutedFg} />}
                      />
                    );
                  })}
                </View>
              </View>

              <View>
                <SectionTitle>How often</SectionTitle>
                <Segmented<Every>
                  value={draft.every}
                  onChange={(every) => setDraft({ ...draft, every, day: every === 'week' ? 1 : draft.day })}
                  options={[
                    { value: 'month', label: 'Month' },
                    { value: 'week', label: 'Week' },
                    { value: 'day', label: 'Day' },
                  ]}
                />
              </View>

              {draft.every === 'month' && (
                <View>
                  <SectionTitle>Day of the month</SectionTitle>
                  <Input
                    value={String(draft.day)}
                    onChangeText={(v) => setDraft({
                      ...draft,
                      day: Math.max(1, Math.min(31, Number(v.replace(/\D/g, '')) || 1)),
                    })}
                    keyboardType="number-pad"
                    style={[type.num, { width: 84, textAlign: 'center', fontSize: 20 }]}
                  />
                  <Label style={{ marginTop: space.sm }}>
                    A short month moves the record to its last day. Day 31 in February becomes the 28th.
                  </Label>
                </View>
              )}

              {draft.every === 'week' && (
                <View>
                  <SectionTitle>Day of the week</SectionTitle>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {WEEKDAYS.map((name, i) => (
                      <Chip key={name} label={name} on={draft.day === i} onPress={() => setDraft({ ...draft, day: i })} />
                    ))}
                  </View>
                </View>
              )}

              {accounts.length > 1 && (
                <View>
                  <SectionTitle>Account</SectionTitle>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {accounts.map((a) => (
                      <Chip
                        key={a.id}
                        label={a.name}
                        on={a.id === draft.accountId}
                        onPress={() => setDraft({ ...draft, accountId: a.id })}
                      />
                    ))}
                  </View>
                </View>
              )}

              <View>
                <SectionTitle>Note</SectionTitle>
                <Input
                  value={draft.note}
                  onChangeText={(note) => setDraft({ ...draft, note })}
                  placeholder="Rent, Salary, Netflix…"
                />
              </View>

              <View>
                <SectionTitle>First date</SectionTitle>
                <Pressable
                  onPress={() => setPickingDate(true)}
                  style={({ pressed }) => ({
                    flexDirection: 'row', alignItems: 'center', gap: space.md,
                    backgroundColor: c.fill, borderRadius: radius.md,
                    paddingHorizontal: space.lg, paddingVertical: 14,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Ionicons name="calendar-outline" size={19} color={c.mutedFg} />
                  <Value style={{ flex: 1 }}>{formatDate(draft.start)}</Value>
                  <Ionicons name="chevron-forward" size={17} color={c.subtleFg} />
                </Pressable>
                <Label style={{ marginTop: space.sm }}>
                  Tabi writes every record from this date up to today.
                </Label>
              </View>

              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button title="Cancel" variant="outline" onPress={() => setDraft(null)} style={{ flex: 1 }} />
                <Button title="Save rule" onPress={save} disabled={!valid} style={{ flex: 1 }} />
              </View>
            </>
          )}
        </ScrollView>

        <DatePicker
          visible={pickingDate}
          value={draft?.start ?? todayIso()}
          onChange={(start) => setDraft((d) => (d ? { ...d, start } : d))}
          onClose={() => setPickingDate(false)}
        />
      </Modal>
    </View>
  );
}
