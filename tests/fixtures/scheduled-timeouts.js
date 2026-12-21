/**
 *
 * Reldens - ScheduledTimeouts
 *
 * Captures the setTimeout and setInterval calls made while a callback runs, instead of starting them, and runs the
 * captured timeouts on demand in their scheduled order (the timeouts a run callback schedules while the capture is
 * still active run in the same call), so a test controls when every delayed step happens and reads the delays used
 * (a captured timeout returns a handle with unref(), like the Node.js one, and clearTimeout removes it from the list);
 * the captured intervals are kept for the test to call each tick, each one identified by its position in the captured
 * list (from 1, the intervalId of the handle setInterval returns, a handle with unref() like the Node.js one), and the
 * clearInterval calls record the cleared identifiers.
 *
 */

class ScheduledTimeouts
{

    constructor()
    {
        /** @type {Array<{timeoutCallback: Function, delayMs: number}>} */
        this.scheduledTimeouts = [];
        /** @type {Array<{intervalCallback: Function, delayMs: number}>} */
        this.scheduledIntervals = [];
        /** @type {Array<number>} */
        this.clearedIntervals = [];
    }

    /**
     * @param {Function} callback
     * @returns {Promise<*>}
     */
    async capture(callback)
    {
        let originalSetTimeout = global.setTimeout;
        let originalSetInterval = global.setInterval;
        let originalClearInterval = global.clearInterval;
        let originalClearTimeout = global.clearTimeout;
        global.setTimeout = (timeoutCallback, delayMs) => {
            let scheduledTimeout = {timeoutCallback, delayMs, unref: () => true};
            this.scheduledTimeouts.push(scheduledTimeout);
            return scheduledTimeout;
        };
        global.clearTimeout = (timeoutHandle) => {
            this.scheduledTimeouts = this.scheduledTimeouts.filter(scheduled => timeoutHandle !== scheduled);
            originalClearTimeout(timeoutHandle);
        };
        global.setInterval = (intervalCallback, delayMs) => ({
            intervalId: this.scheduledIntervals.push({intervalCallback, delayMs}),
            unref: () => true
        });
        global.clearInterval = (intervalHandle) => this.clearedIntervals.push(intervalHandle?.intervalId || intervalHandle);
        let callbackResult = false;
        let callbackError = false;
        try {
            callbackResult = await callback();
        } catch(error) {
            callbackError = error;
        }
        global.setTimeout = originalSetTimeout;
        global.setInterval = originalSetInterval;
        global.clearInterval = originalClearInterval;
        global.clearTimeout = originalClearTimeout;
        if(callbackError){
            throw callbackError;
        }
        return callbackResult;
    }

    /**
     * @returns {Array<number>}
     */
    runAll()
    {
        let delays = [];
        while(0 < this.scheduledTimeouts.length){
            let scheduledTimeout = this.scheduledTimeouts.shift();
            delays.push(scheduledTimeout.delayMs);
            scheduledTimeout.timeoutCallback();
        }
        return delays;
    }

}

module.exports.ScheduledTimeouts = ScheduledTimeouts;
