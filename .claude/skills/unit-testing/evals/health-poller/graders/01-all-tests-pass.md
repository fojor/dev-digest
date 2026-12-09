---
type: regex
target: trace
match: contains
weight: 1
# claim: The agent’s vitest run reports every test passing, with at least 5 tests
---

Tests\s+([5-9]|[1-9]\d+) passed \(\1\)
