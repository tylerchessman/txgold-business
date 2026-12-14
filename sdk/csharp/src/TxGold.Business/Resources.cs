using System;
using System.Collections.Generic;
using System.Globalization;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;

namespace TxGold.Business;

/// <summary>Send, get and refund payments.</summary>
public sealed class PaymentsResource
{
    private readonly TxGoldClient _client;
    internal PaymentsResource(TxGoldClient client) => _client = client;

    /// <summary>
    /// Sends a payment (201), or returns the original one (200) for a resend with the same
    /// <paramref name="timestamp"/>.
    /// </summary>
    public Task<Payment> CreateAsync(PaymentCreate payment, string? timestamp = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Payment>(HttpMethod.Post, "/v1/payments", body: payment, timestamp: timestamp, cancellationToken: cancellationToken);

    /// <summary>One payment, seen from <paramref name="accountId"/> (the payer or the payee).</summary>
    public Task<Payment> GetAsync(string paymentId, string accountId, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Payment>(HttpMethod.Get, $"/v1/payments/{Segment(paymentId)}",
            new[] { Pair("accountId", accountId) }, cancellationToken: cancellationToken);

    /// <summary>Refunds a payment your account received, in whole or in part.</summary>
    public Task<Payment> RefundAsync(string paymentId, RefundCreate? refund = null, string? timestamp = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Payment>(HttpMethod.Post, $"/v1/payments/{Segment(paymentId)}/refunds",
            body: refund ?? new RefundCreate(), timestamp: timestamp, cancellationToken: cancellationToken);

    internal static string Segment(string value) => Uri.EscapeDataString(value);
    internal static KeyValuePair<string, string?> Pair(string name, string? value) => new(name, value);
}

/// <summary>Ask other accounts to pay you.</summary>
public sealed class PaymentRequestsResource
{
    private readonly TxGoldClient _client;
    internal PaymentRequestsResource(TxGoldClient client) => _client = client;

    /// <summary>
    /// Asks the payer to pay your account, or with no payer named, makes an open request whose
    /// <see cref="PaymentRequest.PaymentUrl"/> anyone can pay once.
    /// </summary>
    public Task<PaymentRequest> CreateAsync(PaymentRequestCreate request, string? timestamp = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<PaymentRequest>(HttpMethod.Post, "/v1/payment-requests", body: request, timestamp: timestamp, cancellationToken: cancellationToken);

    /// <summary>One request.</summary>
    public Task<PaymentRequest> GetAsync(string requestId, CancellationToken cancellationToken = default) =>
        _client.SendAsync<PaymentRequest>(HttpMethod.Get, $"/v1/payment-requests/{PaymentsResource.Segment(requestId)}", cancellationToken: cancellationToken);

    /// <summary>A page of requests. <paramref name="status"/>: pending, paid, dismissed, cancelled or expired.</summary>
    public Task<Page<PaymentRequest>> ListAsync(string accountId, string? status = null, int? limit = null, string? cursor = null,
        CancellationToken cancellationToken = default) =>
        _client.SendAsync<Page<PaymentRequest>>(HttpMethod.Get, "/v1/payment-requests", new[]
        {
            PaymentsResource.Pair("accountId", accountId),
            PaymentsResource.Pair("status", status),
            PaymentsResource.Pair("limit", limit?.ToString(CultureInfo.InvariantCulture)),
            PaymentsResource.Pair("cursor", cursor),
        }, cancellationToken: cancellationToken);

    /// <summary>Every request, across pages.</summary>
    public IAsyncEnumerable<PaymentRequest> ListAllAsync(string accountId, string? status = null, int? limit = null,
        CancellationToken cancellationToken = default) =>
        _client.PaginateAsync(cursor => ListAsync(accountId, status, limit, cursor, cancellationToken), cancellationToken);

    /// <summary>Withdraws a pending request.</summary>
    public Task<PaymentRequest> CancelAsync(string requestId, CancellationToken cancellationToken = default) =>
        _client.SendAsync<PaymentRequest>(HttpMethod.Post, $"/v1/payment-requests/{PaymentsResource.Segment(requestId)}/cancel",
            cancellationToken: cancellationToken);
}

/// <summary>
/// Hold an amount on a customer's balance, then charge what was used (pay at the pump). The customer approves
/// on their phone, so wait for <c>held</c> (poll <see cref="GetAsync"/>) before starting the service.
/// </summary>
public sealed class HoldsResource
{
    private readonly TxGoldClient _client;
    internal HoldsResource(TxGoldClient client) => _client = client;

    /// <summary>
    /// Asks a customer to approve a hold, or with no customer named, makes an open hold whose
    /// <see cref="Hold.HoldUrl"/> anyone can approve once. Nothing is reserved until they approve.
    /// </summary>
    public Task<Hold> CreateAsync(HoldCreate hold, string? timestamp = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Hold>(HttpMethod.Post, "/v1/holds", body: hold, timestamp: timestamp, cancellationToken: cancellationToken);

    /// <summary>One hold.</summary>
    public Task<Hold> GetAsync(string holdId, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Hold>(HttpMethod.Get, $"/v1/holds/{PaymentsResource.Segment(holdId)}", cancellationToken: cancellationToken);

    /// <summary>A page of holds, optionally only one <paramref name="status"/> or <paramref name="tag"/>.</summary>
    public Task<Page<Hold>> ListAsync(string accountId, string? status = null, string? tag = null, int? limit = null, string? cursor = null,
        CancellationToken cancellationToken = default) =>
        _client.SendAsync<Page<Hold>>(HttpMethod.Get, "/v1/holds", new[]
        {
            PaymentsResource.Pair("accountId", accountId),
            PaymentsResource.Pair("status", status),
            PaymentsResource.Pair("tag", tag),
            PaymentsResource.Pair("limit", limit?.ToString(CultureInfo.InvariantCulture)),
            PaymentsResource.Pair("cursor", cursor),
        }, cancellationToken: cancellationToken);

    /// <summary>Every hold, across pages.</summary>
    public IAsyncEnumerable<Hold> ListAllAsync(string accountId, string? status = null, string? tag = null, int? limit = null,
        CancellationToken cancellationToken = default) =>
        _client.PaginateAsync(cursor => ListAsync(accountId, status, tag, limit, cursor, cancellationToken), cancellationToken);

    /// <summary>
    /// Charges a held hold, once: from 0.01 up to the amount held. The rest goes back to the customer at once.
    /// </summary>
    public Task<HoldCaptureResult> CaptureAsync(string holdId, HoldCapture capture, string? timestamp = null,
        CancellationToken cancellationToken = default) =>
        _client.SendAsync<HoldCaptureResult>(HttpMethod.Post, $"/v1/holds/{PaymentsResource.Segment(holdId)}/capture",
            body: capture, timestamp: timestamp, cancellationToken: cancellationToken);

    /// <summary>Charges nothing: releases a held hold, or cancels a pending request.</summary>
    public Task<Hold> ReleaseAsync(string holdId, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Hold>(HttpMethod.Post, $"/v1/holds/{PaymentsResource.Segment(holdId)}/release", cancellationToken: cancellationToken);
}

/// <summary>
/// Recurring payments (memberships, subscriptions). You make an offer; the customer approves it in the TxGold app,
/// which makes the first payment; TxGold then charges each period on its due date.
/// </summary>
public sealed class MandatesResource
{
    private readonly TxGoldClient _client;
    internal MandatesResource(TxGoldClient client) => _client = client;

    /// <summary>
    /// Offers a recurring payment. Show its <see cref="Mandate.ApproveUrl"/> to the customer as a QR code or a
    /// button, then poll <see cref="GetAsync"/> until its status is active. Every term is fixed: to change one,
    /// cancel it and make another.
    /// </summary>
    public Task<Mandate> CreateAsync(MandateCreate mandate, string? timestamp = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Mandate>(HttpMethod.Post, "/v1/mandates", body: mandate, timestamp: timestamp, cancellationToken: cancellationToken);

    /// <summary>An offer, or a recurring payment once approved.</summary>
    public Task<Mandate> GetAsync(string mandateId, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Mandate>(HttpMethod.Get, $"/v1/mandates/{PaymentsResource.Segment(mandateId)}", cancellationToken: cancellationToken);

    /// <summary>
    /// A page of an account's recurring payments and offers, newest first, including those made by its pay
    /// widgets; optionally only one <paramref name="status"/> or <paramref name="tag"/>.
    /// </summary>
    public Task<Page<Mandate>> ListAsync(string accountId, string? status = null, string? tag = null, int? limit = null, string? cursor = null,
        CancellationToken cancellationToken = default) =>
        _client.SendAsync<Page<Mandate>>(HttpMethod.Get, "/v1/mandates", new[]
        {
            PaymentsResource.Pair("accountId", accountId),
            PaymentsResource.Pair("status", status),
            PaymentsResource.Pair("tag", tag),
            PaymentsResource.Pair("limit", limit?.ToString(CultureInfo.InvariantCulture)),
            PaymentsResource.Pair("cursor", cursor),
        }, cancellationToken: cancellationToken);

    /// <summary>Every recurring payment, across pages.</summary>
    public IAsyncEnumerable<Mandate> ListAllAsync(string accountId, string? status = null, string? tag = null, int? limit = null,
        CancellationToken cancellationToken = default) =>
        _client.PaginateAsync(cursor => ListAsync(accountId, status, tag, limit, cursor, cancellationToken), cancellationToken);

    /// <summary>Every attempt to charge it, newest first: the payments, and the charges that failed and why.</summary>
    public async Task<IReadOnlyList<MandateCharge>> ChargesAsync(string mandateId, CancellationToken cancellationToken = default) =>
        (await _client.SendAsync<DataList<MandateCharge>>(HttpMethod.Get, $"/v1/mandates/{PaymentsResource.Segment(mandateId)}/charges",
            cancellationToken: cancellationToken).ConfigureAwait(false)).Data;

    /// <summary>
    /// Withdraws a pending offer, or ends a running recurring payment: no further payments are taken. The member
    /// gets a push, with <paramref name="message"/> if given (up to 255 characters). It can't be undone, and payments
    /// already made aren't refunded.
    /// </summary>
    public Task<Mandate> CancelAsync(string mandateId, string? message = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Mandate>(HttpMethod.Post, $"/v1/mandates/{PaymentsResource.Segment(mandateId)}/cancel",
            body: string.IsNullOrEmpty(message) ? null : new CancelBody { Message = message }, cancellationToken: cancellationToken);

    private sealed class CancelBody
    {
        public string? Message { get; init; }
    }
}

/// <summary>A business's lanes (a register, a gate, a table). They are made in the business portal.</summary>
public sealed class LanesResource
{
    private readonly TxGoldClient _client;
    internal LanesResource(TxGoldClient client) => _client = client;

    /// <summary>Every lane of the account, inactive ones included, each with its payment link.</summary>
    public async Task<IReadOnlyList<Lane>> ListAsync(string accountId, CancellationToken cancellationToken = default) =>
        (await _client.SendAsync<DataList<Lane>>(HttpMethod.Get, "/v1/lanes",
            new[] { PaymentsResource.Pair("accountId", accountId) }, cancellationToken: cancellationToken).ConfigureAwait(false)).Data;
}

/// <summary>A list the API wraps as { "data": [...] }, unpaged.</summary>
internal sealed record DataList<T>(IReadOnlyList<T> Data);

/// <summary>Your accounts, their history, and business lookup.</summary>
public sealed class AccountsResource
{
    private readonly TxGoldClient _client;
    internal AccountsResource(TxGoldClient client) => _client = client;

    /// <summary>One account your key acts for.</summary>
    public Task<Account> GetAsync(string accountId, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Account>(HttpMethod.Get, $"/v1/accounts/{PaymentsResource.Segment(accountId)}", cancellationToken: cancellationToken);

    /// <summary>
    /// A page of transactions, newest first. <paramref name="from"/> inclusive, <paramref name="to"/> exclusive.
    /// </summary>
    public Task<Page<AccountTransaction>> TransactionsAsync(string accountId, DateTimeOffset? from = null, DateTimeOffset? to = null,
        int? limit = null, string? cursor = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Page<AccountTransaction>>(HttpMethod.Get, $"/v1/accounts/{PaymentsResource.Segment(accountId)}/transactions", new[]
        {
            PaymentsResource.Pair("from", Iso(from)),
            PaymentsResource.Pair("to", Iso(to)),
            PaymentsResource.Pair("limit", limit?.ToString(CultureInfo.InvariantCulture)),
            PaymentsResource.Pair("cursor", cursor),
        }, cancellationToken: cancellationToken);

    /// <summary>Every transaction in the range, across pages.</summary>
    public IAsyncEnumerable<AccountTransaction> TransactionsAllAsync(string accountId, DateTimeOffset? from = null, DateTimeOffset? to = null,
        int? limit = null, CancellationToken cancellationToken = default) =>
        _client.PaginateAsync(cursor => TransactionsAsync(accountId, from, to, limit, cursor, cancellationToken), cancellationToken);

    /// <summary>A business or charity by its handle, with or without the @.</summary>
    public Task<AccountLookup> LookupAsync(string accountName, CancellationToken cancellationToken = default) =>
        _client.SendAsync<AccountLookup>(HttpMethod.Get, "/v1/accounts/lookup",
            new[] { PaymentsResource.Pair("accountName", accountName) }, cancellationToken: cancellationToken);

    private static string? Iso(DateTimeOffset? value) =>
        value?.ToUniversalTime().ToString("yyyy'-'MM'-'dd'T'HH':'mm':'ss'.'fff'Z'", CultureInfo.InvariantCulture);
}

/// <summary>The TxGold rate.</summary>
public sealed class RatesResource
{
    private readonly TxGoldClient _client;
    internal RatesResource(TxGoldClient client) => _client = client;

    /// <summary>The current TxGold rate.</summary>
    public Task<Rate> GetAsync(CancellationToken cancellationToken = default) =>
        _client.SendAsync<Rate>(HttpMethod.Get, "/v1/rates", cancellationToken: cancellationToken);
}

/// <summary>Sandbox-only helpers. They return 404 in production.</summary>
public sealed class SandboxResource
{
    private readonly TxGoldClient _client;
    internal SandboxResource(TxGoldClient client) => _client = client;

    /// <summary>Adds test TxGold to one of your accounts, or one of its demo customers.</summary>
    public Task<Payment> FundAsync(string accountId, decimal amount, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Payment>(HttpMethod.Post, $"/v1/sandbox/accounts/{PaymentsResource.Segment(accountId)}/fund",
            body: new FundBody { Amount = amount }, cancellationToken: cancellationToken);

    /// <summary>
    /// Has the demo customer a pending request was sent to pay it, as they would in the app. An open request
    /// is paid by your first demo customer.
    /// </summary>
    public Task<Payment> PayRequestAsync(string requestId, CancellationToken cancellationToken = default) =>
        PayRequestAsync(requestId, null, cancellationToken);

    /// <summary>
    /// Has a demo customer pay a pending request, as they would in the app. <paramref name="payerAccountId"/>
    /// picks which of your demo customers pays an open request (null: your first); it is ignored for a request
    /// to a named payer.
    /// </summary>
    public Task<Payment> PayRequestAsync(string requestId, string? payerAccountId, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Payment>(HttpMethod.Post, $"/v1/sandbox/payment-requests/{PaymentsResource.Segment(requestId)}/pay",
            // No body at all unless a payer is named; the signature covers the (empty) body as sent
            body: payerAccountId is null ? null : new PayBody { PayerAccountId = payerAccountId },
            cancellationToken: cancellationToken);

    /// <summary>
    /// Has a demo customer approve a pending hold, as they would in the app. <paramref name="payerAccountId"/>
    /// picks which of your demo customers approves an open hold (null: your first); it is ignored for a hold to
    /// a named payer.
    /// </summary>
    public Task<Hold> ApproveHoldAsync(string holdId, string? payerAccountId = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Hold>(HttpMethod.Post, $"/v1/sandbox/holds/{PaymentsResource.Segment(holdId)}/approve",
            body: payerAccountId is null ? null : new PayBody { PayerAccountId = payerAccountId },
            cancellationToken: cancellationToken);

    /// <summary>
    /// Has a demo customer approve one of your pending recurring-payment offers, as they would in the app: the first
    /// payment is made and it becomes active. <paramref name="payerAccountId"/> picks the demo customer (null: your
    /// first).
    /// </summary>
    public Task<Mandate> ApproveMandateAsync(string mandateId, string? payerAccountId = null, CancellationToken cancellationToken = default) =>
        _client.SendAsync<Mandate>(HttpMethod.Post, $"/v1/sandbox/mandates/{PaymentsResource.Segment(mandateId)}/approve",
            body: payerAccountId is null ? null : new PayBody { PayerAccountId = payerAccountId },
            cancellationToken: cancellationToken);

    /// <summary>
    /// Runs a recurring payment's next charge now, as TxGold would on its due date. With
    /// <paramref name="emptyCustomerFirst"/>, the demo customer first pays its balance back, so the charge fails and it
    /// goes past_due. The real due dates don't move.
    /// </summary>
    public Task<SandboxChargeNowResult> ChargeNowAsync(string mandateId, bool emptyCustomerFirst = false,
        CancellationToken cancellationToken = default) =>
        _client.SendAsync<SandboxChargeNowResult>(HttpMethod.Post, $"/v1/sandbox/mandates/{PaymentsResource.Segment(mandateId)}/charge-now",
            body: emptyCustomerFirst ? new ChargeNowBody { EmptyCustomerFirst = true } : null,
            cancellationToken: cancellationToken);

    /// <summary>Your Sandbox business's demo customers, oldest first: the first pays open requests when you name none.</summary>
    public async Task<IReadOnlyList<SandboxDemoCustomer>> CustomersAsync(string accountId, CancellationToken cancellationToken = default) =>
        (await _client.SendAsync<DataList<SandboxDemoCustomer>>(HttpMethod.Get, "/v1/sandbox/customers",
            new[] { PaymentsResource.Pair("accountId", accountId) }, cancellationToken: cancellationToken).ConfigureAwait(false)).Data;

    private sealed class ChargeNowBody
    {
        public bool EmptyCustomerFirst { get; init; }
    }

    private sealed class PayBody
    {
        public string? PayerAccountId { get; init; }
    }

    private sealed class FundBody
    {
        [System.Text.Json.Serialization.JsonConverter(typeof(MoneyConverter))]
        public decimal Amount { get; init; }
    }
}
