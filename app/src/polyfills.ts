// Polyfills for LG webOS 4+ (Chromium 53+). Must execute before any other imports.

(function installChrome53Polyfills() {
  // 1. globalThis (Chrome 71+)
  if (typeof globalThis === 'undefined') {
    const g =
      typeof window !== 'undefined'
        ? window
        : typeof self !== 'undefined'
          ? self
          : ({} as typeof globalThis);
    (g as unknown as { globalThis: typeof globalThis }).globalThis = g;
  }

  // 2. queueMicrotask (Chrome 71+)
  if (typeof globalThis.queueMicrotask !== 'function') {
    const resolved = Promise.resolve();
    globalThis.queueMicrotask = function queueMicrotask(callback: VoidFunction) {
      resolved.then(callback).catch((err) => {
        setTimeout(() => {
          throw err;
        }, 0);
      });
    };
  }

  // 3. Array.prototype.flat & flatMap (Chrome 69+)
  if (typeof Array.prototype.flat !== 'function') {
    Object.defineProperty(Array.prototype, 'flat', {
      configurable: true,
      writable: true,
      value: function flat<T>(this: T[], depth = 1): unknown[] {
        const maxDepth = depth === undefined ? 1 : Number(depth);
        const out: unknown[] = [];
        const walk = (arr: unknown[], d: number) => {
          for (let i = 0; i < arr.length; i++) {
            if (!(i in arr)) continue;
            const val = arr[i];
            if (d > 0 && Array.isArray(val)) {
              walk(val, d - 1);
            } else {
              out.push(val);
            }
          }
        };
        walk(this as unknown[], maxDepth > 0 ? maxDepth : 0);
        return out;
      },
    });
  }

  if (typeof Array.prototype.flatMap !== 'function') {
    Object.defineProperty(Array.prototype, 'flatMap', {
      configurable: true,
      writable: true,
      value: function flatMap<T, U, This = undefined>(
        this: T[],
        callback: (this: This, value: T, index: number, array: T[]) => U | ReadonlyArray<U>,
        thisArg?: This,
      ): U[] {
        const mapped = Array.prototype.map.call(this, callback, thisArg) as unknown[];
        return (mapped as unknown[][]).flat(1) as U[];
      },
    });
  }

  // 4. Object.fromEntries (Chrome 73+)
  if (typeof Object.fromEntries !== 'function') {
    Object.fromEntries = function fromEntries<T = unknown>(
      entries: Iterable<readonly [PropertyKey, T]>,
    ): { [k: string]: T } {
      const obj: { [k: string]: T } = {};
      for (const entry of entries) {
        if (entry != null) {
          obj[String(entry[0])] = entry[1];
        }
      }
      return obj;
    } as typeof Object.fromEntries;
  }

  // 5. String.prototype.replaceAll (Chrome 85+)
  if (typeof (String.prototype as unknown as { replaceAll?: unknown }).replaceAll !== 'function') {
    Object.defineProperty(String.prototype, 'replaceAll', {
      configurable: true,
      writable: true,
      value: function replaceAll(
        this: string,
        searchValue: string | RegExp,
        replaceValue: string | ((substring: string, ...args: unknown[]) => string),
      ): string {
        const str = String(this);
        if (searchValue instanceof RegExp) {
          if (!searchValue.global) {
            throw new TypeError('String.prototype.replaceAll called with a non-global RegExp argument');
          }
          return str.replace(searchValue, replaceValue as string);
        }
        const search = String(searchValue);
        if (search === '') {
          const parts = Array.from(str);
          if (typeof replaceValue === 'function') {
            let out = replaceValue('', 0, str);
            for (let i = 0; i < parts.length; i++) {
              out += parts[i] + replaceValue('', i + 1, str);
            }
            return out;
          }
          return parts.join(replaceValue)
            ? replaceValue + parts.join(replaceValue) + replaceValue
            : replaceValue;
        }
        if (typeof replaceValue === 'function') {
          return str.split(search).reduce((acc, chunk, idx, arr) => {
            if (idx === 0) return chunk;
            const offset =
              arr.slice(0, idx).join(search).length + (idx - 1) * search.length;
            return acc + replaceValue(search, offset, str) + chunk;
          }, '');
        }
        return str.split(search).join(replaceValue);
      },
    });
  }

  // 6. Promise.allSettled (Chrome 76+)
  if (typeof Promise.allSettled !== 'function') {
    Promise.allSettled = function allSettled<T>(values: Iterable<T | PromiseLike<T>>) {
      const items = Array.from(values);
      return Promise.all(
        items.map((item) =>
          Promise.resolve(item).then(
            (value) => ({ status: 'fulfilled' as const, value }),
            (reason) => ({ status: 'rejected' as const, reason }),
          ),
        ),
      );
    } as typeof Promise.allSettled;
  }

  // 7. Object.entries & Object.values (Chrome 54+, needed on webOS 4.x Chrome 53)
  if (typeof Object.entries !== 'function') {
    Object.entries = function entries<T>(obj: { [s: string]: T } | ArrayLike<T>): [string, T][] {
      const keys = Object.keys(obj);
      const out: [string, T][] = [];
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        out.push([k, (obj as Record<string, T>)[k]]);
      }
      return out;
    } as typeof Object.entries;
  }

  if (typeof Object.values !== 'function') {
    Object.values = function values<T>(obj: { [s: string]: T } | ArrayLike<T>): T[] {
      const keys = Object.keys(obj);
      const out: T[] = [];
      for (let i = 0; i < keys.length; i++) {
        out.push((obj as Record<string, T>)[keys[i]]);
      }
      return out;
    } as typeof Object.values;
  }

  // 8. String.prototype.padStart & padEnd (Chrome 57+)
  if (typeof String.prototype.padStart !== 'function') {
    Object.defineProperty(String.prototype, 'padStart', {
      configurable: true,
      writable: true,
      value: function padStart(this: string, targetLength: number, padString?: string): string {
        const str = String(this);
        const len = targetLength >> 0;
        if (str.length >= len) return str;
        let pad = padString === undefined ? ' ' : String(padString);
        if (!pad) return str;
        const needed = len - str.length;
        while (pad.length < needed) pad += pad;
        return pad.slice(0, needed) + str;
      },
    });
  }

  if (typeof String.prototype.padEnd !== 'function') {
    Object.defineProperty(String.prototype, 'padEnd', {
      configurable: true,
      writable: true,
      value: function padEnd(this: string, targetLength: number, padString?: string): string {
        const str = String(this);
        const len = targetLength >> 0;
        if (str.length >= len) return str;
        let pad = padString === undefined ? ' ' : String(padString);
        if (!pad) return str;
        const needed = len - str.length;
        while (pad.length < needed) pad += pad;
        return str + pad.slice(0, needed);
      },
    });
  }

  // 9. Promise.prototype.finally (Chrome 63+)
  if (typeof Promise.prototype.finally !== 'function') {
    Object.defineProperty(Promise.prototype, 'finally', {
      configurable: true,
      writable: true,
      value: function finallyPolyfill<T>(this: Promise<T>, onFinally?: (() => void) | null): Promise<T> {
        const P = this.constructor as PromiseConstructor;
        if (typeof onFinally !== 'function') return this;
        return this.then(
          (val) => P.resolve(onFinally()).then(() => val),
          (err) => P.resolve(onFinally()).then(() => { throw err; }),
        );
      },
    });
  }

  // 10. AbortController (Chrome 66+)
  if (typeof globalThis.AbortController === 'undefined') {
    (globalThis as unknown as { AbortController: unknown }).AbortController = class AbortControllerPolyfill {
      signal = {
        aborted: false,
        reason: undefined as unknown,
        onabort: null as (() => void) | null,
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent() { return false; },
      };
      abort(reason?: unknown) {
        if (this.signal.aborted) return;
        this.signal.aborted = true;
        this.signal.reason = reason;
        if (typeof this.signal.onabort === 'function') {
          try { this.signal.onabort(); } catch (e) {}
        }
      }
    };
  }
})();
