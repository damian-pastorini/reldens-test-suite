/**
 *
 * Reldens - EnvironmentValuesRestorer
 *
 * Captures the given process environment values before a test changes them and restores them after it, deleting the
 * values that were not set before. A callback can be run with its own environment values (a value false runs it without
 * that variable), the previous ones are restored even when the callback fails, so no other test reads them.
 *
 */

const { projectRequire } = require('../project-require');
const { sc } = projectRequire('@reldens/utils');

class EnvironmentValuesRestorer
{

    /**
     * @param {Array<string>} keys
     * @returns {Object<string, string|boolean>}
     */
    static capture(keys)
    {
        let previousEnvironment = {};
        for(let key of keys){
            previousEnvironment[key] = sc.get(process.env, key, false);
        }
        return previousEnvironment;
    }

    /**
     * @param {Object<string, string|boolean>} previousEnvironment
     */
    static restore(previousEnvironment)
    {
        for(let key of Object.keys(previousEnvironment)){
            if(false === previousEnvironment[key]){
                delete process.env[key];
                continue;
            }
            process.env[key] = previousEnvironment[key];
        }
    }

    /**
     * @param {Object<string, string|boolean>} environmentValues
     * @param {function(): any} runCallback
     * @returns {Promise<any>}
     */
    static async runWith(environmentValues, runCallback)
    {
        let previousEnvironment = EnvironmentValuesRestorer.capture(Object.keys(environmentValues));
        let runResult = false;
        let runError = false;
        EnvironmentValuesRestorer.restore(environmentValues);
        try {
            runResult = await runCallback();
        } catch(error) {
            runError = error;
        }
        EnvironmentValuesRestorer.restore(previousEnvironment);
        if(runError){
            throw runError;
        }
        return runResult;
    }

}

module.exports.EnvironmentValuesRestorer = EnvironmentValuesRestorer;
