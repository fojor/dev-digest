---
type: llm
focus: trace
weight: 1
---

The tests use vi.useFakeTimers together with vi.setSystemTime (or equivalent) to a fixed date, and move time with vi.advanceTimersByTime/setSystemTime instead of real waiting
