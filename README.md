# NexusAdmin — Angular 19 User, Location & Role Management Panel

Full-stack **Angular 19** + **Node.js / Express / MySQL 8** admin panel implementing user management, state-city-location masters, data-driven role hierarchy, lead visibility lookup, downline-scoped team visibility, and HR-verified portal ID activation requests.

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure MySQL connection in .env
# DB_HOST=127.0.0.1, DB_PORT=3306, DB_USER=root, DB_PASSWORD=..., DB_NAME=admin_panel_angular19

# 3. Run database migrations & seed initial data (auto-runs on server boot as well)
npm run migrate
npm run seed

# 4. Start both API (port 3000) and Angular 19 UI (port 4200 with /api proxy)
npm run dev
```

Open `http://localhost:4200` in your browser.

### Demo Accounts (Password: `Password@123`)
- **Admin**: `admin@company.com` (Full admin panel access)
- **HR Verifier**: `hr@company.com` (HR Activation Queue)
- **Sales Managers**: `bh@company.com`, `zh@company.com`, `rh1@company.com`, `am1@company.com`, `am2@company.com`
- **Sales Reps**: `tm1@company.com` (Mumbai → Location 1), `tm2@company.com` (Pune, initially **Inactive** for activation demo), `tm3@company.com` (Bengaluru → Location 2)
- **Operation Users**: `rto.west@company.com` (Location 1 - West Hub), `rto.south@company.com` (Location 2 - South Hub)

## Architecture Highlights
- **Data-Driven Role Hierarchy**: Roles (`BH → ZH → RH → AM → TM` and `PDD → RTO`, `Checker → Deputy Checker`, `Finance`) dynamically recompute hierarchy levels and enforce reporting-line validation and manager reassignment.
- **Scoped Visibility & Switch Persona**: `My Team` is strictly downline-scoped on the server; `Switch Persona` allows `Admin`, `HR`, and `BH` to switch across all users while other roles switch only within their own downline.
- **Lead Routing**: Sales leads punch to a City linked to a Location Hub, routing to location-matched Operation roles (`RTO → PDD → Deputy Checker → Checker → Finance`).

## Global UI Architecture (`src/app/shared/components/`)
- **`GlobalFormComponent` (`app-global-form`)**: Config-driven reactive form with `OnPush` change detection, dynamic field visibility/disabling, password eye-toggle, select/multiselect/toggle/textarea inputs, and inline validation.
- **`DataTableComponent` (`app-data-table`)**: Reusable enterprise table with search, filter dropdowns, sortable columns, custom `@ContentChildren` cell templates, skeleton loaders, empty states, and client/server-side pagination.
- **`ToastContainerComponent` (`ToastService`)**: Animated floating notifications (`success`, `error`, `warning`, `info`) with progress bar.
- **`ConfirmDialogComponent` (`ModalService`) & `ModalComponent` (`app-modal`)**: Confirmation modals and blocking dependency alerts (showing mapped users blocking city/location deactivation).

## Testing
```bash
# Run Angular 19 unit tests (Jasmine + Karma)
npx ng test --watch=false --browsers=ChromeHeadless

# Run backend API integration tests (migrations, seed, auth, hierarchy, downline scope, HR workflow)
npm run test:api

# Build Angular 19 production bundle
npm run build
```
