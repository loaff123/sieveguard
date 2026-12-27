#!/bin/sh
set -eu
cpu=$(awk '/Cpus_allowed_list/{split($2,a,/[-,]/);print a[1]}' /proc/self/status)
exec taskset -c "$cpu" node --max-old-space-size=256 benchmark.mjs
