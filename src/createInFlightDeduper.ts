export type WithIdempotencyId = {
    idempotencyId?: string;
}

export type InFlightDeduper = {
    use: <R>(key: string, fn: () => R | Promise<R>) => Promise<Awaited<R>>;
    maybeIdempotent: <R>(p: WithIdempotencyId, fn: () => R | Promise<R>) => Promise<Awaited<R>>;
};

/**
 * @template R
 * @param {() => (Promise<R> | R)} fn
 * @returns {Promise<Awaited<R>>}
 */
const promiseTry = <R>(fn: () => R | Promise<R>): Promise<Awaited<R>> => {
    try{
        return Promise.resolve(fn());
    }catch(e){
        return Promise.reject(e);
    }
}

/**
 * Creates a deduplicator for in-flight promises or sync functions.
 * Prevents duplicate executions for the same key while a promise is pending.
 * Clears the entry after settlement.
 * @returns {InFlightDeduper}
 */
export function createInFlightDeduper(): InFlightDeduper {
    const __promises = new Map<string, Promise<any>>();

    function use<R extends any>(key: string, fn: () => R | Promise<R>): Promise<Awaited<R>> {
        let promise = __promises.get(key);
        if (promise)
            return promise;

        promise = promiseTry(fn)
            .finally(() => {
                __promises.delete(key);
            });

        __promises.set(key, promise);
        return promise;
    }

    function maybeIdempotent<R extends any>(p: WithIdempotencyId, fn: () => R | Promise<R>): Promise<Awaited<R>> {
        return p.idempotencyId ? use(p.idempotencyId, fn) : promiseTry(fn);
    }

    return {
        use,
        maybeIdempotent,
    };
}
