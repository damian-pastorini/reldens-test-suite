/**
 *
 * Reldens - Test Scene Audios Loaded
 *
 * Tests the audios loaded when a player enters a room (exclusive group, the town with its stored music and the global
 * footstep, "reldens.allAudiosLoaded" and the "play" event of every audio instance recorded on the client): the event
 * fires one time for the global audios and one time for the room ones, and the music of the room starts one time; and
 * when the file of the music does not exist the event only fires for the global audios and nothing plays.
 *
 */

const { BaseE2eTest } = require('./base-e2e-test');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestSceneAudiosLoaded
{

    static GLOBAL_AUDIO_KEY = 'footstep';
    static MUSIC_KEY = 'reldens-new-age-town';
    static MUSIC_FILE = 'reldens-town.mp3';

    static async recordAudios(page)
    {
        await page.addInitScript(() => {
            window.e2eAudios = {loads: [], plays: []};
            let recordPlays = (audioManager, audios, currentScene, audio) => {
                audioManager.findAudio(audio.audio_key, currentScene.key).audio.audioInstance.on(
                    'play',
                    () => window.e2eAudios.plays.push(audio.audio_key)
                );
            };
            let recordLoad = (audioManager, audios) => {
                window.e2eAudios.loads.push(Object.values(audios).map(audio => audio.audio_key));
            };
            window.addEventListener('load', () => {
                window.reldens.events.on('reldens.audioLoaded', recordPlays);
                window.reldens.events.on('reldens.allAudiosLoaded', recordLoad);
            });
        });
    }

    static async fetchAudios(page)
    {
        return await page.evaluate(() => window.e2eAudios);
    }

    static async expectAudiosOnEnter(context, expectedAudios)
    {
        await TestSceneAudiosLoaded.recordAudios(context.page);
        await Login.loginRootPlayer(context.page, context.gameConfig, context.longRun);
        await expect.poll(
            async () => await TestSceneAudiosLoaded.fetchAudios(context.page),
            {message: 'Every load fires its event and the music starts', timeout: TimeConstants.SCENE_LOAD}
        ).toEqual(expectedAudios);
        await context.page.waitForTimeout(TimeConstants.ACTION);
        expect(
            await TestSceneAudiosLoaded.fetchAudios(context.page),
            'Nothing fires or starts again after the room is shown'
        ).toEqual(expectedAudios);
    }

    static async runMissingFileTest(context)
    {
        await context.page.route(
            '**/'+TestSceneAudiosLoaded.MUSIC_FILE+'*',
            (route) => route.fulfill({status: 404, body: ''})
        );
        await TestSceneAudiosLoaded.expectAudiosOnEnter(
            context,
            {loads: [[TestSceneAudiosLoaded.GLOBAL_AUDIO_KEY]], plays: []}
        );
    }

    static run()
    {
        test.describe('Scene Audios Loaded', () => {
            test('loaded audios event fires once for each load and the room music starts once', async ({ page, gameConfig, longRun }) => {
                await TestSceneAudiosLoaded.expectAudiosOnEnter({page, gameConfig, longRun}, {
                    loads: [[TestSceneAudiosLoaded.GLOBAL_AUDIO_KEY], [TestSceneAudiosLoaded.MUSIC_KEY]],
                    plays: [TestSceneAudiosLoaded.MUSIC_KEY]
                });
            });
            test('room music without its file fires no event and plays nothing', async ({ page, gameConfig, longRun }) => {
                await TestSceneAudiosLoaded.runMissingFileTest({page, gameConfig, longRun});
            });
        });
    }

}

TestSceneAudiosLoaded.run();
