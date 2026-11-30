import {createInFlightDeduper, type InFlightDeduper, wait} from '../src';

describe('createInFlightDeduper', () => {
    let deduper: InFlightDeduper;

    beforeEach(() => {
        jest.useFakeTimers();
        deduper = createInFlightDeduper();
    });

    afterEach(() => {
        jest.runOnlyPendingTimers();
        jest.useRealTimers();
    });

    it('executes function and returns its result', async () => {
        const fn = jest.fn(() => 'test');
        const result = await deduper.use('testFn', fn);
        expect(result).toBe('test');
        expect(fn).toHaveBeenCalledTimes(1);
    });

    it('deduplicates in-flight promises', async () => {
        const fn = jest.fn(async () => {
            await wait(100);
            return 'done';
        });

        const p1 = deduper.use('task-1', fn);
        jest.advanceTimersByTime(99);
        const p2 = deduper.use('task-1', fn);
        expect(p1).toBe(p2);

        jest.advanceTimersByTime(1);
        const r1 = await p1,
            r2 = await p2;

        expect(r1).toBe('done');
        expect(r1).toBe(r2);
        expect(fn).toHaveBeenCalledTimes(1);
    });

    it('allows new execution after previous promise settles', async () => {
        const fn = jest.fn(async () => 'done');

        await deduper.use('task-1', fn);
        await deduper.use('task-1', fn);

        expect(fn).toHaveBeenCalledTimes(2);
    });

    it('works with synchronous functions', async () => {
        const fn = jest.fn(() => 'sync');
        const result = await deduper.use('task-1', fn);
        expect(result).toBe('sync');
        expect(fn).toHaveBeenCalledTimes(1);
    });

    it('clears promise after rejection and allows retry', async () => {
        const errFn = jest.fn(async () => {throw new Error('test error')}),
            successFn = jest.fn(async () => 'done');

        await expect(deduper.use('task-1', errFn)).rejects.toThrow();
        const promise = deduper.use('task-1', successFn);

        await expect(promise).resolves.toBe('done');
    });

    //region Edge cases

    it('turns a synchronous throw into a rejected promise', async () => {
        let promise!: Promise<unknown>;

        expect(() => {
            promise = deduper.use('task-1', () => { throw new Error('sync'); });
        }).not.toThrow();

        await expect(promise).rejects.toThrow('sync');
    });

    it('does not block the key after a synchronous throw', async () => {
        await expect(deduper.use('task-1', () => { throw new Error('sync'); })).rejects.toThrow('sync');
        await expect(deduper.use('task-1', () => 'ok')).resolves.toBe('ok');
    });

    it('passes the same rejection to all concurrent callers and frees the key', async () => {
        const fn = jest.fn(async () => {
            await wait(100);
            throw new Error('boom');
        });

        const p1 = deduper.use('task-1', fn);
        const p2 = deduper.use('task-1', fn);
        jest.advanceTimersByTime(100);

        await expect(p1).rejects.toThrow('boom');
        await expect(p2).rejects.toThrow('boom');
        expect(fn).toHaveBeenCalledTimes(1);

        await expect(deduper.use('task-1', async () => 'retry')).resolves.toBe('retry');
    });

    //endregion

});

describe('createInFlightDeduper: unhandled rejections', () => {
    it('leaves no dangling rejected promises when every caller handles the error', async () => {
        const onUnhandled = jest.fn();
        process.on('unhandledRejection', onUnhandled);

        try {
            const deduper = createInFlightDeduper();
            const fn = async () => { throw new Error('boom'); };

            await Promise.allSettled([deduper.use('task-1', fn), deduper.use('task-1', fn)]);
            await new Promise(resolve => setImmediate(resolve));
        } finally {
            process.off('unhandledRejection', onUnhandled);
        }

        expect(onUnhandled).not.toHaveBeenCalled();
    });
});
