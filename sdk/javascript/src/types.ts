/**
 * The API's resources. Every amount is a decimal string such as "12.50" (never a float), every id
 * is a string, and every time is an ISO 8601 UTC string.
 */

export type AccountType = string;
export type Direction = 'debit' | 'credit';
export type PaymentRequestStatus = 'pending' | 'paid' | 'dismissed' | 'cancelled' | 'expired';
/**
 * pending (waiting for the customer), held (approved: charge or release it), captured, released,
 * declined, expired (not approved in time, or held and never charged), cancelled (released while
 * pending). New values may be added: treat an unknown one as not held.
 */
export type HoldStatus = 'pending' | 'held' | 'captured' | 'released' | 'declined' | 'expired' | 'cancelled';

export interface Page<T> {
  data: T[];
  /** Pass as `cursor` for the next page; null on the last page. */
  nextCursor: string | null;
}

export interface Account {
  id: string;
  accountName: string | null;
  displayName: string | null;
  type: AccountType;
  tier: number | null;
  active: boolean;
  /** Null unless the key's role may see the balance (Admin, Manager, Integration). */
  balance: string | null;
}

export interface AccountLookup {
  id: string;
  accountName: string;
  displayName: string | null;
  type: AccountType;
}

export interface Counterparty {
  accountId: string;
  accountName: string | null;
  displayName: string | null;
  type: AccountType | null;
}

/** A business's payment lane (a till, a door, a stall), as it shows on a payment. */
export interface PaymentLane {
  number: number;
  name: string | null;
}

export interface AccountTransaction {
  id: string;
  direction: Direction;
  amount: string;
  fee: string | null;
  counterparty: Counterparty | null;
  memo: string | null;
  memoInternal: string | null;
  createdAt: string;
  paymentRequestId: string | null;
  /** On a credit that paid one of your payment requests: that request's tag. For a pay widget, the widget's id. */
  paymentRequestTag: string | null;
  /** On a recurring payment's charge: the recurring payment (md_...). */
  mandateId: string | null;
  /** With mandateId: which payment of the plan this is, 1 being the first. */
  mandatePeriod: number | null;
  /** The lane the payment landed on. Null when none. */
  lane: PaymentLane | null;
  refundOf: string | null;
  refundId: string | null;
  balanceAfter: string | null;
  estimatedUsdValue: string | null;
  actualUsdValue: string | null;
  /** The gold price, US dollars per troy ounce, behind estimatedUsdValue. Null when that is. */
  usdPerTroyOunce: string | null;
}

export interface Payment {
  id: string;
  accountId: string;
  destinationAccountId: string;
  direction: Direction;
  amount: string;
  fee: string | null;
  memo: string | null;
  memoInternal: string | null;
  createdAt: string;
  paymentRequestId: string | null;
  /** When the payment paid one of your payment requests: that request's tag. */
  paymentRequestTag: string | null;
  /** The hold whose capture made this payment. */
  holdId: string | null;
  /** The lane the payment landed on. Null when none. */
  lane: PaymentLane | null;
  refundOf: string | null;
  refundId: string | null;
  refundedAmount: string | null;
  balanceAfter: string | null;
}

export interface PaymentCreate {
  /** The account paying: one your key acts for. */
  accountId: string;
  /** Required unless paymentRequestId is given. */
  destinationAccountId?: string;
  amount: string;
  memo?: string;
  memoInternal?: string;
  /** Pays this payment request; the amount must match it. */
  paymentRequestId?: string;
  /**
   * The recipient's lane, as its sign's link gives it (Lane=00001): the payment shows on that
   * lane's screens. A lane the recipient doesn't have is ignored, never refused. With
   * paymentRequestId, the request's own lane is used instead.
   */
  lane?: number;
}

export interface RefundCreate {
  /** At most what was paid; leave out to refund the whole payment. */
  amount?: string;
  memo?: string;
  memoInternal?: string;
}

export interface PaymentRequest {
  id: string;
  status: PaymentRequestStatus;
  accountId: string;
  /**
   * The account asked to pay. Null for an open request until it is paid (then the account that
   * paid it), and always null when the request named its payer by payerHandle.
   */
  payerAccountId: string | null;
  /** True for an open request: no payer named, payable once by anyone with its paymentUrl. */
  isOpen: boolean;
  amount: string;
  memo: string | null;
  memoInternal: string | null;
  createdAt: string;
  expiresAt: string;
  statusChangedAt: string | null;
  paymentId: string | null;
  /** Your own label for the request; never shown to the payer. */
  tag: string | null;
  /** The lane the request was made for. Null when none. */
  lane: PaymentLane | null;
  /**
   * An open request's link: opens the TxGold app on this request. Share it, or draw it as a QR
   * code. Null for a request to a named payer.
   */
  paymentUrl: string | null;
}

export interface PaymentRequestCreate {
  /** Your account, which will be paid. */
  accountId: string;
  /**
   * The account asked to pay: its owner gets a push notification. Give this, or payerHandle, or
   * neither for an open request that anyone with its paymentUrl can pay once.
   */
  payerAccountId?: string;
  /**
   * The payer by TxGold handle (a leading @ is ignored), instead of payerAccountId: what a
   * customer types at your checkout. The payer's account id is then never returned.
   */
  payerHandle?: string;
  amount: string;
  /** Shown to the payer. At most 150 characters. */
  memo?: string;
  /** Never shown to the payer. At most 150 characters. */
  memoInternal?: string;
  /**
   * When the request stops being payable. A request to a payer: default and maximum 7 days ahead.
   * An open request: default 30 days, maximum 90.
   */
  expiresAt?: string;
  /** Your own label (a till, a device, a campaign), never shown to the payer. At most 50 characters. */
  tag?: string;
  /**
   * One of your active lanes (GET /v1/lanes), by number: the payment that pays the request lands
   * on that lane, whatever link the payer used, and shows on the lane's screens.
   */
  lane?: number;
}

export interface Hold {
  id: string;
  status: HoldStatus;
  /** Your account, which charges the hold. */
  accountId: string;
  /** The customer. Null for an open hold until someone approves it. */
  payerAccountId: string | null;
  /** True for an open hold: no payer named, approvable once by anyone with its holdUrl. */
  isOpen: boolean;
  /** The most you can charge. */
  amount: string;
  memo: string | null;
  memoInternal: string | null;
  tag: string | null;
  /** How long the hold lasts once approved. */
  holdMinutes: number;
  createdAt: string;
  /** When the request stops being approvable. */
  approveBy: string;
  heldAt: string | null;
  /** Capture or release before this, or the hold expires. */
  heldUntil: string | null;
  amountCaptured: string | null;
  amountReleased: string | null;
  /** The payment a capture made. */
  paymentId: string | null;
  endedAt: string | null;
  /** An open hold's link while it is pending: share it, or draw it as a QR code. */
  holdUrl: string | null;
}

export interface HoldCreate {
  /** Your account, which will charge the hold. */
  accountId: string;
  /**
   * The customer: they get a push notification. Give this, or payerHandle, or neither for an open
   * hold that anyone with its holdUrl can approve once.
   */
  payerAccountId?: string;
  /** The customer by TxGold handle (a leading @ is ignored), instead of payerAccountId. */
  payerHandle?: string;
  /** The most you will charge. */
  amount: string;
  /** Shown to the customer, and the memo of the charge. At most 150 characters. */
  memo?: string;
  /** Never shown to the customer. At most 150 characters. */
  memoInternal?: string;
  /** When the request stops being approvable. Default 10 minutes ahead, at most 24 hours. */
  approveBy?: string;
  /** How long the hold lasts once approved: 1 to 4320 (3 days), default 60. */
  holdMinutes?: number;
  /** Your own label (a pump, a device), never shown to the customer. At most 50 characters. */
  tag?: string;
}

export interface HoldCapture {
  /** What to charge: from 0.01 up to the amount held. The rest is released. */
  amount: string;
  /** The charge's memo. Default: the hold's memo. */
  memo?: string;
}

export interface HoldCaptureResult {
  hold: Hold;
  payment: Payment;
}

export interface SandboxPayRequest {
  /**
   * For an open request: which of your demo customers pays it. Default: your first demo customer.
   * Ignored for a request to a named payer.
   */
  payerAccountId?: string;
}

export interface Rate {
  usdPerTxGold: string;
  usdPerTroyOunce: string;
  asOf: string;
}

/** One of a business's lanes (a register, a gate, a table). Lanes are made in the business portal. */
export interface Lane {
  accountId: string;
  /** 1 to 99999. Never reused for another lane. */
  number: number;
  /** The lane as signs and screens show it, e.g. 1000036-00001. */
  displayNumber: string;
  name: string;
  /** An inactive lane keeps its history, but new payments made to it get no lane. */
  isActive: boolean;
  /** The lane's payment link: draw it as a QR code. Add &Amt=12.50 to fix the amount. */
  paymentUrl: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * An offer: pending, expired or withdrawn (by you). Approved: active, past_due (a charge failed;
 * TxGold retries), cancelled (by the member), ended (by you, or an account closed), completed (all
 * its payments made) or lapsed. New values may be added.
 */
export type MandateStatus =
  | 'pending' | 'expired' | 'withdrawn' | 'active' | 'past_due' | 'cancelled' | 'ended' | 'completed' | 'lapsed';
/** What a recurring payment's amount is in. A USD plan is converted to TxGold at each charge's gold price. */
export type MandateCurrency = 'TXG' | 'USD';

export interface MandateMember {
  accountId: string;
  /** The member's handle, without the leading @. */
  accountName: string | null;
  displayName: string | null;
}

/** A recurring payment (a membership, a subscription), or the offer of one until it is approved. */
export interface Mandate {
  /** Such as md_7Hq2kV9xR4mN3pQs. Each payment carries it (mandateId on the account's transactions). */
  id: string;
  status: MandateStatus;
  /** The account paid. */
  accountId: string;
  /** Null for an offer. */
  member: MandateMember | null;
  /** The pay widget the member signed up through. Null for one made by this API. */
  widgetId: string | null;
  /** Your label. For one made by a pay widget, the widget's id. */
  tag: string | null;
  memo: string;
  memoInternal: string | null;
  currency: MandateCurrency;
  /** What every period costs, in currency. */
  amount: string;
  /** The first payment, in TxGold. */
  firstAmountTxg: string | null;
  /** The most TxGold any one charge may be. */
  maxTxg: string;
  /** 1 (monthly), 3 (quarterly) or 12 (yearly). */
  periodMonths: number;
  /** How many payments it ends after, the first included. Null: until cancelled. */
  maxCharges: number | null;
  chargesMade: number;
  /** yyyy-MM-dd (UTC). Every due date falls on its day of the month, or the month's last day. */
  firstPaymentDate: string | null;
  /** yyyy-MM-dd (UTC): the next payment, or for a past_due one the missed payment. */
  nextDueDate: string | null;
  lastPaidAt: string | null;
  lastPaidAmountTxg: string | null;
  /**
   * While pending: the link that opens the TxGold app on this offer. Draw it as a QR code. Whoever
   * opens it first can approve it, once. Null otherwise, and in the Sandbox (use sandbox.approveMandate).
   */
  approveUrl: string | null;
  /** When the offer can, or could, no longer be approved. */
  expiresAt: string | null;
  approvedAt: string | null;
  cancelledAt: string | null;
  /** The message you gave the member when ending it. */
  cancelMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MandateCreate {
  /** The business or charity account to be paid: one your key is attached to. */
  accountId: string;
  /** Default TXG. */
  currency?: MandateCurrency;
  /** What every period costs, in currency, with at most 2 decimal places. */
  amount: string;
  /** 1 (monthly), 3 (quarterly) or 12 (yearly). */
  periodMonths: 1 | 3 | 12;
  /** How many payments it ends after, the first included: 2 to 120. Leave out for until cancelled. */
  maxCharges?: number;
  /** USD only: the most TxGold any one charge may be. Default: the first payment plus 25%. */
  maxTxg?: string;
  /** On every payment; the member sees and approves it. Required, at most 100 characters. */
  memo: string;
  /** Your own reference, never shown to the member. At most 255 characters. */
  memoInternal?: string;
  /** Your own label to list by, never shown to the member. At most 50 characters; not starting pw_. */
  tag?: string;
  /** When the offer can no longer be approved. TXG: default 1 hour, at most 30 days. USD: default 15 minutes, at most 60. */
  expiresAt?: string;
}

/** One attempt to charge a recurring payment. */
export interface MandateCharge {
  /** Which payment of the plan: 1 is the first, made at sign-up. */
  periodNumber: number;
  /** yyyy-MM-dd (UTC). */
  dueDate: string;
  /** 1 on the due date; then TxGold's retries, 1, 3 and 7 days later. */
  attempt: number;
  status: 'paid' | 'failed';
  amountTxg: string | null;
  /** A USD plan's gold price for this charge. Null for a TXG plan. */
  usdPerTroyOunce: string | null;
  /** insufficient_balance, daily_send_limit_exceeded, member_account_inactive, above_max_txg or other. */
  failureReason: string | null;
  /** schedule (TxGold charged it) or member (the first payment, or the member's Pay now). */
  paidBy: 'schedule' | 'member' | null;
  paymentId: string | null;
  createdAt: string;
}

export interface SandboxChargeNow {
  /** The demo customer first pays its whole balance back, so the charge fails. */
  emptyCustomerFirst?: boolean;
}

export interface SandboxChargeNowResult {
  /** paid, failed (now past_due), ended, no_rate (no current gold price: try later) or skipped (nothing due). */
  outcome: 'paid' | 'failed' | 'ended' | 'no_rate' | 'skipped';
  periodNumber: number | null;
  paymentId: string | null;
  failureReason: string | null;
  failureMessage: string | null;
  mandate: Mandate;
}

/** A demo customer of a Sandbox business: an account that pays and approves on demand. */
export interface SandboxDemoCustomer {
  /** Use it as payerAccountId, destinationAccountId or the account to fund. */
  id: string;
  /** Its handle, without the @: usable as payerHandle. */
  accountName: string;
  displayName: string | null;
  balance: string;
}

/** Per-call options. */
export interface RequestOptions {
  /**
   * The TxG-Timestamp to sign with. Resending a request with the same timestamp (and body) is
   * idempotent: you get the original result instead of a second payment. Leave out for a new one.
   */
  timestamp?: string;
  signal?: AbortSignal;
}
