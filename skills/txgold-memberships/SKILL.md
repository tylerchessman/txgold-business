---
name: txgold-memberships
description: Build membership and subscription sign-ups on the TxGold Business API - a gym or club membership, monthly dues, a subscription, monthly giving - where the customer approves a plan once in the TxGold app and TxGold charges every month, quarter or year. Use this skill whenever code creates membership offers (POST /v1/mandates), shows an offer's approveUrl as a QR code, waits for approval, lists members or their charges, ends a membership (POST /v1/mandates/{id}/cancel), reads mandateId / mandatePeriod on transactions, or simulates approval and renewals in the Sandbox - even if the user says "subscription", "recurring billing", "auto-renew", "direct debit" or "mandate" rather than "membership". Read the txgold-business-api skill too for client setup, signing and errors.
---

# TxGold memberships: approve once, paid every period

A **membership** (the API calls it a *mandate*) charges a customer every month, quarter or year.
Your server makes an **offer** with the terms; the customer approves it once in the TxGold app,
paying the first period there and then; TxGold takes each later payment on its due date, sends a
receipt, retries failures, and lets the member cancel in the app. Your code never charges: it
offers, watches and, when needed, ends.

For the client, signing, errors and the Sandbox, see the `txgold-business-api` skill. The SDKs have
membership methods from 0.4.0: `client.mandates` (JS, Python), `client.Mandates` (C#). On older
SDKs, use the generic signed call, `client.request(...)` (JS, Python) or `client.SendAsync<T>(...)` (C#).

Full guide: https://docs.txgold.money/guides/memberships-api

## The flow

```
POST /v1/mandates ──► pending ──(customer approves in the app; first payment made)──► active
                        ├─(expiresAt passes)──► expired                                  ├─► past_due ──(paid)──► active
                        └─ POST …/cancel ─────► withdrawn                                ├─► cancelled (by the member)
                                                                                         ├─ POST …/cancel ──► ended
                                                                                         ├─► completed (maxCharges made)
                                                                                         └─► lapsed (unpaid 30 days)
```

1. **The visitor picks a plan** on the business's page, which tells the business's **server**. The
   key file and all API calls stay on the server, never in a browser.
2. **The server makes an offer:** `POST /v1/mandates`. It gets `pending` and an `approveUrl`.
3. **The page shows `approveUrl`** as a QR code (desktop) or an "Open TxGold" button (phone).
4. **The customer approves** in the TxGold app (2.0.4 or later); the first payment is made.
5. **The server polls** `GET /v1/mandates/{id}` until `active`, then grants the membership.

The offer and the membership share one id, `md_…`, before and after approval.

## Making an offer

```http
POST /v1/mandates
{ "accountId": "1000007", "amount": "25.00", "periodMonths": 1, "maxCharges": 12,
  "memo": "Riverside Gym, monthly membership", "memoInternal": "customer 4821", "tag": "plan-gold" }
```

| Field | |
|---|---|
| `accountId` | The business's account; the key must be attached to it |
| `amount` | Each period's price, decimal string, 2 places. First payment > 0.02 TxGold |
| `currency` | `TXG` (default) or `USD` (converted at each payment's gold price; see below) |
| `periodMonths` | `1`, `3` or `12` only |
| `maxCharges` | 2-120 payments, the first included. Omit: until cancelled |
| `memo` | **Required.** On every payment; the member approves it. ≤ 100 characters, one line, Western European characters (accented letter = 2). Refused if longer, never truncated: validate it yourself first |
| `memoInternal` | Yours only (≤ 255): put your customer or order id here. Returned on the mandate and every payment |
| `tag` | Yours only (≤ 50), e.g. the plan. **Must not start with `pw_`**. `GET /v1/mandates?tag=` filters on it |
| `expiresAt` | ISO 8601 with a time. TXG: default 1 hour, max 30 days. USD: default 15 minutes, max 60 |
| `maxTxg` | USD only: the most TxGold one payment may be. Default first payment + 25%, from 1x to 2x it |

Answers **201** with the mandate (`status: "pending"`, `member: null`, `approveUrl`), or **200** with
the same one when the identical signed request is resent (same `TxG-Timestamp`): retries are safe.
**Unknown fields are refused** (`invalid_request`): there is no `payerAccountId` here. The terms
can't be changed later; withdraw and make a new offer instead.

### The offer is open: protect the link

`approveUrl` (`https://app.txgold.money/ApproveRecurring?AccountId=…&Request=…`) names no customer:
**whoever opens it first can approve it, once.** So:

- show it only to the visitor it was made for (their own session), never in a public place;
- keep `expiresAt` short for a live sign-up page (10-30 minutes), and withdraw an abandoned one;
- after approval, record `member.accountId` and match the offer to your customer by `memoInternal`
  or `tag`, not by who you hoped would approve it.

The link only identifies the offer: the app reads the terms from TxGold, so editing it changes
nothing.

## Waiting for approval

Poll `GET /v1/mandates/{id}` every 2-3 seconds while the page shows the QR, and **stop at
`expiresAt`** (plus a few seconds):

| `status` | Do |
|---|---|
| `pending` | Keep waiting (until `expiresAt`) |
| `active` | Grant the membership. `chargesMade` is 1, `member` is who joined, `nextDueDate` the next payment |
| `expired` | Not approved in time. Offer again if the visitor is still there |
| `withdrawn` | You withdrew it |

## After approval: watching members

TxGold charges on the due date (about 15:00 UTC), retries a failure 1, 3 and 7 days later, and
ends it after 30 days unpaid. There are **no webhooks**: run a **daily job** that lists members and
reconciles `status`, `chargesMade`, `lastPaidAt` and `nextDueDate` with your records.

| `status` | Member still paying? |
|---|---|
| `active` | Yes |
| `past_due` | A payment failed; TxGold retries and the member can Pay now. Decide your own grace policy |
| `cancelled` (by the member), `ended` (by you), `completed`, `lapsed` | No: revoke access as your terms say |

Unknown future statuses: treat as "not paying".

- `GET /v1/mandates?accountId=…&status=…&tag=…&limit=…&cursor=…`: newest first, paged. Includes
  memberships made by the business's pay widgets (`widgetId` set; their `tag` is the widget id).
- `GET /v1/mandates/{id}/charges`: every attempt, newest first, not paged: `periodNumber`, `dueDate`,
  `attempt`, `status` (`paid`/`failed`), `amountTxg`, `failureReason` (`insufficient_balance`,
  `daily_send_limit_exceeded`, `member_account_inactive`, `above_max_txg`, `other`), `paidBy`
  (`member` for the first payment and Pay now, `schedule` otherwise), `paymentId`.
- In `GET /v1/accounts/{id}/transactions`, each membership payment has `mandateId`, `mandatePeriod`
  (1 = the first), the membership's `memo`, your `memoInternal` and, as `paymentRequestTag`, your `tag`.

## Ending one

```http
POST /v1/mandates/{id}/cancel
{ "message": "Our dues are changing; please join again at the new rate." }   (body optional, message ≤ 255)
```

- `pending` → `withdrawn`. `active` / `past_due` → `ended`: no more payments, not even one due today;
  the member is told, with the message. Irreversible.
- Already finished (expired, withdrawn, cancelled, ended, completed, lapsed) → `mandate_ended` (409):
  treat as done.
- Nothing is refunded automatically; refund a payment with `POST /v1/payments/{id}/refunds` if your
  terms say so.
- Honor a cancellation request that reaches you outside the app by ending it here.

## USD plans

`"currency": "USD"`: the first payment's TxGold (`firstAmountTxg`) is fixed when the offer is made,
so offers are short (≤ 60 minutes). Later payments convert at that day's price; one that would
exceed `maxTxg` fails with `above_max_txg`. A USD offer is refused with `rate_unavailable` (503)
when the gold price is over 6 hours old: retry later.

## Errors

`invalid_request` (400, field errors in `errors`), `not_found` (404: account or mandate not visible
to this key, or a malformed id), `forbidden` (403: the Device-no-refunds role), `duplicate_request`
(409), `mandate_ended` (409), `rate_unavailable` (503). Every role but Device-no-refunds can make
and manage memberships; only Admin, Manager and Integration keys see `memoInternal`.

## Sandbox: approve and renew without a phone

In the Sandbox `approveUrl` is always `null`. Instead:

- `POST /v1/sandbox/mandates/{id}/approve` (optional `{ "payerAccountId": "<demo customer>" }`,
  default the first one from `GET /v1/sandbox/customers?accountId=…`): approves as in the app,
  funding the demo customer first if short. Answers the mandate, now `active`. Not pending →
  `not_pending` (409).
- `POST /v1/sandbox/mandates/{id}/charge-now` (optional `{ "emptyCustomerFirst": true }` to force a
  failure): takes the next payment now. Answers `outcome` (`paid`, `failed`, `ended`, `no_rate`,
  `skipped`), `periodNumber`, `paymentId`, `failureReason`, and the `mandate`. Real due dates don't
  move. With `maxCharges` reached it becomes `completed`.
- The Sandbox gold price may be stale, so USD offers there may get `rate_unavailable`.

SDKs: `sandbox.approveMandate(id)` / `approve_mandate(id)` / `ApproveMandateAsync(id)`,
`sandbox.chargeNow(id, { emptyCustomerFirst })` / `charge_now(id, empty_customer_first=True)` /
`ChargeNowAsync(id, emptyCustomerFirst: true)`.

## A complete flow (JavaScript, server side)

```js
import { TxGoldClient } from '@txgold/business';

const client = new TxGoldClient({ key: process.env.TXGOLD_KEY_FILE, maxRetries: 2 });
const accountId = process.env.TXGOLD_ACCOUNT_ID;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. The visitor picked a plan: make an offer and hand approveUrl to their page only
export async function startSignUp(customerId) {
  const offer = await client.mandates.create({
    accountId, amount: '25.00', periodMonths: 1, memo: 'Riverside Gym, monthly membership',
    memoInternal: `customer ${customerId}`, tag: 'plan-gold',
    expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
  });
  return { mandateId: offer.id, approveUrl: offer.approveUrl, expiresAt: offer.expiresAt };
}

// 2. Wait for the customer (or have the page poll an endpoint that calls get)
export async function waitForMember(mandateId, expiresAt) {
  const deadline = Date.parse(expiresAt) + 5_000;
  let m = await client.mandates.get(mandateId);
  while (m.status === 'pending' && Date.now() < deadline) {
    await sleep(3000);
    m = await client.mandates.get(mandateId);
  }
  if (m.status === 'pending') m = await client.mandates.cancel(mandateId); // give up: withdraw it
  return m; // grant access only if m.status === 'active'
}

// 3. Daily: reconcile
export async function reconcile() {
  for await (const m of client.mandates.listAll(accountId, { tag: 'plan-gold' })) {
    // update your record for m.memoInternal: m.status, m.chargesMade, m.lastPaidAt, m.nextDueDate
  }
}
```

Python: `client.mandates.create(account_id, "25.00", period_months=1, memo="Riverside Gym, monthly membership",
memo_internal="customer 4821", tag="plan-gold")` (amounts as `str` or `Decimal`, never `float`; `period_months`
and `memo` are keyword-only),
`get(id)`, `list(account_id, status=…, tag=…)`, `list_all(...)`, `charges(id)`, `cancel(id, message)`.
C#: `await client.Mandates.CreateAsync(new MandateCreate { AccountId = accountId, Amount = 25m,
PeriodMonths = 1, Memo = "Riverside Gym, monthly membership" })`, `GetAsync`, `ListAsync`,
`ListAllAsync`, `ChargesAsync`, `CancelAsync(id, message)`.

## Testing against a real phone (Production)

- Use the business's own account and a personal account you control, and a small amount
  (0.50) with `maxCharges: 2`, so a forgotten test can take at most one more payment.
- Print `approveUrl` (and a QR code) and give the tester 15-30 minutes. The tester needs TxGold
  app 2.0.4+, enough balance, and a daily send limit above the amount.
- After approval check: `active`, `chargesMade` 1, one `paid` charge by `member`, and the payment
  in transactions with `mandateId`, `mandatePeriod` 1 and the offer's memo, `memoInternal` and tag.
- End it with `cancel` and a message; a second `cancel` must be `mandate_ended`.
- Log every id and `requestId`.

## Mistakes to avoid

- Calling the API (or shipping the key) from the browser. Make offers on the server.
- Showing one offer's QR to several people, or in a public place: the first to approve gets it.
- Sending a memo over 100 characters, with a newline, or with emoji: it's refused, not cut.
- A tag starting with `pw_`, or a `periodMonths` other than 1, 3 or 12.
- Charging the member yourself with `POST /v1/payments`: TxGold charges memberships; you can't.
- Treating `past_due` as cancelled, or `cancelled` as paused: past_due still recovers; the others are final.
- Polling forever: stop at `expiresAt`, and withdraw an abandoned offer.
- Relying on `approveUrl` in the Sandbox: it's null there; use the Sandbox approve route.
