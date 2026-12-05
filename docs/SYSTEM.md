# Club portal: system description

Hierarchy: **Head coach → Coach → Captain → Participant**, plus a separate **Inspector** and an **Administrator**.
Stack (kept from the existing project): NestJS REST API, PostgreSQL + Prisma, Next.js (PWA), JWT in httpOnly cookies, ExcelJS for `.xlsx`.

> **Неделя** идёт со среды по вторник (`WEEK_START_WEEKDAY` в `packages/shared/src/dates.ts`). Миграция `20261103180000_week_starts_on_wednesday` сдвинула сохранённые планы недели на +2 дня. Недельный отчёт капитана включает его самого и всех участников команды.

## 1. Roles and what they may do

| Role          | Sees                                                                | Manages                                                                                                                  |
| ------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Participant   | own diary (weekly table), own points, own rating row                | nothing                                                                                                                  |
| Captain       | own team (max 5 members), its tables, team rating, own coach        | adds members, resets their passwords and deletes them (own team only; cannot re-link anyone)                             |
| Coach         | own captains and their members, own teams' rating and reports       | creates captains (a team opens automatically) and members, resets passwords, deletes, moves members between own captains |
| Head coach    | the whole club, all rankings and reports, Excel for any period/team | creates coaches, captains, members; links member → captain, captain → coach; deletes                                     |
| Inspector     | the teams to grade, own history                                     | grades each team (the grade goes to the captain)                                                                         |
| Administrator | everything, settings, dictionaries, structure                       | users, teams, exercises, formula weight, permanent deletion                                                              |

Every rule is checked **on the server**; data outside the scope answers `404` (ids of other branches reveal nothing), a wrong role answers `403`, no session `401`.

## 2. Automatic links

A participant belongs to a team; the team has one captain and one coach (the head coach may lead a team too).
Whatever a participant submits is visible to exactly that captain and that coach, and to the head coach/administrator.
Nobody can change their own links: only the head coach (and, for members between own captains, a coach) via `/manage/users/:id/assign`.
A captain always has a team: it is opened automatically (on creation, on role change, or on first use).

## 3. Accounts

Unique login + password (argon2id hash). The creator may type their own login/password or let the system generate them (shown once).
**Deletion**: a person is removed from the database, the login becomes free at once and can be reused.
Days entered for other people by the deleted user stay (author becomes the person who deleted).
A login of a merely _disabled_ account is given away automatically when a new account asks for it.
Not done yet: a separate archive of the history of deleted people.

## 4. Rating and formula

Per period (day / week / month / any range up to a year) for the viewer's scope:
total points, average per day, days filled, days with minimum met ("correct"), days below minimum ("incorrect"), performance % = days with minimum met / days.
Team % = average of its people. **Captain's final score = W% team result + (100−W)% inspector grade** (W is a club setting, default 70; without a grade the team result counts fully).
Coaches are ranked by the average of their teams.

## 5. Excel

- `GET /reports/export` — weekly/monthly report of the viewer's scope (summary, days, exercises, entries, plans).
- `GET /reports/performance?from&to&teamId&locale` — workbook with 8 sheets: general statistics, trainers, captains, participants, daily, weekly, monthly, inspector evaluations. Headers, filters, frozen header, banded rows, readable widths, landscape print setup. A coach/captain receives only their own scope; a team out of scope answers `404`.

## 6. Database (PostgreSQL)

User (role, login unique, passwordHash, tracksDaily, teamId, isActive) · Team (captainId unique, coachId) · Exercise · DailyLog (user+date unique, status, totalPoints) · DailyEntry (value, snapshots, enteredById) · PlanItem · WeeklyPlan · PlanCheck · PlanValue · Session (refresh tokens) · PushSubscription · Setting (key/value) · AuditLog · LoginThrottle · JobRun · Notice · NoticeRecipient · CleanlinessCategory (label, section = room, maxScore) · CleanlinessCheck (team+date unique, inspector, captain) · CleanlinessScore.

## 7. API (`/api/v1`)

| Method   | Path                                          | Roles                                                                                         |
| -------- | --------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `GET`    | `/api/v1/admin/cleanliness-categories`        | ADMIN                                                                                         |
| `POST`   | `/api/v1/admin/cleanliness-categories`        | ADMIN                                                                                         |
| `POST`   | `/api/v1/admin/cleanliness-categories/preset` | ADMIN (loads the standard room list, safe to repeat)                                          |
| `PATCH`  | `/api/v1/admin/cleanliness-categories/:id`    | ADMIN                                                                                         |
| `GET`    | `/api/v1/admin/exercises`                     | ADMIN                                                                                         |
| `POST`   | `/api/v1/admin/exercises`                     | ADMIN                                                                                         |
| `PATCH`  | `/api/v1/admin/exercises/:id`                 | ADMIN                                                                                         |
| `GET`    | `/api/v1/admin/plan-items`                    | ADMIN                                                                                         |
| `POST`   | `/api/v1/admin/plan-items`                    | ADMIN                                                                                         |
| `PATCH`  | `/api/v1/admin/plan-items/:id`                | ADMIN                                                                                         |
| `GET`    | `/api/v1/admin/settings`                      | ADMIN                                                                                         |
| `PUT`    | `/api/v1/admin/settings`                      | ADMIN                                                                                         |
| `GET`    | `/api/v1/admin/structure`                     | ADMIN                                                                                         |
| `GET`    | `/api/v1/admin/teams`                         | ADMIN                                                                                         |
| `POST`   | `/api/v1/admin/teams`                         | ADMIN                                                                                         |
| `DELETE` | `/api/v1/admin/teams/:id`                     | ADMIN                                                                                         |
| `PATCH`  | `/api/v1/admin/teams/:id`                     | ADMIN                                                                                         |
| `GET`    | `/api/v1/admin/users`                         | ADMIN                                                                                         |
| `POST`   | `/api/v1/admin/users`                         | ADMIN                                                                                         |
| `DELETE` | `/api/v1/admin/users/:id`                     | ADMIN                                                                                         |
| `PATCH`  | `/api/v1/admin/users/:id`                     | ADMIN                                                                                         |
| `GET`    | `/api/v1/admin/users/:id/daily/:date`         | ADMIN                                                                                         |
| `PUT`    | `/api/v1/admin/users/:id/daily/:date`         | ADMIN                                                                                         |
| `POST`   | `/api/v1/admin/users/:id/reset-password`      | ADMIN                                                                                         |
| `GET`    | `/api/v1/admin/users/:id/week/:weekStart`     | ADMIN                                                                                         |
| `GET`    | `/api/v1/auth/club`                           | no sign-in                                                                                    |
| `POST`   | `/api/v1/auth/login`                          | no sign-in                                                                                    |
| `POST`   | `/api/v1/auth/logout`                         | no sign-in                                                                                    |
| `POST`   | `/api/v1/auth/refresh`                        | no sign-in                                                                                    |
| `GET`    | `/api/v1/cleanliness`                         | INSPECTOR, CAPTAIN, COACH, HEAD_COACH, ADMIN                                                  |
| `GET`    | `/api/v1/cleanliness/team/:teamId?date=`      | INSPECTOR, CAPTAIN, COACH, HEAD_COACH, ADMIN (month table of one team; 404 outside the scope) |
| `PUT`    | `/api/v1/cleanliness/:teamId/:date`           | INSPECTOR, ADMIN                                                                              |
| `GET`    | `/api/v1/daily`                               | any signed-in user                                                                            |
| `GET`    | `/api/v1/daily/:date`                         | any signed-in user                                                                            |
| `PUT`    | `/api/v1/daily/:date`                         | any signed-in user                                                                            |
| `GET`    | `/api/v1/daily/week/:weekStart`               | any signed-in user                                                                            |
| `GET`    | `/api/v1/exercises`                           | any signed-in user                                                                            |
| `GET`    | `/api/v1/health`                              | no sign-in                                                                                    |
| `GET`    | `/api/v1/manage/users`                        | COACH, HEAD_COACH                                                                             |
| `POST`   | `/api/v1/manage/users`                        | COACH, HEAD_COACH                                                                             |
| `DELETE` | `/api/v1/manage/users/:id`                    | COACH, HEAD_COACH                                                                             |
| `POST`   | `/api/v1/manage/users/:id/assign`             | COACH, HEAD_COACH                                                                             |
| `POST`   | `/api/v1/manage/users/:id/reset-password`     | COACH, HEAD_COACH                                                                             |
| `GET`    | `/api/v1/me`                                  | any signed-in user                                                                            |
| `GET`    | `/api/v1/notices`                             | any signed-in user                                                                            |
| `POST`   | `/api/v1/notices`                             | COACH, HEAD_COACH, ADMIN                                                                      |
| `GET`    | `/api/v1/notices/audience`                    | COACH, HEAD_COACH, ADMIN                                                                      |
| `POST`   | `/api/v1/notices/read`                        | any signed-in user                                                                            |
| `GET`    | `/api/v1/notices/sent`                        | COACH, HEAD_COACH, ADMIN                                                                      |
| `GET`    | `/api/v1/overview`                            | COACH, HEAD_COACH, ADMIN                                                                      |
| `GET`    | `/api/v1/people`                              | COACH, HEAD_COACH, ADMIN                                                                      |
| `GET`    | `/api/v1/people/:id`                          | COACH, HEAD_COACH, ADMIN                                                                      |
| `GET`    | `/api/v1/people/:id/range`                    | COACH, HEAD_COACH, ADMIN                                                                      |
| `GET`    | `/api/v1/people/:id/week/:weekStart`          | COACH, HEAD_COACH, ADMIN                                                                      |
| `GET`    | `/api/v1/plan-items`                          | any signed-in user                                                                            |
| `GET`    | `/api/v1/plans/:weekStart`                    | any signed-in user                                                                            |
| `PUT`    | `/api/v1/plans/:weekStart`                    | any signed-in user                                                                            |
| `GET`    | `/api/v1/plans/teams`                         | any signed-in user                                                                            |
| `DELETE` | `/api/v1/push/subscriptions`                  | any signed-in user                                                                            |
| `POST`   | `/api/v1/push/subscriptions`                  | any signed-in user                                                                            |
| `POST`   | `/api/v1/push/test`                           | any signed-in user                                                                            |
| `GET`    | `/api/v1/rating`                              | MEMBER, CAPTAIN, COACH, HEAD_COACH, ADMIN                                                     |
| `GET`    | `/api/v1/reports/export`                      | CAPTAIN, COACH, HEAD_COACH, ADMIN                                                             |
| `GET`    | `/api/v1/reports/performance`                 | CAPTAIN, COACH, HEAD_COACH, ADMIN                                                             |
| `GET`    | `/api/v1/team`                                | CAPTAIN                                                                                       |
| `POST`   | `/api/v1/team/members`                        | CAPTAIN                                                                                       |
| `DELETE` | `/api/v1/team/members/:id`                    | CAPTAIN                                                                                       |
| `GET`    | `/api/v1/team/members/:id/daily/:date`        | CAPTAIN                                                                                       |
| `PUT`    | `/api/v1/team/members/:id/daily/:date`        | CAPTAIN                                                                                       |
| `POST`   | `/api/v1/team/members/:id/reset-password`     | CAPTAIN                                                                                       |
| `GET`    | `/api/v1/team/members/:id/week/:weekStart`    | CAPTAIN                                                                                       |

## 8. Running the project

```bash
corepack enable && pnpm install
cp .env.example .env        # JWT_ACCESS_SECRET, SEED_ADMIN_*, SEED_DEMO_PASSWORD
pnpm db:up                  # PostgreSQL in Docker (port 5433)
pnpm build && pnpm db:deploy && pnpm db:seed
pnpm db:seed:demo           # optional demo club
pnpm dev                    # web :3000, api :4000
pnpm lint && pnpm typecheck && pnpm test
```

Production: `docker compose -f docker-compose.prod.yml up -d --build` (PostgreSQL, migrations, API, web, Caddy with HTTPS).

## 9. Tests

`pnpm --filter @club/api test` (needs PostgreSQL on 5433) — **126 API tests** in 16 files, `pnpm --filter @club/shared test` — 16 unit tests.
`isolation.test.ts` attacks the API with manipulated ids for every role: coach vs coach, captain vs captain of the same coach, member vs member, inspector, head coach, anonymous.
`manage.test.ts` covers creation, deletion, login reuse, linking and the scope of each role; `performance-report.test.ts` reads the generated workbooks.

## 10. Known gaps (not implemented yet)

- A separate archive of the history of deleted people (today their own days are deleted with them).
- Free-text comments on the inspector's grades (the grade has scores per category only).
- Renaming a person by the head coach or a coach (only the administrator edits names).
- Pagination and search on the "People" list (limited to 500 rows).
- The task model is the weekly exercise table (diary); there is no separate "assignment of a task by a trainer".
