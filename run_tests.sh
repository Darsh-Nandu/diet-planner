#!/usr/bin/env bash
# Runs the whole suite in parallel groups (about two minutes). Exit code is non-zero if any group fails.
cd "$(dirname "$0")" || exit 1
export SOLVER_WORKERS=2
t=$(mktemp -d); pids=(); names=()
run() { .venv/bin/python -m pytest -q --tb=short -p no:cacheprovider -W ignore "${@:2}" >"$t/$1" 2>&1; }
go() { run "$@" & pids+=($!); names+=("$1"); }
bad=0
show() {
  for i in "${!pids[@]}"; do wait "${pids[$i]}" || bad=1; echo "== ${names[$i]}"; tail -n "${LINES_SHOWN:-25}" "$t/${names[$i]}"; done
  pids=(); names=()
}
# Two rounds: planner tests compare plans made against a time limit, so a crowded computer would change the results.
go planner1 tests/test_planner.py -k "week or strict or locks or crash or unknown or final or chilli"
go planner2 tests/test_planner.py -k "not (week or strict or locks or crash or unknown or final or chilli)"
go light tests/test_data.py tests/test_safety.py tests/test_chat.py tests/test_vision.py tests/test_assistant.py
show
go api1 tests/test_api.py -k "coeliac or past or needs or weight or stale or shopping"
go api2 tests/test_api.py -k "not (coeliac or past or needs or weight or stale or shopping)"
go random1 tests/test_fuzz.py -k "[0] or [1] or [2] or [3] or [4] or [10] or [11]"
go random2 tests/test_fuzz.py -k "[5] or [6] or [7] or [8] or [9] or [12] or [13]"
show
rm -r "$t"; exit $bad
