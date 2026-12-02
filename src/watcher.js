import { Emitter } from './emitter.js';

/**
 * Wraps a normal object. All reads and writes go through get/set.
 * When a value really changes, an event with the same name as the property is fired.
 *
 * Example:
 *   const cup = new Watcher({ count: 0 });
 *   const off = cup.watch('count', function (e) {
 *     // e.then, e.now, this === cup.target
 *   });
 *   cup.set('count', 2); // true → listener runs
 *   cup.set('count', 2); // false → nothing happens
 *   off();
 */
export class Watcher {
    #target;
    #emitter = new Emitter();
    // tracks how many times each property was changed
    // used to skip stale nested dispatches
    #versions = new Map();

    constructor(target, listeners = {}) {
        if (target === null || typeof target !== 'object') {
            throw new TypeError(
                `Watcher target must be an object, got ${target === null ? 'null' : typeof target}`
            );
        }

        this.#target = target;

        for (const [eventName, fn] of Object.entries(listeners ?? {})) {
            this.watch(eventName, fn);
        }
    }

    get target() {
        return this.#target;
    }

    get(prop) {
        return this.#target[prop];
    }

    /**
     * Set a new value and notify listeners if it actually changed.
     * Comparison is done with Object.is (NaN === NaN, +0 !== -0, objects by reference).
     * Returns true when the value changed, false otherwise.
     */
    set(prop, value) {
        const then = this.#target[prop];
        if (Object.is(then, value)) return false;

        this.#target[prop] = value;

        const version = (this.#versions.get(prop) ?? 0) + 1;
        this.#versions.set(prop, version);

        // if some listener changes the same property again during emit,
        // the nested set will notify with the newer value and we skip
        // the rest of this (now outdated) round
        this.#emitter.emit(prop, this.#event(prop, { then, now: value }), {
            thisArg: this.#target,
            isCurrent: () => this.#versions.get(prop) === version,
        });

        return true;
    }

    watch(eventName, fn) {
        return this.#emitter.on(eventName, fn);
    }

    /**
     * Fire a custom event.
     * If payload is a plain object it is spread into the event.
     * Anything else is put under event.payload.
     * name, watcher and target are always set by us and cannot be overwritten.
     */
    raise(eventName, payload) {
        const extra =
            payload !== null && typeof payload === 'object' && !Array.isArray(payload)
                ? payload
                : payload === undefined
                    ? {}
                    : { payload };

        this.#emitter.emit(eventName, this.#event(eventName, extra), {
            thisArg: this.#target,
        });
    }

    #event(name, extra) {
        return {
            ...extra,
            name,
            watcher: this,
            target: this.#target,
        };
    }
}