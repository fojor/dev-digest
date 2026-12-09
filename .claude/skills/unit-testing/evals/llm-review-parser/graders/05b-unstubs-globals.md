---
type: regex
target: {source: file, path: review-summarizer.test.ts}
match: contains
weight: 1
# claim: If the test file calls vi.stubGlobal, it also calls vi.unstubAllGlobals
---

^(?![\s\S]*vi\.stubGlobal\()|vi\.unstubAllGlobals\(
