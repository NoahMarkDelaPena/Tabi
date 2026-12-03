import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  deleteTransfer, getMeta, listCategories, listTxns, softDelete, undelete,
  undeleteTransfer, type Kind,
} from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { toast } from '@/lib/feedback';
import { formatMoney, formatMonth, monthOf, shiftMonth, todayIso } from '@/lib/money';
import { space, useColors } from '@/lib/theme';
import {
  Card, Chip, Divider, Empty, Enter, Input, Meta, MonthNav, Num, ScreenHeader,
  Segmented, SwipePages, SwipeRow, TxnItem, useTabSpace,
} from '@/lib/ui';

type Filter = 'all' | Kind;

export default function Records() {
  const c = useColors();
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();

  const { category } = useLocalSearchParams<{ category?: string }>();

  const [month, setMonth] = useState(monthOf(todayIso()));
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [allMonths, setAllMonths] = useState(false);
  const [tick, setTick] = useState(0);

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const categoryName = useQuery(
    (db) => (category ? listCategories(db).find((x) => x.id === category)?.name ?? null : null),
    [category],
  );
  const rows = useQuery(
    (db) => listTxns(db, {
      month: allMonths ? undefined : month,
      search,
      kind: filter === 'all' ? undefined : filter,
      categoryId: category,
    }),
    [month, search, filter, allMonths, category, tick],
  ) ?? [];

  const refresh = () => setTick((t) => t + 1);

  // A transfer moved money between your own accounts, so it is not in the total.
  const total = rows
    .filter((r) => !r.transfer_group)
    .reduce((n, r) => n + (r.kind === 'income' ? r.amount_minor : -r.amount_minor), 0);

  function remove(row: (typeof rows)[number]) {
    const group = row.transfer_group;
    if (group) deleteTransfer(db, group);
    else softDelete(db, 'txns', row.id);
    refresh();
    // Nothing is really gone: a delete is a flag, so undo is the flag back.
    toast(group ? 'Transfer deleted' : 'Record deleted', undefined, 'done', {
      label: 'Undo',
      onPress: () => {
        if (group) undeleteTransfer(db, group);
        else undelete(db, 'txns', row.id);
        refresh();
      },
    });
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <SwipePages
        enabled={!allMonths}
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

        {!allMonths && (
          <MonthNav
            label={formatMonth(month)}
            onPrev={() => setMonth(shiftMonth(month, -1))}
            onNext={() => setMonth(shiftMonth(month, 1))}
          />
        )}

        <Input
          placeholder="Search a note or a category"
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
            label={allMonths ? 'All months' : 'This month'}
            on={allMonths}
            onPress={() => setAllMonths((v) => !v)}
          />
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

      <FlatList
        data={rows}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: tabSpace }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Empty
            icon="search-outline"
            title="Nothing here"
            hint={allMonths ? 'Try another search.' : 'Change the month, or search all months.'}
          />
        }
        renderItem={({ item, index }) => {
          const first = index === 0;
          const last = index === rows.length - 1;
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
    </View>
  );
}
