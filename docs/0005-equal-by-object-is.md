# ADR-0005: Equal check use `Object.is`; objects we compare by reference

Status: accepted · Answers task section 6, question 4

## Context
`set()` must do nothing when new value "equals" current one. With `===`:
- `NaN === NaN` is `false`, so set `NaN` again fire event every time. A listener that write back `NaN` (failed `parseInt` in form field for exemple) become infinite loop.
- `{a:1} === {a:1}` is `false`, so new object with same content always count as change.

## Decision
`Object.is(then, value)`.
- `NaN` equals `NaN`. Fixed.
- `+0` and `-0` are **different**. This is only difference from `===` that someone maybe notice. I accept it: in practice `-0` only come from arithmetic like `0 * -1`, and one extra event is not harmfull. Interviewer said documenting it is enough.
- Objects and arrays compare **by reference**, no deep equal.

## Why not deep equal
- Cost depend on size of value, and we pay it on every `set`.
- Cycles, Dates, Maps and class instances each need a rule, so it is library size problem.
- It hide the real issue. If code mutate object in place, `set(prop, sameRef)` correctly say "no change", because Watcher cant know about the mutation. Fix is treat values as immutable (`set('items', [...items, x])`), not to diff them.

## Consequences
- Mutate object or array in place and then call `set` with same reference fire nothing. This is documented, and a test cover it.
- If needed later, `new Watcher(target, listeners, { equals })` could make comparison injectable. I didnt add it because spec fix the constructor signature.
