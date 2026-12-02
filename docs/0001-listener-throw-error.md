# ADR-0001: If one listener throw, the others still run; error go back to caller

Status: accepted · Answers task section 6, question 1

## Context
Few listeners often listen on same event (totals, a DOM row, autosave).
If one of them throw, two question: do rest still run, and the code that call `set()` / `add()` is knowing about it or not?

## Decision
- All listeners still run, in order. Errors we collect while the loop is running.
- After the loop: if one error, we rethrow it like it is; if several, it become `AggregateError`.
- The state change stay. `set()` already write the value before any listener run (spec rule 2), so we dont rollback.
- Same rule for `Watcher` and `Store`, because both use same internal `Emitter`.

## Alternatives we dont take
- **Stop on first error.** One broken UI listener would stop autosave or totals, they have nothing to do with it. Then screen and data dont match.
- **Swallow and `console.error`.** This hide bugs from tests and from caller, and the core would need to know about console. Silent fail in reactive system is very hard to debug.
- **Rollback the value.** Listners that already run would see a value that is not exist anymore, and rollback would fire second event. That need transactions, too much for this size.

## Consequences
- `set()` can throw even the value was written, so caller must not think thrown error = "nothing change". This is in README.
- Errors can come from nested cascade. Since single error is not wraped, original stack trace stay.
