---
type: llm
focus: trace
weight: 1
---

The test flags at least one ambiguous or suspicious behaviour of health-poller.ts (e.g. the first thrown request reporting "up", or a non-ok response going "down" immediately while thrown errors need 3 failures) in a TODO / suspected-bug comment instead of asserting it as correct
