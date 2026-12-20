/**
 *
 * Reldens - Server Teardown
 *
 * Playwright globalTeardown: shuts down every next numbered instance (E2eServerInstances, server-2), restores the
 * security state changed by the last test (bans, address lists, reset emails and mailer), gracefully shuts down the game
 * server after the test suite completes and, once no server writes anymore, brings the database back to its baseline
 * (DatabaseBaseline), so the last test never reaches the next run on the same database. A numbered instance runs the
 * same shutdown from its own process before it ends.
 *
 */

const { projectRequire } = require('../project-require');
const { Logger } = projectRequire('@reldens/utils');
const { CollectGameData } = require('./collect-game-data');
const { SecurityState } = require('./helpers/security-state');
const { DatabaseBaseline } = require('./helpers/database-baseline');
const { E2eServerInstances } = require('./helpers/e2e-server-instances');

class ServerTeardown
{
    static async run()
    {
        await E2eServerInstances.stopInstances();
        let serverManager = CollectGameData.serverManager;
        if(!serverManager) {
            Logger.info('[server-teardown] No server manager to shut down.');
            return;
        }
        if(!serverManager.gameServer) {
            Logger.info('[server-teardown] No game server to shut down.');
            return;
        }
        await SecurityState.resetAll(serverManager);
        await serverManager.gameServer.gracefullyShutdown(false);
        Logger.info('[server-teardown] Server shutdown complete.');
    }
}

module.exports = async function()
{
    await ServerTeardown.run();
    if(0 < DatabaseBaseline.tablesNames.length){
        await DatabaseBaseline.restore();
    }
};

module.exports.ServerTeardown = ServerTeardown;
