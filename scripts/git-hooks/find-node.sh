#!/bin/sh

if ! command -v node >/dev/null 2>&1; then
  find_node_dir() {
    newest_node_dir() {
      candidates=
      for dir in "$@"; do
        [ -x "$dir/node" ] || continue
        if [ -z "$candidates" ]; then
          candidates=$dir
        else
          candidates="$candidates
$dir"
        fi
      done

      [ -n "$candidates" ] || return 1

      if sorted=$(printf '%s\n' "$candidates" | sort -V 2>/dev/null); then
        :
      else
        sorted=$(printf '%s\n' "$candidates" | sort)
      fi

      printf '%s\n' "$sorted" | tail -n 1
    }

    home=${HOME:-}
    node_dir=

    if [ -n "$home" ]; then
      if [ -x "$home/.local/share/fnm/aliases/default/bin/node" ]; then
        node_dir="$home/.local/share/fnm/aliases/default/bin"
      fi

      if [ -z "$node_dir" ]; then
        node_dir=$(newest_node_dir "$home"/.local/share/fnm/node-versions/*/installation/bin) || node_dir=
      fi

      if [ -z "$node_dir" ]; then
        node_dir=$(newest_node_dir "$home"/.nvm/versions/node/*/bin) || node_dir=
      fi

      if [ -z "$node_dir" ] && [ -x "$home/.volta/bin/node" ]; then
        node_dir="$home/.volta/bin"
      fi
    fi

    if [ -z "$node_dir" ] && [ -x /opt/homebrew/bin/node ]; then
      node_dir=/opt/homebrew/bin
    fi

    if [ -z "$node_dir" ] && [ -x /usr/local/bin/node ]; then
      node_dir=/usr/local/bin
    fi

    printf '%s\n' "$node_dir"
  }

  node_dir=$(find_node_dir)

  if [ -n "$node_dir" ]; then
    if [ -n "${PATH:-}" ]; then
      PATH="$node_dir:$PATH"
    else
      PATH=$node_dir
    fi
    export PATH
  fi
fi
