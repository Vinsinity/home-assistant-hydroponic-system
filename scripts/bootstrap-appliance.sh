#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
project_dir=$(cd "$script_dir/.." && pwd)
remote=${1:-}
ssh_port=${GROWASIST_SSH_PORT:-22}
identity_file=${GROWASIST_SSH_IDENTITY_FILE:-}
if [[ -z "$remote" ]]; then
  echo "Usage: $0 growasist-admin@growasist.local" >&2
  exit 2
fi
ssh_args=(-p "$ssh_port" -o BatchMode=yes -o ConnectTimeout=10)
if [[ -n "$identity_file" ]]; then
  [[ -f "$identity_file" ]] || { echo "SSH identity file does not exist" >&2; exit 2; }
  ssh_args+=(-i "$identity_file")
fi
printf -v rsync_shell 'ssh'
for argument in "${ssh_args[@]}"; do
  printf -v quoted_argument '%q' "$argument"
  rsync_shell+=" $quoted_argument"
done
staging="/tmp/growasist-bootstrap-$(date -u +%Y%m%dT%H%M%SZ)-$$"
ssh "${ssh_args[@]}" "$remote" "install -d -m 0700 '$staging'"
RSYNC_RSH="$rsync_shell" rsync --archive --compress \
  "$project_dir/image/assets/" "$remote:$staging/"
# Updates only appliance support files. The running application and current link stay put.
ssh "${ssh_args[@]}" "$remote" "sudo /bin/sh -s -- '$staging'" <<'BOOTSTRAP'
set -eu
assets=$1
apt-get update
apt-get install -y --no-install-recommends python3-venv ca-certificates
install -d -m 0755 /usr/local/libexec /usr/local/bin
for helper in growasist-run-release growasist-prepare-release growasist-release-manager growasist-backup; do
  install -m 0755 "$assets/$helper" /usr/local/libexec/
done
install -m 0755 "$assets/growasistctl" /usr/local/bin/
install -m 0644 "$assets/growasist.service" "$assets/growasist-backup.service" /etc/systemd/system/
systemctl daemon-reload
find "$assets" -mindepth 1 -delete
rmdir "$assets"
BOOTSTRAP
echo "Appliance support updated. Run deploy-dev.sh to prepare and activate a new release."
