"""The API's resources, as returned: plain dicts with these keys.

Every amount is a decimal string such as "12.50" (use ``Decimal(payment["amount"])`` for
arithmetic, never ``float``), every id is a string, and every time an ISO 8601 UTC string.
"""

from __future__ import annotations

from typing import Generic, List, Optional, TypedDict, TypeVar

T = TypeVar("T")


class Account(TypedDict):
    id: str
    accountName: Optional[str]
    displayName: Optional[str]
    type: str
    tier: Optional[int]
    active: bool
    #: None unless the key's role may see the balance (Admin, Manager, Integration).
    balance: Optional[str]


class AccountLookup(TypedDict):
    id: str
    accountName: str
    displayName: Optional[str]
    type: str


class Counterparty(TypedDict):
    accountId: str
    accountName: Optional[str]
    displayName: Optional[str]
    type: Optional[str]


class PaymentLane(TypedDict):
    """A business's payment lane (a till, a door, a stall), as it shows on a payment."""

    number: int
    name: Optional[str]


class AccountTransaction(TypedDict):
    id: str
    direction: str
    amount: str
    fee: Optional[str]
    counterparty: Optional[Counterparty]
    memo: Optional[str]
    memoInternal: Optional[str]
    createdAt: str
    paymentRequestId: Optional[str]
    #: On a credit that paid one of your payment requests: that request's tag. For a pay widget,
    #: the widget's id.
    paymentRequestTag: Optional[str]
    #: On a recurring payment's charge: the recurring payment (md_...).
    mandateId: Optional[str]
    #: With mandateId: which payment of the plan this is, 1 being the first.
    mandatePeriod: Optional[int]
    #: The lane the payment landed on. None when none.
    lane: Optional[PaymentLane]
    refundOf: Optional[str]
    refundId: Optional[str]
    balanceAfter: Optional[str]
    estimatedUsdValue: Optional[str]
    actualUsdValue: Optional[str]
    usdPerTroyOunce: Optional[str]  # the gold price, USD per troy ounce, behind estimatedUsdValue


class Payment(TypedDict):
    id: str
    accountId: str
    destinationAccountId: str
    direction: str
    amount: str
    fee: Optional[str]
    memo: Optional[str]
    memoInternal: Optional[str]
    createdAt: str
    paymentRequestId: Optional[str]
    #: When the payment paid one of your payment requests: that request's tag.
    paymentRequestTag: Optional[str]
    #: The hold whose capture made this payment.
    holdId: Optional[str]
    #: The lane the payment landed on. None when none.
    lane: Optional[PaymentLane]
    refundOf: Optional[str]
    refundId: Optional[str]
    refundedAmount: Optional[str]
    balanceAfter: Optional[str]


class PaymentRequest(TypedDict):
    id: str
    status: str
    accountId: str
    #: None for an open request until it is paid (then the account that paid it), and always None
    #: when the request named its payer by handle.
    payerAccountId: Optional[str]
    #: True for an open request: no payer named, payable once by anyone with its paymentUrl.
    isOpen: bool
    amount: str
    memo: Optional[str]
    memoInternal: Optional[str]
    #: Your own label (a till, a device, a campaign), never shown to the payer.
    tag: Optional[str]
    #: The lane the request was made for. None when none.
    lane: Optional[PaymentLane]
    createdAt: str
    expiresAt: str
    statusChangedAt: Optional[str]
    paymentId: Optional[str]
    #: An open request's link: opens the TxGold app on the request. Share it or draw it as a QR code.
    #: None for a request to a named payer.
    paymentUrl: Optional[str]


class Hold(TypedDict):
    id: str
    #: pending, held (approved: charge or release it), captured, released, declined, expired or
    #: cancelled. New values may be added: treat an unknown one as not held.
    status: str
    accountId: str
    #: The customer. None for an open hold until someone approves it.
    payerAccountId: Optional[str]
    #: True for an open hold: no payer named, approvable once by anyone with its holdUrl.
    isOpen: bool
    #: The most you can charge.
    amount: str
    memo: Optional[str]
    memoInternal: Optional[str]
    #: Your own label (a pump, a device), never shown to the customer.
    tag: Optional[str]
    holdMinutes: int
    createdAt: str
    approveBy: str
    heldAt: Optional[str]
    #: Capture or release before this, or the hold expires.
    heldUntil: Optional[str]
    amountCaptured: Optional[str]
    amountReleased: Optional[str]
    paymentId: Optional[str]
    endedAt: Optional[str]
    #: An open hold's link while it is pending: share it, or draw it as a QR code.
    holdUrl: Optional[str]


class Lane(TypedDict):
    """One of a business's lanes (a register, a gate, a table). Lanes are made in the business portal."""

    accountId: str
    #: 1 to 99999. Never reused for another lane.
    number: int
    #: The lane as signs and screens show it, e.g. 1000036-00001.
    displayNumber: str
    name: str
    #: An inactive lane keeps its history, but new payments made to it get no lane.
    isActive: bool
    #: The lane's payment link: draw it as a QR code. Add &Amt=12.50 to fix the amount.
    paymentUrl: str
    createdAt: str
    updatedAt: str


class MandateMember(TypedDict):
    accountId: str
    #: The member's handle, without the leading @.
    accountName: Optional[str]
    displayName: Optional[str]


class Mandate(TypedDict):
    """A recurring payment (a membership, a subscription), or the offer of one until it is approved."""

    #: Such as md_7Hq2kV9xR4mN3pQs. Each payment carries it (mandateId on the account's transactions).
    id: str
    #: An offer: pending, expired or withdrawn (by you). Approved: active, past_due (a charge failed;
    #: TxGold retries), cancelled (by the member), ended (by you, or an account closed), completed or
    #: lapsed. New values may be added.
    status: str
    accountId: str
    #: None for an offer.
    member: Optional[MandateMember]
    #: The pay widget the member signed up through. None for one made by this API.
    widgetId: Optional[str]
    tag: Optional[str]
    memo: str
    memoInternal: Optional[str]
    #: TXG or USD: what amount is in.
    currency: str
    amount: str
    firstAmountTxg: Optional[str]
    maxTxg: str
    #: 1 (monthly), 3 (quarterly) or 12 (yearly).
    periodMonths: int
    #: How many payments it ends after, the first included. None: until cancelled.
    maxCharges: Optional[int]
    chargesMade: int
    #: yyyy-MM-dd (UTC).
    firstPaymentDate: Optional[str]
    #: yyyy-MM-dd (UTC): the next payment, or for a past_due one the missed payment.
    nextDueDate: Optional[str]
    lastPaidAt: Optional[str]
    lastPaidAmountTxg: Optional[str]
    #: While pending: the link that opens the TxGold app on this offer. Draw it as a QR code. None
    #: otherwise, and in the Sandbox (use sandbox.approve_mandate).
    approveUrl: Optional[str]
    expiresAt: Optional[str]
    approvedAt: Optional[str]
    cancelledAt: Optional[str]
    cancelMessage: Optional[str]
    createdAt: str
    updatedAt: str


class MandateCharge(TypedDict):
    """One attempt to charge a recurring payment."""

    #: 1 is the first payment, made at sign-up.
    periodNumber: int
    dueDate: str
    #: 1 on the due date; then TxGold's retries, 1, 3 and 7 days later.
    attempt: int
    #: paid or failed.
    status: str
    amountTxg: Optional[str]
    #: A USD plan's gold price for this charge. None for a TXG plan.
    usdPerTroyOunce: Optional[str]
    #: insufficient_balance, daily_send_limit_exceeded, member_account_inactive, above_max_txg or other.
    failureReason: Optional[str]
    #: schedule or member.
    paidBy: Optional[str]
    paymentId: Optional[str]
    createdAt: str


class SandboxChargeNowResult(TypedDict):
    #: paid, failed (now past_due), ended, no_rate (no current gold price: try later) or skipped.
    outcome: str
    periodNumber: Optional[int]
    paymentId: Optional[str]
    failureReason: Optional[str]
    failureMessage: Optional[str]
    mandate: Mandate


class SandboxDemoCustomer(TypedDict):
    #: Use it as payer_account_id, destination_account_id or the account to fund.
    id: str
    #: Its handle, without the @: usable as payer_handle.
    accountName: str
    displayName: Optional[str]
    balance: str


class HoldCaptureResult(TypedDict):
    hold: Hold
    payment: Payment


class Rate(TypedDict):
    usdPerTxGold: str
    usdPerTroyOunce: str
    asOf: str


class Page(Generic[T]):
    """A page of a list: ``data`` and the ``next_cursor`` to pass for the next page (None on the last)."""

    def __init__(self, data: List[T], next_cursor: Optional[str]) -> None:
        self.data = data
        self.next_cursor = next_cursor

    def __iter__(self):  # type: ignore[no-untyped-def]
        return iter(self.data)

    def __len__(self) -> int:
        return len(self.data)

    def __repr__(self) -> str:
        return f"Page({len(self.data)} items, next_cursor={self.next_cursor!r})"
