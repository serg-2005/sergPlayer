// Polyfills for LG webOS 5 (Chromium 68). Must execute before any other imports.

(function installChrome68Polyfills() {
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
})();
