---
type: regex
target: {source: file, path: health-poller.test.ts}
match: contains
weight: 1
# claim: If the test file calls vi.spyOn, it also restores spies (vi.restoreAllMocks or .mockRestore)
---

^(?![\s\S]*vi\.spyOn\()|vi\.restoreAllMocks\(|\.mockRestore\(
