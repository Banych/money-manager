# This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## 💡 Project Overview

Money Manager is a budgeting app for couples and families. It focuses on clear expense tracking and multi-account management. Current goal: weekly use by one household before anything public; see [`docs/family-plan.md`](docs/family-plan.md) for what works today and what is planned.

### Current Phase (as of 2025-08-15)

Late Phase 1 – Core MVP foundation: accounts and transaction CRUD implemented.

### Feature Snapshot

| Feature                            | Status             |
| ---------------------------------- | ------------------ |
| Auth (Google)                      | ✅                 |
| Account CRUD                       | ✅                 |
| Transaction Create                 | ✅                 |
| Transaction List / Update / Delete | ✅ Backend / 🚧 UI |
| Analytics Dashboards               | ❌                 |
| Planned Purchases                  | 🚧 / Partial       |
| Recipes                            | 📘 Planned         |
| Tests & CI                         | 🚧 Partial         |
| Monitoring                         | ❌                 |

## 🏗️ Tech Stack

| Layer    | Tech/Tool             |
| -------- | --------------------- |
| Frontend | Next.js, Tailwind CSS |
| Backend  | Next.js API Routes    |
| Database | PostgreSQL (Supabase) |
| ORM      | Prisma                |
| Auth     | NextAuth.js           |
| OCR      | External API          |
| Storage  | Supabase Storage      |
| Deploy   | Vercel                |
| Typesafe | TypeScript            |

## 📁 Project Structure

See [docs/architecture.md](docs/architecture.md) for details.

Progress & session logs: [docs/progress](docs/progress/)

### 🕒 Date & Time Formatting

All date/time rendering uses centralized `dayjs` helpers in `src/lib/date.ts` to avoid hydration mismatches and ensure consistency. See `docs/date-formatting.md` for full guidelines. Do not use `toLocaleString` / `toLocaleDateString` directly in UI code.

## 🚀 Getting Started

1. Clone repo
2. Create `.env` with the variables in the Environment section below (there is no `.env.example`)
3. `yarn`
4. `yarn dev`

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

### 🔐 Environment Variables

Create `.env` with:

```
DATABASE_URL=postgresql://user:password@host:5432/dbname
DIRECT_URL=postgresql://user:password@host:5432/dbname
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=replace_with_strong_secret
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
ALLOWED_EMAILS=you@example.com,partner@example.com
```

`DIRECT_URL` optional (used for Prisma direct connection). Generate `NEXTAUTH_SECRET` via `openssl rand -base64 32`.

Locally, both database URLs point at the `nonprod` Prisma Postgres database, never at `prod`; Vercel's Preview and Development environments use `nonprod` too, and only Production uses `prod`. Apply migrations with `yarn prisma migrate deploy`. After switching `.env` to another database, sign out and back in: the session token still carries the old database's user ID.

`ALLOWED_EMAILS` lists the Google accounts that may sign in, comma-separated (case and spaces are ignored). Unset or empty locks everyone out. Set it in Vercel for Production, Preview and Development, and in `.env`. Removing an address signs that person out on their next request after the next production deploy.

`NEXTAUTH_URL` is for local runs only: leave it unset on Vercel. Since next-auth 4.24.15 it overrides the host Vercel forwards, so a localhost value there would send Google sign-in to localhost.

### 📊 API Endpoints

Every route under `src/app/api/` except NextAuth's own (`/api/auth/*`). Each one needs a signed-in session and answers 401 without it.

| Purpose                                  | Method & Path                                                    |
| ---------------------------------------- | ---------------------------------------------------------------- |
| List / create accounts                   | `GET/POST /api/accounts`                                         |
| Get / update / delete an account         | `GET/PUT/DELETE /api/accounts/:id`                               |
| List an account's transactions           | `GET /api/accounts/:id/transactions`                             |
| List / record balance checks             | `GET/POST /api/accounts/:id/checks`                              |
| List / create transactions               | `GET/POST /api/transactions`                                     |
| Get / update / delete a transaction      | `GET/PUT/DELETE /api/transactions/:id`                           |
| One week's totals for the week strip     | `GET /api/transactions/week`                                     |
| Create a transfer                        | `POST /api/transfers`                                            |
| Get / update / delete a transfer         | `GET/PUT/DELETE /api/transfers/:id`                              |
| CSV exports                              | `GET /api/export/accounts`, `/transactions`, `/purchases`        |
| List / add shopping list items           | `GET/POST /api/shopping/items`                                   |
| Tick or untick / remove a list item      | `PATCH/DELETE /api/shopping/items/:id`                           |
| Trips waiting for prices / finish a trip | `GET/POST /api/shopping/trips`                                   |
| A trip's receipt / undo a trip           | `GET/DELETE /api/shopping/trips/:id`                             |
| Add a receipt line                       | `POST /api/shopping/trips/:id/lines`                             |
| Update / remove a receipt line           | `PATCH/DELETE /api/shopping/lines/:id`                           |
| Recent expenses with no trip             | `GET /api/shopping/expenses`                                     |
| Find kinds / set a kind's category       | `GET /api/shopping/kinds`, `PATCH /api/shopping/kinds/:id`       |
| A kind's products / set a product's tags | `GET /api/shopping/products`, `PATCH /api/shopping/products/:id` |
| Shops, product categories                | `GET /api/shopping/shops`, `GET /api/shopping/categories`        |
| List / create recipes                    | `GET/POST /api/recipes`                                          |
| Get / replace / delete a recipe          | `GET/PUT/DELETE /api/recipes/:id`                                |
| Put a recipe's ingredients on the list   | `POST /api/recipes/:id/add-to-list`                              |

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
