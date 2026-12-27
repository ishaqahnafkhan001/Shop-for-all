#!/usr/bin/env bash
# Linux CI only. Provision dependencies first. Every process in the check
# then shares a new network namespace with only loopback enabled.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
runner="$root/ecommerce-backend/backend/scripts/runIsolatedMongo.cjs"
environment=("HOME=$HOME" "PATH=$PATH")
case "${1:-}" in
  build-admin|build-deployment)
    # Check the compiled URLs as well as the service descriptors. Webpack
    # browser journeys below use their own loopback configuration.
    args=("$root/scripts/verification/check.cjs" "$1" --synthetic-staging) ;;
  build-storefront|backend|admin|lint-admin|lint-storefront)
    args=("$root/scripts/verification/check.cjs" "$1") ;;
  integration|indexes|election|browser|restricted|worker-recovery|workload|smoke)
    environment+=("SFA_TEST_MONGOD=${SFA_TEST_MONGOD:?Missing mongod}")
    args=("$runner")
    if [[ "$1" == election ]]; then args=("$root/ecommerce-backend/backend/scripts/runCheckoutElection.cjs"); fi
    if [[ "$1" == restricted ]]; then args=("$root/ecommerce-backend/backend/scripts/runRestrictedMongo.cjs"); fi
    if [[ "$1" == worker-recovery ]]; then args=("$root/ecommerce-backend/backend/scripts/runWorkerRecovery.cjs"); fi
    if [[ "$1" == smoke ]]; then args=("$root/ecommerce-backend/backend/scripts/dev-isolated.cjs" --smoke); fi
    if [[ "$1" == workload ]]; then args+=(--workload); fi
    if [[ "$1" == indexes ]]; then args+=(--indexes); fi
    if [[ "$1" == browser ]]; then
      args+=(--browser)
      environment+=("CI=true"
                    "SFA_TEST_PLAYWRIGHT_MODULE=$root/scripts/verification/browser/node_modules/playwright"
                    "SFA_TEST_CHROME=${SFA_TEST_CHROME:?Missing Chrome}")
    fi ;;
  *) exit 2 ;;
esac
# Set up loopback using only system tools. Drop privileges before running
# checkout code. Fail closed when network namespaces are unsupported.
sudo /usr/bin/unshare --net -- /bin/sh -ec '
  /usr/sbin/ip link set dev lo up
  exec /usr/bin/setpriv "$@"
' sfa-isolated \
  --reuid="$(id -u)" --regid="$(id -g)" --init-groups --no-new-privs \
  /usr/bin/env -i "${environment[@]}" "$(command -v node)" "${args[@]}"
