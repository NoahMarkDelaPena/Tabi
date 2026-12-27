# Tabi

A budget app that keeps all data on one phone. There is no server and no account.
You move your data to a new phone with a backup file.

## Run it on your phone

1. Install **Expo Go** from the Play Store or the App Store.
2. In this folder, run:

   ```
   pnpm start
   ```

3. Scan the QR code with your phone. The phone and the computer must use the
   same Wi-Fi. If the Wi-Fi blocks it, run `pnpm start -- --tunnel`.

Change a file, and the phone shows the change. You do not need Android Studio
and you do not need an emulator.

## The package manager is pnpm

```
pnpm install
```

Two settings in `.npmrc` matter, and the project will not build without the
first one:

- `node-linker=hoisted` — Metro and React Native autolinking both walk
  node_modules as a real directory tree. pnpm's default symlink layout
  breaks them, so the store is hoisted flat, the way npm lays it out.
- `strict-peer-dependencies=false` — the peer conflict is real:
  `@expo/dom-webview` wants `react-dom`, which wants a React this project
  does not have. npm needed `legacy-peer-deps` for exactly the same reason.

`pnpm.onlyBuiltDependencies` in package.json lets `sharp` run its install
script, since pnpm 10 blocks dependency scripts by default and the brand
assets are generated with it.

EAS picks pnpm up from `pnpm-lock.yaml` and the `packageManager` field, and
runs `pnpm install --frozen-lockfile`. That is the command to run locally
before a build, because it is the one that will fail in the cloud.

## Checks

```
pnpm test        # money, backup file and the real SQL, under plain node
pnpm typecheck
```

`pnpm test` opens an in-memory SQLite database, runs the same statements the
phone runs, writes a backup file, and imports it into a second empty database.
If the migration or the import breaks, this fails before the phone sees it.

## How it is built

| Folder | What it holds |
|---|---|
| `app/` | the screens. The file name is the route (expo-router). |
| `lib/db.ts` | the schema, the migrations and every query |
| `lib/backup.ts` | the backup file format, with no expo imports so node can test it |
| `lib/money.ts` | money and dates |
| `lib/ui.tsx` | the small set of components |
| `lib/theme.ts` | the colours, in light and dark |
| `lib/recurring.ts` | the date logic for repeating records |
| `lib/insights.ts` | the sentences on Home, from sums over your records |
| `lib/NumberFlow.tsx` | the amount that rolls digit by digit |
| `lib/Logo.tsx` | the mark and the wordmark |
| `brand/` | the identity, and the script that builds every asset |

## Rules this app keeps

1. **Money is an integer of minor units.** Never a float.
2. **Each record has a UUID made on the phone, plus `updated_at` and `deleted`.**
3. **A delete is a soft delete.** The row stays, so a backup file can carry it.
4. **On import, the newest record wins.** Therefore you can import the same
   file two times, and you can import an old file and a new file in any order.
5. **Seed rows have a fixed id and `updated_at = 0`.** Therefore an import onto
   a fresh install lands on top of the defaults instead of making copies.

Rules 2 to 4 are what a server sync would need later. They cost nothing now.

## Make a real APK

The build runs in the cloud. You still do not need Android Studio.
`eas.json` holds three profiles. Use **preview** to get an APK you can install
on your own phone:

| Command | Profile | File | Use |
|---|---|---|---|
| `pnpm build:apk` | preview | `.apk` | install it yourself |
| `pnpm build:store` | production | `.aab` | the Play Store only |

An `.aab` cannot be installed on a phone. If you end up with one, you ran the
wrong profile; build the preview one instead.

**EAS sends the last git commit, not your working folder.** Commit first, or
the build ships whatever was committed last.

One time:

```
pnpm dlx eas-cli@latest login
pnpm dlx eas-cli@latest init
```

`init` writes an `extra.eas.projectId` into app.json. Then, for each build:

```
pnpm build:apk
```

EAS makes an Android keystore for you the first time and keeps it. Keep that
account: a later build must be signed with the same key, or the phone refuses
to update the app in place.

When the build finishes, EAS gives you a link and a QR code. Open it on the
phone and install the APK.

## Brand

[brand/BRAND.md](brand/BRAND.md) holds the name, the mark, the colour and the
voice. Open brand/sheet.html in a browser to see it all on one page.

Every asset is generated:

```
pnpm brand
```

The mark is four vertical rules, each narrower than the last, the final one a
hairline. Its geometry lives only in brand/build.mjs, so it cannot drift.
Note: Expo Go shows its own icon and splash. The Tabi icon and splash appear
in a real build.

## The look

An iOS app on both platforms: a grey grouped background, white cards with no
border, large corner radii, and one rounded face everywhere.

| Rule | Why |
|---|---|
| Nunito, four weights | the open stand-in for SF Pro Rounded |
| Cards are filled, never outlined | iOS lifts with a soft shadow, not a border |
| Radii 12 / 14 / 20 / 28 | small controls, cards, sheets |
| Amounts use tabular figures | columns line up |
| The tab bar is a floating capsule | screens keep `useTabSpace()` free at the bottom |

Nothing sets `fontWeight`: a custom font needs its own family per weight.
The app holds the native splash until the font loads.

## Dialogs, toasts and the keyboard

`Alert.alert` draws a Material dialog on Android and an iOS one on iOS, and a
system toast on Android is a grey pill. Both fight the look, so Tabi draws its
own in `lib/feedback.tsx`:

- `confirm({ title, message, actions })` — same call shape as `Alert.alert`,
  one host mounted at the root, identical on both platforms.
- `toast(text, detail?, kind?)` — a card that fades in over the tab bar.

The amount uses the keyboard of the phone (`decimal-pad`). There is no custom
keypad any more.

**Android does not resize the window for the keyboard any more.** Expo apps are
edge to edge, so a form needs `KeyboardAvoidingView` with `behavior="padding"`
on both platforms. The add screen left it off on Android, and timers then tried
to scroll fields that were still under the keyboard. Note and Tags now scroll
when the form's height changes, with no timer. `react-native-keyboard-controller`
is not used: it needs Reanimated, which does not run in Expo Go.

The date uses a month grid in a bottom sheet (`lib/Calendar.tsx`). The two
date-picker packages worth having either fight the peer tree or draw a Material
dialog on Android, which is the look we are moving away from.

## Motion

The app uses the **built-in `Animated` API** of React Native, not Reanimated.
Reanimated 4 needs `react-native-worklets`, and worklets do not run inside
Expo Go. Expo Go is how this app is developed, so Reanimated is out. Transforms
and opacity still run on the native thread. Everything moves on one curve,
`cubic-bezier(.22, 1, .36, 1)`, exported as `ease` from `lib/theme.ts`.

- `NumberFlow` rolls each digit of an amount in its own column.
- `usePressScale` springs a button down and back.
- `Enter` fades and lifts a row in, with a small delay for each row.
- `Progress` grows its bar.
- The tab bar is a floating capsule on `expo-blur` (`lib/TabBar.tsx`), with a
  filled pill that springs across to the tab you picked. Nothing else blurs.

The add screen is a plain full-screen modal. It was a native formSheet, which
cost two bugs: a sheet is its own native container, so safe-area insets came
back as zero inside it and the save button sat on the gesture bar, and the
keyboard covered what you were typing. The sheet was 94% of the screen anyway.

## Repeating records

`Settings -> Rules` holds rent, salary and subscriptions. Tabi checks the rules
at each launch and makes the records they owe, so a rule still works with no
connection.

The id of a made record is `rec:<rule>:<date>`, and the insert does nothing when
that id is already there. Therefore a second launch adds nothing, a record you
edited keeps your amount, and a record you deleted stays deleted.

**Bills to come** on Home lists what the rules will still write before the month
ends, one row per rule, soonest first. The total is the same number that Safe to
spend holds back.

## Transfers

Moving money between your own accounts is two records that share a
`transfer_group`: one leaves the first account, one arrives in the second.
Both ids come from the group, so saving the same transfer again edits it
instead of making a second pair.

A transfer changes two balances, but it is not income and it is not an expense,
so it is left out of every month total and out of every budget. It is edited by
deleting it and writing it again.

## Where it went

Tap `See where it went` under the total on Home. One row per category for
the month, biggest first, with its share and how many records it holds.
Toggle between what you spent and what you earned.

Each bar is measured against the biggest category, not against the total, so
the small ones stay readable instead of all sitting flat near zero.

Transfers are left out: they moved money, they did not spend it. Records with
no category fall into one bucket of their own rather than vanishing, and the
rows always add up to the month total.

## Options

Three switches under More.

| Switch | What it does |
|---|---|
| Budget rollover | what a category did not spend last month is added to this month. One month back, not a chain. A category that went over rolls nothing: a debt does not follow you. |
| Backup reminder | a local notification when the last export is 30 days old. Rescheduled at every launch and after every export, so it always counts from the real date. |
| Lock the app | fingerprint or face on open, and again after the app has been in the background. It is a screen over the top, not encryption. |

The lock is drawn **over** the app, never in place of it. Replacing it would
unmount every screen, so a half-typed record — or the details just read off a
receipt — would be gone by the time you unlocked.

It also has to tell "you left" apart from "Tabi opened the camera". The
camera, the photo gallery, the share sheet and the file picker are separate
apps, so every one of them backgrounds Tabi. Anything that opens another app
on purpose goes through `withoutLocking()` in `lib/away.ts`, and the lock
ignores the background event while that pass is held.

The reminder asks for notification permission only when you reach for the
switch. Asking at first launch, before anything has been shown, is how an app
earns a permanent No.

## Records by day

Records are cut into days, each with its own total: what came in less what went
out. Transfers are listed and not counted.

## Copying budgets

When last month has a budget this month does not, Budgets offers to copy it.
Budgets you already set stay as they are, and one you cleared this month is not
offered again.

## Undo

Every delete offers Undo in the toast for five seconds. A delete has always
been a flag on a row that stays, so undo is that flag back — records,
transfers (both halves), categories and accounts.

## Logging without typing

Most of what you log, you have logged before.

- **Amount shortcuts.** Pick a category and Tabi offers the amounts you use
  for it, most used first. Only amounts used more than once: a one-off is
  noise, and a row of noise is worse than an empty row.
- **The note picks the category.** Type "Jollibee" and Tabi files it where you
  filed Jollibee last time, and says so under the note. It matches whole words,
  only on a new record, and stops as soon as you pick a category yourself.
- **Add again.** Hold a record on Home or Records to open a new one filled in
  from it, dated today. Transfers are left out — they have two halves.
- **Spent today** sits under the total on Home, next to your daily average.
- **From the home screen.** Hold the Tabi icon for "Add expense" and "Where it
  went" without opening the app first.

## Scanning a receipt

On the add screen, **Scan a receipt**. Tabi reads the total, the date and the
shop, fills those three fields in, and **throws the picture away**. You still
press Save — the receipt suggests, it never decides.

The recognition runs on the phone: ML Kit on Android, Vision on iOS. No image
leaves the device. A cloud OCR service would mean posting a photo of your
shopping to someone else, and it would not work with no reception either.

Because the photo is discarded, this costs nothing in storage and nothing in
the backup file. That is why it is here and attachments are not.

| What it reads | How well |
|---|---|
| The total | Reliable. `TOTAL` beats a plain number and `GRAND TOTAL` beats `TOTAL`, while `CASH`, `CHANGE`, `SUBTOTAL` and `VAT` lines are ignored — on a receipt the largest number is usually the cash you handed over. |
| The date | Good. Handles `YYYY-MM-DD`, slashes and written months, prefers month-first, and refuses a date in the future or one that never existed. |
| The shop | Good enough to guess the category, by matching the name against what you logged before. |
| Line items | Not attempted. |

All of that is `lib/receipt.ts`, a pure function with no expo imports, tested
against whole receipts in `pnpm test` — including the case where the cash
handed over is larger than the total. The camera and the OCR module are the
easy half.

Scanning needs the installed app. Inside Expo Go the native module is missing
and the button says so.

## Utang

`More → Utang`. A ledger per person: what you lent, what you borrowed, what
came back, and a Settle up that closes the balance whichever way it leans.

**Lending is not spending.** It lives in its own tables and never reaches a
month total, a budget or the breakdown — ₱1,500 lent is money that moved and
is owed back, not money gone.

## Goals

`More → Goals`. A name, a target, an optional date, and a pot you put money
into or take it out of.

A goal can also name **the account its money already sits in**. Nothing moves:
that account then shows what is set aside and what is free, so ₱20,000 with a
₱10,000 savings goal reads as ₱10,000 set aside and ₱10,000 free. Claim more
than the account holds and the free figure goes negative, in red, rather than
quietly clamping. Tabi moves nothing for you; you decide what you have
set aside and this keeps count. ponytail: a running total, not a list of
deposits — nobody has asked to see the history of a goal.

## Tags and splits

**Tags** cut across categories — one trip, one project, one person. Add them
on the record, then pick one with the Tag chip in Records, or type its name
in the search.

**A split** is one receipt across several categories. Tap Split next to
Category, and each part gets its own category and amount. Under it a split is
several records sharing a group, the same shape as a transfer, so every total
that already sums records keeps working and nothing is counted twice. Drop a
part while editing and it leaves the group for good, so undoing a later delete
cannot bring it back.

An entry is one row, two halves or several parts, and `deleteEntry` removes
all of it. An edit that changes the shape — a record into a split, or back —
writes new rows and then deletes the old entry. Before that, the old row stayed
and the month counted the money twice. Adding a split again gives the copy its
own group, so the original stays where it was.

## Turning the page

Home, Records, Budgets and the breakdown all move a month — or a year — by
swiping sideways as well as by the arrows. The page follows your thumb, tips
away from you as it leaves, and the next one swings in from the other side.

The tilt is six degrees. A few reads as paper; more reads as a gimmick and
makes the text hard to follow. `SwipePages` in `lib/ui.tsx` does it with
`Animated` and `PanResponder`, both built in, entirely on the native driver.
The gesture has to be clearly sideways — 24px across and two and a half times
more horizontal than vertical — or scrolling would turn the page under you.

## Looking at more than one month

The breakdown takes a **month, a year or all time**. In a month it also draws
a heatmap: every day shaded by what it cost, in five steps rather than a
gradient, because the eye cannot read a continuous scale off a 30px square.

`-31` is used as the upper bound of a month. No real `YYYY-MM-DD` sorts above
it inside its own month, so February needs no special case.

## Accounts

Tap one in More. It shows the balance, what it opened at, what has moved since,
and everything that went through it — transfers included, from both sides.
Renaming, the opening balance and deleting all live there now.

## Size

The first attempt at this made the APK *bigger* — 130 MB to 138 MB. Two
reasons, both worth knowing.

**The ABI filter did nothing on its own.** An APK is universal by default, so
every native library ships four times: `arm64-v8a`, `armeabi-v7a`, `x86`,
`x86_64`. Putting `ndk { abiFilters "arm64-v8a" }` in build.gradle changed
what got *packaged*, but React Native decides what it *compiles* from
`reactNativeArchitectures` in gradle.properties, which still listed all four.
`plugins/withArm64Only.js` now sets both. The filter still earns its keep: it
also drops prebuilt `.so` files arriving inside dependency AARs, which the
property does not touch.

**The real weight was five OCR language models.**
`@react-native-ml-kit/text-recognition` pulls in Latin, Chinese, Devanagari,
Japanese and Korean, each tens of megabytes. They cannot simply be excluded in
Gradle because the module's Java imports all five. `patches/` strips the four
this app will never ask for — four imports and four `switch` cases, which is
the whole of it — and `patch-package` reapplies it on install, including in
the cloud.

| Lever | Where | Effect |
|---|---|---|
| One OCR model, not five | `patches/` | the big one |
| arm64-v8a only | `plugins/withArm64Only.js` | both halves needed |
| Minify and shrink resources | `expo-build-properties` in app.json | modest |
| One icon font, not nineteen | `@expo/vector-icons/Ionicons` | 7.8 MB → 3.9 MB of JS |

The icon one is worth remembering: `import { Ionicons } from '@expo/vector-icons'`
pulls the barrel, which drags in every family's font file. The subpath import
does not, and it halved the JavaScript bundle.

Dropping the other ABIs means no emulator build and nothing for 32-bit
handsets. Take the plugin out of app.json if you ever need those.

Everything here was verified with `npx expo prebuild -p android` and by
reading the generated `gradle.properties` and `build.gradle`, rather than by
spending cloud builds to find out.

## Safe to spend

Under the total on Home: what is left, less the repeating bills still to come
this month, divided by the days that are left, today included.

Repeating income still to come is not added. Money that has not arrived is not
safe to spend.

This replaced a projection that guessed the rest of the month from the pace so
far, and it was wrong twice over. It divided by the days that had *passed*
while counting records dated *later* in the month, so a credit card bill due
on the 16th was averaged across the first three days. And one lumpy bill
wrecks a mean. Three days into December it read **"you will end the month with
−183,768"**, which is not a number anybody can act on.

An allowance cannot be absurd. It is arithmetic on what you have, not a
forecast of what you might do — and it answers the question you actually have,
which is how much is safe to spend today.

## Insights

On Home, for the month you are in. Three lines, with the rest behind Show all.
Warnings come first, and a tap opens the screen the number came from.

| Line | When it shows |
|---|---|
| Nothing written down | three days without a record you made yourself |
| Bills against cash | the bills to come are more than your cash less your goals |
| Budget | over, or 80% used before 80% of the month has gone |
| Category above usual | already 25% past the average of the last three months, and by enough to matter |
| Against last month | 10% or more apart, counted to the same day |
| Goal | it has a date and is not reached: what it needs each month |
| Repeating bills | what the rules take this month, as a share of income |

These are rules, not a model, and `lib/insights.ts` makes no forecast. Each line
compares sums over records you wrote. The two that look at earlier months count
only months you logged from the first week, so a new install stays quiet instead
of comparing against half a month.

## Not done yet

Receipt photos. Rollover only looks one month back, and a goal keeps a running
total rather than a list of deposits.

The OCR module uses the old React Native bridge and is untested on the New
Architecture — if scanning ever breaks on a future SDK, that is the first
place to look.
The currency symbol does not travel in the backup file.
