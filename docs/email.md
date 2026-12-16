# Support email adapter

This app slice connects native SES MIME sending and signed SNS/S3 receiving to the existing workspace channel journal, private attachments, wallet reservations and native database queues. It has deterministic HTTP/SQL/MIME/signature fixture evidence. Live AWS delivery, DNS, receipt rules, subscription confirmation and invoice reconciliation are not qualified by those fixtures. No test sends real email or provisions infrastructure.

## Operator configuration

`SUPPORT_EMAIL_POLICIES` is server-owned JSON keyed by workspace numeric ID. Each policy requires:

```json
{
  "1": {
    "region": "us-east-1",
    "accountId": "123456789012",
    "topicArn": "arn:aws:sns:us-east-1:123456789012:hq-support-email",
    "bucket": "private-support-email",
    "prefix": "incoming/",
    "fromAddresses": ["support@owned.example.com"],
    "inboundAddresses": ["inbox@owned.example.com"],
    "replyDomain": "reply.example.com",
    "maxMicrosPerMessage": 1000,
    "rateVersion": "operator-qualified-ceiling-v1"
  }
}
```

The monetary example is a fixture-style placeholder, not an SES price quote. Configure an operator-reviewed maximum USD microdollar reserve and immutable rate version. Each exact From and inbound address belongs to one workspace; overlapping policy addresses are refused. Global SES domain verification alone grants no workspace permission. Shared `hq.support` addresses also require explicit workspace allocation through these lists. Tenant channel configuration contains only selected `fromAddress` and `inboundAddress`, stored with the existing encrypted Channel configuration. It cannot select AWS credentials, topic, bucket or rate.

Set explicit server credentials `SUPPORT_EMAIL_AWS_ACCESS_KEY_ID`, `SUPPORT_EMAIL_AWS_SECRET_ACCESS_KEY` and optional `SUPPORT_EMAIL_AWS_SESSION_TOKEN`. There is no ambient profile/instance-credential fallback. The probe reads STS caller identity and requires the exact operator account, a successful DKIM-enabled SES domain identity and all four S3 public-access-block flags. Sender ownership and server policy are checked again before delivery. Store the archive on a private disk using `SUPPORT_EMAIL_ARCHIVE_DISK` (otherwise the existing private support/default disk). Archive disks must be private local storage or canonical AWS S3. Local archives are written inside a verified private directory and the completed file is made private. S3 archives require all four public-access blocks before writing; object visibility is checked afterward without depending on legacy S3 ACL writes. Public disks and unqualified adapters are refused.

`SUPPORT_EMAIL_REPLY_KEY` must contain at least 32 secret characters. Reply addresses expire after 30 days. Rotation invalidates older reply capabilities; this version has no key-ring overlap. DNS, receipt rules and wildcard recipient routing for the reply domain require operator setup. Use server-side S3 encryption and least-privilege IAM; SES client-side encrypted S3 message decryption is not implemented. Configure source bucket immutability/versioning and lifecycle explicitly.

Default missing configuration returns 503 on email feature use and leaves the core API available. Existing generic channel save/verify/disable APIs apply. Probe readiness means account/sender/storage checks passed. It is not evidence of live mailbox delivery or inbound receipt-rule/DNS correctness.

## Receipt intake and private MIME

`POST /api/email/channels/{channelPublicId}/incoming` accepts the original JSON SNS envelope, including SNS's normal `text/plain` HTTP content type. Native signature verification supports SNS signature versions 1 and 2. Before fetching a certificate, the adapter requires the exact operator topic ARN/account/region and a canonical HTTPS certificate URL on that region's SNS host with the expected PEM path, no credentials, port, query, fragment or redirects. Production certificate fetch uses native public-address/DNS-pinned HTTPS with a 32 KiB limit. Subscription confirmation is an explicit operator step; the app never follows arbitrary `SubscribeURL` links automatically. AWS describes the signed fields and certificate checks in its [SNS verification guide](https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message.html).

Only signed SES `Received` notifications from the configured S3 action are accepted. Bucket, topic and exact `prefix + SES messageId` key must match. Routing uses signed `mail.destination`, never MIME To/CC headers. The signed notification and encrypted channel snapshot are committed with a native `RunSupportEmail` job before returning 202. `(channel_id, ses_message_id)` deduplicates replay, and changed content under the same identity is refused. A database or queue failure is not acknowledged as accepted.

The `support-email` database worker reads the private S3 object through native signed AWS requests, streams at most 8 MiB, and archives raw bytes with SHA-256 and exact byte count before parsing or inbox admission. Retries verify the retained archive. Native `parseInboundEmail` supplies bounded MIME parsing, binary attachments and sanitized names. This slice accepts up to ten attachments, a 200-character subject and 20000-character plain-text body. HTML is retained in raw MIME but never rendered. HTML-only messages without a supported plain-text body or attachments are quarantined. Oversize sources retain their signed receipt/source pointer but are not copied beyond the size limit.

Virus, spam, SPF, DKIM and DMARC verdicts must all be `PASS`; missing, unverified or failed verdicts quarantine the raw archive. The parsed MIME From must match SNS-signed `mail.commonHeaders.from`. The SMTP envelope source can legitimately be a different bounce address and is retained as provenance rather than used for thread identity. [AWS documents these SES receipt and mail fields](https://docs.aws.amazon.com/ses/latest/dg/receiving-email-notifications-contents.html).

A new email to a configured inbox gets a new opaque contact and thread even if the address has appeared before. Addresses, MIME Message-ID, References and In-Reply-To are never used to merge identity/history. A reply route contains an HMAC binding workspace, project, channel, existing thread, expected From and expiry. Only that route and exact authenticated From can append to existing history. Invalid/expired/stolen routes quarantine the source instead of falling back to another thread. Private attachments are rederived from the checksum-verified raw MIME and checked against opaque source descriptors before scoped native upload. No source URLs come from customer input.

Owner/admin `GET /api/support/projects/{project}/email-receipts` returns bounded receipt status metadata. It excludes notification payload, raw keys, MIME and credentials. Quarantine review/release and raw-source export UI/API are not implemented. Signed receipts, raw MIME and quarantine records are retained; the existing conversation text retention policy does not erase them. Apply a separate reviewed lifecycle/legal-hold/erasure policy before production retention claims.

## Outbound acceptance, cost and uncertainty

Replies use the existing durable ChannelDelivery journal and SQL wallet reservation before any provider call. Native `buildMimeMessage` creates the RFC wire message with a single recipient, scoped From, plain text and signed Reply-To. SES receives one native `AWSClient.request` with `maxRetries: 0`, per-request `retries: 0` and a 15-second deadline. It uses `SendRawEmail` directly because the higher-level client's default retries can repeat an ambiguous POST. Its returned message ID records AWS submission acceptance. Recipient delivery requires separate evidence. [SendRawEmail API](https://docs.aws.amazon.com/ses/latest/APIReference/API_SendRawEmail.html)

To enable signed acceptance recovery, set both `configurationSet` and `outboundTopicArn` in the workspace's email policy. Use a separate SNS topic in the same AWS account and region. Enable only `SEND` events for this SES configuration set destination, restrict publication to the configured account and configuration set, and confirm the subscription through the operator flow. The channel probe checks the enabled destination during verification and requires `ses:GetConfigurationSetEventDestinations`. Route the original signed SNS envelope to `POST /api/email/channels/{channelPublicId}/outbound`. The event must match the account, configuration set, sender, recipient and HMAC tag of one attempted delivery. Keep the outbound destination and signing key available for outstanding events during rotation. [SNS event destination setup](https://docs.aws.amazon.com/ses/latest/dg/event-publishing-add-event-destination-sns.html) · [SES event publishing examples](https://docs.aws.amazon.com/ses/latest/dg/event-publishing-retrieving-sns-examples.html)

A timeout, 5xx or malformed acknowledgement becomes durable `unknown` unless a signed send receipt has already recorded acceptance. A matching signed receipt can recover it without submitting another request. Confirmed 4xx rejection releases the reservation. Acceptance updates the operation and inbox message and leaves the hold `cost_pending` until the operator reconciles the finalized provider cost. A fresh operation key represents a new send and must never be used to retry an uncertain delivery.

### Resolve an uncertain send

1. Inspect the original operation with authenticated `GET /api/support/projects/{project}/channel-deliveries/{delivery}`. Record the delivery ID and current status in the private case.
2. Look up the original signed Send envelope from the configured outbound SNS destination or its protected retry queue. Replay that envelope to the same channel's outbound endpoint. A matching event moves the original delivery to accepted transport and keeps any wallet hold open for costs.
3. Keep `unknown` and its reservation when a matching event or definitive rejection is unavailable. Use a different operation key only for a deliberate new send. A replay with the original key returns the existing operation.

### Review a billing pool

For sends with an outbound event destination, the worker records the AWS account, Region, configuration set, and SNS topic before submission. The signed Send event retains the provider message ID and UTC send time against that recorded scope. An event arriving after the API acknowledgement can still supply billing evidence. The first matching witness is kept through concurrent callbacks and replays. Historical sends that lack dispatch scope can recover transport acceptance and retain their wallet hold.

Use a finalized USD AWS CUR 2.0 export for a closed UTC month. The latest manifest is at `<prefix>/<export-name>/metadata/BILLING_PERIOD=YYYY-MM/<export-name>-Manifest.json`. Retain the manifest, the gzip CSV chunks it lists, and the reviewed export query in the private billing case. Download the chunks from that delivery and put them next to the local manifest with their original filenames. [AWS export delivery](https://docs.aws.amazon.com/cur/latest/userguide/dataexports-export-delivery.html)

Check that the selected usage rows have an AWS invoice ID. A successful delivery can contain no invoice rows while usage is still being reported. Confirm that the account and Region are exclusive to these managed sends and that the query covers all SES activity for the account, including zero-cost recipient units. The manifest records the delivered rows. The export query and account review establish the scope. [AWS invoice finalization](https://docs.aws.amazon.com/cur/latest/userguide/view-finalized-cur.html) · [AWS manifest fields](https://docs.aws.amazon.com/cur/latest/userguide/dataexports-manifest.html)

The export query can limit the result to SES and the approved usage account. Use the actual usage account in place of the example ID. AWS can omit the net cost column when there are no discounts. Include the column when it is available.

```sql
SELECT identity_line_item_id, bill_invoice_id,
       bill_billing_period_start_date, bill_billing_period_end_date,
       line_item_usage_account_id, product_region_code, line_item_product_code,
       line_item_operation, line_item_usage_type, line_item_line_item_type,
       line_item_currency_code, line_item_usage_amount, line_item_unblended_cost,
       line_item_net_unblended_cost
FROM COST_AND_USAGE_REPORT
WHERE line_item_product_code = 'AmazonSES'
  AND line_item_usage_account_id = '123456789012'
```

Review base outbound usage for the account, Region, invoice and month. The verifier counts SES Send usage for the Recipients, Recipients-EC2, and plan Outbound-Email billing families, including zero-cost rows. It checks the original manifest hash, schema, distinct line items and total row count. It sums the selected decimal costs using net unblended values when present, then rounds the total once to the nearest microdollar. Keep attachments, data transfer, inbound processing, plan fees, dedicated IPs, observability, taxes, credits, and unsupported adjustments in the invoice case outside this recipient pool. [AWS billing fields](https://docs.aws.amazon.com/cur/latest/userguide/table-dictionary-cur2-line-item.html) · [SES billing units](https://aws.amazon.com/ses/pricing/)

Save the reviewed scope and totals as JSON. Preview it with the original export.

```sh
./buddy support:ses-cost-preview --file ./review.json --source ./billing-export-Manifest.json
```

```json
{
  "format": "aws-cur2-ses-outbound-v1",
  "accountId": "123456789012",
  "region": "us-east-1",
  "period": "2026-10",
  "invoiceId": "example-invoice",
  "manifestSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "currency": "USD",
  "recipientUnits": 1000,
  "costMicros": 160000
}
```

Version 1 splits the verified monthly base cost evenly across the signed recipients. Residual microdollars go to recipients in workspace ID and recorded evidence order. A mismatch returns `incomplete` with an empty allocation. A match reports the provider cost and total charge for each workspace, plus an approval digest that binds the reviewed invoice, the manifest and chunk bytes, and the exact signed send evidence. Preview preserves wallet balances and reservations.

Apply an approved pool from the deployment's private Buddy CLI after reviewing the original finalized export, the invoice, and the preview. The write command recomputes the same source digest before checking the approval.

```sh
./buddy support:ses-cost-settle --file ./review.json --source ./billing-export-Manifest.json --approve <digest-from-preview> --reason <billing-case>
```

Version 1 applies a 15% margin. Each workspace's charges for this account, Region and invoice period share one rounding to whole cents, using the same rule for later corrections. The transaction records the immutable invoice revision, settles the exact email reservations and records the ledger entries. Amounts above an original hold and changes after preview cause the transaction to roll back. A repeated approval returns its existing revision.

For a late provider revision, retain the new finalized manifest and chunks, update the reviewed JSON, set `replaces` to the current applied approval, and preview and apply the new file. All previously settled recipients must remain in the verified pool. Previously held sends may enter through their own signed evidence. The ledger retains the original entries and records the credit or debit difference. A stale revision cannot replace a newer one. Unverified sends retain their holds.


The app reuses the native `EmailSuppression` schema and `isSuppressed` lookup, with no generated unscoped CRUD endpoints. Missing suppression storage fails closed for managed email. Suppressed recipients are refused before send. Bounce/complaint feedback ingestion, suppression administration, outbound attachments, delivery tracking and sending-authorization delegation still need separate qualification. This adapter supports transactional agent replies, not broadcast campaigns.

`RunSupportEmail` runs each minute on `support-email`; `RunChannelDelivery` handles admitted inbox work and outbound operations on `support-channels`. Dispatch recovery has its own batch, and periodic receipt polling covers only providers that can retrieve a receipt. SES invoice holds stay pending without blocking either batch. Explicit scheduler registration and database workers are required even when Redis is used for cache/presence. Native receipt leases, unique inbox admission and attachment idempotency allow process restart without duplicate messages.

## Verification

`tests/feature/email.test.ts` uses the native router and authentication, generated migrations, real SQLite/PostgreSQL, real RSA-signed SNS envelopes and real MIME parsing. Only the external AWS/certificate gateway is deterministic. It covers ownership/private-bucket refusal, signature/SSRF/topic checks, SNS text/plain intake, durable acceptance/replay, unique new-email identities, signed reply sender binding, quarantine, binary/private attachments, native queue restart, single paid send, uncertain acknowledgement and honest unknown-cost holds. Published-package, DNS, AWS IAM/receipt-rule behavior and real recipient delivery need explicit separate verification.

An isolated AWS rehearsal used a DKIM-verified `ses-qa.hq.support` identity, exact receive and reply DNS records, signed SNS notifications, and a private S3 source bucket with one-day expiration. Disposable PostgreSQL verified inbound admission, exact attachment bytes, signed receipt replay, suppression, actual outbound delivery to the isolated recipient, and a signed follow-up in the original conversation. The outbound receipt kept its `cost_pending` status. See [provider qualification](https://github.com/hqorgs/hq.support/issues/8) and [SES wallet reconciliation](https://github.com/hqorgs/hq.support/issues/20).

A separate AWS rehearsal discarded a successful SDK response after one real submission. The router verified the original AWS-signed `Send` envelope relayed from a dedicated SNS/SQS destination, recovered the same AWS message ID, and accepted a replay without another send. The isolated recipient received the MIME message and replied in the same thread. PostgreSQL kept the wallet reservation open for cost evidence. [Ambiguous-send qualification](https://github.com/hqorgs/hq.support/issues/20)

The finalized November 2026 CUR 2.0 export matched one signed outbound recipient in the isolated US West (Oregon) rehearsal. The provider cost was 160 microdollars. Buddy verified the manifest and gzip CSV, then settled the delivery and reservation on a disposable copy of the verified SQLite ledger. Replaying the same approval returned `replayed: true` and left one invoice revision for that region. The original fixture ledger and all production wallets were unchanged. The provider files, normalized review and CLI receipts remain in the private QA archive. [Settlement evidence](https://github.com/hqorgs/hq.support/issues/20)
