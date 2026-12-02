import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getMeta, listTxns, type Kind } from '@/lib/db';
import { useQuery } from '@/lib/useQuery';
import { formatMoney, formatMonth, monthOf, shiftMonth, todayIso } from '@/lib/money';
import { space, useColors } from '@/lib/theme';
import {
  Card, Divider, Empty, Enter, Input, Meta, MonthNav, Num, ScreenHeader, Segmented, TxnItem, useTabSpace,
} from '@/lib/ui';

type Filter = 'all' | Kind;

export default function Records() {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabSpace();
  const [month, setMonth] = useState(monthOf(todayIso()));
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  const symbol = useQuery((db) => getMeta(db, 'currency', '₱')) ?? '₱';
  const rows = useQuery(
    (db) => listTxns(db, { month, search, kind: filter === 'all' ? undefined : filter }),
    [month, search, filter],
  ) ?? [];

  // A transfer moved money between your own accounts, so it is not in the total.
  const total = rows
    .filter((r) => !r.transfer_group)
    .reduce((n, r) => n + (r.kind === 'income' ? r.amount_minor : -r.amount_minor), 0);

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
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
        <MonthNav
          label={formatMonth(month)}
          onPrev={() => setMonth(shiftMonth(month, -1))}
          onNext={() => setMonth(shiftMonth(month, 1))}
        />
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
        <Meta style={{ color: c.subtleFg }}>
          {rows.length} {rows.length === 1 ? 'record' : 'records'}
        </Meta>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: tabSpace }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Empty icon="search-outline" title="Nothing here" hint="Change the month, or clear the search." />
        }
        renderItem={({ item, index }) => {
          const first = index === 0;
          const last = index === rows.length - 1;
          return (
            <Enter delay={Math.min(index, 8) * 30}>
              <Card
                flat={!last}
                style={{
                  paddingVertical: 0, paddingHorizontal: space.lg,
                  borderTopLeftRadius: first ? 20 : 0,
                  borderTopRightRadius: first ? 20 : 0,
                  borderBottomLeftRadius: last ? 20 : 0,
                  borderBottomRightRadius: last ? 20 : 0,
                }}
              >
                {!first && <Divider inset={52} />}
                <TxnItem row={item} symbol={symbol} onPress={() => router.push(`/txn?id=${item.id}`)} />
              </Card>
            </Enter>
          );
        }}
      />
    </View>
  );
}
