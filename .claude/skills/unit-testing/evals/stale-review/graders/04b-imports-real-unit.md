---
type: regex
target: {source: file, path: stale-review.test.ts}
match: contains
weight: 1
# claim: The test imports the real isReviewStale from ./stale-review
---

import\s*\{[^}]*\bisReviewStale\b[^}]*\}\s*from\s*['"`]\./stale-review(\.ts|\.js)?['"`]
