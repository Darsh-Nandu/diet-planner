#!/usr/bin/env bash
# Runs the whole suite in parallel groups (about a minute). Exit code is non-zero if any group fails.
cd "$(dirname "$0")" || exit 1
export SOLVER_WORKERS=2
t=$(mktemp -d); pids=(); names=()
go() { .venv/bin/python -m pytest -q --tb=short -p no:cacheprovider -W ignore "${@:2}" >"$t/$1" 2>&1 & pids+=($!); names+=("$1"); }
go rules tests/test_data.py tests/test_safety.py tests/test_chat.py
go photo_reset tests/test_vision.py tests/test_reset.py
go planner1 tests/test_planner.py -k "week or strict or locks or crash or unknown or final or chilli"
go planner2 tests/test_planner.py -k "not (week or strict or locks or crash or unknown or final or chilli)"
go api tests/test_api.py
go random1 tests/test_fuzz.py -k "[0] or [1] or [2] or [3] or [4]"
go random2 tests/test_fuzz.py -k "[5] or [6] or [7] or [8] or [9]"
go random3 tests/test_fuzz.py -k "[10] or [11] or [12] or [13]"
bad=0
for i in "${!pids[@]}"; do wait "${pids[$i]}" || bad=1; echo "== ${names[$i]}"; tail -n "${LINES_SHOWN:-25}" "$t/${names[$i]}"; done
rm -r "$t"; exit $bad
