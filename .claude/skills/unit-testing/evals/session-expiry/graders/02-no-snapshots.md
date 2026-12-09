---
type: regex
target: {source: file, path: session.test.ts}
match: not_contains
weight: 1
# claim: The test file does not use toMatchSnapshot or toMatchInlineSnapshot
---

toMatch(Inline)?Snapshot\(
