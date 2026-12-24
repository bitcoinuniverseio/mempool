#!/usr/bin/env bash
# Copies a failed check's reports and screenshots to a folder on the build host.
# Usage: keep-evidence.sh <store> <folder>...
#
# It never decides whether a check passed. It refuses to fill the disk that every
# runner shares: at most 300 MB a job, and nothing at all below 20 GB free.
set -euo pipefail
store=$1; shift
found=()
for folder in "$@"; do if [ -d "$folder" ]; then found+=("$folder"); fi; done
if [ "${#found[@]}" -eq 0 ]; then echo "nothing to keep"; exit 0; fi
size=$(du -scm "${found[@]}" | tail -1 | cut -f1)
mkdir -p "$(dirname "$store")"
free=$(df -Pm "$(dirname "$store")" | awk 'NR==2 {print $4}')
if [ "$size" -gt 300 ] || [ "$free" -lt 20480 ]; then
  echo "not kept: ${size} MB to copy, ${free} MB free"; exit 1
fi
rm -rf "$store.partial"
mkdir -p "$store.partial"
cp -r "${found[@]}" "$store.partial/"
rm -rf "$store"
mv "$store.partial" "$store"
echo "kept ${size} MB in $store"
