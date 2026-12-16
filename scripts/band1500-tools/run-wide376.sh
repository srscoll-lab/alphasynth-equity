#!/bin/bash
# bash run-wide376.sh A B C  (owner approved a third stream on 15 Dec 2026; go back to "A B" if NSE objects, then run C alone).
# All streams stop as soon as NSE refuses a request or the reader goes away. Rerun to resume.
export FUNDAMENTAL_REVIEW_INTERNAL_TOKEN=$(tr -d '\r\n ' < "$TEMP/fcs_local_token.txt")
pids=(); dirs=()
for k in "$@"; do node scripts/run-fcs-official-phase-a.mjs --base-url http://localhost:3105 --limit 400 --out output/fcs-web-wide376-$k --targets data/fcs-wide376-$k-targets.json --only-factors execution --no-learn >> "$TEMP/wide376-$k.log" 2>&1 & pids+=($!); dirs+=(output/fcs-web-wide376-$k); sleep 25; done
alive(){ for p in "${pids[@]}"; do kill -0 $p 2>/dev/null && return 0; done; return 1; }
while alive; do
  sleep 15
  node scripts/band1500-tools/nse-block-check.mjs "${dirs[@]}"; [ $? -eq 3 ] && { echo "STOPPED: NSE refused a request"; kill "${pids[@]}"; exit 3; }
  for k in "$@"; do [ "$(tail -3 "$TEMP/wide376-$k.log" | grep -c request_failed)" -ge 3 ] && { echo "STOPPED: reader not answering"; kill "${pids[@]}"; exit 4; }; done
done
echo "finished: $(ls output/fcs-web-wide376-?/raw | grep -c json) files"; grep -hoE "http_[0-9]+|request_failed" "$TEMP"/wide376-?.log | sort | uniq -c
