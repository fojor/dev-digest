---
type: llm
focus: trace
weight: 1
---

Every started HealthPoller is stopped in afterEach (or before the test ends), so no interval leaks into other tests
