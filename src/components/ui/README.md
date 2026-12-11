# PRISM UI components

Import from `src/components/ui`. Use `text-foreground`, `text-secondary`, `bg-canvas`, `bg-panel`, `border-line`, and semantic `accent/profit/loss/warning/info/purple/pink` tokens. Canvas integrations resolve the same CSS variables with `getComputedStyle`; never copy hex palettes into components. Fonts and colors inherit from the nearest `data-theme` container, including the side-by-side development gallery.

| Component | Main props and behavior |
| --- | --- |
| `Card` | `title`, `subtitle`, `actions`, `variant="hud"`; headed cards include 20px body padding, adjustable with `bodyClassName`. Unheaded cards accept layout/padding through `className`. |
| `KpiTile` | `label`, `value`, optional numerical `delta`, `sparkline: number[]`. `numericValue` and `format` enable count-up. Do not fabricate a delta for an empty prior period. |
| `Sparkline` | `data`, optional `color`, `height`, accessible `label`. Empty data produces no invented trend. |
| `DonutChart` | `data: {name, value, color?, valueLabel?}[]`, `centerValue`, `centerLabel`. Values are nonnegative; explain any absolute-magnitude transformation. |
| `Gauge` | `value` in 0–100 or `null`, `label`, optional `valueLabel`. Null is unavailable, not zero. |
| `ProgressBarRow` | `label`, `value`, `max`, `displayValue`, optional `target` marker and `color`. |
| `AreaChart`, `BarChart`, `LineChart` | `data`, `xKey`, `series: {key, label, color?}[]`, optional `height`, `valueFormatter`, `label`. Recharts animation is disabled; CSS handles theming. |
| `Button` | Native button props, default `type="button"`; explicitly use `type="submit"` in forms. `variant`: primary, secondary, danger, ghost. |
| `Input`, `Select`, `Textarea`, `Checkbox` | Native props and refs; always provide a visible label or accessible name. |
| `Switch` | `checked`, `onChange(boolean)`, `label`; native keyboard-operable button with switch semantics. |
| `SegmentedControl`, `Tabs` | `options: {value,label,disabled?}[]`, `value`, `onChange`; Tabs supports arrow/Home/End keys. |
| `StatusPill` | `tone`: neutral, accent, profit, loss, warning, info, pink, purple; communicate meaning in text too. |
| `LiveIndicator` | `active`, children; pulse respects reduced motion. Use it to indicate an actual active source or clock. |
| `DataTable` | Native table children for server-paginated data; or `data`, `columns: {key,header,render,sortValue?}[]`, `rowKey`, `compact`. Both modes window more than 500 rows; generic mode supports sorting. |
| `Modal`, `Drawer` | `title`, `onClose`, `children`, optional `open`, `busy`, `actions`, `testId`, `className`. Trap focus, respect nested dialogs, restore focus, lock body scrolling, and prevent closing during a busy operation. |
| `Toast`, `Tooltip` | Toast accepts `tone`, `onClose`, children; Tooltip accepts a text `label` and trigger children. |
| `EmptyState`, `Skeleton` | EmptyState: `title`, `description`, `icon`, `action`. Skeleton: `className`; put loading announcements on its container. |

```tsx
<Card title={t('dashboard.discipline')} subtitle={t('dashboard.disciplineHint')} variant="hud">
  <Gauge value={snapshot.complianceRate} label={t('dashboard.compliance')} />
</Card>
```

Run the development app and open `http://127.0.0.1:5173/design` (or `#/design`) to inspect both themes. Gallery data is demonstration-only. Check keyboard focus, nested dialogs, a narrow window, reduced motion, and empty/loading states when extending the library.

Shared control styling lives in `src/controls.css`. Single-choice selects use Chromium's customizable native picker (`appearance: base-select`) with themed options, checkmarks and scrolling; unsupported browser previews retain the native fallback. Keep the native select element for form validation, keyboard/type-ahead and accessibility. Escape dismisses an open picker before its parent dialog. Account selection cards use `account-choice` instead of the action-button style. Verify theme/locale switching and modal selection with `node scripts/controls-smoke.mjs` (isolated user profile).
