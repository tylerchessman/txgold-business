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
