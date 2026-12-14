using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Web;

namespace TxGold.Business.Tests;

public class ClientTests
{
    private static readonly ECDsa Ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private static readonly SigningKey Key = SigningKey.FromECDsa(Ecdsa);

    private sealed record Sent(HttpMethod Method, Uri Uri, Dictionary<string, string> Headers, byte[] Body);

    /// <summary>An HttpClient that records each request and answers from <paramref name="responses"/>.</summary>
    private sealed class FakeHandler(params object[] responses) : HttpMessageHandler
    {
        private readonly Queue<object> _responses = new(responses);
        public List<Sent> Sent { get; } = new();

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            byte[] body = request.Content is null ? [] : await request.Content.ReadAsByteArrayAsync(cancellationToken);
            Sent.Add(new Sent(request.Method, request.RequestUri!,
                request.Headers.Where(h => h.Key.StartsWith("TxG-")).ToDictionary(h => h.Key, h => h.Value.Single()), body));
            var next = _responses.Dequeue();
            if (next is Exception exception)
                throw exception;
            var (status, json) = ((HttpStatusCode, object?))next;
            return new HttpResponseMessage(status)
            {
                Content = json is null ? new ByteArrayContent([]) : new StringContent(JsonSerializer.Serialize(json), Encoding.UTF8, "application/json"),
            };
        }
    }

    private static (TxGoldClient Client, FakeHandler Handler) Client(int maxRetries, params object[] responses)
    {
        var handler = new FakeHandler(responses);
        var client = new TxGoldClient(new TxGoldClientOptions
        {
            Key = Key, BaseUrl = new Uri("https://api.test/"), HttpClient = new HttpClient(handler), MaxRetries = maxRetries,
        });
        return (client, handler);
    }

    private static object Ok(object? body = null, HttpStatusCode status = HttpStatusCode.OK) => (status, body);

    private static readonly object PaymentJson = new
    {
        id = "88", accountId = "1000002", destinationAccountId = "1000004", direction = "debit", amount = "1.25", fee = (string?)null,
        memo = "Café ☕", memoInternal = (string?)null, createdAt = "2026-11-06T17:23:20.189Z", paymentRequestId = (string?)null,
        refundOf = (string?)null, refundId = (string?)null, refundedAmount = (string?)null, balanceAfter = "61.21",
    };

    // The server rebuilds the canonical string from the request it receives; so does this
    private static void AssertSigned(Sent s)
    {
        string canonical = RequestSigning.CanonicalString(s.Method.Method, s.Uri.AbsolutePath, s.Uri.Query.TrimStart('?'), s.Headers["TxG-Timestamp"], s.Body);
        Assert.Equal(Key.KeyId, s.Headers["TxG-Key-Id"]);
        Assert.True(RequestSigning.Verify(Ecdsa, canonical, s.Headers["TxG-Signature"]), "signature over the sent request");
    }

    [Fact]
    public async Task A_POST_signs_exactly_the_bytes_it_sends_non_ASCII_included()
    {
        var (client, handler) = Client(0, Ok(PaymentJson, HttpStatusCode.Created));
        var payment = await client.Payments.CreateAsync(new PaymentCreate
        {
            AccountId = "1000002", DestinationAccountId = "1000004", Amount = 1.25m, Memo = "Café ☕",
        });

        Assert.Equal(("88", 1.25m, 61.21m), (payment.Id, payment.Amount, payment.BalanceAfter));
        var s = Assert.Single(handler.Sent);
        Assert.Equal("https://api.test/v1/payments", s.Uri.ToString());
        string body = Encoding.UTF8.GetString(s.Body);
        Assert.Contains("\"amount\":\"1.25\"", body);
        Assert.Contains("Café ☕", body);
        Assert.DoesNotContain("paymentRequestId", body); // nulls are left out
        AssertSigned(s);
    }

    [Fact]
    public async Task Transactions_carry_their_lane_mandate_and_request_tag()
    {
        var row = new
        {
            id = "91", direction = "credit", amount = "12.00", fee = "0.12", counterparty = (object?)null, memo = "Box", memoInternal = (string?)null,
            createdAt = "2026-12-01T10:00:00Z", paymentRequestId = "pr_1", paymentRequestTag = "till-2", mandateId = "md_7", mandatePeriod = 3,
            lane = new { number = 2, name = "Front door" }, refundOf = (string?)null, refundId = (string?)null, balanceAfter = "100.00",
            estimatedUsdValue = "52.80", actualUsdValue = (string?)null, usdPerTroyOunce = "4400.00",
        };
        var plain = new { id = "92", direction = "debit", amount = "1.00", createdAt = "2026-12-01T11:00:00Z" };
        var (client, _) = Client(0, Ok(new { data = new object[] { row, plain }, nextCursor = (string?)null }));
        var page = await client.Accounts.TransactionsAsync("1000002");

        var t = page.Data[0];
        Assert.Equal(("till-2", "md_7", 3, 2, "Front door", 4400.00m), (t.PaymentRequestTag, t.MandateId, t.MandatePeriod, t.Lane!.Number, t.Lane.Name, t.UsdPerTroyOunce));
        var p = page.Data[1];
        Assert.Equal((null, null, null, null), ((string?)p.PaymentRequestTag, (string?)p.MandateId, p.MandatePeriod, (PaymentLane?)p.Lane));
    }

    [Fact]
    public async Task Payments_and_requests_send_and_read_a_lane()
    {
        var paid = new { id = "93", accountId = "1000002", destinationAccountId = "1000004", direction = "debit", amount = "1.25",
            createdAt = "2026-12-01T11:00:00Z", paymentRequestTag = "till-2", holdId = "h_1", lane = new { number = 1, name = (string?)null } };
        var request = new { id = "pr_2", status = "pending", accountId = "1000004", amount = "5.00", createdAt = "2026-12-01T11:00:00Z",
            expiresAt = "2026-12-08T11:00:00Z", isOpen = true, lane = new { number = 4, name = "Stall 4" } };
        var (client, handler) = Client(0, Ok(paid, HttpStatusCode.Created), Ok(request, HttpStatusCode.Created));

        var payment = await client.Payments.CreateAsync(new PaymentCreate { AccountId = "1000002", DestinationAccountId = "1000004", Amount = 1.25m, Lane = 1 });
        var created = await client.PaymentRequests.CreateAsync(new PaymentRequestCreate { AccountId = "1000004", Amount = 5m, Lane = 4 });

        Assert.Equal(("till-2", "h_1", 1, (string?)null), (payment.PaymentRequestTag, payment.HoldId, payment.Lane!.Number, payment.Lane.Name));
        Assert.Equal((4, "Stall 4"), (created.Lane!.Number, created.Lane.Name));
        Assert.Contains("\"lane\":1", Encoding.UTF8.GetString(handler.Sent[0].Body));
        Assert.Contains("\"lane\":4", Encoding.UTF8.GetString(handler.Sent[1].Body));
    }

    private static object MandateJson(string status) => new
    {
        id = "md_1", status, accountId = "1000002", member = (object?)null, widgetId = (string?)null, tag = "club", memo = "Gold club",
        memoInternal = (string?)null, currency = "USD", amount = "10.00", firstAmountTxg = "2.27", maxTxg = "2.84", periodMonths = 1,
        maxCharges = (int?)null, chargesMade = 0, firstPaymentDate = (string?)null, nextDueDate = (string?)null, lastPaidAt = (string?)null,
        lastPaidAmountTxg = (string?)null, approveUrl = "https://app.txgold.money/m/md_1", expiresAt = "2026-12-14T16:00:00Z",
        approvedAt = (string?)null, cancelledAt = (string?)null, cancelMessage = (string?)null,
        createdAt = "2026-12-14T15:45:00Z", updatedAt = "2026-12-14T15:45:00Z",
    };

    [Fact]
    public async Task Mandates_create_get_list_charges_cancel_send_what_the_API_expects()
    {
        var charge = new { periodNumber = 1, dueDate = "2026-12-14", attempt = 1, status = "paid", amountTxg = "2.27", usdPerTroyOunce = "4400.00",
            failureReason = (string?)null, paidBy = "member", paymentId = "88", createdAt = "2026-12-14T15:46:00Z" };
        var (client, handler) = Client(0,
            Ok(MandateJson("pending"), HttpStatusCode.Created), Ok(MandateJson("active")),
            Ok(new { data = new[] { MandateJson("active") }, nextCursor = (string?)null }),
            Ok(new { data = new[] { charge } }), Ok(MandateJson("ended")), Ok(MandateJson("withdrawn")));

        var offer = await client.Mandates.CreateAsync(new MandateCreate
        {
            AccountId = "1000002", Currency = "USD", Amount = 10m, PeriodMonths = 1, MaxTxg = 3m, Memo = "Gold club", Tag = "club",
        });
        await client.Mandates.GetAsync("md_1");
        var page = await client.Mandates.ListAsync("1000002", status: "active", tag: "club");
        var charges = await client.Mandates.ChargesAsync("md_1");
        await client.Mandates.CancelAsync("md_1", "Our dues are changing.");
        await client.Mandates.CancelAsync("md_1");

        Assert.Equal(("pending", 10m, 2.84m, "https://app.txgold.money/m/md_1"), (offer.Status, offer.Amount, offer.MaxTxg, offer.ApproveUrl));
        Assert.Single(page.Data);
        Assert.Equal((1, "paid", 2.27m, 4400.00m, "member"), (charges[0].PeriodNumber, charges[0].Status, charges[0].AmountTxg, charges[0].UsdPerTroyOunce, charges[0].PaidBy));
        string body = Encoding.UTF8.GetString(handler.Sent[0].Body);
        Assert.Contains("\"amount\":\"10.00\"", body);
        Assert.Contains("\"maxTxg\":\"3.00\"", body);
        Assert.Contains("\"periodMonths\":1", body);
        Assert.DoesNotContain("maxCharges", body);
        Assert.Equal(["/v1/mandates", "/v1/mandates/md_1", "/v1/mandates", "/v1/mandates/md_1/charges", "/v1/mandates/md_1/cancel", "/v1/mandates/md_1/cancel"],
            handler.Sent.Select(s => s.Uri.AbsolutePath));
        Assert.Equal("?accountId=1000002&status=active&tag=club", handler.Sent[2].Uri.Query);
        Assert.Equal("{\"message\":\"Our dues are changing.\"}", Encoding.UTF8.GetString(handler.Sent[4].Body));
        Assert.Empty(handler.Sent[5].Body);
        handler.Sent.ForEach(AssertSigned);
    }

    [Fact]
    public async Task Lanes_list_returns_the_lanes()
    {
        var lane = new { accountId = "1000002", number = 1, displayNumber = "1000002-00001", name = "Front", isActive = true,
            paymentUrl = "https://app.txgold.money/pay?Lane=00001", createdAt = "2026-12-08T10:00:00Z", updatedAt = "2026-12-08T10:00:00Z" };
        var (client, handler) = Client(0, Ok(new { data = new[] { lane } }));
        var lanes = await client.Lanes.ListAsync("1000002");
        Assert.Equal("https://api.test/v1/lanes?accountId=1000002", handler.Sent[0].Uri.ToString());
        Assert.Equal((1, "1000002-00001", true), (lanes[0].Number, lanes[0].DisplayNumber, lanes[0].IsActive));
    }

    [Fact]
    public async Task Sandbox_approve_mandate_charge_now_and_customers()
    {
        var (client, handler) = Client(0,
            Ok(MandateJson("active")), Ok(MandateJson("active")),
            Ok(new { outcome = "paid", periodNumber = 2, paymentId = "89", mandate = MandateJson("active") }),
            Ok(new { outcome = "failed", periodNumber = 3, failureReason = "insufficient_balance", mandate = MandateJson("past_due") }),
            Ok(new { data = new[] { new { id = "1000009", accountName = "AcmeSandbox-Customer1", displayName = (string?)null, balance = "50.00" } } }));

        await client.Sandbox.ApproveMandateAsync("md_1");
        await client.Sandbox.ApproveMandateAsync("md_1", "1000009");
        var paid = await client.Sandbox.ChargeNowAsync("md_1");
        var failed = await client.Sandbox.ChargeNowAsync("md_1", emptyCustomerFirst: true);
        var customers = await client.Sandbox.CustomersAsync("1000002");

        Assert.Equal("/v1/sandbox/mandates/md_1/approve", handler.Sent[0].Uri.AbsolutePath);
        Assert.Empty(handler.Sent[0].Body);
        Assert.Equal("{\"payerAccountId\":\"1000009\"}", Encoding.UTF8.GetString(handler.Sent[1].Body));
        Assert.Equal("/v1/sandbox/mandates/md_1/charge-now", handler.Sent[2].Uri.AbsolutePath);
        Assert.Empty(handler.Sent[2].Body);
        Assert.Equal("{\"emptyCustomerFirst\":true}", Encoding.UTF8.GetString(handler.Sent[3].Body));
        Assert.Equal(("paid", "failed", "past_due"), (paid.Outcome, failed.Outcome, failed.Mandate.Status));
        Assert.Equal("https://api.test/v1/sandbox/customers?accountId=1000002", handler.Sent[4].Uri.ToString());
        Assert.Equal(("AcmeSandbox-Customer1", 50m), (customers[0].AccountName, customers[0].Balance));
    }

    [Fact]
    public async Task A_GET_signs_its_query_string_as_sent()
    {
        var (client, handler) = Client(0, Ok(new { data = Array.Empty<object>(), nextCursor = (string?)null }));
        await client.Accounts.TransactionsAsync("1000002", from: new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.FromHours(5)), limit: 10, cursor: "a+b/c=");

        var s = Assert.Single(handler.Sent);
        Assert.Equal("/v1/accounts/1000002/transactions", s.Uri.AbsolutePath);
        var query = HttpUtility.ParseQueryString(s.Uri.Query);
        Assert.Equal(("2026-10-31T19:00:00.000Z", "a+b/c=", "10"), (query["from"], query["cursor"], query["limit"]));
        Assert.Empty(s.Body);
        AssertSigned(s);
    }

    [Fact]
    public async Task Amounts_with_more_than_two_places_are_refused()
    {
        var (client, handler) = Client(0);
        await Assert.ThrowsAsync<ArgumentException>(() =>
            client.Payments.CreateAsync(new PaymentCreate { AccountId = "1", DestinationAccountId = "2", Amount = 1.005m }));
        Assert.Empty(handler.Sent);
    }

    [Fact]
    public async Task An_explicit_timestamp_is_used_as_given()
    {
        var (client, handler) = Client(0, Ok(PaymentJson));
        await client.Payments.CreateAsync(new PaymentCreate { AccountId = "1", DestinationAccountId = "2", Amount = 1m }, timestamp: "639283104000000000");
        Assert.Equal("639283104000000000", handler.Sent[0].Headers["TxG-Timestamp"]);
        AssertSigned(handler.Sent[0]);
    }

    [Fact]
    public async Task Problem_json_becomes_TxGoldApiException()
    {
        var problem = new { type = "https://docs.txgold.money/errors/invalid_request", title = "Invalid request", status = 400,
            code = "invalid_request", detail = "The request has invalid fields.", requestId = "abc123",
            errors = new Dictionary<string, string[]> { ["amount"] = ["Must be a decimal string."] } };
        var (client, _) = Client(0, Ok(problem, HttpStatusCode.BadRequest));
        var error = await Assert.ThrowsAsync<TxGoldApiException>(() =>
            client.Payments.CreateAsync(new PaymentCreate { AccountId = "1", DestinationAccountId = "2", Amount = 1m }));
        Assert.Equal((400, "invalid_request", "abc123"), (error.Status, error.Code, error.RequestId));
        Assert.Equal(["Must be a decimal string."], error.Errors!["amount"]);
    }

    [Fact]
    public async Task Retries_resend_the_identical_signed_request()
    {
        var (client, handler) = Client(2, new HttpRequestException("refused"), Ok(null, HttpStatusCode.ServiceUnavailable), Ok(PaymentJson, HttpStatusCode.Created));
        var payment = await client.Payments.CreateAsync(new PaymentCreate { AccountId = "1", DestinationAccountId = "2", Amount = 1m });
        Assert.Equal("88", payment.Id);
        Assert.Equal(3, handler.Sent.Count);
        Assert.Single(handler.Sent.Select(s => s.Headers["TxG-Timestamp"] + s.Headers["TxG-Signature"] + Convert.ToBase64String(s.Body)).Distinct());
    }

    [Fact]
    public async Task No_retries_by_default()
    {
        var (client, handler) = Client(0, Ok(new { code = "rate_unavailable", status = 503 }, HttpStatusCode.ServiceUnavailable));
        await Assert.ThrowsAsync<TxGoldApiException>(() => client.Rates.GetAsync());
        Assert.Single(handler.Sent);
    }

    [Fact]
    public async Task ListAll_follows_nextCursor()
    {
        object Request(string id) => new { id, status = "pending", accountId = "1", payerAccountId = "2", amount = "1.00",
            createdAt = "2026-11-06T00:00:00.000Z", expiresAt = "2026-11-07T00:00:00.000Z" };
        var (client, handler) = Client(0,
            Ok(new { data = new[] { Request("1"), Request("2") }, nextCursor = "next" }),
            Ok(new { data = new[] { Request("3") }, nextCursor = (string?)null }));
        var ids = new List<string>();
        await foreach (var r in client.PaymentRequests.ListAllAsync("1000002", status: "pending"))
            ids.Add(r.Id);
        Assert.Equal(["1", "2", "3"], ids);
        var query = HttpUtility.ParseQueryString(handler.Sent[1].Uri.Query);
        Assert.Equal(("next", "pending"), (query["cursor"], query["status"]));
    }

    private static object RequestJson(bool isOpen, string? payerAccountId = null, string? tag = null, string? paymentUrl = null) => new
    {
        id = "77", status = "pending", accountId = "1000002", payerAccountId, isOpen, amount = "1.50", memo = "Invoice 4411",
        createdAt = "2026-11-06T00:00:00.000Z", expiresAt = "2026-12-06T00:00:00.000Z", tag, paymentUrl,
    };

    [Fact]
    public async Task An_open_request_names_no_payer_and_returns_its_paymentUrl()
    {
        const string url = "https://app.txgold.money/RequestPayment?AccountId=1000002&AccountName=Acme&Amt=1.50&Memo=Invoice%204411&Request=77";
        var (client, handler) = Client(0, Ok(RequestJson(true, tag: "till-1", paymentUrl: url), HttpStatusCode.Created));
        var request = await client.PaymentRequests.CreateAsync(new PaymentRequestCreate
        {
            AccountId = "1000002", Amount = 1.50m, Memo = "Invoice 4411", Tag = "till-1",
        });

        Assert.Equal((true, null, "till-1", url), (request.IsOpen, request.PayerAccountId, request.Tag, request.PaymentUrl));
        var s = Assert.Single(handler.Sent);
        string body = Encoding.UTF8.GetString(s.Body);
        Assert.Contains("\"tag\":\"till-1\"", body);
        Assert.DoesNotContain("payerAccountId", body);
        Assert.DoesNotContain("payerHandle", body);
        AssertSigned(s);
    }

    [Fact]
    public async Task A_request_by_handle_sends_payerHandle()
    {
        var (client, handler) = Client(0, Ok(RequestJson(false), HttpStatusCode.Created));
        var request = await client.PaymentRequests.CreateAsync(new PaymentRequestCreate
        {
            AccountId = "1000002", PayerHandle = "@Jason-Miles", Amount = 1.50m,
        });

        Assert.False(request.IsOpen);
        Assert.Null(request.PayerAccountId); // never returned for a request by handle
        Assert.Null(request.PaymentUrl);
        string body = Encoding.UTF8.GetString(handler.Sent[0].Body);
        Assert.Contains("\"payerHandle\":\"@Jason-Miles\"", body);
        Assert.DoesNotContain("payerAccountId", body);
    }

    [Fact]
    public async Task A_request_to_a_payer_account_still_works_as_before()
    {
        var (client, handler) = Client(0, Ok(new { id = "5", status = "pending", accountId = "1", payerAccountId = "2", amount = "1.00",
            createdAt = "2026-11-06T00:00:00.000Z", expiresAt = "2026-11-07T00:00:00.000Z" }, HttpStatusCode.Created));
        var request = await client.PaymentRequests.CreateAsync(new PaymentRequestCreate { AccountId = "1", PayerAccountId = "2", Amount = 1m });

        Assert.Equal(("2", false, null), (request.PayerAccountId, request.IsOpen, request.Tag)); // fields absent from older responses default
        Assert.Contains("\"payerAccountId\":\"2\"", Encoding.UTF8.GetString(handler.Sent[0].Body));
    }

    [Fact]
    public async Task Sandbox_pay_sends_no_body_unless_a_payer_is_named()
    {
        var (client, handler) = Client(0, Ok(PaymentJson, HttpStatusCode.Created), Ok(PaymentJson, HttpStatusCode.Created));
        await client.Sandbox.PayRequestAsync("77");
        await client.Sandbox.PayRequestAsync("77", "1000004");

        Assert.Equal("/v1/sandbox/payment-requests/77/pay", handler.Sent[0].Uri.AbsolutePath);
        Assert.Empty(handler.Sent[0].Body);
        Assert.Equal("{\"payerAccountId\":\"1000004\"}", Encoding.UTF8.GetString(handler.Sent[1].Body));
        AssertSigned(handler.Sent[0]);
        AssertSigned(handler.Sent[1]);
    }

    [Theory]
    [InlineData(409, "payment_request_already_paid")]
    [InlineData(409, "request_not_pending")]
    [InlineData(422, "payer_account_invalid")]
    [InlineData(418, "a_code_this_SDK_has_never_seen")]
    public async Task Any_error_code_passes_through(int status, string code)
    {
        var (client, _) = Client(0, Ok(new { status, code, title = "t" }, (HttpStatusCode)status));
        var error = await Assert.ThrowsAsync<TxGoldApiException>(() =>
            client.Payments.CreateAsync(new PaymentCreate { AccountId = "1", Amount = 1m, PaymentRequestId = "77" }));
        Assert.Equal((status, code), (error.Status, error.Code));
    }

    [Fact]
    public void An_environment_without_a_known_URL_needs_BaseUrl()
    {
        var error = Assert.Throws<ArgumentException>(() => new TxGoldClient(new TxGoldClientOptions { Key = Key, Environment = "staging" }));
        Assert.Contains("set BaseUrl", error.Message);
    }

    [Theory]
    [InlineData("sandbox", "api-sandbox.txgold.money")]
    [InlineData("production", "api.txgold.money")]
    public void Each_environment_has_its_URL(string environment, string host)
    {
        using var client = new TxGoldClient(new TxGoldClientOptions { Key = Key, Environment = environment });
        Assert.Equal(("https", host), (client.BaseUrl.Scheme, client.BaseUrl.Host));
    }

    private static object HoldJson(string status = "held", string? amountCaptured = null, string? paymentId = null) => new
    {
        id = "9001", status, accountId = "1000002", payerAccountId = "1000004", isOpen = false, amount = "150.00",
        memo = "Pump 4", memoInternal = (string?)null, tag = "pump-4", holdMinutes = 30, createdAt = "2026-11-22T00:00:00Z",
        approveBy = "2026-11-22T00:10:00Z", heldAt = "2026-11-22T00:00:20Z", heldUntil = "2026-11-22T00:30:20Z",
        amountCaptured, amountReleased = (string?)null, paymentId, endedAt = (string?)null, holdUrl = (string?)null,
    };

    [Fact]
    public async Task Holds_create_get_list_capture_release_send_what_the_API_expects()
    {
        var (client, handler) = Client(0,
            Ok(HoldJson("pending"), HttpStatusCode.Created),
            Ok(HoldJson()),
            Ok(new { data = new[] { HoldJson() }, nextCursor = (string?)null }),
            Ok(new { hold = HoldJson("captured", "63.17", "88"), payment = PaymentJson }, HttpStatusCode.Created),
            Ok(HoldJson("released")));

        var created = await client.Holds.CreateAsync(new HoldCreate
        {
            AccountId = "1000002", PayerHandle = "Jason-Miles", Amount = 150m, Memo = "Pump 4", Tag = "pump-4", HoldMinutes = 30,
        });
        Assert.Equal("pending", created.Status);
        Assert.Equal(HttpMethod.Post, handler.Sent[0].Method);
        Assert.Equal("/v1/holds", handler.Sent[0].Uri.AbsolutePath);
        Assert.Equal("{\"accountId\":\"1000002\",\"payerHandle\":\"Jason-Miles\",\"amount\":\"150.00\",\"memo\":\"Pump 4\",\"holdMinutes\":30,\"tag\":\"pump-4\"}",
            Encoding.UTF8.GetString(handler.Sent[0].Body));

        var hold = await client.Holds.GetAsync("9001");
        Assert.Equal(("held", 150m, 30), (hold.Status, hold.Amount, hold.HoldMinutes));
        Assert.Equal(DateTimeOffset.Parse("2026-11-22T00:30:20Z"), hold.HeldUntil);
        Assert.Equal("/v1/holds/9001", handler.Sent[1].Uri.AbsolutePath);

        var page = await client.Holds.ListAsync("1000002", status: "held", tag: "pump-4");
        Assert.Equal("9001", Assert.Single(page.Data).Id);
        var query = HttpUtility.ParseQueryString(handler.Sent[2].Uri.Query);
        Assert.Equal(("1000002", "held", "pump-4"), (query["accountId"], query["status"], query["tag"]));

        var result = await client.Holds.CaptureAsync("9001", new HoldCapture { Amount = 63.17m, Memo = "Pump 4: 41.2 L" });
        Assert.Equal((63.17m, "88"), (result.Hold.AmountCaptured, result.Payment.Id));
        Assert.Equal("/v1/holds/9001/capture", handler.Sent[3].Uri.AbsolutePath);
        Assert.Equal("{\"amount\":\"63.17\",\"memo\":\"Pump 4: 41.2 L\"}", Encoding.UTF8.GetString(handler.Sent[3].Body));

        var released = await client.Holds.ReleaseAsync("9001");
        Assert.Equal("released", released.Status);
        Assert.Equal("/v1/holds/9001/release", handler.Sent[4].Uri.AbsolutePath);
        Assert.Empty(handler.Sent[4].Body);

        foreach (var s in handler.Sent)
            AssertSigned(s);
    }

    [Fact]
    public async Task Holds_ListAll_follows_the_cursor()
    {
        var (client, handler) = Client(0,
            Ok(new { data = new[] { HoldJson() }, nextCursor = "next+1" }),
            Ok(new { data = new[] { HoldJson("released") }, nextCursor = (string?)null }));
        var statuses = new List<string>();
        await foreach (var h in client.Holds.ListAllAsync("1000002", tag: "pump-4"))
            statuses.Add(h.Status);
        Assert.Equal(new[] { "held", "released" }, statuses);
        Assert.Equal("next+1", HttpUtility.ParseQueryString(handler.Sent[1].Uri.Query)["cursor"]);
    }

    [Fact]
    public async Task Holds_second_capture_surfaces_hold_not_held()
    {
        var (client, _) = Client(0, Ok(new { status = 409, code = "hold_not_held", title = "Hold is not held" }, HttpStatusCode.Conflict));
        var error = await Assert.ThrowsAsync<TxGoldApiException>(() => client.Holds.CaptureAsync("9001", new HoldCapture { Amount = 0.01m }));
        Assert.Equal("hold_not_held", error.Code);
    }

    [Fact]
    public async Task Sandbox_approve_hold_sends_no_body_unless_a_payer_is_named()
    {
        var (client, handler) = Client(0, Ok(HoldJson()), Ok(HoldJson()));
        await client.Sandbox.ApproveHoldAsync("9001");
        await client.Sandbox.ApproveHoldAsync("9002", "1000005");
        Assert.Equal("/v1/sandbox/holds/9001/approve", handler.Sent[0].Uri.AbsolutePath);
        Assert.Empty(handler.Sent[0].Body);
        Assert.Equal("{\"payerAccountId\":\"1000005\"}", Encoding.UTF8.GetString(handler.Sent[1].Body));
        AssertSigned(handler.Sent[0]);
        AssertSigned(handler.Sent[1]);
    }
}
