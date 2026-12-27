import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Modal, Pressable, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  deleteEntry, getMeta, listCategories, listTags, listTxns, shapeOf,
  undeleteEntry, type Kind,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { toast } from '@/lib/feedback';
import {
  allRange, byDay, dayLabel, formatMoney, formatMonth, monthOf, monthRange,
  shiftMonth, todayIso, yearRange,
} from '@/lib/money';
import { radius, space, useColors } from '@/lib/theme';
import {
  Card, Chip, Divider, Empty, Enter, Input, Meta, MonthNav, Num, ScreenHeader,
  SectionTitle, Segmented, SwipePages, SwipeRow, TxnItem, useTabSpace,
} from '@/lib/ui';

type Filter = 'all' | Kind;

export default function Records() {
  const c = useColors();
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();

  // `period` is a month, a year or 'all'. `at` changes on every visit, so the
  // same category tapped twice still lands on the period it was tapped in.
  const { category, period, at } = useLocalSearchParams<{
    category?: string; period?: string; at?: string;
  }>();

  const [month, setMonth] = useState(monthOf(todayIso()));
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  // Null is one month. Otherwise a year, or 'all'.
  const [wide, setWide] = useState<string | null>(null);
  const [tagId, setTagId] = useState<string | null>(null);
  const [pickingTag, setPickingTag] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!period) return;
    if (period.length === 7) setMonth(period);
    setWide(period.length === 7 ? null : period);
    // Whatever was filtered here before would hide part of what was tapped.
    setFilter('all');
    setSearch('');
    setTagId(null);
  }, [period, at]);

  const range = wide === null ? monthRange(month) : wide === 'all' ? allRange() : yearRange(wide);
  const tags = useQuery((db) => listTags(db)) ?? [];
  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const categoryName = useQuery(
    (db) => (category ? listCategories(db).find((x) => x.id === category)?.name ?? null : null),
    [category],
  );
  const rows = useQuery(
    (db) => listTxns(db, {
      from: range.from,
      to: range.to,
      search,
      kind: filter === 'all' ? undefined : filter,
      categoryId: category,
      tagId: tagId ?? undefined,
    }),
    [range.from, range.to, search, filter, category, tagId, tick],
  ) ?? [];

  const refresh = () => setTick((t) => t + 1);

  // A transfer moved money between your own accounts, so it is not in the total.
  const total = rows
    .filter((r) => !r.transfer_group)
    .reduce((n, r) => n + (r.kind === 'income' ? r.amount_minor : -r.amount_minor), 0);

  function remove(row: (typeof rows)[number]) {
    const shape = shapeOf(row);
    deleteEntry(db, row);
    refresh();
    // Nothing is really gone: a delete is a flag, so undo is the flag back.
    toast(
      shape === 'transfer' ? 'Transfer deleted' : shape === 'split' ? 'Split deleted' : 'Record deleted',
      shape === 'split' ? 'Every part of it.' : undefined, 'done', {
      label: 'Undo',
      onPress: () => { undeleteEntry(db, row); refresh(); },
    });
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <SwipePages
        enabled={wide === null}
        onPrev={() => setMonth((m) => shiftMonth(m, -1))}
        onNext={() => setMonth((m) => shiftMonth(m, 1))}
      >
      {/* The header stays outside the list, so the keyboard does not close on each letter. */}
      <View style={{
        paddingHorizontal: space.lg, paddingTop: insets.top + space.md,
        paddingBottom: space.md, gap: space.md,
      }}>
        <ScreenHeader
          name="Records"
          right={
            <Num style={{ color: total < 0 ? c.fg : c.success, fontSize: 17 }}>
              {total < 0 ? '' : '+'}{formatMoney(total, symbol)}
            </Num>
          }
        />

        {wide === null && (
          <MonthNav
            label={formatMonth(month)}
            onPrev={() => setMonth(shiftMonth(month, -1))}
            onNext={() => setMonth(shiftMonth(month, 1))}
          />
        )}

        <Input
          placeholder="Search a note, a category or a tag"
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
          returnKeyType="search"
        />

        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
        />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
          <Chip
            label={wide === null ? 'This month' : wide === 'all' ? 'All months' : wide}
            on={wide !== null}
            onPress={() => setWide((w) => (w === null ? 'all' : null))}
          />
          {(tags.length > 0 || tagId) && (
            <Chip
              label={tagId ? `${tags.find((t) => t.id === tagId)?.name ?? 'Tag'} ✕` : 'Tag'}
              on={!!tagId}
              onPress={() => (tagId ? setTagId(null) : setPickingTag(true))}
            />
          )}
          {category && (
            <Chip
              label={`${categoryName ?? 'Category'} ✕`}
              on
              onPress={() => router.setParams({ category: undefined })}
            />
          )}
          <View style={{ flex: 1 }} />
          <Meta style={{ color: c.subtleFg }}>
            {rows.length} {rows.length === 1 ? 'record' : 'records'}
          </Meta>
        </View>
      </View>

      <SectionList
        sections={byDay(rows)}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={{
            flexDirection: 'row', justifyContent: 'space-between',
            paddingHorizontal: space.xs, paddingTop: space.lg, paddingBottom: space.sm,
          }}>
            <Meta style={{ color: c.mutedFg }}>{dayLabel(section.date)}</Meta>
            {section.total_minor !== 0 && (
              <Meta style={{ color: section.total_minor > 0 ? c.success : c.mutedFg }}>
                {section.total_minor > 0 ? '+' : ''}{formatMoney(section.total_minor, symbol)}
              </Meta>
            )}
          </View>
        )}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: tabSpace }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Empty
            icon="search-outline"
            title="Nothing here"
            hint={wide === 'all' ? 'Try another search.' : 'Change the month, or search all months.'}
          />
        }
        renderItem={({ item, index, section }) => {
          const first = index === 0;
          const last = index === section.data.length - 1;
          return (
            <Enter delay={Math.min(index, 8) * 30}>
              <Card
                flat={!last}
                style={{
                  padding: 0, overflow: 'hidden',
                  borderTopLeftRadius: first ? 20 : 0,
                  borderTopRightRadius: first ? 20 : 0,
                  borderBottomLeftRadius: last ? 20 : 0,
                  borderBottomRightRadius: last ? 20 : 0,
                }}
              >
                <SwipeRow onDelete={() => remove(item)}>
                  <View style={{ paddingHorizontal: space.lg }}>
                    {!first && <Divider inset={52} />}
                    <TxnItem
                      row={item}
                      symbol={symbol}
                      showDate={false}
                      onPress={() => router.push(`/txn?id=${item.id}`)}
                      onLongPress={item.transfer_group ? undefined : () => router.push(`/txn?copy=${item.id}`)}
                    />
                  </View>
                </SwipeRow>
              </Card>
            </Enter>
          );
        }}
      />
      </SwipePages>

      <Modal
        visible={pickingTag}
        transparent
        animationType="fade"
        onRequestClose={() => setPickingTag(false)}
      >
        <Pressable
          onPress={() => setPickingTag(false)}
          style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'center', padding: space.lg }}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View style={{
              backgroundColor: c.card, borderRadius: radius.xl, padding: space.lg, gap: space.md,
            }}>
              <SectionTitle>Show one tag</SectionTitle>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {tags.map((t) => (
                  <Chip
                    key={t.id}
                    label={t.name}
                    on={false}
                    onPress={() => { setTagId(t.id); setPickingTag(false); }}
                  />
                ))}
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
