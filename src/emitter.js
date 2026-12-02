// Shared event dispatcher used by both Watcher and Store.

export const MAX_DEPTH = 100;

export class Emitter {
    /** @type {Map<PropertyKey, Array<{ fn: Function, active: boolean }>>} */
    // Marked as private to avoid accidental access from outside. The public API is on() and emit().
    #listeners = new Map();
    #depth = 0;

    /**
     * Add a listener. Returns an unsubscribe function.
     * Same function can be added more than once; each registration is separate.
     */
    on(name, fn) {
        if (typeof fn !== 'function') {
            throw new TypeError(
                `listener for "${String(name)}" must be a function, got ${typeof fn}`
            );
        }

        let list = this.#listeners.get(name);
        if (!list) {
            list = [];
            this.#listeners.set(name, list);
        }

        const entry = { fn, active: true };
        list.push(entry);

        // unsubscribe function – calling it twice is safe
        return () => {
            if (!entry.active) return;
            entry.active = false;

            const current = this.#listeners.get(name);
            if (!current) return;

            const i = current.indexOf(entry);
            if (i !== -1) current.splice(i, 1);

            if (current.length === 0) {
                this.#listeners.delete(name);
            }
        };
    }

    /**
     * Call all listeners for `name` in the order they were registered.
     *
     * - Snapshot is taken before the loop. New listeners added
     *   during emit wait for next event. Removed ones are skipped.
     * - If one listener throws, the others still run. Errors are collected
     *   and rethrown at the end.
     * - `isCurrent` can stop the remaining listeners if the event became
     *   outdated.
     * - Nested emit deeper than MAX_DEPTH throws RangeError – means a
     *   listener is probably calling itself again.
     */
    emit(name, event, { thisArg, isCurrent } = {}) {
        const list = this.#listeners.get(name);
        if (!list || list.length === 0) return;

        if (this.#depth >= MAX_DEPTH) {
            throw new RangeError(
                `event "${String(name)}" nested more than ${MAX_DEPTH} levels deep; ` +
                `a listener is probably re-triggering itself`
            );
        }

        const snapshot = list.slice();
        const errors = [];
        this.#depth++;

        try {
            for (const entry of snapshot) {
                if (!entry.active) continue;

                try {
                    entry.fn.call(thisArg, event);
                } catch (err) {
                    errors.push(err);
                }

                if (isCurrent && !isCurrent()) break;
            }
        } finally {
            this.#depth--;
        }

        if (errors.length === 1) throw errors[0];
        if (errors.length > 1) {
            throw new AggregateError(
                errors,
                `${errors.length} listeners failed for "${String(name)}"`
            );
        }
    }
}