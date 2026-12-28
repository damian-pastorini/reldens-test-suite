/**
 *
 * Reldens - MinimapOptionsSteps
 *
 * Stores the minimap options of a case before the login: the client/ui/minimap system options overridden on the running
 * server (a REMOVED option is removed from the server and from the initial client config), the minimap options of the
 * rooms customData and the showOnMinimap of the objects client_params, with the rooms reloaded. Every change is restored
 * by the e2e group.
 *
 */

const { projectRequire } = require('../../project-require');
const { E2eSeedAndRestoreApi } = require('./e2e-seed-and-restore-api');
const { InitialClientConfig } = require('./initial-client-config');
const { SecurityApi } = require('./security-api');
const { sc } = projectRequire('@reldens/utils');

class MinimapOptionsSteps
{

    static OPTIONS_PATH = 'client/ui/minimap';
    static REMOVED = null;

    /**
     * @param {Object} context
     * @param {Object<string, *>} options
     * @returns {Promise<void>}
     */
    static async storeSystemOptions(context, options)
    {
        await InitialClientConfig.merge(
            context.page,
            MinimapOptionsSteps.OPTIONS_PATH,
            {},
            Object.keys(options).filter((optionKey) => MinimapOptionsSteps.REMOVED === options[optionKey])
        );
        for(let optionKey of Object.keys(options)){
            let optionPath = MinimapOptionsSteps.OPTIONS_PATH+'/'+optionKey;
            if(MinimapOptionsSteps.REMOVED === options[optionKey]){
                await E2eSeedAndRestoreApi.removeConfig(context.gameConfig, context.e2eGroup, optionPath);
                continue;
            }
            await E2eSeedAndRestoreApi.overrideConfig(
                context.gameConfig,
                context.e2eGroup,
                optionPath,
                options[optionKey]
            );
        }
    }

    /**
     * @param {Object} context
     * @param {Object<string, Object>} roomsOptions
     * @returns {Promise<void>}
     */
    static async storeRoomsOptions(context, roomsOptions)
    {
        for(let roomName of Object.keys(roomsOptions)){
            let roomRow = [...await E2eSeedAndRestoreApi.loadRows(context.gameConfig, 'rooms', {name: roomName})].shift();
            await E2eSeedAndRestoreApi.updateWithPreserve(
                context.gameConfig,
                context.e2eGroup,
                'rooms',
                {name: roomName},
                {
                    customData: sc.toJsonString(
                        Object.assign(sc.toJson(roomRow.customData, {}), {minimap: roomsOptions[roomName]})
                    )
                }
            );
        }
        await SecurityApi.request(context.gameConfig, 'POST', '/api/e2e/data/reload-rooms', {
            group: context.e2eGroup,
            roomsNames: Object.keys(roomsOptions)
        });
    }

    /**
     * @param {Object} context
     * @param {string} roomName
     * @param {Object<string, boolean>} objectsOptions
     * @returns {Promise<void>}
     */
    static async storeObjectsOptions(context, roomName, objectsOptions)
    {
        let clientKeys = Object.keys(objectsOptions);
        if(0 === clientKeys.length){
            return;
        }
        for(let clientKey of clientKeys){
            let objectRow = [
                ...await E2eSeedAndRestoreApi.loadRows(context.gameConfig, 'objects', {client_key: clientKey})
            ].shift();
            await E2eSeedAndRestoreApi.updateWithPreserve(
                context.gameConfig,
                context.e2eGroup,
                'objects',
                {id: objectRow.id},
                {
                    client_params: sc.toJsonString(
                        Object.assign(sc.toJson(objectRow.client_params, {}), {showOnMinimap: objectsOptions[clientKey]})
                    )
                }
            );
        }
        await SecurityApi.request(context.gameConfig, 'POST', '/api/e2e/data/reload-rooms', {
            group: context.e2eGroup,
            roomsNames: [roomName]
        });
    }

}

module.exports.MinimapOptionsSteps = MinimapOptionsSteps;
