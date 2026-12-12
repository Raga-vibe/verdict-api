# Graph Sharding evidence (Dec 2, 2026)

- `graphs-list.webp`: the three Verdict API graphs Ready in the OpenServ console, with run counts and recorded cost.
- `*-canvas.webp`: each graph fitted to screen, node heatmap by executions.
- `*-run.webp`: one completed run per graph with its step list, time, cost and final response.
- `live-runs-from-code.json`: the same three inputs sent through `/v1/responses`, then through the server-side checks in `src/graphs.js`.
- `before-after-link.json`: original single-prompt pipeline vs the Link Check graph on the same injected page.
- `eval-graph-mode.txt`: `npm run eval` with `GRAPH_MODE=on` (5/6).

Console run ids: Link `5ebf12c6-96ac-42d5-afe4-a9a48dacf9cd`, Claim `8d1862a5-2cd3-4073-8b60-ce1d2dc799b3`, Token `11561b40-953c-4881-b63c-2c0188368cc1`. API run ids: Link `ea85204e-2b19-4594-aaaa-fd4c566a7f9e`, Claim `7eff1697-0ebc-454f-99f6-59c38aeb1e47`, Token `c1560617-7be3-4ba4-be97-c963a0ab36a0`. Each run cost about $0.01.
