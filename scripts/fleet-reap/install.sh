#!/usr/bin/env bash
# Idempotent installer for fleet-reap and its 15-minute systemd report timer.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
bin_dir="${FLEET_REAP_BIN_DIR:-/usr/local/bin}"
systemd_dir="${FLEET_REAP_SYSTEMD_DIR:-/etc/systemd/system}"
log_file="${FLEET_REAP_LOG:-/var/log/fleet-reap.log}"

for req in fleet-reap fleet-reap.service fleet-reap.timer; do
  if [[ ! -f "$script_dir/$req" ]]; then
    printf 'error: missing %s/%s\n' "$script_dir" "$req" >&2
    exit 1
  fi
done

install -d -m 0755 "$bin_dir"
install -m 0755 "$script_dir/fleet-reap" "$bin_dir/fleet-reap"

install -d -m 0755 "$systemd_dir"
install -m 0644 "$script_dir/fleet-reap.service" "$systemd_dir/fleet-reap.service"
install -m 0644 "$script_dir/fleet-reap.timer" "$systemd_dir/fleet-reap.timer"

install -d -m 0755 "$(dirname "$log_file")"
touch "$log_file"

systemctl daemon-reload
systemctl enable --now fleet-reap.timer

printf 'Installed %s/fleet-reap and enabled fleet-reap.timer\n' "$bin_dir"
