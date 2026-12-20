/**
 *
 * Reldens - Player Reset
 *
 * HTTP client that calls the server's e2e reset endpoints before each test to restore the players and the rooms of the
 * parallel spec group the test belongs to to a known baseline, on server-1 and on every numbered instance
 * running (E2eServerInstances), so the live rooms, overrides and seeded rows of every server start clean. The players
 * are taken out of every server before any of them restores the database, so a player leaving one server never saves its
 * state over the rows another one restored. A reset that
 * fails on any server fails the test before it starts, so no test ever runs over the state an earlier one left.
 *
 */

const { expect } = require('@playwright/test');
const { SecurityApi } = require('./security-api');
const { E2eServerInstances } = require('./e2e-server-instances');

class PlayerReset
{
    static async resetAll(gameConfig, group)
    {
        let serversConfigs = [
            gameConfig,
            ...Object.keys(E2eServerInstances.fetchServersUrls()).map(
                serverKey => E2eServerInstances.forServer(gameConfig, serverKey)
            )
        ];
        await PlayerReset.requestServers(serversConfigs, '/api/e2e/take-players-out', group);
        await PlayerReset.requestServers(serversConfigs, '/api/e2e/reset-players', group);
    }

    static async requestServers(serversConfigs, resetPath, group)
    {
        for(let serverConfig of serversConfigs){
            expect(
                await SecurityApi.request(serverConfig, 'POST', resetPath, {group}),
                'The '+group+' group reset '+resetPath+' is done on '+SecurityApi.baseUrl(serverConfig)
            ).toEqual({ok: true});
        }
    }
}

module.exports.PlayerReset = PlayerReset;
