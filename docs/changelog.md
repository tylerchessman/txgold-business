# Changelog

Dated entries for the API and the SDKs. Additive changes (new fields, routes, error codes and enum
values) can arrive at any time; anything breaking waits for a new major version.

The SDKs are at 0.x. Until 1.0, a minor version (0.3 to 0.4) may change their interface; the entry
for that version says what changed and how to update. Patch versions never do.

## 2026-12-14

- **[Memberships through the API](/guides/memberships-api):** your server
  can offer a membership or subscription with `POST /v1/mandates`, show its `approveUrl`, and poll
  until the member approves. Read, list, see the charges of, and end them with
  `GET /v1/mandates/{id}`, `GET /v1/mandates`, `GET /v1/mandates/{id}/charges` and
  `POST /v1/mandates/{id}/cancel`. The Sandbox approves as a demo customer with
  `POST /v1/sandbox/mandates/{id}/approve`, and takes the next payment with
  `POST /v1/sandbox/mandates/{id}/charge-now`.
- [`mandate_ended`](/errors/mandate_ended) and [`not_pending`](/errors/not_pending) (409) are
  now API errors too, not only the portal's.
- **Agent Skills:** a new `txgold-memberships` skill teaches AI assistants the membership flow.
- **SDKs 0.4.0** add `mandates` (create, get, list, charges, cancel), `lanes.list`, and the
  Sandbox's `approveMandate`, `chargeNow` and `customers`. Payments, payment requests and
  transactions gain `lane`, `paymentRequestTag`, `mandateId`, `mandatePeriod` and `holdId`
  where the API returns them, and payments and payment requests take a `lane`. Nothing existing
  changed, so 0.3 code runs as it is.

## 2026-12-09

- **[Screens](/guides/lanes#change-sign-in-again-or-delete-a-screen):** the portal can now edit a
  screen (name, lanes, session length), give it a **New code** to sign in again with the same name
  and lanes, and delete it. A screen's own **Sign out** button now signs it out on the server, and
  the Screens list says who signed it out and when it was last seen.

## 2026-12-08

- **[Lanes and screens](/guides/lanes):** a lane is a register, gate or table with its own QR code.
  Payments from it land in your account marked with the lane. The business portal's new **Lanes**
  page adds lanes, prints their signs, and signs in **screens**: a tablet at
  `business.txgold.money/lane` that shows the payments landing on its lanes. Each payment has a
  three-character confirmation code, on the screen and on the payer's receipt. The portal's
  **Transactions** page filters by lane and totals each lane for a date range.
- New `GET /v1/lanes`. Payment requests and payments take an optional `lane`, and payment
  requests, payments and transaction history return `lane: { number, name }` on a payment received
  on a lane.
- New portal errors [`lane_limit`](/errors/lane_limit) and
  [`lane_screen_limit`](/errors/lane_screen_limit) (422).

## 2026-11-27

- **[Memberships and monthly giving](/guides/recurring-payments):** a pay widget can now sign
  members up to pay every month, quarter or year (Recurring), or let visitors choose (Both). The
  member approves the plan once in the TxGold app; TxGold takes each payment on its due date. The
  business portal's new **Members** page lists them, ends one with a message to the member, and
  downloads a CSV; a daily email tells your Admins what needs attention. In the Sandbox,
  **Charge now** takes the next payment at once.
- Transaction history has `mandateId` and `mandatePeriod` on each payment of a recurring payment.
- `txgold:paid` from the pay widget carries `mandateId` after a sign-up.
- New portal error [`mandate_ended`](/errors/mandate_ended) (409).

## 2026-11-25

- **[Pay widget](/guides/pay-widget):** a TxGold checkout for any website, with no code and no
  keys. An Admin sets it up on the business portal's new **Widgets** page and pastes a link or an
  `<iframe>`. The portal's new **Transactions** page shows each widget payment with the visitor's
  details, downloads a CSV, and erases details on request.
- On a credit that paid one of your payment requests, `memoInternal` is now that request's
  `memoInternal` (Integration role only), and the new `paymentRequestTag` is its `tag`, in
  transaction history and on payments.
- A payment request's `memoInternal` may be up to 255 characters (was 150).
- New portal error [`widget_limit`](/errors/widget_limit) (422).

## Production opens

- **Production** at `https://api.txgold.money`, with real TxGold and real customers. Sign in to
  the [business portal](https://business.txgold.money) with the TxGold app on an Admin's phone,
  choose **Production**, and create an integration as you did in the Sandbox.
- The Sandbox moves to `https://api-sandbox.txgold.money`. The old Sandbox address keeps working
  for now, but use the new one.
- **SDKs 0.2.0** know both URLs and choose one from the key file's `environment`.
- **[Holds](/guides/holds)** (pay at the pump): `POST /v1/holds` asks a customer to approve a hold on their balance;
  once it is `held`, charge what was used, once, with `POST /v1/holds/{id}/capture`, or release it.
  Poll `GET /v1/holds/{id}` for the customer's answer. The Sandbox approves as a demo customer with
  `POST /v1/sandbox/holds/{id}/approve`.
- **SDKs 0.3.0** add `holds` (create, get, list, capture, release) and the Sandbox's hold approval.
- The OpenAPI document lists both servers.
- **A live demo** at [demo.txgold.money](https://demo.txgold.money): the six
  [ways to get paid](/guides/ways-to-get-paid), each from both sides, with every API call shown.
  Its code is the new `samples/demo-site`.
- **Agent Skills** for AI coding assistants (Claude Code, GitHub Copilot, Claude): they teach the
  assistant to write correct TxGold code. See [Build with an AI assistant](/ai-assistants).

## 2026-11-11

- **Open payment requests:** create a request with no payer and get a `paymentUrl` to share or
  draw as a QR code; anyone with it can pay it, once, for exactly the stored amount. New response
  fields `isOpen` and `paymentUrl`; `payerAccountId` is null until an open request is paid.
- **`payerHandle`:** ask a payer by their TxGold handle instead of their account id.
- **`tag`** on payment requests: your own label, never shown to the payer.
- New error [`payment_request_already_paid`](/errors/payment_request_already_paid) (409).
- Sandbox: `POST /v1/sandbox/payment-requests/{id}/pay` takes an optional `payerAccountId`, the
  demo customer who pays an open request.
- A new guide, [Ways to get paid](/guides/ways-to-get-paid), with five new examples in each
  language.
- **SDKs 0.2.0** with all of the above. The payer is now optional when creating a request;
  existing calls work unchanged.

## 2026-11-06

- **SDKs 0.1.0 (preview)** for JavaScript (`@txgold/business`), Python (`txgold-business`) and
  C# (`TxGold.Business`).
- The OpenAPI document describes amounts as decimal strings, as they've always been sent.
- These docs.

## 2026-11-04

- The **business portal**: phone-approved sign-in, integrations, keys with an expiry you choose.

## 2026-11-02

- The **Sandbox**, with test funding and simulated customer payments.

## 2026-10-30

- `v1`: payments, refunds, payment requests, accounts, transactions, lookup and rates, all signed
  with TXG1.
