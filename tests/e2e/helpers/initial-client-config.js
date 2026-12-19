/**
 *
 * Reldens - Initial Client Config
 *
 * Overrides one value, merges several values into one node, or removes several values from it, in the initial client
 * config before the game reads it (an option without config row is missing in both the initial config and the login one,
 * so a spec removing it from the running server removes it here too). The server writes that config on start
 * (window.reldensInitialConfig) and the bundler serves it under a hashed script name, so it can not be routed by name:
 * an init script replaces the window property by a setter that changes the value by its path when the script sets it.
 * The values the game config of the login message also sets (merged before the engine starts) are assigned instead on
 * the reldens.beforeCreateEngine event of the game manager, hooked by a setter of window.reldens.
 *
 */

class InitialClientConfig
{

    static ENGINE_PATH = 'client/general/engine';

    static async override(page, configPath, value)
    {
        let pathKeys = configPath.split('/');
        let lastKey = pathKeys.pop();
        await InitialClientConfig.merge(page, pathKeys.join('/'), {[lastKey]: value});
    }

    static async merge(page, configPath, values, removedKeys = [])
    {
        await page.addInitScript((override) => {
            let storedConfig = false;
            let storeConfig = (initialConfig) => {
                let configNode = override.configPath.split('/').reduce((node, pathKey) => node[pathKey], initialConfig);
                Object.assign(configNode, override.values);
                for(let removedKey of override.removedKeys){
                    delete configNode[removedKey];
                }
                storedConfig = initialConfig;
            };
            Object.defineProperty(window, 'reldensInitialConfig', {
                configurable: true,
                get: () => storedConfig,
                set: storeConfig
            });
        }, {configPath, values, removedKeys});
    }

    static async overrideBeforeEngine(page, configPath, values)
    {
        await page.addInitScript((override) => {
            let storedGameManager = false;
            let applyOverride = () => Object.assign(storedGameManager.config.get(override.configPath), override.values);
            let storeGameManager = (gameManager) => {
                storedGameManager = gameManager;
                gameManager.events.on('reldens.beforeCreateEngine', applyOverride);
            };
            Object.defineProperty(window, 'reldens', {
                configurable: true,
                get: () => storedGameManager,
                set: storeGameManager
            });
        }, {configPath, values});
    }

}

module.exports.InitialClientConfig = InitialClientConfig;
