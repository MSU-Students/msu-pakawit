# MSU Pakawit — Developer & Engineering Guide
**Offline-First Peer-to-Peer Micro-Storefront & Errand Network for Mindanao State University**

---

## 1. Executive Summary & Vision

**MSU Pakawit** (derived from the local concept meaning *"to carry over"* or *"pass along"*) is an offline-first Progressive Web Application (PWA) designed to foster hyper-local micro-entrepreneurship and peer-to-peer delivery within Mindanao State University (MSU Marawi campus).

The platform addresses core campus challenges:
- **Financial Hardship & Student Employment:** Enables students to host zero-inventory digital storefronts and earn via peer courier errands without startup capital.
- **Unreliable Network Connectivity:** Utilizes Dexie.js (IndexedDB) and Service Workers for full offline-first browsing, order placement, and background synchronization upon signal recovery.
- **Academic Priority:** Enforces automated **Academic Time-Lock Guardrails** preventing student couriers from accepting tasks or shifts during their registered class and exam hours.
- **Campus Drop-Zone Safety:** Enforces secure **4-digit OTP Handoff Verification** at pre-mapped campus hubs.

---

## 2. Architecture & Repository Structure

The project is structured as a unified npm workspace monorepo divided into two primary workspaces:
- `/client`: Frontend React PWA + Dexie.js (IndexedDB) + Tailwind CSS + Jest Testing Library
- `/api`: Backend NestJS + TypeORM + PostgreSQL + Jest Testing Suite

```
msu-pakawit/
├── package.json               # Root monorepo configuration (npm workspaces)
├── docker-compose.yml         # Container orchestration (Postgres, API, Client)
├── DEVELOPER_GUIDE.md         # Master developer handbook
├── .env.example               # Root environment variable template
├── .gitignore                 # Monorepo gitignore rules
│
├── client/                    # FRONTEND WORKSPACE (React 18 + PWA + Dexie.js)
│   ├── package.json           # Client dependencies & Jest scripts
│   ├── vite.config.ts         # Vite bundler configuration & API proxy
│   ├── tsconfig.json          # TypeScript frontend configuration
│   ├── tailwind.config.js     # MSU Theme colors (Maroon #7B1113, Gold #F5A623)
│   ├── jest.config.ts         # Jest + ts-jest + jsdom + fake-indexeddb
│   ├── jest.setup.ts          # Test environment setup
│   ├── Dockerfile             # Multi-stage production build (Nginx)
│   ├── public/
│   │   └── manifest.json      # PWA Web App Manifest
│   └── src/
│       ├── main.tsx           # React entrypoint
│       ├── App.tsx            # Main shell & multi-domain switcher
│       ├── index.css          # Tailwind directives & global styling
│       ├── modules/
│       │   ├── storefront/    # [Team 1] Store catalog, ProductCard, pricingCalculator
│       │   ├── dispatch/      # [Team 2] ErrandFeed, RunnerStatusBadge
│       │   ├── offline/       # [Team 3] db.ts (Dexie DB), syncEngine.ts
│       │   ├── guardrails/    # [Team 4] AcademicScheduleGuard, OTPVerificationModal
│       │   └── shared/        # [Team 5] Button, Card, Badge, Navbar, apiClient
│       └── __tests__/         # Client Jest test suite
│
└── api/                       # BACKEND WORKSPACE (NestJS + TypeORM + PostgreSQL)
    ├── package.json           # API dependencies & NestJS Jest scripts
    ├── tsconfig.json          # TypeScript backend configuration
    ├── nest-cli.json          # Nest CLI settings
    ├── jest.config.ts         # Jest backend test configuration
    ├── Dockerfile             # Multi-stage container build
    └── src/
        ├── main.ts            # NestJS bootstrap, Swagger OpenAPI & validation pipes
        ├── app.module.ts      # Root module importing domain modules
        ├── modules/
        │   ├── storefront/    # [Team 1] Store & Product entities, service, controller
        │   ├── dispatch/      # [Team 2] ErrandOrder entity, runner assignment
        │   ├── sync/          # [Team 3] SyncJournal entity, batch outbox reconciliation
        │   ├── users/         # [Team 4] User entity, account, role management and role audit
        │   ├── auth/          # [Team 4] Username/password login and JWT issuance
        │   ├── guardrails/    # [Team 4] Academic schedules, OTP entities and services
        │   └── shared/        # [Team 5] TypeORM configuration, health check and JWT verification
        └── __tests__/         # Backend unit and integration test suite
```

---

## 3. 5-Team Domain Ownership Matrix

The development organization consists of **25 developers divided into 5 cross-functional Scrum teams** (5 developers per team). Each team has direct ownership over distinct client and backend modules:

| Team | Domain | Client Responsibility (`/client/src/modules/`) | Backend Responsibility (`/api/src/modules/`) |
|---|---|---|---|
| **Team 1** | **Virtual Storefront & Catalog** | `storefront/`: StoreBuilder, ProductCard, CatalogGrid, zero-capital pricing calculations | `storefront/`: `Store` & `Product` entities, catalog CRUD, markup pricing rules |
| **Team 2** | **Dispatch & Courier Logistics** | `dispatch/`: ErrandFeed, task status lifecycle, runner claim triggers | `dispatch/`: `ErrandOrder` entity, runner dispatch engine, task state transitions |
| **Team 3** | **Offline Sync & PWA Core** | `offline/`: Dexie.js `db.ts` schemas, outbox queue manager, offline event listeners | `sync/`: `SyncJournal` entity, `/api/sync/batch` reconciliation, idempotency |
| **Team 4** | **Identity, Security & Guardrails** | `guardrails/`: AcademicScheduleGuard, schedule conflict validator, 4-digit OTP modal | `users/`: `User` entity, account and role management; `auth/`: login and JWT; `guardrails/`: `AcademicSchedule`, `OTPLog`, time-lock guard and OTP engine |
| **Team 5** | **Shared Platform & Services** | `shared/`: Base UI system (`Button`, `Card`, `Badge`, `Navbar`), `apiClient` | `shared/`: TypeORM database configuration, health checks, Docker Compose, CI/CD |

---

## 4. Getting Started & Local Development

### 4.1 Prerequisites
- **Node.js**: v20.x or v22.x
- **npm**: v10.x
- **Docker & Docker Compose** (optional for local containerized Postgres)

### 4.2 Installation
Clone repository and install dependencies across all workspaces:

```bash
git clone https://github.com/MSU-Students/msu-pakawit.git
cd msu-pakawit

# Install dependencies for both client and api workspaces
npm install
```

### 4.3 Environment Variables
Copy the sample environment file:
```bash
cp .env.example .env
```

Key environment variables:
- `PORT=5000` — NestJS API Port
- `DATABASE_HOST=localhost` — PostgreSQL Host
- `DATABASE_PORT=5432` — PostgreSQL Port
- `DATABASE_USER=postgres` — PostgreSQL Username
- `DATABASE_PASSWORD=postgres` — PostgreSQL Password
- `DATABASE_NAME=msu_pakawit_db` — Database Name
- `JWT_SECRET` — development signing key (at least 32 characters; use a strong secret outside local development)
- `JWT_ACCESS_TOKEN_TTL_SECONDS=3600` — access-token lifetime
- `BOOTSTRAP_ADMIN_SECRET` — one-time local admin bootstrap secret; unset it after creating the first admin
- `VITE_API_BASE_URL=http://localhost:5000/api` — Frontend API Endpoint

Usernames are case-insensitive and normalized to lowercase. They must be 3-32 characters and contain only letters, digits, periods, underscores, or hyphens; this format does not depend on a user's role or account type. Passwords are stored as Argon2id hashes.

On an empty Sprint 0 database, create the first administrator once with `POST /api/users/bootstrap-admin`, supplying the configured `BOOTSTRAP_ADMIN_SECRET` in the `x-bootstrap-secret` header. The endpoint is unavailable after any user exists. Remove the bootstrap secret from the environment after use. Administrators can then provision users through `POST /api/users`; protected routes use bearer access tokens issued by `POST /api/auth/login`.

The client’s **Profile Settings** tab signs in through the API and keeps the access token in memory for authenticated requests. Users can view their role there; only active administrators can select a user and assign a role. Each actual role change is written atomically with its audit record (`actorUserId`, `targetUserId`, `oldRole`, `newRole`, and `changedAt`) to `user_role_audits`. Development TypeORM synchronization creates this table automatically; production startup runs the included migration with synchronization disabled.

### 4.4 Running Development Servers

**Option A: Running Both Simultaneously**
```bash
# Terminal 1: Start NestJS Backend API (Port 5000)
npm run dev:api

# Terminal 2: Start React Frontend PWA (Port 3000)
npm run dev:client
```

**Option B: Docker Compose**
```bash
docker compose up --build
```

- **Frontend Client UI**: [http://localhost:3000](http://localhost:3000)
- **Backend API Gateway**: [http://localhost:5000/api](http://localhost:5000/api)
- **Swagger OpenAPI Documentation**: [http://localhost:5000/api/docs](http://localhost:5000/api/docs)
- **Health Check Endpoint**: [http://localhost:5000/api/health](http://localhost:5000/api/health)

---

## 5. Offline-First Sync Protocol (Dexie.js & Outbox Pattern)

### 5.1 Client-Side Dexie.js Schema
Located at `client/src/modules/offline/db.ts`:
1. `stores` and `products`: Catalog cache, including virtual inventory, physical vendor information, and base/marked-up prices.
2. `cartItems`: Local cart state and price snapshots for offline COD calculations.
3. `offlineOrders` and `syncQueue`: Local order records and the idempotent outbox; legacy `orders` access is retained as an API alias.
4. `userProfile` and `classSchedules`: Minimal role metadata and cached academic guardrail blocks; legacy `academicSchedules` access is retained as an API alias.
5. `syncMetadata`: Last-sync checkpoints and local schema version state.

| Table | Primary key | Main access paths / relationship |
|---|---|---|
| `stores` | Server-issued UUID/string ID | `hostStudentId`, vendor identity, and freshness; stores represent virtual storefronts, with physical vendor identity kept as metadata. |
| `products` | Server-issued UUID/string ID | `storeId` and `[storeId+category]`; many products belong to one store. Missing/zero stock does not imply an unavailable virtual listing. |
| `cartItems` | Client-generated UUID | `[storeId+productId]` and unique `[userId+storeId+productId]`; each row links one user, store, and product and snapshots COD prices. |
| `offlineOrders` | Client-generated UUID | Store, buyer/time, delivery zone, and sync state; one order may have outbox work in `syncQueue`. |
| `syncQueue` | Auto-increment local sequence | Unique idempotency key and `[status+createdAt]` for ordered retry batches; local sequence is not an API identity. |
| `userProfile` | User ID | One minimal cached role/profile per user. |
| `classSchedules` | Schedule UUID | `[studentId+dayOfWeek]` for offline guardrail lookups. |
| `syncMetadata` | Metadata key | Full/delta sync checkpoints and schema version marker. |

Use stable UUID/string IDs for records that must be created offline and reconciled with the server; do not rely on an auto-incremented IndexedDB key as an order or idempotency identity. The queue's auto-increment key is only a compact local ordering key. Compound indexes follow the app's local query patterns and keep catalog/category, status/time, and student/day lookups bounded without a network round trip.

Schema evolution is versioned: preserve historical Dexie version declarations and add a new version with an explicit `.upgrade()` when moving data between stores or changing record shape. Current version 4 migrates the former `orders` and `academicSchedules` stores to `offlineOrders` and `classSchedules`, and adds idempotency and sync metadata. Keep legacy table aliases until consumers are migrated.

IndexedDB index keys must be valid key types (strings, numbers, dates, binary values, or arrays of these); do not index boolean fields such as `isActive` or `isAvailable`.

See [`client/src/modules/offline/STORAGE_CLEANUP.md`](client/src/modules/offline/STORAGE_CLEANUP.md) for per-table retention, protected records, quota thresholds, and cleanup triggers. Cleanup runs via `cleanupLocalStorage()` and must never evict pending/failed work, active carts, or active schedules.

### 5.2 Outbox Sync Lifecycle
```
[User Action (Offline/Online)]
            │
            ▼
[Write to Local Dexie.js Tables] ───► [Write Mutation to syncQueue (PENDING)]
                                                     │
                                                     ▼
                                          [Network Online Event]
                                                     │
                                                     ▼
                                     [POST /api/sync/batch Payload]
                                                     │
                                 ┌───────────────────┴───────────────────┐
                                 ▼                                       ▼
                       [HTTP 200 Success]                       [Network/HTTP Error]
                                 │                                       │
                                 ▼                                       ▼
                     [Mark syncQueue: SYNCED]              [Increment retryCount & FAILED]
```

---

## 6. Academic Time-Lock Guardrail System

To protect academic performance, MSU Pakawit enforces strict guardrails:
1. **Schedule Registration**: Couriers register their enrolled course schedule blocks (`dayOfWeek`, `startTime`, `endTime`, `courseCode`, `room`).
2. **Shift Lockout**: The system calculates current minute offsets from midnight. If the courier is within class or exam hours:
   - Courier toggle for "Available for Shift" is disabled.
   - Errand task acceptance buttons are locked.
   - Warning banner displays the conflicting course code and room.

### 6.1 Registrar Schedule Import & Parser

The guardrails module parses the MSU academic calendar so time-lock decisions reflect real schedule data. Registrar exports are accepted as CSV or JSON through `POST /api/guardrails/schedules/import` (or `POST /api/guardrails/schedules/sync`; administrator only).

CSV supports class rows and optional academic-event rows in the same file. The parser normalizes weekday names/numbers, 12-hour and 24-hour times, quoted commas, and `YYYY-MM-DD` dates.

```csv
msuIdNumber,courseCode,courseTitle,dayOfWeek,startTime,endTime,room
2023-01429,CS121,Data Structures and Algorithms,Monday,8:30 AM,10:00,Science Complex Lab 2
2023-01429,MATH54,Discrete Mathematics,Wed,13:00,14:30,Kasadpan Hall 302
```

Academic events can be supplied as a second CSV shape or through the JSON `events` array:

```csv
recordType,title,eventType,startsOn,endsOn,affectsTimeLock
EVENT,Founding Anniversary,HOLIDAY,2026-09-27,2026-09-27,true
EVENT,Final Examinations,EXAM_PERIOD,2026-10-12,2026-10-16,true
```

Event rows use `title`, `eventType` (`HOLIDAY`, `SUSPENSION`, `EXAM_PERIOD`, `CAMPUS_EVENT`, `OTHER`), `startsOn`, `endsOn`, and optional `affectsTimeLock`:

```json
{
  "term": "2026-2027-1",
  "format": "JSON",
  "content": "{\"classes\":[{\"msuIdNumber\":\"2023-01429\",\"courseCode\":\"CS121\",\"courseTitle\":\"Data Structures\",\"dayOfWeek\":1,\"startTime\":\"08:30\",\"endTime\":\"10:00\",\"room\":\"Lab 2\"}],\"events\":[{\"title\":\"Founding Anniversary\",\"eventType\":\"HOLIDAY\",\"startsOn\":\"2026-09-27\",\"endsOn\":\"2026-09-27\"}]}"
}
```

Parser behavior:
- Valid class blocks are stored in `academic_schedules`; academic events are stored in `academic_events`.
- Missing required fields, invalid days/times, bad dates, unknown students, duplicate entries, and overlapping classes are written to `schedule_review_flags` for administrator review instead of silently discarding the whole import.
- `dryRun: true` parses and reports issues without persisting anything.

### 6.2 Versioning & Consistency

Each import creates an `academic_calendars` revision for its `term` (`PENDING` → `ACTIVE`). A successful import supersedes the previous `ACTIVE` calendar for that term and replaces that term's class blocks, so every downstream consumer reads the same revision. If no usable entries are parsed, the new revision is marked `FAILED` and the previous `ACTIVE` calendar remains in service. Concurrent imports for one term are serialized with a PostgreSQL advisory lock.

### 6.3 Downstream Read API

- `GET /api/guardrails/schedules/:msuIdNumber?term=...&at=YYYY-MM-DD` — parsed class schedule + active academic events for a student.
- `GET /api/guardrails/academic-events?term=...&from=...&to=...` — parsed calendar events.
- `GET /api/guardrails/schedule-lock?msuIdNumber=...` — guard decision, now including holiday/suspension unlock and exam-period lock behavior.
- `GET /api/guardrails/schedules/imports` and `GET /api/guardrails/schedules/imports/:id` — import history and per-import review flags (administrator only).
- `GET /api/guardrails/schedules/review-flags` and `PATCH /api/guardrails/schedules/review-flags/:id` — list and resolve/ignore flagged entries (administrator only).

Other backend modules can inject `AcademicScheduleQueryService` from `GuardrailsModule` instead of querying guardrails tables directly.

### 6.4 Time-Lock Enforcement, Overrides & Audit (US-2.4.2)

Time-lock enforcement is layered on top of the parsed calendar and read model from sections 6.1-6.3, so every decision uses the active imported schedule instead of a separate copy of the data:

- **Role check**: `TimeLockService` resolves the authenticated user and applies restrictions only to eligible roles (`STUDENT`, `COURIER`). `ADMIN` and `EMPLOYEE` accounts bypass the lock with an explicit `ROLE_NOT_ELIGIBLE` decision message.
- **Decision source**: for eligible users, `TimeLockService` delegates to `ScheduleGuardService`, which queries `AcademicScheduleQueryService.getStudentSchedule`. The decision therefore honors the active calendar revision, overlapping class blocks, holidays/suspensions (`HOLIDAY` / `SUSPENSION` events unlock the courier), and examination periods (`EXAM_PERIOD` locks the courier). Clear member-facing messages explain the conflicting course, room, unlock time, or academic event.
- **Route guard**: `AcademicTimeLockGuard` protects restricted routes such as `PATCH /api/errands/:id/claim` (feature tag `ERRAND_CLAIM`) and returns HTTP `423 Locked` with the decision details and user-facing message when blocked.
- **Status endpoint**: `GET /api/guardrails/time-lock/status?timestamp=...` evaluates the authenticated user's current role and calendar state (useful for UI banners and login-time checks).
- **Overrides**: authorized staff (`ADMIN`, `EMPLOYEE`) can grant, list, and revoke time-bound overrides:
  - `POST /api/guardrails/time-lock/overrides` (body includes `msuIdNumber`, `reason`, optional `startsAt`, required future `expiresAt`)
  - `GET /api/guardrails/time-lock/overrides?userId=...&msuIdNumber=...&isActive=...`
  - `DELETE /api/guardrails/time-lock/overrides/:id`

  An active override converts a would-be block into an `ADMIN_OVERRIDE` allow decision that records the override id, expiry, and reason.
- **Audit logging**: every decision (`ACCESS_ALLOWED` / `ACCESS_BLOCKED`) and override lifecycle action (`OVERRIDE_GRANTED` / `OVERRIDE_REVOKED`) is written to `time_lock_audit_logs` with the user, role, feature, reason code, message, evaluated timestamp, and calendar/context details. Staff can query these logs via `GET /api/guardrails/time-lock/audit?userId=...&msuIdNumber=...&action=...&feature=...&from=...&to=...&limit=...`.
- **Database migrations**: `1793600000000-CreateAcademicCalendarTables` creates/extends the academic schedule, calendar, event, and review-flag tables used by both US-2.4.1 and US-2.4.2; `1793700000000-CreateTimeLockTables` adds the override and audit-log tables.

---

## 7. Campus Drop-Zone 4-Digit OTP Protocol

To guarantee physical handoff security without requiring payment gateways:
1. When an order is placed, a unique **4-digit OTP** is generated for the buyer.
2. The student runner picks up items from the vendor and brings them to designated campus drop hubs (e.g. *Science Complex Hub*, *Kasadpan Hall Runner Point*).
3. The runner enters the 4-digit code provided by the buyer into the OTP Verification Modal.
4. The system validates the OTP against the backend/local store, records the successful handoff in `OTPLog`, and marks the errand as `COMPLETED`.

---

## 8. Automated Testing with Jest

Both workspaces are fully automated with Jest test suites.

### 8.1 Running All Tests from Monorepo Root
```bash
npm test
```

### 8.2 Running Frontend Client Tests
```bash
npm run test:client
# or
cd client && npm test
```
**Test Coverage Includes:**
- `pricingCalculator.test.ts`: Unit tests for zero-capital markup calculations.
- `scheduleValidator.test.ts`: Academic time-lock lockout algorithms.
- `db.test.ts`: Dexie.js IndexedDB schema, outbox queue insertion, and querying via `fake-indexeddb`.
- `Button.test.tsx` & `App.test.tsx`: React Testing Library UI component rendering.

### 8.3 Running Backend API Tests
```bash
npm run test:api
# or
cd api && npm test
```
**Test Coverage Includes:**
- `health.controller.spec.ts`: System status and sprint module registration.
- `academic-schedule.parser.spec.ts`: CSV/JSON parsing, time/day normalization, malformed rows, duplicates, and overlaps.
- `academic-schedule-import.service.spec.ts`: Versioned imports, student resolution, supersession, review flags, and dry runs.
- `schedule-guard.service.spec.ts`: Courier class schedule conflict checking, holiday unlocks, and exam-period locks.
- `otp.service.spec.ts`: 4-digit OTP generation, expiration, retry throttling, and validation.
- `sync.service.spec.ts`: Batch outbox reconciliation and journal logging.
- `storefront.service.spec.ts`: Automatic zero-capital catalog markup computation.

---

## 9. 4-Sprint Development Roadmap

- **Sprint 0 (Weeks 1–2 - Current): Architecture, Setup & Design Standards**
  - Git monorepo structure, Docker orchestration, and shared UI component library.
  - Dexie.js IndexedDB offline schemas, NestJS TypeORM entities, and API contracts.
  - Jest automation test runner configured on both workspaces.
- **Sprint 1 (Weeks 3–4): Core Web App & Foundational Services**
  - Virtual store builder and product catalog management interfaces.
  - Order generation and courier task assignment pipelines.
  - User onboarding and role definitions (Student, Employee, Courier).
- **Sprint 2 (Weeks 5–6): Offline Capabilities, Logistics & Safeguards**
  - Storefront browsing, shopping cart, and custom pricing calculations.
  - Service Worker background sync for offline order queuing and reconciliation.
  - Academic Time-Lock schedule parser and live OTP handoff verification.
- **Sprint 3 (Weeks 7–8): Integration, Testing & Pilot Deployment**
  - Full end-to-end testing across offline, degraded network, and online toggles.
  - Security audits and Docker deployment hardening.
  - Pilot release across MSU Marawi campus stores and student couriers.

---

## 10. Contribution & Code Standards

- **TypeScript Strict Mode**: Keep code strictly typed with no implicit `any`.
- **Domain Modularization**: Place features in their respective team module directories (`src/modules/<domain>`).
- **Offline Reliability**: Every write operation should check Dexie outbox queueing before assuming network availability.
- **Test-Driven**: Ensure new service logic and critical UI components are accompanied by unit tests in `__tests__/`.
