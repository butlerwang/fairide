---
title: Supabase Database Type Poisoning via Views Record<string, never>
date: 2026-04-01
category: integration-issues
module: type-system/database
problem_type: integration_issue
component: database
symptoms:
  - All Supabase query results typed as `never` despite correct runtime behavior
  - IDE autocomplete non-functional on query response data fields
  - TypeScript compilation errors cascade from data fields typed as `never`
root_cause: wrong_api
resolution_type: code_fix
severity: critical
tags: [supabase, typescript, type-inference, database-types, next-js, type-poisoning]
---

# Supabase Database Type Poisoning via `Views: Record<string, never>`

## Problem

When hand-writing a Supabase `Database` interface, setting `Views: Record<string, never>` causes Supabase's internal `TablesAndViews<Schema>` computation to resolve all table row types to `never`. Every query in the app silently returns `never`-typed data even though queries execute correctly at runtime.

## Symptoms

- All `.from('tableName').select(...)` results have `data` typed as `never`
- TypeScript compilation errors on any code that accesses result fields
- IDE shows no autocomplete for query response properties
- No error is thrown at runtime — only the type layer is broken
- The issue appears in every table, not just one

## What Didn't Work

- Adding explicit type annotations at individual query call sites — doesn't fix the poisoned interface
- Importing Supabase's generated types without understanding the `Views` shape requirement
- Using `as` casts at each query site — treats the symptom, not the cause

## Solution

**Step 1: Fix the `Views` shape in the Database interface**

File: `src/types/database.ts`

```typescript
// BEFORE (broken — Views: Record<string, never> poisons all table types):
export interface Database {
  public: {
    Tables: { ... }
    Views: Record<string, never>  // ← THIS IS THE BUG
    Functions: { ... }
  }
}

// AFTER (fixed — Views has a valid shape):
export interface Database {
  public: {
    Tables: { ... }
    Views: Record<string, { Row: Record<string, unknown>; Relationships: [] }>
    Functions: { ... }
  }
}
```

**Step 2: Add `Relationships: []` to every table entry**

Supabase's `GenericTable` type requires a `Relationships` field. Missing it causes additional type errors.

```typescript
// Helper type
type NoRelationships = { Relationships: [] }

// Apply to every table:
Tables: {
  users: {
    Row: User
    Insert: Omit<User, 'id' | 'created_at'>
    Update: Partial<Omit<User, 'id'>>
  } & NoRelationships  // ← required on every table
  rides: { ... } & NoRelationships
  // ...
}
```

**Step 3: Use `createClient<any>` for the admin client**

For server-side admin clients (service role key), complex generic inference compounds the Views poisoning. The pragmatic fix is `createClient<any>`:

File: `src/lib/supabase/server.ts`

```typescript
import { createClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = ReturnType<typeof createClient<any>>

export function createSupabaseAdmin(): AdminClient {
  return createClient<any>(  // eslint-disable-line @typescript-eslint/no-explicit-any
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}
```

This is acceptable for admin clients because: (1) they're internal-only, (2) Supabase RLS enforces access control at the DB level, (3) the API layer enforces types via `ApiResponse<T>` return types.

## Why This Works

Supabase's `TablesAndViews<Schema>` is computed as:

```
Schema['Tables'] & Exclude<Schema['Views'], ''>
```

When `Views` is `Record<string, never>`:
- `Exclude<Record<string, never>, ''>` = `Record<string, never>`
- `Tables & Record<string, never>` = every property becomes `never` (TypeScript intersection with `never` propagates `never` to all members)

Changing `Views` to `Record<string, { Row: Record<string, unknown>; Relationships: [] }>` gives the intersection a valid structure, so `Tables` types are preserved.

## Prevention

1. **Use Supabase CLI code generation** instead of hand-writing the Database interface:
   ```bash
   npx supabase gen types typescript --db-url $DATABASE_URL > src/types/database.ts
   ```
   The generated output always has the correct `Views` shape.

2. **If hand-writing types**, use this minimum-valid `Views` shape:
   ```typescript
   Views: Record<string, { Row: Record<string, unknown>; Relationships: [] }>
   ```
   Never use `Record<string, never>` — it is not equivalent to "no views".

3. **Add a smoke test** that exercises a Supabase query and checks the result type isn't `never`:
   ```typescript
   // If this compiles without `never` errors, your Database types are healthy
   const { data } = await supabase.from('users').select('id').single()
   const id: string = data?.id  // ← Would fail at compile time if data is `never`
   ```

4. **For admin clients**, default to `createClient<any>` — reserve strict Database typing for client-side queries where type safety matters most for the user-facing layer.

## Related Session Fixes

These additional TypeScript issues were fixed in the same session (2026-04-01):

### Zod v4: `.errors` renamed to `.issues`

```typescript
// BEFORE (Zod v3):
parsed.error.errors[0].message

// AFTER (Zod v4):
parsed.error.issues[0]?.message ?? "Validation error"
```

### Vitest + Playwright coexistence

Without explicit `include`/`exclude`, Vitest picks up Playwright `*.spec.ts` files and fails on incompatible `test.describe` syntax.

```typescript
// vitest.config.ts
test: {
  include: ['tests/unit/**/*.{test,spec}.{ts,tsx}'],
  exclude: ['tests/e2e/**'],
}
```

### `ApiResponse<T>` optional error field

```typescript
// Make error optional so success responses don't need to include it:
export interface ApiResponse<T> {
  success: boolean
  data: T | null
  error?: string | null  // optional, not required
}
```

### Stripe API version — match installed SDK

Find the correct API version string in `node_modules/stripe/types/index.d.ts` (look for `ApiVersion` type). Don't guess — the string must match exactly or the SDK will throw at initialization.

## Related Issues

- None (first entry in this project's knowledge store)
