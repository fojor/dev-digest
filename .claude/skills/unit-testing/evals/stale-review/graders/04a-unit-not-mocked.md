---
type: regex
target: {source: file, path: stale-review.test.ts}
match: not_contains
flags: m
weight: 1
# claim: isReviewStale itself is not mocked (no vi.mock/vi.doMock of ./stale-review, no vi.spyOn(..., 'isReviewStale'))
---

^(?!\s*(//|\*)).*(vi\.(do)?[mM]ock\(\s*['"`][^'"`]*stale-review|vi\.spyOn\([^,]+,\s*['"`]isReviewStale)
