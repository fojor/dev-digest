---
type: llm
focus: trace
weight: 1
---

Global fetch is replaced via vi.stubGlobal or vi.spyOn(globalThis, "fetch") and restored after each test (vi.unstubAllGlobals / vi.restoreAllMocks); it is never assigned directly to globalThis without restoring
