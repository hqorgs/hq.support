#!/bin/bash
# Run as root on the HQ host. The archive stays on the host.
set -euo pipefail
umask 077
cd /etc/hq-support-recovery
set -a
source ./bucket.env
set +a
work=$(mktemp -d /run/hq-support-drill.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
/usr/local/bin/bun --no-env-file /etc/hq-support-recovery/recovery.ts download
# The dynamic user has no access to the production socket, data or network.
systemd-run --wait --pipe --collect --quiet \
  -p DynamicUser=yes -p PrivateNetwork=yes -p PrivateTmp=yes -p ProtectHome=yes \
  -p InaccessiblePaths='/run/postgresql /var/lib/postgresql /var/www' \
  -p MemoryMax=512M -p RuntimeMaxSec=600 \
  /bin/bash -ec '
    set -o pipefail
    umask 077
    export PATH="$(pg_config --bindir):$PATH"
    export PGHOST=$(mktemp -d)
    export PGUSER=drill PGDATABASE=postgres PGPORT=49547
    cd "$PGHOST"
    tar -xzf - --no-same-owner
    for site in main api; do
      tree="hq-support-$site/shared/storage/app"
      test -d "$tree"
      echo "$site restored files: $(find "$tree" -type f | wc -l)"
    done
    initdb -U drill -D data --no-locale -E UTF8 --auth-local=trust --auth-host=reject >init.log 2>&1
    pg_ctl -D data -l server.log -o "-k $PGHOST -c listen_addresses= -p 49547 -c shared_preload_libraries=pg_stat_statements" -w start
    psql -Xq -v ON_ERROR_STOP=1 -f database.sql >restore.log 2>&1
    psql -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_catalog.pg_tables WHERE schemaname=current_schema();"
    psql -Xq -v ON_ERROR_STOP=1 -c "SELECT 1 FROM support_workspaces, support_projects, support_conversations LIMIT 0" >/dev/null
    test "$(psql -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_constraint WHERE NOT convalidated")" = 0
    pg_ctl -D data -m fast -w stop
  ' < snapshot.tar.gz
echo "Isolated HQ.support restore passed in ${SECONDS}s."
