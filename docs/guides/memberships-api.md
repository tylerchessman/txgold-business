# Memberships through the API

Sign members up to pay **every month, quarter or year** from your own website or app. Your server
decides every detail of the plan, your page shows a QR code, and the member approves it once in
the TxGold app, paying the first period there and then. TxGold takes each later payment on its due
date, exactly as for a member who joined through a [pay widget](/guides/recurring-payments).

Use this when your own code knows who is joining and what they should pay: a gym's sign-up page,
a club's renewal form, an app's subscription screen. With no code at all, a
[pay widget](/guides/recurring-payments) does the same job.

## How it works

1. **A visitor chooses a plan** on your page, and your page tells your **own server**.
2. **Your server makes an offer:** `POST /v1/mandates`, signed with your integration key. It sets
   the amount, the period, the memo, and your own reference and tag. Nothing comes from the
   browser unless your server puts it there.
3. **Your page shows the offer's `approveUrl`** as a QR code, and on a phone as an
   **Open TxGold** button.
4. **The member approves** in the TxGold app. The app shows your name, the plan in plain words and
   the memo; the member confirms with their fingerprint, face or device code, and the first
   payment is made.
5. **Your server polls** `GET /v1/mandates/{id}` until it's `active`, then grants the membership.

```
POST /v1/mandates ──► pending ──(member approves, first payment made)──► active ──► …
                         │                                                 │
                         ├─(expiresAt passes)──► expired                   ├─(a payment fails)──► past_due ──(paid)──► active
                         └─ POST …/cancel ─────► withdrawn                 ├─(member cancels in the app)──► cancelled
                                                                           ├─ POST …/cancel ──► ended
                                                                           ├─(last payment made)──► completed
                                                                           └─(a period unpaid 30 days)──► lapsed
```

The offer and the membership it becomes are the same thing, with the same `md_` id throughout.

## Make an offer

```http
POST /v1/mandates
{
  "accountId": "1000007",
  "amount": "25.00",
  "periodMonths": 1,
  "maxCharges": 12,
  "memo": "Riverside Gym, monthly membership",
  "memoInternal": "customer 4821",
  "tag": "plan-gold"
}
```

| Field | |
|---|---|
| `accountId` | Your business or charity account, which is paid. Your key must be attached to it. |
| `amount` | What every period costs: a decimal string, at most 2 places. The first payment must be more than 0.02 TxGold. |
| `currency` | Optional. `TXG` (the default) or `USD`. See [Plans in US dollars](#plans-in-us-dollars). |
| `periodMonths` | `1` (monthly), `3` (quarterly) or `12` (yearly). |
| `maxCharges` | Optional. How many payments it ends after, the first included: 2 to 120. Leave it out to charge until it's cancelled. |
| `memo` | Required. On every payment; the member sees it and approves it. At most **100** characters, on one line, in Western European letters, digits and punctuation (an accented letter counts as 2). A longer one is refused, never cut. |
| `memoInternal` | Optional. Your own reference, such as your customer number. Never shown to the member. At most 255 characters. |
| `tag` | Optional. Your own label to list by (a plan, a campaign). Never shown to the member. At most 50 characters, and it may not start with `pw_`. |
| `expiresAt` | Optional. When the offer can no longer be approved, ISO 8601. Default 1 hour from now, at most 30 days. |

The answer is **201** with the offer:

```json
{
  "id": "md_7Hq2kV9xR4mN3pQs",
  "status": "pending",
  "accountId": "1000007",
  "member": null,
  "widgetId": null,
  "tag": "plan-gold",
  "memo": "Riverside Gym, monthly membership",
  "memoInternal": "customer 4821",
  "currency": "TXG",
  "amount": "25.00",
  "firstAmountTxg": "25.00",
  "maxTxg": "25.00",
  "periodMonths": 1,
  "maxCharges": 12,
  "chargesMade": 0,
  "firstPaymentDate": null,
  "nextDueDate": null,
  "lastPaidAt": null,
  "lastPaidAmountTxg": null,
  "approveUrl": "https://app.txgold.money/ApproveRecurring?AccountId=1000007&Request=639002304000000000",
  "expiresAt": "2026-12-02T16:00:00.000Z",
  "approvedAt": null,
  "cancelledAt": null,
  "cancelMessage": null,
  "createdAt": "2026-12-02T15:00:00.000Z",
  "updatedAt": "2026-12-02T15:00:00.000Z"
}
```

Resending the identical signed request returns the same offer with **200**, so retries are safe
(see [Idempotency](/guides/idempotency)). The terms are fixed once the offer is made: to change
them, withdraw it and make another.

Every role but Device-no-refunds can make and manage memberships. `memoInternal` is returned only
to Admin, Manager and Integration keys.

## Show the approve link

`approveUrl` opens the TxGold app on the offer. Draw it as a QR code for a visitor at a computer,
and make it a button for one already on their phone.

::: warning Whoever opens it first can approve it
An offer is **open**: it names no member, and the first person to approve it becomes the member,
once. Show the link only to the visitor it was made for, keep `expiresAt` as short as your
sign-up flow allows, and withdraw an offer the visitor abandons. When it's approved,
`member.accountId` says who joined, and your `memoInternal` or `tag` says who it was made for.
:::

The link names only your account and the offer. The app reads the terms from TxGold, so an edited
link changes nothing. Members need TxGold app **2.0.4 or later**.

## Wait for the member

Poll the offer every 2 to 3 seconds while your page is showing the QR code:

```http
GET /v1/mandates/{id}
```

and **stop at `expiresAt`** (plus a few seconds). Then act on `status`:

| `status` | What to do |
|---|---|
| `pending` | Keep waiting, until `expiresAt` |
| `active` | Grant the membership. The first payment has been made: `chargesMade` is 1, and `member` says who joined |
| `expired` | Nobody approved it in time. Make a new offer if the visitor is still there |
| `withdrawn` | You withdrew it |

## While it runs

Once it's `active`, TxGold does the rest: each payment on its due date, a receipt to the member,
retries after a failure, and the member's own **Cancel** in the app. See
[Due dates and failures](/guides/recurring-payments#due-dates-and-failures) for the schedule.

| `status` | Meaning | Still paying? |
|---|---|---|
| `active` | Paid up. `nextDueDate` is the next payment | Yes |
| `past_due` | A payment failed. TxGold retries 1, 3 and 7 days later, and the member can pay now in the app. `nextDueDate` is the missed payment's | Yes, once it's paid |
| `cancelled` | The member cancelled it in the app | No |
| `ended` | You ended it | No |
| `completed` | All `maxCharges` payments were made | No |
| `lapsed` | A payment was still unpaid 30 days after its due date | No |

New statuses may be added: treat one you don't know as "not paying". There are no webhooks yet, so
**check your members once a day**, after the day's payments (about 15:00 UTC): list them and
compare each one's `status`, `chargesMade` and `lastPaidAt` with what you have.

```http
GET /v1/mandates?accountId=1000007&status=past_due&tag=plan-gold&limit=50
```

Newest first, paged with `cursor` (see [Conventions](/guides/conventions#lists)). `status` and `tag`
are optional filters. The list includes your pay widgets' memberships too, with their `widgetId`.

### Payments and charges

Every payment of a membership is an ordinary payment to your account. In
[`GET /v1/accounts/{accountId}/transactions`](/guides/accounts#list-transactions) it carries:

| Field | |
|---|---|
| `mandateId` | The membership, `md_...` |
| `mandatePeriod` | Which of its payments it is: 1 is the first, made at sign-up |
| `memo` | The membership's memo |
| `memoInternal` | Your `memoInternal` (Admin, Manager and Integration keys only) |
| `paymentRequestTag` | Your `tag` |

Every attempt, paid or failed, is in the membership's charges, newest first:

```http
GET /v1/mandates/{id}/charges
```

```json
{
  "data": [
    { "periodNumber": 2, "dueDate": "2027-01-02", "attempt": 1, "status": "paid", "amountTxg": "25.00",
      "usdPerTroyOunce": null, "failureReason": null, "paidBy": "schedule", "paymentId": "9188", "createdAt": "2027-01-02T15:00:04Z" },
    { "periodNumber": 1, "dueDate": "2026-12-02", "attempt": 1, "status": "paid", "amountTxg": "25.00",
      "usdPerTroyOunce": null, "failureReason": null, "paidBy": "member", "paymentId": "9120", "createdAt": "2026-12-02T15:00:41Z" }
  ]
}
```

`paidBy` is `member` for the first payment and for the member's **Pay now**, and `schedule` for
TxGold's own. A failed charge has a `failureReason`: `insufficient_balance`,
`daily_send_limit_exceeded`, `member_account_inactive`, `above_max_txg` (a USD plan, see below) or
`other`.

The business portal's **Recurring payments** page shows these memberships too, alongside your widgets'.

## Withdraw or end one

```http
POST /v1/mandates/{id}/cancel
{ "message": "Our dues are changing; please join again at the new rate." }
```

On a `pending` offer it **withdraws** it: nobody can approve it any more. On an `active` or
`past_due` membership it **ends** it: no further payments are taken, not even one due today, and the
member is told, with your `message` if you give one (at most 255 characters; the body is optional).
It can't be undone: the member joins again with a new offer. Payments already made aren't refunded
automatically; [refund one](/guides/payments) as you refund any payment.

Cancelling one that has already finished (expired, withdrawn, cancelled, ended, completed or lapsed)
is [`mandate_ended`](/errors/mandate_ended).

## Plans in US dollars

With `"currency": "USD"`, `amount` is in dollars, and each payment is converted to TxGold at the
gold price when it's taken, so the TxGold amount moves with the price.

- **The first payment** is converted when you make the offer, and that TxGold amount is what the
  member approves and pays: `firstAmountTxg`.
- **The ceiling:** the member also approves `maxTxg`, the most TxGold any one payment may be. By
  default it's the first payment plus 25%; you may set it from the first payment to twice it. If
  the gold price falls so far that the dollar amount would be more TxGold than that, the payment
  fails with `above_max_txg` rather than charge more than they agreed to.
- **A short offer:** because the first payment's price is fixed when the offer is made, a USD offer
  lasts 15 minutes by default, and at most 60.
- **No current price:** when TxGold's gold price is more than 6 hours old, a USD offer is refused
  with [`rate_unavailable`](/errors/rate_unavailable) (503). Try again later.

## Errors

| Code | When |
|---|---|
| [`invalid_request`](/errors/invalid_request) | A field broke a rule above: `errors` names each one. Also an unknown field |
| [`not_found`](/errors/not_found) | The account, or the membership, isn't one your key can see |
| [`forbidden`](/errors/forbidden) | Your key's role can't do this |
| [`duplicate_request`](/errors/duplicate_request) | The timestamp was already used for a different request |
| [`mandate_ended`](/errors/mandate_ended) | Cancelling one that has already finished |
| [`rate_unavailable`](/errors/rate_unavailable) | A USD offer with no current gold price |

## With an SDK

From SDK 0.4.0:

::: code-group

```js [JavaScript]
// On your server, when the visitor picks a plan
const offer = await client.mandates.create({
  accountId, amount: '25.00', periodMonths: 1, maxCharges: 12,
  memo: 'Riverside Gym, monthly membership', memoInternal: `customer ${customerId}`, tag: 'plan-gold',
});
// ... send offer.approveUrl to the page, which shows it as a QR code ...

let current = offer;
const deadline = Date.parse(offer.expiresAt) + 5_000;
while (current.status === 'pending' && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 3_000));
  current = await client.mandates.get(offer.id);
}
if (current.status !== 'active') {
  if (current.status === 'pending') await client.mandates.cancel(offer.id); // give up: withdraw it
  throw new Error(`Membership ${offer.id} is ${current.status}`);
}
// ... grant the membership to current.member ...

// Later, once a day
for await (const m of client.mandates.listAll(accountId, { status: 'past_due' })) console.log(m.id, m.nextDueDate);

// End one
await client.mandates.cancel(offer.id, 'Our dues are changing; please join again at the new rate.');
```

```python [Python]
# On your server, when the visitor picks a plan
offer = client.mandates.create(account_id, "25.00", period_months=1, memo="Riverside Gym, monthly membership",
                               max_charges=12, memo_internal=f"customer {customer_id}", tag="plan-gold")
# ... send offer["approveUrl"] to the page, which shows it as a QR code ...

deadline = datetime.fromisoformat(offer["expiresAt"].replace("Z", "+00:00")) + timedelta(seconds=5)
current = offer
while current["status"] == "pending" and datetime.now(timezone.utc) < deadline:
    time.sleep(3)
    current = client.mandates.get(offer["id"])
if current["status"] != "active":
    if current["status"] == "pending":
        client.mandates.cancel(offer["id"])  # give up: withdraw it
    raise RuntimeError(f"Membership {offer['id']} is {current['status']}")
# ... grant the membership to current["member"] ...

# Later, once a day
for m in client.mandates.list_all(account_id, status="past_due"):
    print(m["id"], m["nextDueDate"])

# End one
client.mandates.cancel(offer["id"], "Our dues are changing; please join again at the new rate.")
```

```csharp [C#]
// On your server, when the visitor picks a plan
var offer = await client.Mandates.CreateAsync(new MandateCreate
{
    AccountId = accountId, Amount = 25m, PeriodMonths = 1, MaxCharges = 12,
    Memo = "Riverside Gym, monthly membership", MemoInternal = $"customer {customerId}", Tag = "plan-gold",
});
// ... send offer.ApproveUrl to the page, which shows it as a QR code ...

var current = offer;
var deadline = offer.ExpiresAt!.Value.AddSeconds(5);
while (current.Status == "pending" && DateTimeOffset.UtcNow < deadline)
{
    await Task.Delay(3000);
    current = await client.Mandates.GetAsync(offer.Id);
}
if (current.Status != "active")
{
    if (current.Status == "pending") await client.Mandates.CancelAsync(offer.Id); // give up: withdraw it
    throw new InvalidOperationException($"Membership {offer.Id} is {current.Status}");
}
// ... grant the membership to current.Member ...

// Later, once a day
await foreach (var m in client.Mandates.ListAllAsync(accountId, status: "past_due"))
    Console.WriteLine($"{m.Id} {m.NextDueDate}");

// End one
await client.Mandates.CancelAsync(offer.Id, "Our dues are changing; please join again at the new rate.");
```

:::

## In the Sandbox

In the Sandbox, `approveUrl` is always `null`: the real TxGold app can't see Sandbox offers. Have a
demo customer approve the offer instead:

```http
POST /v1/sandbox/mandates/{id}/approve
```

Leave the body out for your first demo customer, or name one with
`{ "payerAccountId": "1000004" }`. They're topped up first if short, then approve exactly as in the
app: the first payment is made and the membership is `active`.

To see a renewal without waiting a month, take the next payment now:

```http
POST /v1/sandbox/mandates/{id}/charge-now
```

The answer says what happened: `outcome` (`paid`, `failed`, `ended`, `no_rate` or `skipped`),
`periodNumber`, `paymentId` or `failureReason`, and the membership. With
`{ "emptyCustomerFirst": true }`, the demo customer first pays its balance back, so the charge fails
and the membership goes `past_due`. The plan's real due dates don't move.

SDKs: `sandbox.approveMandate` / `sandbox.approve_mandate` / `Sandbox.ApproveMandateAsync`, and
`sandbox.chargeNow` / `sandbox.charge_now` / `Sandbox.ChargeNowAsync`. See
[The Sandbox](/sandbox#simulating-recurring-payments).

The Sandbox's gold price may be stale, so a USD offer there may be refused with
[`rate_unavailable`](/errors/rate_unavailable).

## Limits

- **Open offers only.** An offer can't be addressed to a particular TxGold account yet: show its
  link only to the visitor it's for.
- **No changes after the offer.** An existing member's price can't be changed. To move members to
  a new price, end their memberships with a message asking them to join again.
- **No webhooks yet.** Poll, as above.
- **Month, quarter or year,** one amount per plan, no trial periods or set-up fees.

Offering memberships comes with duties toward your members, such as stating the terms clearly and
making cancelling easy: see [Your obligations](/guides/recurring-payments#your-obligations) and the
[Organization Terms](https://txgold.money/organization-terms).
