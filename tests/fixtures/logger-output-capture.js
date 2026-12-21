/**
 *
 * Reldens - LoggerOutputCapture
 *
 * Runs a callback while the Logger callback collects the lines of one log level, restores the previous Logger callback
 * and active levels, rethrows the callback error if any, and returns the collected lines as a single text. The calls to
 * the given Logger methods can be recorded instead, with their arguments as they were sent, in the list the test sends,
 * answering the callback result: the methods are restored the same way, so a failed callback never leaves the shared
 * Logger changed for the next tests.
 *
 */

const { projectRequire } = require('../project-require');
const { Logger, sc } = projectRequire('@reldens/utils');

class LoggerOutputCapture
{

    /**
     * @param {number} logLevel
     * @param {function(): Promise<any>} runCallback
     * @returns {Promise<string>}
     */
    static async capture(logLevel, runCallback)
    {
        let loggedLines = [];
        let runError = false;
        let previousCallback = Logger.callback;
        let previousLevels = Logger.activeLogLevels;
        Logger.activeLogLevels = [logLevel];
        Logger.callback = (...args) => loggedLines.push(sc.toJsonString(args));
        await runCallback().catch((error) => {
            runError = error;
        });
        Logger.callback = previousCallback;
        Logger.activeLogLevels = previousLevels;
        if(runError){
            throw runError;
        }
        return loggedLines.join(' ');
    }

    /**
     * @param {Array<string>} logMethods
     * @param {Array<Array<any>>} loggedCalls
     * @param {function(): Promise<any>} runCallback
     * @returns {Promise<any>}
     */
    static async recordCalls(logMethods, loggedCalls, runCallback)
    {
        let previousMethods = {};
        let runResult = false;
        let runError = false;
        for(let logMethod of logMethods){
            previousMethods[logMethod] = Logger[logMethod];
            Logger[logMethod] = (...logArguments) => loggedCalls.push(logArguments);
        }
        try {
            runResult = await runCallback();
        } catch(error) {
            runError = error;
        }
        Object.assign(Logger, previousMethods);
        if(runError){
            throw runError;
        }
        return runResult;
    }

}

module.exports.LoggerOutputCapture = LoggerOutputCapture;
