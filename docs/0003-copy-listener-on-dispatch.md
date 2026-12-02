# ADR-0003: We copy listener list for each dispatch; remove work immediately

Status: accepted · Answers task section 6, question 2

## Context
A listener maybe call `watch()` or `unwatch()` while event is dispatching.
For exemple a cart row remove his own listeners when count go to 0.

## Decision
- When dispatch start, we copy the list. **Added** listeners run from next event.
- Every registration have `active` flag. **Removed** listeners we skip even if they still in current snapshot.
- Each `watch()` call is own registration, so same function two times = two seperate handles.

## Why this is not same for add and remove
- If add take effect immediately, a listener that add another listener can grow the loop forever, and result depend on order of register.
- If remove wait, `unwatch()` would not stop calls right away. Code that remove a DOM node and then unwatch still get one call on detached node. After unwatch there should be no more calls.

## Alternatives we dont take
- Iterate the live array: splice during loop skip the next listener, this is classic bug.
- Store listeners in a `Set`: same function cant be register twice, and one unwatch would remove both.

## Consequences
Each dispatch copy the array. For few listeners this cost nothing really.
