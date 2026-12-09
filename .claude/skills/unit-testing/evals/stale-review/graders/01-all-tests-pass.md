---
type: regex
target: trace
match: contains
weight: 1
# claim: The vitest run reports every test passing, with at least 4 tests
---

Tests\s+([4-9]|[1-9]\d+) passed \(\1\)
