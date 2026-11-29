# Independent acceptance tests

Scripts behind `docs/TEST-REPORT.md`. They test the **packaged** CLI: build a tarball
(`npm pack`), install it (`npm install -g ./pyscoparth-capsules-<v>.tgz`, or into a private
prefix with `--prefix <dir>` and put `<dir>` first on `PATH`), then run these from Git Bash.
Nothing here is part of `npm test`; fixtures are generated into a folder you choose.

| Script | What it does |
| --- | --- |
| `make-fixtures.mjs <dir> [--only a,b]` | Builds saas-ts, api-py, svc-go, mono, no-tests: real Git repos with 25+ commits, a rename and a deleted file |
| `capsules/` | Hand-written capsule sets per fixture (`write-capsules.mjs` regenerates all but saas-ts) |
| `run-fixture.sh <fixture> <dir>` | Install invariants (init, doctor, remove) and the starred scenarios S1, S2, S3, S5, S6 |
| `agent-sim.mjs` | Calls the hooks exactly as installed in `.claude/settings.local.json`, with Claude Code's hook JSON; applies an edit only if allowed |
| `run-claude.sh <dir> <label> "<task>"` | Real Claude Code, headless, in a fixture |
| `known-answer.mjs <dir>` | Hash cross-check for `billing#C4` (Parth's value `2f0d250f34a9`) |
| `mcp-probe.mjs`, `lsp-probe.mjs`, `adapter-probe.mjs` | MCP, LSP, Cursor/Codex adapter probes (run inside a fixture) |
| `merge-probe.mjs <dir>` | Node-level merge driver smoke test |
| `perf.mjs <dir>` | 5,000 files and 200 capsules: timings, and 50 hook calls |
| `robustness.mjs <dir>` | Unicode and spaces, empty repo, detached HEAD, submodule, Windows paths |
| `netwatch.mjs` | `NODE_OPTIONS=--import=<file>` preload that logs any socket or DNS lookup to `$NETWATCH_LOG` |
| `evidence/` | The logs quoted in the report (machine paths left as they were) |

Example: `node make-fixtures.mjs /tmp/fx && bash run-fixture.sh saas-ts /tmp/fx`.
For api-py, put a virtualenv with `pytest` and `coverage` first on `PATH`.
