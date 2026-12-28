---
title: Styling and the design system
description: "How the player is styled: Uniwind className on every platform, cn(), the Stacks colour tokens and their generator, the high-contrast sets, fonts, the Text variants, vendored icons, the react-native-reusables primitives in src/components/ui/ (CoverImage among them), overlays and sheets, theme switching and its default, large text and screen readers, and the react-native-web patches."
---

`STYLEGUIDE.md` at the root of the frontend repo is **authoritative for the
player's look**. It describes Stacks, the player redesign's design system:
tokens, type, components, platform behaviour and voice. Its section 17 maps the
design onto the code. This page covers the points a contributor trips over
first.

## `className` everywhere

Uniwind styles React Native's own components directly. Metro wires it in through
`withUniwindConfig` in `metro.config.js`; there is no babel preset and no
`tailwind.config.js`. The theme is CSS in `@theme` blocks in `src/global.css`.

A third-party component needs a one-time `withUniwind` wrapper before it accepts
`className`. For example, use `SafeAreaView` from
`@/components/ui/safe-area-view`. Without the wrapper, native silently drops the
classes.

**One set of Uniwind options.** `metro.config.js` and
`scripts/check-styles.cjs` both read the root `uniwind.config.js`, so the style
guard compiles exactly what Metro does.

### Merge caller classes with `cn()`

`cn()` comes from `@/lib/utils` (clsx plus tailwind-merge). Uniwind doesn't
de-duplicate conflicting classes. The web resolves them by stylesheet order and
native by className order. So a component that accepts a `className` override
must merge it with `cn()` for the caller to win everywhere. `cn()` knows the
Stacks radius names: `rounded-control`, `rounded-menu`, `rounded-card`,
`rounded-dialog` and `rounded-sheet`.

### rem

Uniwind uses a 14 px rem on native. On the web, rem follows the browser's root
font size, normally 16 px.

## Colour tokens

The colour tokens are the Stacks semantic tokens, with **one source,
`src/theme/tokens.json`**. It has a `themes.light` and a `themes.dark` set with
the same names, plus a fixed `palette` (`white`, `black`).

`npm run gen:tokens` (`scripts/gen-tokens.mjs`) writes two outputs:

- the generated region of `src/global.css`, with each theme token as a Uniwind
  theme variable, `--color-<name>`, under `@variant light` and `@variant dark`;
- `src/theme/tokens.ts`, with `colors.light.<camelName>`,
  `colors.dark.<camelName>`, `colors.white` and `colors.black`.

Never hand-edit either output. `npm test` starts with
`node scripts/gen-tokens.mjs --check`, which fails when either is out of date.

**Use the semantic classes.** They follow the theme with no `dark:` pair:

| Use | Class |
|---|---|
| Page | `bg-background` |
| Surfaces | `bg-card` (sheets and dialogs `bg-popover`) |
| Quiet fills | `bg-muted` |
| Text | `text-foreground`, `text-muted-foreground`, `text-subtle-foreground` |
| Secondary text on an ink fill | `text-primary-muted-foreground` on `bg-primary` |
| Hairlines | `border-border` |
| Pressed and hover | `bg-accent` |
| Status | `text-destructive`, `success`, `warning`, `info` |
| Progress and slider tracks | `bg-track` |

Opacity modifiers work (`bg-brand/10`).

**`primary` is ink, and the pink is `brand`.** As in shadcn, `primary` is the
primary-button colour, a deep ink. The pink is `bg-brand`, with
`text-brand-foreground` on it. Pink text is `text-brand-ink` (AA contrast in both
themes). Tinted fills are `bg-brand/10` or `bg-brand-soft`. The rule is **one
pink thing per view**.

**Tailwind's default palette is switched off** (`--color-*: initial` in the
generated region), so `bg-gray-200` or `text-red-500` compiles to nothing. Add a
token to `tokens.json`, in both themes, instead.

**Native props that need a colour string** (the status bar,
`ActivityIndicator`, SVG fills, the navigation theme) read `useThemeColors()`
(`src/theme/use-theme-colors.tsx`). It returns the resolved theme's
`colors.light` or `colors.dark` from a context that `ThemeColorsProvider` fills
inside `ThemeProvider`, so there is one theme subscription, not one per icon.
Don't branch on `scheme === 'dark'` yourself. The check on a solid success fill
(the finished flag on covers and spines) is `successForeground`, never white.

**Both themes pass WCAG AA, with and without high contrast.** `src/theme/contrast.test.ts`
holds every text pair at 4.5:1 and every non-text pair at 3:1, in both themes and
both contrast sets. The non-text pairs are field outlines, `border-strong`, the
focus ring, the brand fill on the page, on a card and on `track`, and `primary`
on `track`.
A token change that drops a pair below its ratio fails `npm test`.

### High contrast

High contrast is **a run-time swap, not a third theme**. `tokens.json` has a
`highContrast` block with `light` and `dark` overrides: only the tokens that change.
`gen:tokens` validates that block and emits `colors.highContrast.light` and `.dark`,
each theme with its overrides laid over it. The overrides are not in the CSS.

- **What it changes**: like iOS Increase Contrast, it widens the gap between the
  background and what sits on it, and it outlines nothing.
  - The text colours, `brand-ink`, the status colours and `community` get stronger.
    `contrast.test.ts` checks that no text pair is weaker than in the normal set,
    and that muted and subtle text reach 7:1 on the page and on cards.
  - The surfaces move apart. Dark lifts `card`, `popover`, `secondary`, `muted`
    and `accent` off the page. Light darkens `background` under its white cards,
    and its fills with it. The test holds each surface measurably further from
    the page than in the normal set, and each fill further from a card.
  - `track` moves further from the page and from a card.
  - The shelf plank (`shelf-edge`) moves with the page and stays at least as far
    from it as in the normal set. Light's `topbar` takes the darker page colour,
    and dark's `seq-0`, the listening calendar's empty day, lifts with the fills.
  - `border` and `glass-border` move one small step and stay under 2:1 on the
    page and on a card. `input` and `border-strong` stay under 4.5:1. The test
    enforces both ceilings.
- **When it is on**: `highContrastActive(osAsks, pref)` in
  `src/theme/high-contrast.ts`. The setting is Settings > Appearance > High
  contrast, a `HighContrastPref` of `'system'`, `'on'` or `'off'`, stored under
  `audiosilo.highContrast`. On and Off ignore the OS. System, the
  default, is on while the OS asks.
  - The OS asks through `src/theme/os-contrast.ts`
    (`AccessibilityInfo.isDarkerSystemColorsEnabled` on iOS,
    `isHighTextContrastEnabled` on Android, with their change events) and
    `os-contrast.web.ts` (`matchMedia('(prefers-contrast: more)')`).
  - `restoredHighContrast` reads the stored value. Builds up to 2.7.0 stored a
    boolean whose false followed the OS, so a stored `true` restores as `'on'`.
    A stored `false`, nothing stored or a corrupt value restores as `'system'`.
  - The static web shell (`+html.tsx`) paints the high-contrast page colour under
    `prefers-contrast: more`, so a System launch never flashes the normal one.
- **How it is applied**: `ThemeProvider` calls `applyHighContrast`, which writes
  the high-contrast values into Uniwind's `light` and `dark` theme variables
  (`Uniwind.updateCSSVariables`, both schemes at once) and writes the normal values
  back when it turns off. Every themed class, `dark:` variant and
  `useThemeColors()` follows with no other change, and Light, Dark and System
  keep working.
- **A fixed scheme's colours** (a surface that is always dark, such as the
  companion's) come from `themeColors(scheme, highContrast)`, with the flag from
  `useThemeScheme()`. Never read `colors.dark` directly.
- Secondary text on an ink fill uses `primary-muted-foreground`. Examples
  include a selected filter's count, an option's caption, a toast description
  and the book time in a seek tooltip. High contrast raises the pair to at least 7:1.
- Use `bg-track` for the unfilled part of a progress bar or slider. High contrast
  changes only the track's colour. The Downloads storage bar is the one exception.
  Several chart colours fall under 3:1 on the high-contrast track, so in high
  contrast it draws a 1 px `primary` edge at the end of the used space.

The ratios each set holds are in the frontend `STYLEGUIDE.md` (sections 3 and 14).

## Fonts

The fonts are **Figtree (body), Bricolage Grotesque (display) and JetBrains
Mono**. `ThemeProvider` loads them from `@expo-google-fonts/*`, only the weights
a token uses.

- The Figtree and Bricolage weights hold the splash screen until they are ready.
- JetBrains Mono loads alongside without delaying first paint. The system
  monospace font shows until then.
- On the web, each page's static HTML already carries the gating fonts'
  `@font-face` rules and preload links (`StaticFonts`,
  `src/theme/static-fonts.web.tsx`). So the browser fetches them while the
  script loads. On a slow link a font may swap in from the fallback.

React Native has no font fallback or synthetic weights, so there is **one family
per token**: `font-sans` (Figtree 400), `font-sans-medium`, `font-sans-semibold`,
`font-sans-bold`, `font-display` (Bricolage 700), `font-display-semibold` and
`font-mono` (JetBrains Mono 500). Never pair a font token with `font-medium` or
`font-bold`.

## Text

**Text goes through `<Text variant=… />`** (`src/components/ui/text.tsx`). Its
variants are the Stacks type roles:

- `display-xl`, `display`, `heading`, `title`;
- `body` (the default);
- `muted`;
- `label` (Figtree semibold, for list-row titles);
- `caption`;
- `eyebrow` (an uppercase kicker);
- `mono` and `stat`, both with tabular figures.

Variants use themed tokens, so `<Text variant="caption" className="text-brand-ink">`
recolours both themes.

## Icons

**Never import an icon library.** Use `<Icon name=… />` from
`src/components/ui/icon.tsx`. The glyphs are vendored SVG paths in
`icon-data.ts`. To add or change an icon, edit `scripts/glyphs/manifest.mjs` and
regenerate through the isolated generator in `scripts/glyphs/`. That generator is
the only place a FontAwesome Pro token is ever needed.

## The primitives in `src/components/ui/`

**Compose the primitives** rather than restyling raw RN components ad hoc. They
are **react-native-reusables** (shadcn/ui for React Native, on
`@rn-primitives`; `components.json` selects the Uniwind styling), restyled to
Stacks with every string translated:

- `Button`, with the variants `default` (ink), `brand`, `outline`, `secondary`,
  `ghost`, `destructive`, `destructive-outline` and `link`;
- `Card`, `Input` and `Textarea`;
- `Dialog` and `AlertDialog`, plus the `confirm-dialog` helper. Dialog and
  AlertDialog share one `DialogFrame`;
- `Select`;
- `Tabs`, the underline tabs, optionally `scrollable`;
- `ToggleGroup`, plus the typed `SegmentedControl`, which is the segmented look;
- `Popover`, `DropdownMenu`, `Switch`, `Separator`, `Badge` and `Tooltip`;
- `Skeleton`. On the web it is a CSS keyframe shimmer, the `skeleton-shimmer`
  utility. On native, every skeleton shares one animation clock;
- `Kbd`, a key hint.

These are hand-built on primitives:

- `Slider`: the dock's chapter scrubber and the speed sheet. The full player's
  seek bar shares its `useSliderControl`;
- `Toast`: an imperative `toast({ title, description, action })`, rendered by
  the root `ShellToastHost` (see [Toasts](shell.md#toasts));
- `RowSurface` and `PressableRow`: the quiet hairline list row. The book page's
  chapter rows use it too. `InsetRow` is a tappable row inside a card's list,
  with no surface of its own: a 48 px target, the `accent` fill when pressed (and
  hovered on the web), then a chevron. The book page's Other versions and Other
  recordings and the series recordings picker use it.

A primitive that renders its own text node reuses `EYEBROW_CLASS` for the
eyebrow style.

Also in `src/components/ui/`: `Sheet`, `Stepper`, `TimeStepper`, `EmptyState`,
`SectionHeader`, `AnimatedPressable` (a `className`-aware `Pressable` with a
press-in scale that respects reduce motion) and `CoverImage`.

To add another reusables component, generate it into a scratch directory with
the reusables CLI and port it, because the CLI would overwrite our same-named
files. The steps are in the frontend `CLAUDE.md`.

### `CoverImage`

Every cover, artwork or backdrop image from a server goes through `CoverImage`
(`cover-image.tsx`), never expo-image directly. `Cover`, `CoverBackdrop` and
`DiscoveryArtwork` use it.

- **On native** it is expo-image as before, with its disk cache,
  `source.headers` and `blurRadius`.
- **On the web** (`cover-image.web.tsx`) it is a plain `<img>`: cover fit, lazy,
  async decode, and a fade in over `transition` ms, keyed by its URI.
  expo-image's web image takes no `crossOrigin`. The `<img>` sets
  `crossOrigin="anonymous"` for another origin's URL (`corsModeFor`, see
  [the web engine](playback.md#web-engine-servicewebts)) and sends no headers,
  because server image URLs carry `?token=`.

## Overlays

**Overlays portal.** Dialog, AlertDialog, Select, Popover, DropdownMenu and
Tooltip portal into the root `<PortalHost />` on native, and into
`document.body` on the web. On iOS they are wrapped in `FullWindowOverlay`
(`overlay.tsx`). So they can open from inside a card, a list row or a
ScrollView. On a phone (`useLayout()`), a dialog or alert dialog rises from the
bottom edge like a sheet.

**Overlays read the window's safe-area insets.** `RootInsetsProvider`
(`overlay.tsx`, mounted once directly inside the root `SafeAreaProvider`)
captures them. `useRootInsets`, `useRootFrame`, `useOverlayInsets` and
`useDialogFrame` read them wherever the overlay is opened from. A tab page's own
safe-area context counts the native tab bar in `insets.bottom`, which made phone
sheets about 100pt too tall and pushed menus up on iOS.

**The bottom sheets are still hand-rolled** (`sheet.tsx` on `OverlayHost`). A
sheet renders in place, so it must be mounted at screen level, never inside a
clipped container. Every sheet the app shows today is a player sheet: speed,
sleep, chapters, the companion and Up next. A screen requests one through
`usePlayerSheets`, and the active `PlayerSheetHost` renders it through
`PlayerSheet`: a `Sheet` on phone and tablet, a centred `Dialog` on desktop (see
[Player UI](player-ui.md#player-sheets-and-overlays)).

**On the web, Content's style is flattened.** rn-primitives hands Content's
props to Radix DOM nodes through a Slot that merges `style` by object spread, and
a style array crashed react-native-web's style setter. Every Content part is
wrapped once in `withFlatStyle` (`overlay.tsx`), so a style array is fine at the
call site.

## Theme switching

Theme switching goes through `ThemeProvider`. It calls
`Uniwind.setTheme('light' | 'dark' | 'system')` and reads the resolved scheme
back from `useUniwind()`. On the web Uniwind puts the theme class on `<html>`, so
the theme also reaches content portaled to `<body>`.
`useTheme().toggleScheme()` flips between light and dark.

### The default theme

The launch migration `migrateStorage()` (`src/lib/storage-migration.ts`) writes
**the default**. It is one memoised run that both `bootstrapPlayback` and
`ThemeProvider` await, so no effect-order contract is involved.

The migration acts only when nothing is stored under `THEME_STORAGE_KEY`
(`audiosilo.theme`):

1. It reads `hasExistingInstall()` (`src/stores/session.ts`: a persisted
   connection, a known server, or a legacy session), **before**
   `resetStaleStorage` can rewrite the session keys.
2. It writes `defaultSchemePref()` (`src/theme/scheme-pref.ts`): `system` for a
   **new** install, `dark` for an **existing** one. The app used to be
   dark-first, so nobody's app turns light after the update.

`ThemeProvider` then only reads the stored value through
`restoredSchemePref()`. It keeps a stored pick, and reads an unknown value as
`dark` without writing it.

## Large text, targets and screen readers

The rules are in the frontend `CONVENTIONS.md` ("Large text", "Touch targets",
"Screen-reader semantics"). The points that matter most:

- **One helper for text size**, `src/lib/text-scale.ts`. `useFontScale()` is the
  system font scale on native and the root font size over 16px on the web.
  `useLargeText()` is true from `LARGE_TEXT_SCALE` (1.3). `scaleCapped(base, scale,
  max)` sizes a px-drawn control, and `linesFor(n, large)` lifts a `numberOfLines`
  cap. Screens read the scale through these helpers. On the web, one
  `ResizeObserver` watches a hidden element one rem wide
  while any component subscribes. A browser font change updates mounted screens
  immediately. The last unsubscribe removes the observer and element.
- **Give the text room.** `SettingRow` puts the control below its label,
  `TileCaption` lifts the title and byline limits, and each `BreadCrumbs`
  label can wrap to the measured width of its horizontal scroller. `ToggleGroup`
  and option tiles can wrap onto another row. A stepper whose row is wider than
  its room under large text puts its value above its buttons (`StepperFrame`),
  with the same buttons mounted, so focus stays on the one pressed. A `Notice`
  puts its icon tile above its words. Use minimum heights on rows that may grow,
  as [the top bar](shell.md#tablet) and the
  [full player's action pills](player-ui.md#the-full-player) do. The
  shell also adapts the [phone tab labels](shell.md#phone) and the
  [top bar's labels and name](shell.md#what-the-top-bar-drops) to the space available.
- **Below large text, a row still needs a min width.** A 20 px browser font on a
  320 px screen squeezes words beside a rem-sized control. A row that puts text
  beside a control gives the text a rem min width and wraps (`flex-wrap`), so the
  control moves under it (`SettingRow`, `ListeningAsCard`). Under large text a
  decorative sibling may go instead, as
  [`EntryRow`'s glyph tile](routes.md#library-browse) does.
- **Words break, never clip.** `Text` keeps react-native-web's
  `overflow-wrap: break-word`. A word stays whole wherever it fits its column,
  and a word wider than its column breaks onto the next line with every letter
  shown. Nothing on `Text` or at a call site sets a clip, an ellipsis or
  `nowrap`, and `hidesLetters` (`src/testing/text-wrap.ts`) fails a test that
  finds one. Only a caller's `numberOfLines` cap ends its last line in "...".
- **A grown `SegmentedControl` shares its row.** With `grow`, `shareSegments`
  sizes each segment from its measured one-line and longest-word widths. Each
  label stays on one line while they fit, and otherwise the longest labels wrap
  between words, never at a hyphen (`unbreakableLabel`). The segments stack under
  large text, and wherever even the longest words do not fit side by side. A grown
  control never scrolls or cuts a label. The sign-in mode switch uses it.
- **Text in a slot of fixed size stops at 1.3x** (`SLOT_TEXT_MAX_SCALE`). That
  covers the iOS tab accessory's two lines (`ACCESSORY_TEXT_MAX_SCALE`), the
  compact skip pill's label, the Android tab bar's labels, the Up next count and
  the A-Z rail's letters. The rail and the phone tab bar also cap their web twin
  (`web:text-[length:min(...)]`). Elsewhere a row that stacks or a min width is
  better than a cap.
- **Display titles share a 2x cap.** `Text` applies `DISPLAY_MAX_FONT_SCALE` to
  `display` and `display-xl` through `maxFontSizeMultiplier` on native. On the
  web it supplies `--display-px`, one sixteenth of a rem capped at 2 px.
  Named sizes such as `text-3xl` use this unit on a display title. For a title
  specified in design pixels, use `text-display-38 leading-display-42`.
  Those utilities compile to native pixels and use the capped unit on the web,
  including at breakpoints. A named size can keep its native rem leading and
  cap it on the web, as in `text-2xl leading-7 web:leading-display-28`.
- **px text needs a rem twin on the web.** px text does not follow the browser's
  font size, so every `text-[Npx]` and `leading-[Npx]` carries a `web:` twin of
  N/16 rem with the same variants (`text-[13px] web:text-[0.8125rem]`).
  `scripts/check-styles.cjs` fails a px size without its twin (see
  [Testing](testing.md#the-harness)).
- **Android keeps its activity on a font or display size change.** The
  `plugins/withFontScaleChanges.js` config plugin adds `fontScale` and `density` to
  the main activity's `android:configChanges`, so the app re-lays out instead of
  restarting. Its `onConfigurationChanged` makes React Native's DeviceInfo re-read
  the scale, so `useFontScale()` sees a change made while the app is open.
- **Targets**: 44 on iOS and the web, 48 dp on Android (`minTarget()`; the helpers
  are in [the player's building blocks](player-ui.md#one-chrome-for-the-controls)).
  An icon-only `Button` must have an `accessibilityLabel`; its props type requires it.
- **Screen readers**: a sheet registers a modal layer (`useModalLayer` in
  `src/components/ui/modal-layer.ts`), and a full-page root that can sit behind one
  spreads `useBehindModalProps()`, so VoiceOver and TalkBack skip the page while
  the sheet is open. The sheet is `accessibilityViewIsModal` with
  `onAccessibilityEscape` on iOS, and a named `role="dialog"` with `aria-modal` on
  the web. A heading's `aria-level` comes from `headingLevelFor(variant)` unless
  it passes `level`.
- **Exploring by touch on Android.** TalkBack focuses the control under the finger.
  Four rules keep that working. The two functions they name are in
  `src/components/ui/touch-target.ts`:
  - **A drawing inside a control**, or inside a chart read as one image, takes
    `drawingPointerEvents()`, never a plain `pointerEvents="none"`. Examples are a
    slider's bars and thumb, a tile's covers and badges, and a progress ring. On
    Android, a `none` view under the finger keeps TalkBack from focusing the control
    around it. A `<Text>` needs neither, because it has no `pointerEvents` on Android.
  - **A layer that is not inside a control** keeps `none`. If it lies over a control,
    as an edge fade does, it would otherwise take that control's touches. The tooltips
    keep `none` too, although they are drawn inside the slider or the chart.
    `ChartTip` lies over `ChartPointer`, the layer that takes the chart's taps.
  - **Plain words among controls in a scrolled page**, such as the full player's
    status line and times row, spread `ownStop()`, which makes them a stop of their
    own on Android. Without it, touching them focuses the whole block of controls
    around them.
  - **A `GhostCover` inside a labelled button** takes `decorative`, which hides it
    from screen readers. Otherwise the cover is a stop of its own, and touching it
    focuses the cover and not the button. The button's label must then say what the
    cover shows, including the book's number in its series.
- **Dialog focus on the web** (`useDialogFocus`, `overlay.tsx`). Radix returns
  focus only to its own Trigger and sends an alert's focus only to its own Cancel
  part. Callers use neither. So `DialogContent` and `AlertDialogContent` note what
  had focus at the render that opens them and give focus back to it on close, even
  when a field takes focus as the dialog opens. As it opens, an
  `AlertDialogContent` also moves focus to its first control, such as a
  `ConfirmDialog`'s Cancel. Where a destructive control comes first, as in the
  sign-out confirm, focus goes to the control spread with `ALERT_CANCEL`. With
  focus inside, Radix's focus scope keeps Tab in the dialog.

## The react-native-web seam

`src/lib/rnw-button-fix.web.ts`, which the root layout imports first, patches
react-native-web twice:

- `role="button"` renders a `<div role="button">` instead of a real `<button>`.
  A real button nests illegally and trips an older-Safari flex bug.
- Its press responder lets **Space** press any role-bearing pressable: `tab`,
  `radio`, `switch`, `checkbox`, `option` and menu items. react-native-web only
  did this for `button`. A `role="button"` pressable with no `onPress` leaves
  Space to its own handlers, so Radix opens a Select.

There are no per-primitive Space shims. The native `rnw-button-fix.ts` is a
no-op.
