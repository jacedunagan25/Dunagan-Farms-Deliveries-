# Dunagan-Farms Biweekly Delivery Order

Public order sheet for Dunagan-Farms Meat Market & Mercantile in Guthrie, OK. Customers place biweekly Thursday delivery orders and pay at delivery.

## Run locally

```bash
env -u DATABASE_URL npm run dev
```

The public order page is `/`. The owner dashboard is `/admin`.

On this machine, if `DUNAGAN_ADMIN_TOKEN` is unset, a local-only passcode is created for development. The published app reads `DUNAGAN_ADMIN_TOKEN` from app secrets.

## Schedule

- Anchor delivery: Thursday, January 7, 2027, then every 14 days
- Cutoff: Sunday noon America/Chicago before that Thursday
- After cutoff, the open cycle rolls forward automatically

## Bulk Options

Three flat-price bundles are sold by the each/bundle, not by the pound:

- 10 lb Ground Beef — $100.00 each
- 10 Whole Chickens — $200.00 each
- 10 lb Lean Ground Beef — $105.00 each

Any one of these meets the $85 order minimum.

## Order approval

New orders start as **Pending Review**. The store can mark them **Needs Swap / Sub**, **Confirmed**, or **Cancelled**, add an internal swap note, and adjust quantities or cuts after the customer agrees. The public 5-order counter counts every non-cancelled order.

## Data

Orders, menu settings, and the delivery anchor are stored in Postgres when `DATABASE_URL` is set. Local development uses PGlite in `.pglite/`.
