/**
 * Turns many save() calls that happen in the same synchronous burst
 * into a single store.save().
 *
 * schedule can be replaced in tests (default is queueMicrotask).
 *
 * Example:
 *   const requestSave = createSaveScheduler(store);
 *   item.watch('count', requestSave);   // 6 changes in one click → only 1 write
 */
export function createSaveScheduler(store, { schedule = queueMicrotask } = {}) {
  let pending = false;

  return function requestSave() {
    if (pending) return;
    pending = true;
    schedule(() => {
      pending = false;
      store.save();
    });
  };
}