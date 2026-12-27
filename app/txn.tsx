import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  categoryForNote, commonAmounts, deleteEntry, getMeta, getSplit, getTransfer, getTxn,
  guessCategory, lastUsedCategory, listAccounts, listCategories, listTags,
  saveSplit, saveTag, saveTransfer, saveTxn, setTags, shapeOf, tagsOf,
  undeleteEntry, uuid, type Kind,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { DatePicker } from '@/lib/Calendar';
import { scanReceipt } from '@/lib/scan';
import { confirm, toast } from '@/lib/feedback';
import { formatDate, formatMoney, parseAmount, toInput, todayIso } from '@/lib/money';
import { radius, space, type, useColors } from '@/lib/theme';
import { Button, CategoryIcon, Chip, Enter, Input, Label, Meta, SectionTitle, Segmented, Value } from '@/lib/ui';

type Mode = Kind | 'transfer';

export default function TxnScreen() {
  const c = useColors();
  const db = useSQLiteContext();
  const router = useRouter();
  // 'copy' prefills a new record from an old one: you buy the same things.
  const { id, copy } = useLocalSearchParams<{ id?: string; copy?: string }>();
  const insets = useSafeAreaInsets();
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // Note and Tags sit at the foot of the form, so they are scrolled into view
  // on focus, and again when the keyboard has taken its share of the height.
  const typing = useRef<'note' | 'tag' | null>(null);
  const noteY = useRef(0);
  const lift = () => {
    if (typing.current === 'note') {
      scroller.current?.scrollTo({ y: noteY.current, animated: true });
    } else if (typing.current === 'tag') {
      scroller.current?.scrollToEnd({ animated: true });
    }
  };
  const lifts = (field: 'note' | 'tag') => ({
    onFocus: () => { typing.current = field; lift(); },
    // The next field can take focus before this one lets go.
    onBlur: () => { if (typing.current === field) typing.current = null; },
  });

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
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');
  // null means one record. A list means the receipt is split across categories.
  const [parts, setParts] = useState<{ categoryId: string | null; amount: string }[] | null>(null);
  const [splitGroup, setSplitGroup] = useState<string | null>(null);
  const [pickingPart, setPickingPart] = useState<number | null>(null);
  // Once you choose a category, the note stops choosing it for you.
  const picked = useRef(false);
  const [guessed, setGuessed] = useState<string | null>(null);

  const kind: Kind = mode === 'transfer' ? 'expense' : mode;
  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const accounts = useQuery((db) => listAccounts(db)) ?? [];
  const categories = useQuery((db) => listCategories(db, kind), [kind]) ?? [];
  const source = id ?? copy;
  const existing = useQuery((db) => (source ? getTxn(db, source) : null), [source]);
  const allTags = useQuery((db) => listTags(db), [tagIds.length]) ?? [];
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
      if (id) setGroup(existing.transfer_group);
      setAccountId(both?.from_id ?? existing.account_id);
      setToId(both?.to_id ?? null);
      return;
    }
    setMode(existing.kind);
    setCategoryId(existing.category_id);
    setAccountId(existing.account_id);
    setTagIds(tagsOf(db, existing.id).map((t) => t.id));
    if (existing.split_group) {
      // A copy gets a group of its own. With the old one, saving it would move
      // the original instead of adding a second.
      if (id) setSplitGroup(existing.split_group);
      setParts(getSplit(db, existing.split_group).map((p) => ({
        categoryId: p.category_id, amount: toInput(p.amount_minor),
      })));
    }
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

  const transfer = mode === 'transfer';
  // While splitting, the amount is the parts added up. Nothing to reconcile.
  const partTotal = (parts ?? []).reduce((n, p) => n + (parseAmount(p.amount) ?? 0), 0);
  const minor = parts ? (partTotal > 0 ? partTotal : null) : parseAmount(amount);
  const canSave = minor !== null && !!accountId
    && (!transfer || (!!toId && toId !== accountId));
  const tone = transfer ? c.mutedFg : mode === 'income' ? c.success : c.fg;
  const categoryName = (cid: string | null) =>
    categories.find((x) => x.id === cid)?.name ?? 'Pick one';

  function writeNote(text: string) {
    setNote(text);
    if (source || picked.current || transfer || parts) return;
    const guess = categoryForNote(db, text, kind);
    if (!guess) return;
    setCategoryId(guess);
    setGuessed(guess);
  }

  function save() {
    if (!canSave || !accountId) return;

    // An edit can change the shape: a record into a split, a split back into a
    // record, either into a transfer. That writes new rows, so the old entry
    // goes, after the new one is safely down.
    const shape = transfer ? 'transfer' : parts ? 'split' : 'record';
    const old = id && existing && shapeOf(existing) !== shape ? existing : null;

    if (transfer && toId && minor !== null) {
      saveTransfer(db, {
        group: group ?? undefined,
        from_id: accountId, to_id: toId,
        amount_minor: minor, date, note: note.trim(),
      });
      if (old) deleteEntry(db, old);
      toast(id ? 'Transfer saved' : 'Money moved');
      router.back();
      return;
    }

    if (parts) {
      // A split is several records sharing a group, so each part lands in its
      // own category and every total that already sums records keeps working.
      const group = saveSplit(db, {
        group: splitGroup ?? undefined,
        account_id: accountId, kind, date, note: note.trim(),
        parts: parts.map((p) => ({
          category_id: p.categoryId,
          amount_minor: parseAmount(p.amount) ?? 0,
        })).filter((p) => p.amount_minor > 0),
      });
      // Tags go on every part: the receipt was one trip, however it is split.
      for (const part of getSplit(db, group)) setTags(db, part.id, tagIds);
      if (old) deleteEntry(db, old);
      toast('Split saved', `${parts.length} categories`);
      router.back();
      return;
    }

    if (minor === null) return;
    const savedId = id && !old ? id : uuid();
    saveTxn(db, {
      id: savedId,
      account_id: accountId,
      category_id: categoryId,
      amount_minor: minor,
      kind,
      date,
      note: note.trim(),
    });
    setTags(db, savedId, tagIds);
    if (old) deleteEntry(db, old);
    toast(id ? 'Record saved' : kind === 'income' ? 'Income added' : 'Expense added');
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
      if (guess) { setCategoryId(guess); picked.current = true; filled.push('category'); }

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
    if (!id || !existing) return;
    const shape = shapeOf(existing);
    confirm({
      title: `Delete this ${shape}?`,
      message: shape === 'transfer' ? 'Both halves go.'
        : shape === 'split' ? 'Every part of it goes.' : undefined,
      actions: [
        { label: 'Cancel', cancel: true },
        {
          label: 'Delete',
          destructive: true,
          onPress: () => {
            deleteEntry(db, existing);
            router.back();
            // The row never left the table, so undo is the flag back.
            toast('Deleted', undefined, 'done', {
              label: 'Undo',
              onPress: () => undeleteEntry(db, existing),
            });
          },
        },
      ],
    });
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      // Both platforms. Android draws edge to edge now, and an edge-to-edge
      // window does not resize for the keyboard, so nothing else moves this.
      behavior="padding"
    >
      {/* The bar and the amount stay put. Only the fields below them scroll,
          so the keyboard never hides what you are typing. */}
      <View style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: space.lg, paddingTop: insets.top + space.md,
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
            value={parts ? toInput(partTotal) : amount}
            onChangeText={setAmount}
            editable={!parts}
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
        ref={scroller}
        // The height changes when the keyboard comes up, and that is the moment
        // to scroll. A timer could only guess at it.
        onLayout={lift}
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.lg, paddingBottom: space.xxl * 2 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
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
        ) : parts ? (
          <View>
            <SectionTitle
              count={parts.length}
              right={
                <Pressable onPress={() => { setParts(null); setAmount(toInput(partTotal)); }} hitSlop={10}>
                  <Meta style={{ color: c.destructive }}>Stop splitting</Meta>
                </Pressable>
              }
            >
              Split
            </SectionTitle>
            <View style={{ gap: space.sm }}>
              {parts.map((part, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Pressable
                    onPress={() => setPickingPart(i)}
                    style={({ pressed }) => ({
                      flex: 1, backgroundColor: c.fill, borderRadius: radius.md,
                      paddingHorizontal: space.lg, paddingVertical: 13, opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Value numberOfLines={1}>{categoryName(part.categoryId)}</Value>
                  </Pressable>
                  <Input
                    value={part.amount}
                    onChangeText={(v) => setParts((ps) =>
                      ps!.map((p, j) => (j === i ? { ...p, amount: v } : p)))}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    style={[type.num, { width: 110, textAlign: 'right' }]}
                  />
                  {parts.length > 1 && (
                    <Pressable
                      hitSlop={10}
                      onPress={() => setParts((ps) => ps!.filter((_, j) => j !== i))}
                    >
                      <Ionicons name="close-circle" size={22} color={c.subtleFg} />
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
            <View style={{ marginTop: space.md }}>
              <Button
                title="Add a part"
                variant="outline"
                icon="add"
                onPress={() => setParts((ps) => [...ps!, { categoryId: null, amount: '' }])}
              />
            </View>
          </View>
        ) : (
          <View>
            <SectionTitle
              count={categories.length}
              right={
                <Pressable
                  hitSlop={10}
                  onPress={() => {
                    // Carry the amount typed so far into the first part.
                    setParts([
                      { categoryId, amount },
                      { categoryId: null, amount: '' },
                    ]);
                  }}
                >
                  <Meta style={{ color: c.fg }}>Split</Meta>
                </Pressable>
              }
            >
              Category
            </SectionTitle>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {categories.map((cat) => {
                const on = cat.id === categoryId;
                return (
                  <Chip
                    key={cat.id}
                    label={cat.name}
                    on={on}
                    onPress={() => { picked.current = true; setCategoryId(cat.id); }}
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

        <View onLayout={(e) => { noteY.current = e.nativeEvent.layout.y; }}>
          <SectionTitle>Note</SectionTitle>
          <Input
            value={note}
            onChangeText={writeNote}
            placeholder="What was it for?"
            returnKeyType="done"
            {...lifts('note')}
          />
          {/* The chips are off the screen by now, so say what changed. */}
          {!transfer && !parts && guessed !== null && guessed === categoryId && (
            <Label style={{ marginTop: space.sm, paddingHorizontal: space.xs }}>
              Filed under {categoryName(guessed)}, like last time.
            </Label>
          )}
        </View>

        {/* Tags cut across categories: one trip, one project, one person. */}
        <View>
          <SectionTitle count={tagIds.length || undefined}>Tags</SectionTitle>
          {allTags.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.sm }}>
              {allTags.map((t) => {
                const on = tagIds.includes(t.id);
                return (
                  <Chip
                    key={t.id}
                    label={t.name}
                    on={on}
                    onPress={() => setTagIds((ids) =>
                      on ? ids.filter((x) => x !== t.id) : [...ids, t.id])}
                  />
                );
              })}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Input
              value={newTag}
              onChangeText={setNewTag}
              placeholder="New tag"
              {...lifts('tag')}
              autoCapitalize="words"
              style={{ flex: 1 }}
            />
            <Button
              title="Add"
              variant="outline"
              disabled={!newTag.trim()}
              onPress={() => {
                const made = saveTag(db, newTag);
                setTagIds((ids) => (ids.includes(made) ? ids : [...ids, made]));
                setNewTag('');
              }}
            />
          </View>
        </View>
      </ScrollView>

      {/* Which category one part of a split belongs to. */}
      <Modal
        visible={pickingPart !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPickingPart(null)}
      >
        <Pressable
          onPress={() => setPickingPart(null)}
          style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: space.lg }}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View style={{
              backgroundColor: c.card, borderRadius: radius.xl, padding: space.lg, gap: space.md,
            }}>
              <SectionTitle>Category for this part</SectionTitle>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {categories.map((cat) => (
                  <Chip
                    key={cat.id}
                    label={cat.name}
                    on={parts?.[pickingPart ?? 0]?.categoryId === cat.id}
                    onPress={() => {
                      setParts((ps) => ps!.map((p, j) =>
                        (j === pickingPart ? { ...p, categoryId: cat.id } : p)));
                      setPickingPart(null);
                    }}
                    icon={<CategoryIcon name={cat.icon} size={11} color={c.mutedFg} tint="transparent" />}
                  />
                ))}
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Pinned, so Save is reachable with the keyboard up. */}
      <View style={{
        paddingHorizontal: space.lg, paddingTop: space.md,
        paddingBottom: insets.bottom + space.md,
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
