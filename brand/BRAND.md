# Tabi — brand

## The name

**tabi** is Tagalog for *beside*. **itabi** is *to set aside* — which is what
you do with money you do not spend.

The name is always lowercase in the wordmark: `tabi`. In a sentence it is
**Tabi**, with a capital T. Never TABI, never Tabí.

## The idea

> **Set it aside.**

Tabi is a quiet ledger that lives on one phone. It asks for no account, it
sends nothing anywhere, and it works with no connection. The brand must feel
like paper and ink: calm, exact, and a little plain. It must never feel like a
bank, a fintech, or a game.

Say this | Not this
---|---
Set it aside. | Take control of your finances!
All of this stays on this phone. | Bank-level security
Nothing yet. | Oops! Looks like it's empty here 🙈

## The mark

Four vertical rules. Each one is narrower than the one before it, and the last
one is a hairline. It reads as money going out, down to the part you keep.

```
█  ▌  ▎  ▏
```

The geometry lives in `brand/build.mjs` and nowhere else:

| | |
|---|---|
| Box | 100 × 100 |
| Rule widths | 17, 11, 6, 2.5 |
| Gap | 7, the same between every rule |
| Height | 60, from y 20 to y 80 |
| Corner | `min(width / 2, 2)` |

**Clear space** is one rule-height (60 units) on every side. Nothing enters it.

**Smallest size** is 12px tall. Under that the hairline disappears, so use the
first three rules only, or use the wordmark.

Do not: recolour one rule, add a fifth, change a gap, set it on an angle,
outline it, put a gradient in it, or put it inside another shape.

## The wordmark

The mark, a gap of half the mark height, then `tabi` set in **Geist Medium** at
1.15× the mark height with −0.045em letter-spacing. That is the whole
specification; there is no wordmark image file, because the type *is* the
wordmark. `lib/Logo.tsx` draws it in the app.

## Colour

| Token | Light | Dark |
|---|---|---|
| Background | `#F2F2F7` | `#000000` |
| Card | `#FFFFFF` | `#1C1C1E` |
| Fill | `#EFEFF4` | `#2C2C2E` |
| Ink | `#000000` | `#FFFFFF` |
| Muted | `#6E6E73` | `#98989F` |
| Subtle | `#A1A1A6` | `#6E6E73` |

The palette is the iOS grouped-list palette: a grey background, white cards,
no borders. **Tabi has no brand colour, and that is the decision, not an
omission.** The only colours carry meaning: green is income, red went over or
is destructive, orange is nearly gone.

The app icon is the one place the brand is a solid black field.

## Type

**Nunito**, in four weights, and nothing else. It stands in for SF Pro Rounded:
it is the closest open face with real rounded terminals and a range that reaches
the heavy display numbers.

| Use | Weight |
|---|---|
| The one big number on a screen | ExtraBold 800, 52px |
| A screen title | ExtraBold 800, 30px |
| A section header | Bold 700, 16px |
| Body | Regular 400, 16px |
| A small fact | SemiBold 600, 13px |
| An amount in a row | Bold 700, tabular figures |

A custom font picks no weight by itself, so each weight is its own family
(`Nunito_700Bold`). Nothing in the app sets `fontWeight`.

## Files

`npm run brand` builds every asset from `brand/build.mjs`. Nothing is drawn by
hand, so the mark cannot drift.

| File | Use |
|---|---|
| `brand/mark-ink.svg`, `brand/mark-paper.svg` | the mark, for anything new |
| `brand/icon.svg` | the icon, as vector |
| `assets/icon.png` | the app icon, 1024px |
| `assets/android-icon-*.png` | the Android adaptive icon, inside the 66% circle |
| `assets/splash-icon.png`, `-dark.png` | the splash, on paper and on ink |
| `assets/favicon.png` | the web tab |
