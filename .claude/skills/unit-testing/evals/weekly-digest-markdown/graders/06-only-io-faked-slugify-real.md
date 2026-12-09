---
type: llm
focus: trace
weight: 1
---

Only the GitHub I/O is faked (vi.mock of ./github-client or a stubbed fetch); ./slugify is NOT mocked and the anchors in the markdown come from the real slugify
