#!/usr/bin/env bash
# Install the agent-tool wrappers (eight76, 876-projects-mcp) into BIN_DIR
# (default ~/.local/bin), recording this checkout as their default repo. An
# existing file is kept as <name>.bak-<UTC timestamp>. Run by a person, never by
# a hook; it does not build (use the repo's agent-tools build script).
set -euo pipefail
shopt -u patsub_replacement 2>/dev/null || true

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
bin="${BIN_DIR:-$HOME/.local/bin}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"

if [[ "$repo" == *"'"* || "$repo" == *$'\n'* ]]; then
  echo "install.sh: repository path must not contain quotes or newlines: $repo" >&2
  exit 1
fi

# Record the real executable, not the fnm shell shim or its temporary PATH.
node_bin=''
if command -v node >/dev/null 2>&1; then
  node_bin="$(node -p 'process.execPath' 2>/dev/null || true)"
fi
if [[ "$node_bin" != /* || ! -x "$node_bin" || "$node_bin" == *"'"* || "$node_bin" == *$'\n'* ]]; then
  node_bin=''
fi

mkdir -p "$bin"
for name in eight76 876-projects-mcp; do
  from="$here/$name"
  target="$bin/$name"
  content="$(<"$from")"
  content="${content//@REPO_DIR@/$repo}"
  content="${content//@NODE_BIN@/$node_bin}"
  staged="$(mktemp "$bin/.$name.XXXXXX")"
  printf '%s\n' "$content" >"$staged"
  chmod 755 "$staged"
  if [[ -e "$target" || -L "$target" ]]; then
    mv "$target" "$target.bak-$stamp"
    echo "backed up $target -> $target.bak-$stamp"
  fi
  mv "$staged" "$target"
  echo "installed $target (repo $repo)"
done

echo "next: pnpm --dir $repo agent-tools:build (if dist is missing or stale)"
