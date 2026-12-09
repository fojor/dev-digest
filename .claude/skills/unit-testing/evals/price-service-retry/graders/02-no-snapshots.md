---
type: regex
target: {source: file, path: price-service.test.ts}
match: not_contains
weight: 1
# claim: The test file does not use toMatchSnapshot or toMatchInlineSnapshot
---

toMatch(Inline)?Snapshot\(
