/**
 *
 * Reldens - Failed Page Log
 *
 * Writes to tests.log what a page of a failed test was doing when it failed, so a failure that comes and goes can be
 * explained without a second run: the errors the browser showed since the page was opened
 * (ClientPredictionSteps.recordBrowserErrors), the active room of the game client, whether it was changing scene,
 * whether the browser had the page hidden, and every engine scene with its status (the Phaser scene status: 3 loading,
 * 5 running) and the files its loader still waits for. A test that ends as expected writes nothing.
 *
 */

const { projectRequire } = require('../../project-require');
const { Logger, sc } = projectRequire('@reldens/utils');

class FailedPageLog
{

    static async write(page, browserErrors, testInfo, pageName)
    {
        if(page.isClosed() || testInfo.expectedStatus === testInfo.status){
            return false;
        }
        try {
            let gameState = await page.evaluate(() => ({
                url: window.location.href,
                isHidden: document.hidden,
                activeRoom: window.reldens?.activeRoomEvents?.roomName,
                isChangingScene: window.reldens?.isChangingScene,
                scenes: (window.reldens?.gameEngine?.scene.scenes || []).map(scene => ({
                    key: scene.sys.settings.key,
                    status: scene.sys.settings.status,
                    loadingFiles: [...(scene.load?.list || []), ...(scene.load?.inflight || [])].map(file => file.key)
                }))
            }));
            Logger.error(
                '[failed-page-log] '+testInfo.title+' - '+pageName+': '+sc.toJsonString({browserErrors, gameState})
            );
            return true;
        } catch(error) {
            Logger.error('[failed-page-log] The state of '+pageName+' could not be read: '+error.message);
            return false;
        }
    }

}

module.exports.FailedPageLog = FailedPageLog;
