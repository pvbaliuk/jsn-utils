export type WithIdempotencyId = {
    idempotencyId?: string;
}

export type InFlightDeduper = {
    use: <R extends any>(key: string, fn: () => R | Promise<R>) => Promise<Awaited<R>>;
    maybeIdempotent: <R extends any>(p: WithIdempotencyId, fn: () => R | Promise<R>) => Promise<Awaited<R>>;
};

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

        promise = Promise.resolve(fn())
            .finally(() => {
                __promises.delete(key);
            });

        __promises.set(key, promise);
        return promise;
    }

    function maybeIdempotent<R extends any>(p: WithIdempotencyId, fn: () => R | Promise<R>): Promise<Awaited<R>> {
        if (p.idempotencyId)
            return use(p.idempotencyId, fn);

        return Promise.resolve(fn());
    }

    return {
        use,
        maybeIdempotent,
    };
}
