---
title: Rebuild the shop on Next.js 16, Postgres, Better Auth, Redis and PayMongo
date: 2026-12-27
status: accepted
---

# ADR: Rebuild the shop on Next.js 16, Postgres, Better Auth, Redis and PayMongo

## Context

The first version did not build, and login, cart, products and checkout were placeholders. The goal is a shop that
handles many users. The +63 phone number suggests a business in the Philippines, where Stripe does not appear to
offer merchant accounts.

## Decision

- **Replace the app in `surprise-frontend`**, keeping the brand, the 16 categories and the page layout.
- **Postgres with Drizzle** instead of MongoDB. Orders, stock and payments need transactions and constraints. Drizzle
  over Prisma because Better Auth 1.7 does not support Prisma 8 yet.
- **Better Auth** instead of NextAuth 4, for email confirmation and password reset.
- **Redis** for sessions and rate limits. Sessions are also stored in Postgres, so losing Redis logs nobody out.
- **PayMongo** hosted checkout instead of Stripe. Prices are pesos, stored as whole centavos.
- **Vercel, Neon and Upstash** for hosting. Nothing in the code depends on Vercel except `vercel.json`.
- **TypeScript 6**, because `eslint-config-next` 16.5 does not accept TypeScript 7.

## Consequences

- No data was migrated from MongoDB. The owner confirmed it held nothing worth keeping.
- `MONGODB_URI`, `NEXTAUTH_*` and `MUX_*` in `.env.local` are no longer used.
- `next-video` was removed: it brought vulnerable packages, and the video it showed was its own demo clip. The home
  page plays `NEXT_PUBLIC_HERO_VIDEO_URL` when that is set.
