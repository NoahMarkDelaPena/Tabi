import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  accountsWithGoals, getAccount, getMeta, listCategories, listRules,
  listGoals, listTxns, previewImport, readAll, saveAccount, saveCategory, setMeta,
  softDelete, undelete,
  upsertAll, utangTotals, type Kind,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { canLock, lockOn, setLockOn, withoutLocking } from '@/lib/Lock';
import { refreshReminder, reminderOn, setReminderOn } from '@/lib/reminder';
import { confirm, toast } from '@/lib/feedback';
import { formatDate, formatMoney, parseSigned, toInput } from '@/lib/money';
import { lift, radius, space, type, useColors } from '@/lib/theme';
import {
  Button, Card, CategoryIcon, Chip, Divider, Enter, Input, Label, Meta,
  ScreenHeader, SectionTitle, Segmented, Title, Toggle, useTabSpace, Value,
} from '@/lib/ui';
import { backupFilename, buildBackup, countRows, parseBackup, toCsv } from '@/lib/backup';

/** Enough to say what a category is without being a catalogue. */
const ICON_CHOICES: (keyof typeof Ionicons.glyphMap)[] = [
  'fast-food', 'cafe', 'bus', 'car', 'airplane', 'receipt', 'bag-handle',
  'cart', 'medkit', 'fitness', 'game-controller', 'musical-notes', 'home',
  'bed', 'school', 'book', 'shirt', 'cut', 'paw', 'gift', 'cash', 'card',
  'wallet', 'phone-portrait', 'wifi', 'flash', 'water', 'construct',
  'heart', 'pricetag',
];
import { keepBackup, KEEP, listBackups, readBackup } from '@/lib/history';

export default function Settings() {
  const c = useColors();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const tabSpace = useTabSpace();
  const [tick, setTick] = useState(0);
  const [account, setAccount] = useState<{ id?: string; name: string; opening: string } | null>(null);
  const [newCategory, setNewCategory] = useState('');
  const [newKind, setNewKind] = useState<Kind>('expense');
  const [editCat, setEditCat] = useState<{ id: string; name: string; icon: string; kind: Kind } | null>(null);

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱'), [tick]) ?? '₱';
  const lastExport = useQuery((db) => getMeta(db, 'last_export', ''), [tick]) ?? '';
  const accounts = useQuery((db) => accountsWithGoals(db), [tick]) ?? [];
  const categories = useQuery((db) => listCategories(db), [tick]) ?? [];
  const rules = useQuery((db) => listRules(db), [tick]) ?? [];
  const rollover = useQuery((db) => getMeta(db, 'rollover', '0') === '1', [tick]) ?? false;
  const remind = useQuery((db) => reminderOn(db), [tick]) ?? true;
  const locked = useQuery((db) => lockOn(db), [tick]) ?? false;
  const utang = useQuery((db) => utangTotals(db), [tick]) ?? { owed_to_you: 0, you_owe: 0 };
  const goals = useQuery((db) => listGoals(db), [tick]) ?? [];
  const kept = useQuery(() => listBackups(), [tick]) ?? [];
  const refresh = () => setTick((t) => t + 1);

  async function writeAndShare(name: string, body: string, mime: string) {
    const file = new File(Paths.cache, name);
    if (file.exists) file.delete();
    file.create();
    file.write(body);
    if (!(await Sharing.isAvailableAsync())) {
      toast('Cannot share here', file.uri, 'warn');
      return;
    }
    // The share sheet is another app. Do not let it trip the lock.
    await withoutLocking(() => Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name }));
  }

  async function exportJson() {
    try {
      const body = JSON.stringify(buildBackup(readAll(db)));
      // A copy stays in the app, so a bad import is not the end of the world.
      keepBackup(backupFilename(), body);
      await writeAndShare(backupFilename(), body, 'application/json');
      setMeta(db, 'last_export', new Date().toISOString().slice(0, 10));
      refresh();
      refreshReminder(db).catch(() => {});
      toast('Backup exported', 'Keep it somewhere you will find it.');
    } catch (e) {
      toast('Export failed', String(e), 'fail');
    }
  }

  async function exportCsv() {
    try {
      await writeAndShare(backupFilename().replace('.json', '.csv'), toCsv(listTxns(db, {})), 'text/csv');
    } catch (e) {
      toast('Export failed', String(e), 'fail');
    }
  }

  /** Shows what a file would do before it does any of it. */
  function offerImport(text: string, from: string) {
    const result = parseBackup(text);
    if (!result.ok) {
      toast('Cannot read this file', result.error, 'fail');
      return;
    }
    const total = countRows(result.backup);
    const { added, updated, unchanged } = previewImport(db, result.backup.data);
    confirm({
      title: 'Import this backup?',
      message: `${from}, ${total} rows.\n\n`
        + `${added} new, ${updated} newer than what you have, ${unchanged} already here.\n\n`
        + 'Nothing is removed, and the newest version of each record wins.',
      actions: [
        { label: 'Cancel', cancel: true },
        {
          label: added + updated === 0 ? 'Import anyway' : `Import ${added + updated}`,
          onPress: () => {
            const written = upsertAll(db, result.backup.data);
            refresh();
            toast('Import done', `${written} rows written.`);
          },
        },
      ],
    });
  }

  async function importJson() {
    try {
      const picked = await withoutLocking(() => DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true }));
      if (picked.canceled || !picked.assets?.[0]) return;
      offerImport(await new File(picked.assets[0].uri).text(), 'From the file you picked');
    } catch (e) {
      toast('Import failed', String(e), 'fail');
    }
  }

  const row = ({ pressed }: { pressed: boolean }) => ({
    flexDirection: 'row' as const, alignItems: 'center' as const,
    gap: space.md, paddingVertical: 12, opacity: pressed ? 0.55 : 1,
  });

  return (
    <>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space.lg, paddingTop: insets.top + space.md,
          paddingBottom: tabSpace, gap: space.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader name="More" />

        <Enter delay={40}>
          <Card style={{ paddingVertical: space.sm }}>
            <Pressable onPress={() => router.push('/rule')} style={row}>
              <CategoryIcon name="repeat" />
              <View style={{ flex: 1, gap: 1 }}>
                <Value>Repeating records</Value>
                <Meta style={{ color: c.subtleFg }}>
                  {rules.length === 0 ? 'Rent, salary, a subscription'
                    : `${rules.length} ${rules.length === 1 ? 'rule' : 'rules'}`}
                </Meta>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.subtleFg} />
            </Pressable>
            <Divider inset={52} />
            <Pressable onPress={() => router.push('/utang')} style={row}>
              <CategoryIcon name="people" />
              <View style={{ flex: 1, gap: 1 }}>
                <Value>Utang</Value>
                <Meta style={{ color: c.subtleFg }}>
                  {utang.owed_to_you === 0 && utang.you_owe === 0
                    ? 'Who owes you, who you owe'
                    : `${formatMoney(utang.owed_to_you, symbol)} owed you · ${formatMoney(utang.you_owe, symbol)} you owe`}
                </Meta>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.subtleFg} />
            </Pressable>
            <Divider inset={52} />
            <Pressable onPress={() => router.push('/goals')} style={row}>
              <CategoryIcon name="flag" />
              <View style={{ flex: 1, gap: 1 }}>
                <Value>Goals</Value>
                <Meta style={{ color: c.subtleFg }}>
                  {goals.length === 0 ? 'A laptop, a trip, three months of rent'
                    : `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`}
                </Meta>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.subtleFg} />
            </Pressable>
          </Card>
        </Enter>

        <Enter delay={80}>
          <SectionTitle>Backup</SectionTitle>
          <Card style={{ gap: space.md }}>
            <Label>
              Tabi keeps your data on this phone only. Export a file before you change phones,
              then import it on the new one.
            </Label>
            <Button title="Export backup" icon="arrow-down-circle-outline" onPress={exportJson} />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button title="Import" variant="outline" icon="arrow-up-circle-outline" onPress={importJson} style={{ flex: 1 }} />
              <Button title="CSV" variant="outline" icon="grid-outline" onPress={exportCsv} style={{ flex: 1 }} />
            </View>
            <Divider />
            <Meta style={{ color: lastExport ? c.mutedFg : c.destructive }}>
              {lastExport ? `Last export · ${formatDate(lastExport)}` : 'Never exported'}
            </Meta>

            {kept.length > 0 && (
              <>
                <Divider />
                <Meta style={{ color: c.subtleFg }}>
                  Tabi keeps the last {KEEP} exports here, so a bad import can be undone.
                </Meta>
                {kept.map((k) => (
                  <Pressable
                    key={k.name}
                    onPress={() => {
                      const body = readBackup(k.name);
                      if (!body) {
                        toast('That copy is gone', undefined, 'warn');
                        return;
                      }
                      offerImport(body, `From your copy of ${formatDate(k.date)}`);
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row', alignItems: 'center', gap: space.md,
                      paddingVertical: 10, opacity: pressed ? 0.55 : 1,
                    })}
                  >
                    <Ionicons name="time-outline" size={18} color={c.subtleFg} />
                    <Value style={{ flex: 1 }}>{formatDate(k.date)}</Value>
                    <Meta style={{ color: c.fg }}>Restore</Meta>
                  </Pressable>
                ))}
              </>
            )}
          </Card>
        </Enter>

        <Enter delay={110}>
          <SectionTitle>Options</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            <Toggle
              title="Budget rollover"
              hint="What a category does not spend is added to next month"
              value={rollover}
              onChange={(on) => {
                setMeta(db, 'rollover', on ? '1' : '0');
                refresh();
                toast(on ? 'Rollover on' : 'Rollover off');
              }}
            />
            <Divider />
            <Toggle
              title="Backup reminder"
              hint="A nudge when your last export is 30 days old"
              value={remind}
              onChange={async (on) => {
                setReminderOn(db, on);
                refresh();
                const scheduled = await refreshReminder(db, true);
                if (on && !scheduled) {
                  toast('Reminders are off for Tabi', 'Turn notifications on in phone settings.', 'warn');
                } else {
                  toast(on ? 'Reminder set' : 'Reminder off');
                }
              }}
            />
            <Divider />
            <Toggle
              title="Lock the app"
              hint="Ask for your fingerprint or face when Tabi opens"
              value={locked}
              onChange={async (on) => {
                if (on && !(await canLock())) {
                  toast('No lock on this phone', 'Set up a fingerprint or a PIN first.', 'warn');
                  return;
                }
                setLockOn(db, on);
                refresh();
                toast(on ? 'Tabi will lock' : 'Lock off');
              }}
            />
          </Card>
        </Enter>

        <Enter delay={120}>
          <SectionTitle count={accounts.length}>Accounts</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            {accounts.map((a, i) => (
              <View key={a.id}>
                {i > 0 && <Divider inset={52} />}
                <Pressable onPress={() => router.push(`/account?id=${a.id}`)} style={row}>
                  <CategoryIcon name={a.type === 'cash' ? 'wallet' : 'card'} />
                  <View style={{ flex: 1, gap: 1 }}>
                    <Value>{a.name}</Value>
                    <Meta style={{ color: c.subtleFg }}>
                      {formatMoney(a.balance_minor, symbol)}
                      {a.set_aside_minor > 0
                        ? ` · ${formatMoney(a.free_minor, symbol)} free, ${formatMoney(a.set_aside_minor, symbol)} set aside`
                        : ''}
                    </Meta>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.subtleFg} />
                </Pressable>
              </View>
            ))}
            <Divider />
            <View style={{ paddingTop: space.md }}>
              <Button
                title="Add an account"
                variant="outline"
                icon="add"
                onPress={() => setAccount({ name: '', opening: '' })}
              />
            </View>
          </Card>
          <Label style={{ marginTop: space.sm, paddingHorizontal: space.xs }}>
            The opening balance is what the account held before Tabi.
          </Label>
        </Enter>

        <Enter delay={160}>
          <SectionTitle count={categories.length}>Categories</SectionTitle>
          <Card style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {categories.map((cat) => (
                <Chip
                  key={cat.id}
                  label={cat.name}
                  on={false}
                  icon={<CategoryIcon name={cat.icon} size={11} tint="transparent"
                    color={cat.kind === 'income' ? c.success : c.mutedFg} />}
                  onPress={() => setEditCat({
                    id: cat.id, name: cat.name, icon: cat.icon, kind: cat.kind,
                  })}
                />
              ))}
            </View>
            <Label>Tap a category to rename it, change its icon, or delete it.</Label>
            <Divider />
            <Segmented<Kind>
              value={newKind}
              onChange={setNewKind}
              options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]}
            />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Input placeholder="New category" value={newCategory} onChangeText={setNewCategory} style={{ flex: 1 }} />
              <Button
                title="Add"
                variant="outline"
                disabled={!newCategory.trim()}
                onPress={() => {
                  saveCategory(db, { name: newCategory, icon: 'pricetag', kind: newKind });
                  toast(`${newCategory.trim()} added`);
                  setNewCategory('');
                  refresh();
                }}
              />
            </View>
          </Card>
        </Enter>

        <Enter delay={200}>
          <SectionTitle>Currency</SectionTitle>
          <Card style={{ gap: space.sm }}>
            <Input
              value={symbol}
              onChangeText={(v) => { setMeta(db, 'currency', v || '₱'); refresh(); }}
              maxLength={3}
              style={[type.num, { width: 86, textAlign: 'center', fontSize: 20 }]}
            />
            <Label>The symbol Tabi shows before each amount.</Label>
          </Card>
        </Enter>

        <Meta style={{ textAlign: 'center', color: c.subtleFg }}>Tabi · offline, on this phone</Meta>
      </ScrollView>

      <Modal visible={!!editCat} transparent animationType="fade" onRequestClose={() => setEditCat(null)}>
        <Pressable
          onPress={() => setEditCat(null)}
          style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: space.lg }}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <Card style={{ gap: space.md }}>
              <Title style={{ textAlign: 'center' }}>Edit category</Title>
              <Input
                placeholder="Name"
                value={editCat?.name ?? ''}
                onChangeText={(name) => setEditCat((x) => (x ? { ...x, name } : x))}
              />
              <Segmented<Kind>
                value={editCat?.kind ?? 'expense'}
                onChange={(kind) => setEditCat((x) => (x ? { ...x, kind } : x))}
                options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]}
              />
              <Meta style={{ color: c.subtleFg }}>Icon</Meta>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {ICON_CHOICES.map((name) => {
                  const on = editCat?.icon === name;
                  return (
                    <Pressable
                      key={name}
                      onPress={() => setEditCat((x) => (x ? { ...x, icon: name } : x))}
                      style={{
                        width: 44, height: 44, borderRadius: radius.md,
                        alignItems: 'center', justifyContent: 'center',
                        backgroundColor: on ? c.primary : c.fill,
                      }}
                    >
                      <Ionicons name={name} size={20} color={on ? c.primaryFg : c.fg} />
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button
                  title="Delete"
                  variant="outline"
                  style={{ flex: 1 }}
                  onPress={() => {
                    if (!editCat) return;
                    const gone = editCat.id;
                    const name = editCat.name;
                    softDelete(db, 'categories', gone);
                    setEditCat(null);
                    refresh();
                    toast(`${name} deleted`, 'Old records keep their amount.', 'done', {
                      label: 'Undo',
                      onPress: () => { undelete(db, 'categories', gone); refresh(); },
                    });
                  }}
                />
                <Button
                  title="Save"
                  disabled={!editCat?.name.trim()}
                  style={{ flex: 1 }}
                  onPress={() => {
                    if (!editCat?.name.trim()) return;
                    saveCategory(db, editCat);
                    setEditCat(null);
                    refresh();
                    toast('Category saved');
                  }}
                />
              </View>
            </Card>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={!!account} transparent animationType="fade" onRequestClose={() => setAccount(null)}>
        <Pressable
          onPress={() => setAccount(null)}
          style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: space.xl }}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View style={[{
              backgroundColor: c.card, borderRadius: radius.xl, padding: space.xl, gap: space.md,
              shadowColor: c.shadow,
            }, lift]}>
              <Title style={{ textAlign: 'center' }}>
                {account?.id ? 'Edit account' : 'New account'}
              </Title>
              <Input
                placeholder="Name"
                value={account?.name ?? ''}
                onChangeText={(name) => setAccount((a) => (a ? { ...a, name } : a))}
                autoFocus={!account?.id}
              />
              <View>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Input
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    value={account?.opening ?? ''}
                    onChangeText={(opening) => setAccount((a) => (a ? { ...a, opening } : a))}
                    style={[type.num, { flex: 1, fontSize: 20 }]}
                  />
                  {/* decimal-pad has no minus key on Android, so the sign is a button. */}
                  <Pressable
                    onPress={() => setAccount((a) => (a ? {
                      ...a,
                      opening: a.opening.startsWith('-') ? a.opening.slice(1) : `-${a.opening}`,
                    } : a))}
                    style={({ pressed }) => ({
                      width: 56, borderRadius: radius.md, backgroundColor: c.fill,
                      alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Value style={{ fontSize: 20 }}>±</Value>
                  </Pressable>
                </View>
                <Label style={{ marginTop: space.sm }}>
                  Opening balance: what this account held before you started Tabi.
                  Leave it empty for zero. A card you owe on is negative.
                </Label>
              </View>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {account?.id && accounts.length > 1 && (
                  <Button
                    title="Delete"
                    variant="outline"
                    onPress={() => {
                      const gone = account.id!;
                      softDelete(db, 'accounts', gone);
                      setAccount(null);
                      refresh();
                      toast('Account deleted', undefined, 'done', {
                        label: 'Undo',
                        onPress: () => { undelete(db, 'accounts', gone); refresh(); },
                      });
                    }}
                    style={{ flex: 1 }}
                  />
                )}
                <Button
                  title="Save"
                  disabled={!account?.name.trim()}
                  onPress={() => {
                    if (!account?.name.trim()) return;
                    saveAccount(db, {
                      id: account.id,
                      name: account.name,
                      type: account.id ? (getAccount(db, account.id)?.type ?? 'bank') : 'bank',
                      // An empty field means zero, not "invalid".
                      opening_minor: parseSigned(account.opening) ?? 0,
                    });
                    toast(account.id ? 'Account saved' : `${account.name.trim()} added`);
                    setAccount(null);
                    refresh();
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
