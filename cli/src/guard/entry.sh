#!/bin/sh
# Fast POSIX prefilter for wrapped CLI tools. Non-heavy commands exec directly
# without starting Node; candidate heavy commands hand off to the Node guard.

tool=${0##*/}
if [ -z "$tool" ] || [ "$tool" = "entry.sh" ] || [ "$tool" = "guard.sh" ]; then
  printf '876-guard: invoke through a guarded tool symlink on PATH.\n' >&2
  exit 127
fi

case "$0" in
  */*)
    self_dir=${0%/*}
    [ -z "$self_dir" ] && self_dir="/"
    ;;
  *)
    self_dir="."
    ;;
esac

self_dir_real=$(CDPATH= cd -P -- "$self_dir" 2>/dev/null && pwd -P) || self_dir_real=""

old_ifs=$IFS
IFS=:
set -f
saw_self=0
real_tool=""
for dir in ${PATH:-}; do
  [ -z "$dir" ] && continue
  if [ -n "$self_dir_real" ]; then
    dir_real=$(CDPATH= cd -P -- "$dir" 2>/dev/null && pwd -P) || continue
    if [ "$dir_real" = "$self_dir_real" ]; then
      [ -x "$dir/$tool" ] && [ ! -d "$dir/$tool" ] && saw_self=1
      continue
    fi
  fi
  cand="$dir/$tool"
  if [ -x "$cand" ] && [ ! -d "$cand" ]; then
    if [ "$cand" -ef "$0" ] 2>/dev/null; then
      saw_self=1
      continue
    fi
    real_tool=$cand
    break
  fi
done
set +f
IFS=$old_ifs

if [ -z "$real_tool" ]; then
  if [ "$saw_self" -eq 1 ]; then
    printf '876-guard: %s: found only inside guard directory; no underlying binary on PATH\n' "$tool" >&2
  else
    printf '876-guard: %s: command not found on PATH\n' "$tool" >&2
  fi
  exit 127
fi

if [ "${EIGHT76_HEAVY_ACTIVE:-}" = "1" ] || [ "${EIGHT76_GUARD:-}" = "off" ]; then
  exec "$real_tool" "$@"
fi

is_candidate=0
if [ -e "${HOME:-}/.876/heavy-signatures.json" ]; then
  is_candidate=1
else
  if [ $# -eq 1 ]; then
    case "$1" in
      --version|--help|-h|-V)
        exec "$real_tool" "$@"
        ;;
    esac
  fi

  case "$tool" in
    tsc|tsgo|vue-tsc|mypy|pyright|eslint|vitest|jest|pytest|tsup|webpack|make|ninja|gcc|g++|clang)
      is_candidate=1
      ;;
    pnpm)
      for arg in "$@"; do
        case "$arg" in
          exec|dlx|tsc|tsgo|vue-tsc|typecheck|typecheck:all|check|install|i|test|build|vitest|next)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    npx)
      for arg in "$@"; do
        case "$arg" in
          tsc|tsgo|vue-tsc|pyright|eslint|turbo|vitest|jest|playwright|next|vite|tsup|webpack)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    npm)
      for arg in "$@"; do
        case "$arg" in
          exec|ci)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    turbo)
      for arg in "$@"; do
        case "$arg" in
          typecheck|check|build)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    cargo)
      for arg in "$@"; do
        case "$arg" in
          check|clippy|test|build|fetch)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    go)
      for arg in "$@"; do
        case "$arg" in
          vet|test|build)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    mvn)
      for arg in "$@"; do
        case "$arg" in
          test|package)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    gradle)
      for arg in "$@"; do
        case "$arg" in
          test|build)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    docker)
      for arg in "$@"; do
        case "$arg" in
          build)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    cmake)
      for arg in "$@"; do
        case "$arg" in
          --build|--build=*)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    playwright)
      for arg in "$@"; do
        case "$arg" in
          test)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    next|vite)
      for arg in "$@"; do
        case "$arg" in
          build)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    pip|pip3|poetry)
      for arg in "$@"; do
        case "$arg" in
          install)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
    uv)
      for arg in "$@"; do
        case "$arg" in
          sync)
            is_candidate=1
            break
            ;;
        esac
      done
      ;;
  esac
fi

if [ "$is_candidate" -eq 0 ]; then
  exec "$real_tool" "$@"
fi

resolve_self_real() {
  target=$1
  if command -v readlink >/dev/null 2>&1; then
    resolved=$(readlink -f "$target" 2>/dev/null) && [ -n "$resolved" ] && {
      printf '%s\n' "$resolved"
      return 0
    }
    depth=0
    while [ -L "$target" ] && [ "$depth" -lt 16 ]; do
      link=$(readlink "$target" 2>/dev/null) || break
      case "$link" in
        /*) target=$link ;;
        *)
          tdir=${target%/*}
          [ "$tdir" = "$target" ] && tdir="."
          target="$tdir/$link"
          ;;
      esac
      depth=$((depth + 1))
    done
  fi
  printf '%s\n' "$target"
}

guard_js=${EIGHT76_GUARD_RUNNER:-}
if [ -z "$guard_js" ]; then
  script_real=$(resolve_self_real "$0")
  case "$script_real" in
    */*) script_dir=${script_real%/*} ;;
    *) script_dir="." ;;
  esac
  if [ -f "$script_dir/guard.js" ]; then
    guard_js="$script_dir/guard.js"
  elif [ -f "$script_dir/../../dist/guard.js" ]; then
    guard_js="$script_dir/../../dist/guard.js"
  fi
fi

node_bin=${EIGHT76_GUARD_NODE:-}
if [ -z "$node_bin" ] || [ ! -x "$node_bin" ]; then
  node_bin=""
  old_ifs=$IFS
  IFS=:
  set -f
  for dir in ${PATH:-}; do
    [ -z "$dir" ] && continue
    if [ -n "$self_dir_real" ]; then
      dir_real=$(CDPATH= cd -P -- "$dir" 2>/dev/null && pwd -P) || continue
      [ "$dir_real" = "$self_dir_real" ] && continue
    fi
    if [ -x "$dir/node" ] && [ ! -d "$dir/node" ]; then
      node_bin="$dir/node"
      break
    fi
  done
  set +f
  IFS=$old_ifs
fi

if [ -z "$guard_js" ] || [ ! -f "$guard_js" ] || [ -z "$node_bin" ]; then
  printf '876-guard: warning: guard runner unavailable; running %s directly.\n' "$tool" >&2
  exec "$real_tool" "$@"
fi

exec "$node_bin" "$guard_js" --guard-self "$0" -- "$@"
printf '876-guard: warning: could not launch guard runner; running %s directly.\n' "$tool" >&2
exec "$real_tool" "$@"
