# Lanes and screens

A **lane** is a place where your business takes payments: a register, a ballpark gate, a table, a
food truck's window. Each lane has its own QR code. Payments made from it land in your account as
usual, marked with the lane, so you can see which gate took what.

A **screen** is any browser, such as a tablet on a stand at the gate, that shows the payments
landing on its lanes as they arrive. The person at the gate sees "✓ Paid · K7Q · $10.00" without
holding your phone or your password.

A lane is a label, not an account. It has no balance of its own, and the money always lands in
your business's account. Only business and charity accounts have lanes.

## Set up lanes

In the [business portal](https://business.txgold.money), an Admin opens **Lanes**:

1. **Add a lane** for each place that takes payments: "Gate 1", "Register 2", "Table 12". It gets
   the next free number. A number is never reused, so a sign printed for an old lane can't start
   paying a new one.
2. **Sign** opens a printable sign with your business's name, the lane's name, its QR code and its
   number, such as `1000036-00001`. Print it and put it where customers pay. **Copy link** gives
   you the link inside the QR code, to put on a sign of your own.
3. **Deactivate** a lane you no longer use. It keeps its history, and you can reactivate it. A
   payment made from an inactive lane's sign still reaches your account, with no lane.

## How a payment gets its lane

There are three ways, and they can be mixed:

| | What the customer does | Amount |
|---|---|---|
| **The lane's QR code** | Scans the sign, types the amount, pays. | The payer chooses. Add `&Amt=12.50` to the link to suggest one. |
| **An open request on a lane** | Scans a QR that you made for this sale. | Fixed: what you asked for. |
| **The lane monitor's QR** | Scans the QR on the gate's screen, which can carry an amount typed at the gate. | A suggestion, as on a sign. |

A lane's link is your account's payment link with the lane added:

```
https://app.txgold.money/RequestPayment?AccountId=1000036&AccountName=AcmeBallpark&Lane=00001
```

The TxGold app shows the payer which lane they're paying ("Acme Ballpark · Gate 1") before they
pay.

**A lane is never a reason to refuse a payment.** A link with a lane you don't have, or an inactive
one, pays your account with no lane. Anyone can edit a link, so treat a sign's lane as a label, not
as proof. When the amount must be exact, use an [open request](/guides/payment-requests#open-requests)
on the lane: its lane and amount are the ones you stored, whatever the link says.

## Screens

A screen shows the payments on its lanes, live, and the lane's QR code for customers to scan.
It's a web page, so any tablet, phone or computer with a browser will do.

### Add a screen

1. In the portal, open **Lanes → Screens → Add screen**. Give it a name ("Gate 1 tablet"), choose
   its lanes (up to 20: a manager's screen can watch gates 1 to 4), and how long it stays signed in.
2. The portal shows a code such as `K7QM-4ZP2-9WXR`, **once**. **Copy to send** copies a message
   with the code and the address, ready to text to the person at the gate.
3. On the tablet, open **business.txgold.money/lane** and type the code within 15 minutes.
   Capitals, dashes and spaces don't matter. The portal shows when the screen has signed in.

The code works once. If it's lost or has expired, click **New code** on the screen's row: it's the same
screen, with the same name and lanes.

### How long a screen stays signed in

| Choice | For |
|---|---|
| 12 hours (the default) | A shift |
| 24 hours | A day |
| 7 days | A week of events |
| 30 days | A fixed counter screen |

The portal's **Screens** list shows each screen's lanes, whether it's signed in, when it was last
seen, and when it signs out. A signed-in screen checks in about once a minute, so "Last seen 2 min
ago" means it's there; **Refresh** reads the list again. **Sign out** ends a screen at once; the
tablet then says "Signed out: ask your manager for a new code". The tablet's own **Sign out** button
signs it out too, and the list says "Signed out on the screen".

### Change, sign in again, or delete a screen

- **Edit** renames a screen or changes its lanes. A signed-in screen shows the change within a
  minute, with no new code. A new session length applies from the screen's next code.
- **New code** signs the same screen in again: after a closed tab, on a new tablet, or once it has
  expired or been signed out. A signed-in screen keeps working until the code is used; then the
  browser that used it takes over and the old one is signed out.
- **Delete** signs a screen out and removes it from the list.

### What a screen shows

- **The lane's QR code**, large, with an amount box: type an amount and the QR code asks for it.
  With several lanes, tabs choose which.
- **The payments** on its lanes, newest first: the time, the amount (in dollars at that moment's
  gold price, and in TxGold), the lane, the payer's memo, and the **confirmation code**. A refunded
  payment is struck through.
- **"✓ Paid"** in place of the QR code for a few seconds when a payment lands, so a customer facing
  the tablet sees it went through.

A screen checks for payments every few seconds and keeps the tablet awake where the browser allows.

### What a screen can't do

A screen can't see your balance, who paid, your other lanes or your other transactions, and it
can't pay, refund or make requests. Its key works only for its lanes. A lost tablet shows amounts on
its lanes until you sign it out, and nothing else.

## The confirmation code

At a busy gate, three people pay $10 within a minute. The **confirmation code**, three letters and
digits such as `R88`, tells them apart. The screen shows it beside each payment, and the payer's
receipt in the TxGold app shows the same code, large. The attendant asks to see it.

The code isn't unique: it only needs to tell apart the few payments on a screen at one time. An old
receipt's screenshot shows an old code, which won't match a new payment.

## End of shift

The portal's **Transactions** page shows each payment's lane. Choose a lane to see only its
payments, or **Totals by lane** for each lane's count, amount received, refunds and net for the
dates you choose. The CSV download has **Lane** and **Lane number** columns.

## With the API

Lanes are set up in the portal. The API reads them and carries them on payments:

- **`GET /v1/lanes?accountId=`** lists your lanes, inactive ones included, each with its
  `number`, `displayNumber`, `name`, `isActive` and `paymentUrl`. Draw `paymentUrl` as a QR code to
  print your own signs. Every role but Device-no-refunds may list them.
- **`lane`** on [`POST /v1/payment-requests`](/guides/payment-requests): one of your active lane
  numbers. The request's `paymentUrl` carries it, and paying the request lands on it. A lane you
  don't have, or an inactive one, is [`invalid_request`](/errors/invalid_request).
- **`lane`** on [`POST /v1/payments`](/guides/payments): the **payee's** lane, as a scanned sign
  would send it. Like a sign's lane, it's a label: an unknown or inactive one pays with no lane.
- **`lane`** on responses: payment requests, payments and [transactions](/guides/accounts) have
  `lane: { number, name }` on a payment you received on a lane, and `null` otherwise. The Device
  roles get `null`.

```json
{
  "number": 1,
  "displayNumber": "1000036-00001",
  "name": "Gate 1",
  "isActive": true,
  "paymentUrl": "https://app.txgold.money/RequestPayment?AccountId=1000036&AccountName=AcmeBallpark&Lane=00001"
}
```

From SDK 0.4.0:

::: code-group

```js [JavaScript]
const lanes = await client.lanes.list(accountId);
const gate = lanes.find((l) => l.isActive && l.name === 'Gate 1');
const request = await client.paymentRequests.create({ accountId, amount: '12.50', memo: 'Parking', lane: gate.number });
```

```python [Python]
lanes = client.lanes.list(account_id)
gate = next(lane for lane in lanes if lane["isActive"] and lane["name"] == "Gate 1")
request = client.payment_requests.create(account_id, amount="12.50", memo="Parking", lane=gate["number"])
```

```csharp [C#]
var lanes = await client.Lanes.ListAsync(accountId);
var gate = lanes.First(l => l.IsActive && l.Name == "Gate 1");
var request = await client.PaymentRequests.CreateAsync(new PaymentRequestCreate { AccountId = accountId, Amount = 12.50m, Memo = "Parking", Lane = gate.Number });
```

:::

## Limits

| | |
|---|---|
| Lanes per business | 500 ([`lane_limit`](/errors/lane_limit)) |
| Lane numbers | 1 to 99999, never reused |
| Lane names | 1 to 50 characters |
| Lanes per screen | 1 to 20 |
| Screens signed in or waiting for a code | 200 per business ([`lane_screen_limit`](/errors/lane_screen_limit)) |
| A screen's code | One use, 15 minutes |

## In the Sandbox

Lanes and screens work the same way. Make an open request on a lane and pay it with
`POST /v1/sandbox/payment-requests/{id}/pay`: it shows up on the lane's screen and in the portal's
lane totals. See [The Sandbox](/sandbox).

## Coming later

- A kiosk with no keyboard that shows a code for an Admin to approve, the way you pair a TV.
- Screens that can make requests, for a waiter's handheld.
- Watching a lane in the TxGold app, for employees.
- Webhooks by lane.
- Typing a lane's number into the TxGold app by hand.
