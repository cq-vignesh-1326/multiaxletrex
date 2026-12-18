# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project: PalaniMurugan Fleet Accounts

Accounts book for a Tamil Nadu transport office, ported from a single-file "Convoy Fleet Desk" artifact
(old name: keep it out of anything visible; code paths like `lib/convoy` stay).
Every label is bilingual (English + Tamil). **Stack:** Next.js 14 (App Router), React 18, TypeScript (strict),
MongoDB via Mongoose, Zod. Plain CSS in `app/globals.css` (no Tailwind). PDF via `jspdf` + `html2canvas`.

## Commands

```bash
npm run dev          # :3000
npm run build
npm run type-check   # run before committing
npm run lint
```

`.env.local` needs `MONGODB_URI`, `JWT_SECRET`, `SUPERADMIN_SECRET` (see `.env.example`).

## Architecture

- **Client-held book.** `components/convoy/BookProvider.tsx` loads the whole book for the user's company
  (`GET /api/book`) into a ref, exposes `mutate(fn)` to change it in place, and debounces changed/removed
  documents to `POST /api/book/sync` (diffs each doc's stable JSON against what was last saved). It reloads
  on window focus when nothing is pending. Pages read `useBook().book` and re-render on `version`.
- **Nine collections** (`COLS` in `lib/convoy/types.ts`, schemas in `models/book.ts`): `sheets`, `people`, `vehicles`,
  `ledger`, `parties`, `papers`, `services`, `entries` (Accounts), `settings` (one doc, id `main`). Each doc is keyed by
  `(company_id, doc_id)`; `doc_id` is the client-generated id. Sync replaces whole documents.
- **Conflicts:** every doc has a server `rev`. The client sends `base` per upsert; the server writes only if `rev`
  still equals `base`, else returns the current copy, and the client merges field by field (`lib/convoy/merge.ts`)
  and toasts when both people changed the same box. Unsent changes are kept in `localStorage['pm-pending:<user>']`
  and retried every 15 s / when back online.
- **Change history:** the sync route diffs old and new sheets (`lib/convoy/history.ts`) into the `History` model;
  `GET /api/history/[sheetId]`. Photos (bills, papers) are shrunk on the device and stored in `Photo`
  (`/api/photos`). Nightly backups: Vercel cron → `/api/cron/backup` (key in `lib/cronKey.ts`, same as the `?key=` in `vercel.json`; at most one per company per 20 h), last 14 in `Backup`.
- **Settings** (`lib/convoy/settings.ts`): renamed expense heads / payment ways and the Office check list are written
  into the shared `CATS`, `PMODES`, `OFFICE_CHECKS` arrays by `applySettings` (on load and on every `mutate`).
- **Validation** (`lib/validators.ts`): numeric fields arrive as typed text and are normalised to `number | null`;
  the client tolerates both (`num()` in `lib/convoy/format.ts`).
- **Domain logic** lives in `lib/convoy/` and is pure: `calc.ts` (sheet totals, driver settlement, report groups,
  sheet numbering `<last 4 digits of reg>_<nnn>`; `calc()` is cached per sheet and cleared on every `mutate`), `finish.ts` (App/Office check, status, empty sheets), `migrate.ts` (imports old artifact backups, sample data),
  `pdf.ts`, `constants.ts` (expense heads, payment modes).
- **Auth:** JWT in the http-only `authToken` cookie (`lib/auth.ts`). `withAuth(handler, { ownerOnly })` in
  `lib/middleware.ts` passes the token payload `{ userId, email, role, companyId }`. Roles: `owner`, `staff`.
  `POST /api/auth/setup` (header `x-superadmin-secret`) creates a company and its owner.
  Roles: `owner`, `staff` (shown as "Office": cannot reopen, delete or change Settings), `viewer` ("View only").
  The sync route checks the role from the database, not the token.
- **Claude (optional):** `POST /api/ask` reads quick-add text (Haiku) or a bill photo (Opus) into entries
  (`lib/convoy/ask.ts`). Needs `ANTHROPIC_API_KEY`; `/api/auth/me` returns `ai`. Without it, or on failure, Fill uses
  `readQuick` in `smart.ts` and Scan bill is hidden.
- **Every book query filters by `company_id`** from the token — never from the request body.

## Key rules from the paper process

- Commission and driver bata are a % of rent (defaults 5% and 10%, per sheet).
- Commission is always the driver's, like bata (`commBy` is ignored, no longer shown). If the party cut it from the rent, the office
  enters that as a driver collection with remark COMM, so it comes back through the driver advance.
- Rent payments are recorded per load; cash the driver collects (`mode: 'driver'`) counts toward his advance.
- Driver settlement = what the driver paid from trip cash − (advances + rent he collected). Positive → pay driver.
- Expense lines have `by: 'driver' | 'office'`; only driver-paid lines enter the driver account.
- Settle (driver account, `settled`) and Close (`closed`, `closedAt`) are separate. Close needs the App check
  (`lib/convoy/finish.ts`) and all six Office check ticks (`checks`); a closed sheet is locked until Reopen.
- Theme is per device (`localStorage['pm-theme']`: light | dark | auto), Light by default; set in `app/layout.tsx` before paint.
- Untouched sheets (`isEmptySheet`) are removed when left, and on load if older than 12 hours.
- Accounts income = one auto line per closed sheet (its balance, dated `closedAt`); reopening removes it.
- Accounts entries: `dir` in (other income) / out (expense) / own-in / own-out (owner money — never income or expense,
  only "Money in business"). Adjustment = head `adjust` with dir in (+) or out (−). Truck picker filters trip profit and entries.
  Two tabs: Business account (profit & loss, no owner entries) and Owner money in / out (till date, month by month).
- Dates are dd/mm/yyyy everywhere (`fmtDate` / `fmtD` / `fmtRange`; Excel converts ISO dates); ranges "start – end".
- Sheet lists sort by `byNumber` (plate A→Z, then 001, 002 …); Overview "latest" stays newest first. Drivers show as D1 / D2.
- Expense list is fixed (`fixedHeads` in `calc.ts`: 9 heads in order, even at ₹0, then extras when used) on screen, PDF, WhatsApp.
- Driver rent collection (`mode: 'driver'`) is shown per load (`drvCollections`); remark containing "comm" → COMM tag.
- Driver memo: `memoText` (WhatsApp) and `downloadMemoPdf` (fill-on-paper lines only while the sheet is open).
- `paperNo` is shown as "Memo number / மெமோ நம்பர்". Look: no heading badges, stripes, gradients; 8 px cards, 6 px chips.
- Tamil: everyday words (லோடிங், பேலன்ஸ், அமௌண்ட், பெண்டிங், க்ளோஸ், டெலீட் …); ஏற்றுக்கூலி / இறக்குக்கூலி only in the expense list.
- Text size is per device (`localStorage['pm-text']`: normal | large | xl → `data-text`); about 15% larger at ≥1700 px.
- Pages under `app/` may only export the page; shared pieces go in `components/convoy/`.

## Layout

| Path | What |
|------|------|
| `app/dashboard/page.tsx` | Overview |
| `app/dashboard/sheets/` | Sheet list and `[id]` editor (`components/convoy/SheetEditor.tsx`) |
| `app/dashboard/reports/page.tsx` | Business analysis (`components/convoy/Analysis.tsx`) + folded older reports |
| `app/dashboard/masters/page.tsx` | Drivers & vehicles (licence, balance across trips, driver ledger) |
| `app/dashboard/parties/` | Party list and `[key]` party account (payments, WhatsApp statement) |
| `app/dashboard/fleet/page.tsx` | Papers, service due, tyres |
| `app/dashboard/accounts/page.tsx` | Business book: trip profit in, business costs out |
| `app/dashboard/settings/page.tsx` | Screen, people and access, lists, backup/export, business details, reminders |
| `app/dashboard/more/page.tsx` | Phone "More" menu |
| `components/convoy/` | Provider, shell, inputs (date picker, suggestions), drawers, Cards (rent / driver pop-ups), Search (Ctrl K) |
| `lib/convoy/` (new) | `parties`, `fleet`, `accounts`, `drivers`, `attention` (Overview), `xlsx` (Excel writer), `merge`, `history`, `settings` |
