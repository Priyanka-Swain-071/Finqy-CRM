# NexusAdmin — Angular 19 User, Location & Role Management Panel

Full-stack **Angular 19** + **Node.js / Express / MySQL 8** admin panel implementing user management, state-city-location masters, data-driven role hierarchy, lead visibility lookup, downline-scoped team visibility, and HR-verified portal ID activation requests.

## Prerequisites & Version Requirements
- **Node.js**: `^18.19.1`, `^20.11.1`, or `^22.0.0` (tested on `v22.14.0`; required by Angular 19 and `node --watch`)
- **npm**: `9+` (bundled with Node.js)
- **Angular**: `19.2.x` (`@angular/core ^19.2.0`, `@angular/cli ^19.2.27`, TypeScript `~5.7.2`)
- **MySQL**: `8.0+`

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Create .env from template and configure MySQL credentials
cp .env.example .env

# 3. Run database migrations & seed initial data (auto-runs on server boot as well)
npm run migrate
npm run seed

# 4. Start API (port 3000, auto-restarts via node --watch) and Angular 19 UI (port 4200 with /api proxy)
npm run dev
```

Open `http://localhost:4200` in your browser.

### Environment Variables (`.env.example`)
| Variable | Default | Purpose |
| --- | --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | `127.0.0.1`, `3306`, `root`, `""`, `admin_panel_angular19` | MySQL 8 connection |
| `PORT` | `3000` | Express API port |
| `JWT_SECRET` | dev fallback | Signing secret for access tokens |
| `JWT_EXPIRES_IN` | `15m` | Short-lived access token TTL |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | Refresh token rotation TTL |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS in production |
| `LOGIN_RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_WINDOW_MS` | `10`, `900000` | Brute-force rate limit on auth & password-reset endpoints |

### Angular Environments (`src/environments/`)
- `environment.ts` (development): `apiBaseUrl: '/api'`, `enablePersonaSwitcher: true`, `prefillDemoLogin: true`.
- `environment.prod.ts` (production): `apiBaseUrl: '/api'`, `enablePersonaSwitcher: false`, `prefillDemoLogin: false`.

### Demo Accounts (Password: `Password@123`)
- **Admin**: `admin@company.com` (Full admin panel access)
- **HR Verifier**: `hr@company.com` (HR Activation Queue)
- **Sales Managers**: `bh@company.com`, `zh@company.com`, `rh1@company.com`, `am1@company.com`, `am2@company.com`
- **Sales Reps**: `tm1@company.com` (Mumbai → Location 1), `tm2@company.com` (Pune, initially **Inactive** for activation demo), `tm3@company.com` (Bengaluru → Location 2)
- **Operation Users**: `rto.west@company.com` (Location 1 - West Hub), `rto.south@company.com` (Location 2 - South Hub)

## Security & Authentication
- **Cookie-Based JWT Auth + Refresh Rotation**: Uses `HttpOnly`, `SameSite=Strict` cookies with 15-minute access tokens and 7-day rotating refresh tokens; `auth.interceptor.ts` transparently refreshes expired sessions and surfaces global network/5xx errors.
- **Password Management**: Supports authenticated **Change Password** and login-page **Forgot / Reset Password** flows with password strength validation.
- **Hardening**: Includes `helmet` HTTP security headers and `express-rate-limit` brute-force protection on login and password-reset routes.

## Architecture & Feature Highlights
- **Data-Driven Role Hierarchy**: Roles (`BH → ZH → RH → AM → TM` and `PDD → RTO`, `Checker → Deputy Checker`, `Finance`) dynamically recalculate hierarchy levels bottom-up, enforce reporting-line validation, and support **1-step Move Above Parent** swaps with grouped manager reassignments.
- **Role-Scoped Dashboard**: KPIs and animated charts (30-day bar charts, department breakdown, clockwise-sweeping donut chart) are scoped by role/downline with shimmer loading states.
- **My Team & Switch Persona**: `My Team` is strictly downline-scoped on the server with Expandable Tree & Flat List views, in-place member detail inspection (with shimmer loading & smooth scroll), and `Switch Persona` (dev-only: all users for `Admin`/`HR`/`BH`, downline-only for managers).
- **Lead Visibility & Routing**: Sales leads punch to a City linked to a Location Hub, routing to location-matched Operation roles (`RTO → PDD → Deputy Checker → Checker → Finance`) with an interactive Visibility Lookup Simulator.
- **Theme & UX**: User-wise Light/Dark theme toggle persisted per account, responsive layouts across desktop/mobile, stable scrollbar gutter, and a dedicated 404 Not Found page.

## Shared UI Components (`src/app/shared/components/`)
- **`GlobalFormComponent` (`app-global-form`)**: Config-driven reactive form (`OnPush`) with dynamic field visibility/disabling, password toggle, custom select/multiselect/permissions matrix/toggle/textarea inputs, and inline validation.
- **`DataTableComponent` (`app-data-table`)**: Reusable table with search, custom filter dropdowns, sortable columns, `@ContentChildren` cell templates, skeleton loaders, empty states, and client/server-side pagination.
- **`CustomSelectComponent` (`app-custom-select`)**: Viewport-positioned scrollable dropdown (`220px` max-height) with auto-flip placement and single-open coordination.
- **`ToastContainerComponent` (`ToastService`)**: Animated floating notifications (`success`, `error`, `warning`, `info`) with progress bar.
- **`ConfirmDialogComponent` (`ModalService`) & `ModalComponent` (`app-modal`)**: Confirmation dialogs and blocking dependency alerts (e.g. mapped users blocking city/location deactivation).

## Testing & Build

```bash
# Run Angular 19 unit tests (105 Jasmine + Karma specs)
npx ng test --watch=false --browsers=ChromeHeadless

# Run backend API integration tests (migrations, seed, auth, hierarchy, downline scope, HR workflow)
npm run test:api

# Build Angular 19 production bundle
npm run build
```
