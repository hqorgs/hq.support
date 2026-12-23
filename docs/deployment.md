# Deployment

HQ.support targets the shared HQ SSH host through Buddy and rpx, with
its own PostgreSQL owner/database and Redis namespaces. The web and API processes
listen on loopback ports 3340 and 3348. Local development uses the same port block.

Buddy's explicit staging target has its own `hq-support-staging` release and state
directories, `hq_support_staging` database/role, Redis namespaces, ports 3350/3358,
and `staging.hq.support` / `api.staging.hq.support` hostnames. Development deploys
use a third namespace and ports 3360/3368. `APP_DOMAIN` remains the registered
base zone, `hq.support`, in every environment. The target selected by Buddy
determines these values; changing `APP_ENV` in a browser request cannot select a
deployment. `tests/deployment-config.test.ts` checks the three blueprints in
separate processes, matching actual Buddy invocations.

Staging owns its Hetzner host so load and rollback rehearsals are isolated from
the production tenant. Provision the host before publishing staging DNS. Check
that pgvector is available on the running PostgreSQL installation and enable it
only in the app database before starting the generated migrations. On the shared
production host, recheck pgvector whenever the Pantry PostgreSQL version changes.

Use Buddy’s native cloud management dashboard opt-out on the isolated staging
host. Set `TS_CLOUD_UI_DISABLE=1` in the deploy shell and leave
`TS_CLOUD_UI_DOMAIN` unset. A staging rehearsal with existing DNS uses the
approved staging env file and `--hold-dns`.

```sh
TS_CLOUD_UI_DISABLE=1 ./buddy deploy --staging --hold-dns --env-file /path/to/approved-staging.env
```

On the staging host, check that `rpx-cert-renew-hq-support-staging.timer` is
active and `rpx-cert-renew-hq-support-staging.service` completed successfully.
Confirm trusted HTTPS for the site, API, www, Help Center and CDN after gateway
changes. The dashboard hostname has no staging DNS record and previously made
the tenant renewal check fail. Production uses the attached Stacks gateway.

A push to `main` deploys itself. When CI passes, the Deploy workflow ships that
commit with `./buddy deploy --prod`, unless `main` has moved on, in which case the
newer commit's CI run ships it. A release that fails to deploy, or fails the checks
afterwards, is rolled back. Run by hand, the workflow previews the deploy without
SSH or provider credentials, or with `dry_run` off ships `main`'s tip again.

`scripts/check-launch.ts` names the evidence for a broad public launch. It is
reported separately and does not hold back a deploy:
`bun scripts/check-launch.ts` reads `deployment/qualification.json`.

The production environment supplies `DEPLOY_SSH_KEY` for the HQ application
host and the separate Stacks mail host, `HCLOUD_TOKEN` to locate the Hetzner
mail host, and `DOTENV_PRIVATE_KEY_PRODUCTION` for the encrypted configuration.
Set `CLOUDFLARE_API_TOKEN` as a production environment secret with zone read,
DNS read and edit, and cache purge access restricted to `hq.support`. Every deploy and
rollback clears Cloudflare's cache, which holds public pages whatever the origin sends. The deployment step
checks for an active zone and resolves the mail target through Buddy before
starting the release. The workflow downloads the widget assets from the same commit's CI run
and verifies their hashes before building the views. npm may be behind: the
workflow warns, and Publish support elements publishes the package. After deployment, Chromium opens the homepage Messenger
at a narrow viewport, verifies that it uses the configured project and obtains
a working guest session, then revokes the session and confirms that it has lost
access. The smoke check sends no support messages.

## Runtime namespace evidence

Each selected blueprint injects `CACHE_DRIVER=redis` and `QUEUE_DRIVER=database`
into both web and API processes. `config/cache.ts` reads `CACHE_DRIVER` and
`CACHE_PREFIX`; the configured native cache no longer stays on memory when the
blueprint selects Redis. Production keeps `hq-support:cache` / `hq-support:queue`,
staging uses `hq-support-staging:cache` / `hq-support-staging:queue`, and development
uses `hq-support-development:cache` / `hq-support-development:queue`. Buddy also
sets `SUPPORT_REALTIME_DRIVER=redis` for replay and typing hints across the API
and workers. They use the managed Redis endpoint and the deployment's
`SUPPORT_REALTIME_NAMESPACE`. A dedicated `SUPPORT_REALTIME_REDIS_URL` takes
precedence. PostgreSQL uses the database and owner selected for each deployment.

Without deployment overrides, the configuration projects memory cache and a
database queue, with `hq-support-development:*` local prefixes. Set `QUEUE_DRIVER=sync` for inline development jobs.
Use `QUEUE_DRIVER=database` and run a worker for durable local dispatch. Deployed blueprints explicitly select the database driver. Native
boot validation rejects an unknown cache driver and unsupported queue drivers; it must finish before the cache is used. No fallback
to memory or inline production jobs is an accepted deployment configuration.

Installed `@stacksjs/queue` 0.75.585 honors `connections.redis.prefix` in the
native `RedisQueue` adapter. Its separate `batch.ts` Redis store hardcodes
`stacks:batch:*` and `stacks:batches`, ignores `batching.prefix`, and chooses the
store from `QUEUE_DRIVER` rather than `batching.driver`. Database workers write
`failed_jobs` in the app database; Redis failures live under the main queue
prefix, not `failed.prefix`. The failed and batch prefixes are configured for
each environment, but that is not evidence that those native consumers honor
them. HQ deployments retain database queues and batches. Enabling native Redis
batches on shared Redis requires an upstream fix and new provider evidence;
this app does not patch installed packages or add a parallel batch store.

`tests/feature/runtime-isolation.test.ts` starts fresh processes for both sites in
all three selected environments and reads the public native configuration. A harmless public job also proves the
unconfigured local inline dispatch behavior. It also checks native boot refusals and, with `SUPPORT_TEST_REDIS_URL`, uses the
configured public cache and native Redis queue adapter across processes on the
same server. The same logical cache key and random queue name remain independent
in each environment. Cleanup deletes only those owned entries and jobs, never
flushes a database. This is Redis namespace evidence, not PostgreSQL queue-worker
or Redis-batch qualification. The full CI suite requires the real Redis service;
a local run filtered to configuration checks cannot replace that proof.

## Environment

Keep `APP_KEY`, database and Redis credentials, private storage credentials,
channel provider credentials, Stripe keys and webhook secrets encrypted using
the native environment tooling. Keep private decryption keys in GitHub environment
secrets. Never copy another application's full environment or database.

Cloudflare hosts the authoritative zone for `hq.support`. Record a private
snapshot before cutover. The production Buddy deploy publishes the exact
application hostnames from `config/cloud.ts`. Keep the existing wildcard
parking fallback, delegation and Mail tenant records in their own scopes.
Exact web records take precedence over the wildcard.

StatusHQ owns the gateway, page assignment and certificate renewal for
`status.hq.support`. Keep that record proxied through Cloudflare with strict
origin TLS, like the other web hostnames. The shared gateway accepts HTTP
for certificate validation. Verify the independent public HTTPS path, the
three monitored components, and a 404 for operator routes after changes.
[StatusHQ activation](https://github.com/hqorgs/statushq/issues/48)

After deploy, compare the origin addresses of the five proxied web records
in Cloudflare with the attached HQ host. Public DNS returns Cloudflare edge
addresses. Check trusted HTTPS on each hostname. Keep the mail host DNS-only.
If a record differs from the desired configuration, compare it with the
snapshot before retrying. Check each staging hostname explicitly before a
rehearsal because the wildcard can return parking addresses for missing names.

## Mail

`config/email.ts` attaches the production mail tenant to the existing Stacks
Hetzner server. Buddy reconciles the full-address mailboxes, the domain's DKIM
signer, the mail certificate and the mail DNS records during production deploy.
Staging and development skip mail reconciliation.

After Buddy returns, the production workflow checks public Cloudflare delegation,
MX, the mail host address against the resolved Hetzner target, SPF, DKIM at the
`mail` selector and DMARC quarantine with reports to `postmaster@hq.support`.
It verifies the mail hostname and certificate chain on SMTP STARTTLS (587)
and IMAPS (993). This read-only check sends no messages. Rehearse authenticated
delivery separately when changing mailboxes or the signing key.

The Bun lockfile pins the published Stacks archives from Pantry.
Install with `bun install --frozen-lockfile` before running Buddy.

Use the same native reconcile to set up the mail tenant before launching the
website. Run `APP_ENV=production ./buddy mail:provision --ip <verified-stacks-ip> --dry-run`
to review the target first. The operator provides each `MAIL_PASSWORD_<LOCALPART>`
through the encrypted production environment. Keep plaintext credentials out of Git. Human mailboxes
require the owner to set a new password in HTTPS webmail before signing in or
connecting a mail client. Later deploys preserve the new password. The application
uses a managed credential for `hello@hq.support`. For production submission, configure
`MAIL_MAILER=smtp`, `MAIL_HOST=mail.hq.support`, `MAIL_PORT=587`,
`MAIL_ENCRYPTION=tls`, `MAIL_FROM_ADDRESS=hello@hq.support`,
`MAIL_USERNAME=hello@hq.support` and the corresponding
`MAIL_PASSWORD` through the encrypted production environment.

## Homepage chat

Use a dedicated first-party workspace project and assign the team monitoring the
inbox. Enable anonymous Messenger sessions and allow the exact public origin
`https://hq.support`. Set the project's public UUID as
`SUPPORT_SITE_MESSENGER_PROJECT_ID` in the production environment's Actions
variables or the deployment environment file. The homepage bubble
loads the versioned build served through `/support.js` when a visitor opens it.
The site uses tab-scoped storage to resume the anonymous conversation. The
inbox receives those messages through the standard customer API.

The production deployment workflow verifies the HTTPS homepage, the loader's
bytes and the Messenger project configuration. When the
workspace has no eligible plan or remaining conversation capacity, the probe
checks that the homepage offers help instead and leaves a warning on the run. Complete the public send and
reply journey after cutover using the dedicated project and a clearly marked
test conversation.

### Inline Messenger appearance

Mount the loader with `createSupport({ container, inline: true })` and set
custom properties on the container in the host stylesheet. The properties
inherit across the widget's shadow roots. The same stylesheet can provide
different values in light and dark appearance. Unset properties use the
Messenger defaults.

| Custom properties | Where they apply |
| --- | --- |
| `--hq-support-font-family`, `--hq-support-text`, `--hq-support-muted` | Text family, main text, and secondary text |
| `--hq-support-accent`, `--hq-support-accent-text`, `--hq-support-highlight`, `--hq-support-focus` | Primary action fill and text, secondary accents, and keyboard focus |
| `--hq-support-surface`, `--hq-support-secondary-surface`, `--hq-support-input-surface` | Outer panel, alternate surfaces, and controls |
| `--hq-support-border`, `--hq-support-control-border`, `--hq-support-radius`, `--hq-support-shadow` | Divider and panel borders, control outlines, panel radius, and shadow |
| `--hq-support-control-height`, `--hq-support-heading-margin`, `--hq-support-panel-padding` | Close and Send target size, heading margin, and section padding |
| `--hq-support-inline-width`, `--hq-support-inline-max-height` | Set to `100%` and `none` to size the Messenger to the host and let the page scroll |
| `--hq-support-inline-intro-display`, `--hq-support-inline-history-min-height` | Set to `none` and `0px` for a compact composer. Conversation history appears when messages arrive and can scroll independently. |

Check label, action, and focus contrast in every host theme. The layout properties
with the `inline` prefix apply only to inline mounts.

## Qualification and cutover

Run the application against PostgreSQL, Redis and isolated provider test accounts.
Qualify each channel's receive, reply, retry, revocation, and delivery receipt path.
Test hosted widget assets from an ordinary third-party website. Rehearse Intercom
import, restore, rollback and load before switching provider callback URLs or DNS.

The production workflow checks the public npm archive and alpha tag against the
widget retained by exact main CI. It also installs the package in a clean
consumer and verifies the types and browser imports before loading the
deployment key.

Deploy only the tested artifact. Use additive migrations, drain old workers, and
preserve the previous release. A separate supervised media process and qualified
voice worker are required before phone/voice launch. They are not provisioned by
the initial web/API-only cloud configuration.

Buddy routes the web, API, and www hosts for each environment. The Help Center
hostname redirects to the site's canonical `/help` paths with the original
query string. The asset hostname serves `/support.js` and `/widgets/*` from the
same retained Stacks release. Staging uses `help.staging.hq.support` and
`cdn.staging.hq.support`. Keep their DNS and TLS scoped to the staging host.
The hosted manifest uses `version` for the npm package and `revision` for the
immutable asset directory. Use `immutableEntrypoint` to pin a specific loader.

Buddy links the web site's `storage/hosted-libraries` directory into its
environment-specific `shared/storage/app/hosted-libraries` tree. The existing
project recovery job backs up that tree. The stable loader and stable manifest
follow the active release, and a Buddy rollback between releases with retention
enabled continues to serve both pinned revisions.

Integrations importing from `https://cdn.hq.support/support.js` pass
`endpoint: 'https://hq.support'` to `boot()` alongside their project ID. The
asset host serves the widget files, and the application host handles sessions
and messages. Allow the asset host in `script-src` and the application endpoint
in `connect-src` when using CSP.

The native Mail tenant owns `mail.hq.support`. Qualify the independent
`status.hq.support` service page on StatusHQ before the public launch.

Backups must meet the 15-minute RPO and demonstrated four-hour RTO. A failed
shared-host voice load rehearsal requires isolated compute before launch.

### Production recovery

On the shared HQ application host, `hq-support-recovery.timer` captures
`hq_support` and both `hq-support-{main,api}/shared/storage/app` trees every
five minutes. The service uses the host's ts-backups library and instance role
to write a single compressed archive to the existing private S3 backup bucket.
The prefix `db-backups/hq-support/recovery-v1/` holds 288 rotating slots, one
day of recovery points. Each upload must pass a full remote SHA-256 readback
before the service replaces the local receipt. The separate shared daily
database backup keeps its own schedule and retention.

`hq-support-recovery-check.timer` checks the receipt every minute. A missing
or invalid receipt, clock reversal or capture older than 15 minutes fails the
unit. Monitor both timers independently. A stopped timer or offline host
cannot report its own failure.

After the active app release includes `cloud/recovery/notify.ts`, opt into
external notifications by installing a root-owned mode 0600
`/etc/hq-support-recovery/alerts.env` with the approved `ALERTS_EMAIL` and/or
`ALERTS_DISCORD_WEBHOOK_URL` from the deployment environment. Email requires
`MAIL_MAILER=smtp` and the SMTP connection and sender variables listed above.
Keep unrelated application credentials out of the file. Refresh it when the
destinations or SMTP credentials change. Without it, only systemd records
the failure.

The freshness unit calls the Stacks alert service on failure and recovery.
Each successful delivery is recorded by channel name in a private state
directory. The next check retries failed channels and sends the recovery
only to channels that received an alarm. Check the exit status of
`hq-support-recovery-notify@alarm.service` and
`hq-support-recovery-notify@ok.service` for delivery errors. Remove the
environment file to suspend delivery without stopping snapshots.

On a replacement HQ host, install the units and scripts from `cloud/recovery/`.
Use the same private bucket and instance profile as the shared backup. Confirm
the host has Bun, PostgreSQL 19 with pgvector, GNU tar, gzip and systemd.
Run as root from the repository root with `HQ_RECOVERY_BUCKET` set.

```sh
set -eu
target=/etc/hq-support-recovery
install -d -m700 "$target"
install -m600 cloud/recovery/recovery.ts "$target/"
install -m700 cloud/recovery/drill.sh "$target/"
install -m600 /opt/ts-backups/dist/index.js "$target/ts-backups.js"
printf 'HQ_RECOVERY_BUCKET=%s\n' "${HQ_RECOVERY_BUCKET:?}" > "$target/bucket.env"
chmod 600 "$target/bucket.env"
systemd-analyze verify cloud/recovery/*.service cloud/recovery/*.timer
install -m644 cloud/recovery/*.service cloud/recovery/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl start hq-support-recovery.service
systemctl start hq-support-recovery-check.service
"$target/drill.sh"
systemctl enable --now hq-support-recovery.timer hq-support-recovery-check.timer
```

Use `sudo /etc/hq-support-recovery/drill.sh` for an isolated restore. It downloads
the verified slot, checks the digest again and unpacks it under a disposable
systemd identity with a private network and Unix socket. Compare the two file
counts and public table count with the source. Confirm the constraints pass
and record the elapsed time. The drill leaves the running database untouched.
The previous host's dual-provider rehearsal remains historical evidence. This
installation verifies one off-host destination.

Buddy rollback requires recorded service definitions for both releases when a
site has background workers. Keep two successful deployments with the updated
cloud driver before rehearsing rollback. Verify the web, API, each queue worker
and the scheduler are running the intended release at each step of the rehearsal.

## Messenger cache rules

On `hq.support`, `www.hq.support` and `cdn.hq.support`, keep the two Messenger
rules after the general Cloudflare asset and document rules. Bypass edge caching
and respect browser headers from the origin for `/support.js`, `/widgets/bundle.js`,
`/widgets/manifest.json` and `/widgets/custom-elements.json`. For other GET and
HEAD requests under `/widgets/` ending in JS or JSON, respect the origin browser
TTL and use `bypass_by_default` for the edge TTL. This preserves immutable
responses for published revisions and `no-store` for missing files. After a rule
change, purge any previously cached error URLs and repeat the production
workflow's missing-revision checks on both hosts. [Incident #126](https://github.com/hqorgs/hq.support/issues/126)
