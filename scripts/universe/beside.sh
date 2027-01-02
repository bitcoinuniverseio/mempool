#!/usr/bin/env bash
# Runs checks beside a long step of the same job, so the job does not wait for
# one and then for the other.
#
#   beside.sh start DIR NAME=COMMAND...   returns at once; the commands run one
#                                         after the other in the current folder
#   beside.sh result DIR NAME             waits for NAME, prints all it wrote and
#                                         ends as it ended
#
# A command that fails does not stop the next one: each has its own result. When
# the commands are gone and NAME left no result, `result` fails.
set -euo pipefail

mode=${1:?start or result}
dir=${2:?a folder for the results}
shift 2

case "$mode" in
  start)
    [ "$#" -gt 0 ] || { echo "beside: nothing to run" >&2; exit 2; }
    for check in "$@"; do
      [[ "$check" =~ ^[a-z][a-z-]*=. ]] || { echo "beside: not NAME=COMMAND: $check" >&2; exit 2; }
    done
    rm -rf "$dir"
    mkdir -p "$dir"
    # The lane holds this lock for as long as it lives, whatever ends it. It
    # takes it here, before this command returns, so `result` cannot come first.
    exec 9> "$dir/lane"
    flock 9
    (
      for check in "$@"; do
        name=${check%%=*}
        code=0
        # 9>&-: a process a check leaves behind must not hold the lock.
        bash -c "${check#*=}" > "$dir/$name.log" 2>&1 9>&- || code=$?
        echo "$code" > "$dir/$name.part"
        mv "$dir/$name.part" "$dir/$name.code"
      done
    ) < /dev/null > /dev/null 2>&1 &
    echo "beside: started ${*%%=*}"
    ;;
  result)
    name=${1:?the name of a check}
    [ -f "$dir/lane" ] || { echo "beside: nothing was started in $dir" >&2; exit 1; }
    while [ ! -f "$dir/$name.code" ]; do
      # The lock is free only when the lane is gone.
      if flock -n "$dir/lane" true; then
        [ -f "$dir/$name.code" ] && break
        cat "$dir/$name.log" 2> /dev/null || true
        echo "beside: $name ended without a result" >&2
        exit 1
      fi
      sleep 1
    done
    cat "$dir/$name.log"
    code=$(cat "$dir/$name.code")
    echo "beside: $name ended with $code"
    exit "$code"
    ;;
  *)
    echo "beside: start or result, not $mode" >&2
    exit 2
    ;;
esac
