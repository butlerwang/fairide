# TODOS

## P1 — Critical (blocks or significantly degrades pilot quality)

### CI/CD pipeline
**What:** GitHub Actions workflow running `bun test` + `tsc --noEmit` on every PR before merge.
**Why:** Without automated pre-deploy checks, a broken payment or dispatch flow goes live. Payment-handling code without CI is a production incident waiting to happen.
**Pros:** Catches regressions before they hit users. Blocks bad merges automatically.
**Cons:** ~10 minutes to set up with CC. No real cons at this stage.
**Context:** Vercel auto-deploys on push to main. No tests run before that deploy. First failing test in production will be a real payment or dispatch failure.
**Effort:** S (human: ~2h / CC: ~10min)
**Depends on:** Test suite must exist first (build alongside first features, not after).

### Admin operations tooling (post-pilot)
**What:** Lightweight `/admin` route (admin-role gated) with driver approval list, ride list, dispute resolution, manual refund trigger, and driver suspension.
**Why:** The plan says "platform admin resolves manually." At pilot: Supabase SQL console is fine. At 100+ drivers it isn't. Founder-time cost for manual ops will become a bottleneck.
**Pros:** Unlocks faster dispute resolution. Lets non-technical co-founders help with ops.
**Cons:** UI work. Medium effort. Not needed for pilot validation.
**Context:** Build after pilot proves the model. Supabase table editor is sufficient for 20 drivers.
**Effort:** M (human: ~1 week / CC: ~30min)
**Depends on:** Pilot completion.

## P2 — Important (noticeable quality gap, should address before scale)

### Google Maps Distance Matrix for accurate fares
**What:** Replace Haversine straight-line fare calculation with Google Maps Distance Matrix API (actual road distance).
**Why:** Straight-line distance underprice fares by 10-25% vs actual road distance. Drivers travel further than fares reflect.
**Pros:** Fair driver compensation. More accurate fare estimates for riders.
**Cons:** $3/month at 600 rides. Requires Google Maps API key. Minor integration.
**Context:** Pilot uses Haversine: `fare_cents = 250 + ROUND(ST_Distance(pickup::geography, dropoff::geography) / 1609.34 * 0.90 * 100)`. This slightly underpays drivers on non-straight routes.
**Effort:** S (human: ~4h / CC: ~10min)
**Depends on:** Pilot data showing fare accuracy is a real issue.

## NOT in scope (explicitly deferred)

- Equity tracking UI and cap table tooling (spreadsheet until post-pilot)
- iOS/Android native apps (PWA first)
- Cooperative governance voting mechanisms (build after pilot proves viability)
- Expansion beyond first campus/zone
- Surge pricing (explicitly never, by design)
- Autonomous vehicle integration
- Delivery (food, packages)
- Luxury/premium tier
- B2B corporate travel accounts (post-product-market-fit)
- Mapping/routing UI beyond basic Google Maps pin embed (address autocomplete deferred — manual lat/lng entry or map tap for pilot)
