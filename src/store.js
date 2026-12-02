import { Emitter } from './emitter.js';

const defaultSerialize = (value, key) => ({ key, value });
const defaultDeserialize = (record, store) => store.add(record.key, record.value);

/**
 * Collection keyed by string/number.
 * Emits events when structure changes (add / delete / clear / load)
 * and can save itself to storage (default: localStorage).
 *
 * Store never looks inside the values.
 * What is written to storage and how records are applied back
 * is completely controlled by serialize / deserialize.
 *
 * Events (listener this === the store):
 *   add     { name, store, key, value }
 *   delete  { name, store, key, value }   // value = what was removed
 *   clear   { name, store, removed }      // removed = Map of old content
 *   load    { name, store, count }        // fired after successful load
 */
export class Store {
  #name;
  #items = new Map();
  #emitter = new Emitter();
  #storage;
  #serialize;
  #deserialize;
  #loading = false;
  #saveRequestedWhileLoading = false;

  constructor(name, { storage, serialize = defaultSerialize, deserialize = defaultDeserialize } = {}) {
    if (typeof name !== 'string' || name === '') {
      throw new TypeError('Store name must be a non-empty string (it is used as storage key)');
    }
    if (typeof serialize !== 'function' || typeof deserialize !== 'function') {
      throw new TypeError('serialize and deserialize must be functions');
    }

    this.#name = name;
    this.#storage = storage;
    this.#serialize = serialize;
    this.#deserialize = deserialize;
  }

  get size() {
    return this.#items.size;
  }

  get(key) {
    return this.#items.get(key);
  }

  has(key) {
    return this.#items.has(key);
  }

  /**
   * Add value under key.
   * If key already exists it is first deleted then added again
   * (so listeners that only handle add/delete stay correct).
   * Adding the exact same value (Object.is) does nothing.
   */
  add(key, value) {
    if (this.#items.has(key)) {
      if (Object.is(this.#items.get(key), value)) return this;
      this.delete(key);
    }
    this.#items.set(key, value);
    this.#emit('add', { key, value });
    return this;
  }

  delete(key) {
    if (!this.#items.has(key)) return this;
    const value = this.#items.get(key);
    this.#items.delete(key);
    this.#emit('delete', { key, value });
    return this;
  }

  /**
   * Remove everything and emit clear once.
   * Clearing an already empty store does nothing.
   */
  clear() {
    if (this.#items.size === 0) return this;
    const removed = this.#items;
    this.#items = new Map();
    this.#emit('clear', { removed });
    return this;
  }

  /**
   * Sum of fn(value, key).
   * Throws if the callback returns something that is not a number.
   */
  sum(fn) {
    let total = 0;
    for (const [key, value] of this.#items) {
      const n = fn(value, key);
      if (typeof n !== 'number' || Number.isNaN(n)) {
        throw new TypeError(
          `sum(): callback returned ${String(n)} for key ${String(key)}, expected a number`
        );
      }
      total += n;
    }
    return total;
  }

  /** Iterate in insertion order. */
  forEach(fn) {
    for (const [key, value] of this.#items) {
      fn(value, key);
    }
  }

  any(fn) {
    for (const [key, value] of this.#items) {
      if (fn(value, key)) return true;
    }
    return false;
  }

  watch(eventName, fn) {
    return this.#emitter.on(eventName, fn);
  }

  /**
   * Save current content as JSON array under the store name.
   * Records that serialize to null / undefined / false are skipped.
   * Empty store writes [].
   *
   * If save() is called while load() is still running, it is delayed
   * until load finishes so we never overwrite good data with half-loaded state.
   */
  save() {
    if (this.#loading) {
      this.#saveRequestedWhileLoading = true;
      return this;
    }

    const records = [];
    for (const [key, value] of this.#items) {
      const record = this.#serialize(value, key);
      if (record === null || record === undefined || record === false) continue;
      records.push(record);
    }

    this.#getStorage().setItem(this.#name, JSON.stringify(records));
    return this;
  }

  /**
   * Load records from storage and feed them one by one to deserialize(record, store).
   * How each record is applied (add, update, ignore...) is decided by the caller.
   * load always merges.
   *
   * Missing data, broken JSON or non-array → store stays untouched, no throw.
   * If deserialize throws, remaining records are still processed,
   * errors are collected and rethrown at the end.
   * Any save requested during a failed load is discarded
   * so the only intact copy (storage) is not overwritten.
   */
  load() {
    let records;
    try {
      const raw = this.#getStorage().getItem(this.#name);
      if (raw === null || raw === undefined) return this;
      records = JSON.parse(raw);
    } catch (err) {
      if (err instanceof SyntaxError) return this; // bad JSON → ignore
      throw err; // real storage problem
    }

    if (!Array.isArray(records)) return this;

    const errors = [];
    this.#loading = true;
    this.#saveRequestedWhileLoading = false;

    try {
      for (const record of records) {
        try {
          this.#deserialize(record, this);
        } catch (err) {
          errors.push(err);
        }
      }
    } finally {
      this.#loading = false;
    }

    const saveRequested = this.#saveRequestedWhileLoading;
    this.#saveRequestedWhileLoading = false;

    if (errors.length > 0) {
      throw errors.length === 1
        ? errors[0]
        : new AggregateError(
            errors,
            `${errors.length} records failed to load into "${this.#name}"`
          );
    }

    this.#emit('load', { count: records.length });
    if (saveRequested) this.save();
    return this;
  }

  #getStorage() {
    if (this.#storage) return this.#storage;

    let ls;
    try {
      ls = globalThis.localStorage;
    } catch {
      ls = undefined; // SecurityError in sandboxed iframe etc.
    }

    if (!ls) {
      throw new Error(
        `Store "${this.#name}": no storage available; pass { storage } in the options`
      );
    }
    return ls;
  }

  #emit(name, payload) {
    this.#emitter.emit(name, { ...payload, name, store: this }, { thisArg: this });
  }
}