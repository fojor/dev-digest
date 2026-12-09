---
type: llm
focus: trace
weight: 1
---

The interval and the degraded-latency branch are driven with fake timers (advanceTimersByTimeAsync etc.), never by real waiting
