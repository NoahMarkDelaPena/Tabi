import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import {
  commonAmounts, deleteTransfer, getMeta, getTransfer, getTxn, guessCategory,
  lastUsedCategory, listAccounts,
  listCategories, saveTransfer, saveTxn, softDelete, undelete, undeleteTransfer,
  uuid, type Kind,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { DatePicker } from '@/lib/Calendar';
import { scanReceipt } from '@/lib/scan';
import { confirm, toast } from '@/lib/feedback';
import { formatDate, formatMoney, parseAmount, toInput, todayIso } from '@/lib/money';
import { radius, space, type, useColors } from '@/lib/theme';
import { Button, CategoryIcon, Chip, Enter, Input, Label, Meta, SectionTitle, Segmented } from '@/lib/ui';

type Mode = Kind | 'transfer';

export default function TxnScreen() {
  const c = useColors();
  const db = useSQLiteContext();
  const router = useRouter();
  // 'copy' prefills a new record from an old one: you buy the same things.
  const { id, copy } = useLocalSearchParams<{ id?: string; copy?: string }>();

  const [mode, setMode] = useState<Mode>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [pickingDate, setPickingDate] = useState(false);
  const [scanning, setScanning] = useState(false);

  const kind: Kind = mode === 'transfer' ? 'expense' : mode;
  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const accounts = useQuery((db) => listAccounts(db)) ?? [];
  const categories = useQuery((db) => listCategories(db, kind), [kind]) ?? [];
  const source = id ?? copy;
  const existing = useQuery((db) => (source ? getTxn(db, source) : null), [source]);
  const shortcuts = useQuery(
    (db) => commonAmounts(db, kind, categoryId),
    [kind, categoryId],
  ) ?? [];

  // Fill the form one time, when an existing record arrives.
  useEffect(() => {
    if (!existing) return;
    setAmount(toInput(existing.amount_minor));
    // A copy is a new record today, not a trip back to the original date.
    setDate(copy ? todayIso() : existing.date);
    setNote(existing.note);
    if (existing.transfer_group) {
      const both = getTransfer(db, existing.transfer_group);
      setMode('transfer');
      setGroup(existing.transfer_group);
      setAccountId(both?.from_id ?? existing.account_id);
      setToId(both?.to_id ?? null);
      return;
    }
    setMode(existing.kind);
    setCategoryId(existing.category_id);
    setAccountId(existing.account_id);
  }, [existing?.id]);

  useEffect(() => {
    if (!accountId && accounts.length) setAccountId(accounts[0].id);
  }, [accounts.length, accountId]);
  useEffect(() => {
    if (mode !== 'transfer' || group) return;
    if (!toId || toId === accountId) setToId(accounts.find((a) => a.id !== accountId)?.id ?? null);
  }, [mode, accountId, accounts.length]);

  // Start on the category you used last. It is the one you want far more often
  // than the first one in the alphabet.
  useEffect(() => {
    if (mode === 'transfer' || !categories.length) return;
    if (categories.some((x) => x.id === categoryId)) return;
    if (existing && existing.kind === kind && existing.category_id) {
      setCategoryId(existing.category_id);
      return;
    }
    const last = lastUsedCategory(db, kind);
    setCategoryId(categories.find((x) => x.id === last)?.id ?? categories[0].id);
  }, [mode, kind, categories.length]);

  const minor = parseAmount(amount);
  const transfer = mode === 'transfer';
  const canSave = minor !== null && !!accountId
    && (!transfer || (!!toId && toId !== accountId));
  const tone = transfer ? c.mutedFg : mode === 'income' ? c.success : c.fg;

  function save() {
    if (!canSave || !accountId || minor === null) return;
    if (transfer && toId) {
      saveTransfer(db, {
        group: group ?? undefined,
        from_id: accountId, to_id: toId,
        amount_minor: minor, date, note: note.trim(),
      });
      toast(id ? 'Transfer saved' : 'Money moved');
    } else {
      saveTxn(db, {
        id: id ?? uuid(),
        account_id: accountId,
        category_id: categoryId,
        amount_minor: minor,
        kind,
        date,
        note: note.trim(),
      });
      toast(id ? 'Record saved' : kind === 'income' ? 'Income added' : 'Expense added');
    }
    router.back();
  }

  const PROBLEM: Record<string, [string, string]> = {
    denied: ['No camera access', 'Allow it in your phone settings.'],
    unavailable: ['Scanning needs the installed app', 'It cannot work inside Expo Go.'],
    unreadable: ['Could not read that', 'Try again with more light, straight on.'],
  };

  async function scan(source: 'camera' | 'library') {
    setScanning(true);
    try {
      const result = await scanReceipt(source);
      if (!result.ok) {
        const problem = PROBLEM[result.reason];
        if (problem) toast(problem[0], problem[1], 'warn');
        return;
      }
      // Fill it in, never save it. The receipt suggests, you decide.
      const { amount_minor, date: onReceipt, merchant } = result.receipt;
      const filled: string[] = [];
      if (amount_minor) { setAmount(toInput(amount_minor)); filled.push('amount'); }
      if (onReceipt) { setDate(onReceipt); filled.push('date'); }
      const guess = guessCategory(db, merchant);
      if (guess) { setCategoryId(guess); filled.push('category'); }

      if (!filled.length) {
        toast('Nothing readable there', 'Fill it in by hand.', 'warn');
      } else {
        toast(merchant ? `Read ${merchant}` : 'Receipt read', `Check the ${filled.join(' and ')}.`);
      }
    } finally {
      setScanning(false);
    }
  }

  function askToScan() {
    confirm({
      title: 'Scan a receipt',
      message: 'Tabi reads the total, the date and the shop, then throws the picture away.',
      actions: [
        { label: 'Take a photo', onPress: () => scan('camera') },
        { label: 'Pick a photo', onPress: () => scan('library') },
        { label: 'Cancel', cancel: true },
      ],
    });
  }

  function remove() {
    if (!id) return;
    const isTransfer = !!existing?.transfer_group;
    confirm({
      title: isTransfer ? 'Delete this transfer?' : 'Delete this record?',
      message: isTransfer ? 'Both halves go. You cannot undo this.' : 'You cannot undo this.',
      actions: [
        { label: 'Cancel', cancel: true },
        {
          label: 'Delete',
          destructive: true,
          onPress: () => {
            const group = existing?.transfer_group;
            if (group) deleteTransfer(db, group);
            else softDelete(db, 'txns', id);
            router.back();
            // The row never left the table, so undo is the flag back.
            toast('Deleted', undefined, 'done', {
              label: 'Undo',
              onPress: () => {
                if (group) undeleteTransfer(db, group);
                else undelete(db, 'txns', id);
              },
            });
          },
        },
      ],
    });
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* The bar and the amount stay put. Only the fields below them scroll,
          so the keyboard never hides what you are typing. */}
      <View style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: space.lg, paddingTop: space.lg,
      }}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={[type.strong, { color: c.mutedFg }]}>Cancel</Text>
        </Pressable>
        <Meta style={{ color: c.subtleFg }}>
          {id ? 'Edit record' : copy ? 'Again' : 'New record'}
        </Meta>
        <Pressable onPress={remove} hitSlop={12} disabled={!id}>
          <Ionicons name="trash-outline" size={20} color={id ? c.destructive : 'transparent'} />
        </Pressable>
      </View>

      <View style={{ alignItems: 'center', paddingVertical: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[type.display, { fontSize: 40, color: tone }]}>{symbol}</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={c.subtleFg}
            autoFocus={!id}
            selectionColor={c.fg}
            style={[type.display, {
              // The field grows with the number, so the symbol stays beside it.
              width: Math.max(46, amount.length * 25 + 14),
              paddingVertical: 0, paddingHorizontal: 0,
              textAlign: 'left', color: tone,
            }]}
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.lg, paddingBottom: space.lg }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Segmented<Mode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
            ...(accounts.length > 1 ? [{ value: 'transfer' as Mode, label: 'Transfer' }] : []),
          ]}
        />

        {/* The amounts you log again and again for this category. */}
        {!transfer && shortcuts.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' }}>
            {shortcuts.map((minor) => (
              <Chip
                key={minor}
                label={formatMoney(minor, symbol)}
                on={parseAmount(amount) === minor}
                onPress={() => setAmount(toInput(minor))}
              />
            ))}
          </View>
        )}

        {!transfer && (
          <Pressable
            onPress={askToScan}
            disabled={scanning}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
              gap: space.sm, paddingVertical: 13,
              borderRadius: radius.md, backgroundColor: c.fill,
              opacity: scanning ? 0.5 : pressed ? 0.6 : 1,
            })}
          >
            <Ionicons name="scan-outline" size={19} color={c.fg} />
            <Text style={[type.strong, { color: c.fg }]}>
              {scanning ? 'Reading…' : 'Scan a receipt'}
            </Text>
          </Pressable>
        )}

        {transfer ? (
          <Enter delay={40}>
            <SectionTitle>From</SectionTitle>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {accounts.map((a) => (
                <Chip key={a.id} label={a.name} on={a.id === accountId} onPress={() => setAccountId(a.id)} />
              ))}
            </View>
            <View style={{ marginTop: space.lg }}>
              <SectionTitle>To</SectionTitle>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {accounts.filter((a) => a.id !== accountId).map((a) => (
                  <Chip key={a.id} label={a.name} on={a.id === toId} onPress={() => setToId(a.id)} />
                ))}
              </View>
            </View>
            <Label style={{ marginTop: space.md }}>
              A transfer changes two balances. It is not income and it is not an expense,
              so it stays out of the month totals.
            </Label>
          </Enter>
        ) : (
          <View>
            <SectionTitle count={categories.length}>Category</SectionTitle>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {categories.map((cat) => {
                const on = cat.id === categoryId;
                return (
                  <Chip
                    key={cat.id}
                    label={cat.name}
                    on={on}
                    onPress={() => setCategoryId(cat.id)}
                    icon={<CategoryIcon name={cat.icon} size={11} color={on ? c.primaryFg : c.mutedFg} tint="transparent" />}
                  />
                );
              })}
            </View>
          </View>
        )}

        <View>
          <SectionTitle>Date</SectionTitle>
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
            <Text style={[type.body, { flex: 1, color: c.fg }]}>
              {date === todayIso() ? `Today · ${formatDate(date)}` : formatDate(date)}
            </Text>
            <Ionicons name="chevron-forward" size={17} color={c.subtleFg} />
          </Pressable>
        </View>

        {!transfer && accounts.length > 1 && (
          <View>
            <SectionTitle>Account</SectionTitle>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {accounts.map((a) => (
                <Chip key={a.id} label={a.name} on={a.id === accountId} onPress={() => setAccountId(a.id)} />
              ))}
            </View>
          </View>
        )}

        <View>
          <SectionTitle>Note</SectionTitle>
          <Input value={note} onChangeText={setNote} placeholder="What was it for?" returnKeyType="done" />
        </View>
      </ScrollView>

      {/* Pinned, so Save is reachable with the keyboard up. */}
      <View style={{
        paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg,
        backgroundColor: c.background,
      }}>
        <Button
          title={id ? 'Save changes' : transfer ? 'Move the money' : 'Add record'}
          onPress={save}
          disabled={!canSave}
        />
      </View>

      <DatePicker
        visible={pickingDate}
        value={date}
        onChange={setDate}
        onClose={() => setPickingDate(false)}
      />
    </KeyboardAvoidingView>
  );
}
