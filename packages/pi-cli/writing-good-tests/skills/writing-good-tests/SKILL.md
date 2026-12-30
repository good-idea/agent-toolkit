---
name: writing-good-tests
description: Write or revise high-value automated tests with behavior-focused assertions, independently derived expectations, and minimal, faithful test doubles. Use when writing or changing tests, adding mocks, or adding test-only helpers.
metadata:
  source: https://github.com/obra/superpowers/blob/main/skills/test-driven-development/writing-good-tests.md
---

# Writing Good Tests

**Credit:** Adapted from obra's [Superpowers — “Writing Good Tests”](https://github.com/obra/superpowers/blob/main/skills/test-driven-development/writing-good-tests.md).

**Load this skill when:** writing or changing tests, adding mocks, or adding cleanup/helper methods for tests.

## Write examples for the next reader

Follow the checkout's testing guidance and safety boundaries first. Use these
principles for gaps. Tests are executable documentation: someone reading the
names and examples should learn the supported behavior without decoding a
fixture framework or reading the implementation.

### Choose the boundary before adding a test

1. Name a plausible regression, not just a source change. Check whether an
   existing example already catches it. Extend a coherent example rather than
   duplicating it across layers.
2. Start with the public operation that owns the behavior. Keep its internal
   collaborators real. Test a helper separately only for independent behavior,
   clearer cases or meaningful diagnosis. Testing retry timing through the
   client often covers a thin delay wrapper. A storage guarantee may still
   need a real isolated database test.
3. Prefer reproducing bugs with a failing test before fixing them. For known
   behavior, work one failing example at a time. Exploration may come first.
   Ship the tests the behavior needs, not one per helper, branch or commit.

### Make the story visible

Prefer separate, named examples for different scenarios. Repetition is fine.
Show decisive inputs and expected results together. Default incidental values
in explicit setup factories; reserve hooks mainly for infrastructure and cleanup.

```ts
it('denies suspended administrators', () => {
  const admin = createAdmin({ suspended: true })
  expect(canAccess(admin)).toBe(false)
})

it('allows active administrators', () => {
  const admin = createAdmin({ suspended: false })
  expect(canAccess(admin)).toBe(true)
})
```

A short input/output table can clarify identical transformations. If you need
to map columns of flags back to a story, or branch inside the test, use
separate examples. Multiple assertions may document one outcome.

Derive expected values independently with hand-checked literals or fixtures.
Never use the same builder on both sides. Assert exact shapes when unexpected
fields are a defect; don't freeze irrelevant details. Test the outcome of a
configuration decision, not the text of the constant. Run scripts on controlled
inputs; exercise instruction workflows rather than searching prose. Test your
contract, not framework mechanics.

### Choose faithful boundaries

- Isolate slow or external effects with the smallest faithful double. Keep
  relevant side effects real and supply realistic response shapes, including
  fields consumers rely on. Never call live dependencies just to discover
  their behavior without permission.
- Assert real outcomes, not mock presence. Check arguments, counts or order
  when the interaction itself is the contract. Use distinct fixtures so the
  wrong branch cannot pass.
- Keep test-only cleanup in test utilities. Prefer framework tools like fake
  timers over production parameters introduced only for tests. If setup
  recreates the implementation, consider a small integration test.

### Review the suite

Imagine a missing write, wrong argument, inverted branch, exposed field or
empty result. Which example would fail? Would a harmless internal refactor
break it too? Fix gaps, tautologies and brittle checks. Don't add a test if
it buys neither confidence nor clarity. Report unverified behavior.
