/**
 *
 * Reldens - Test Client Engine Frames
 *
 * Tests how the client engine times and draws its frames (exclusive group, the own player in the town): with the
 * default options, with and without the fps.smoothStep config row (cameraRoundPixels has none), the Phaser averaged
 * time is off and the camera is not rounded to whole pixels. Every engine step gets the even time: the first frame
 * after the loop delta is reset (as when a hidden browser tab is shown again) keeps the received time, and the time
 * given to every next frame is the one that passed since the previous one and never goes back. With both options
 * changed every step gets the received time and the averaged delta, and the camera draws on whole pixels.
 *
 */

const { BaseE2eTest } = require('./base-e2e-test');
const { Login } = require('./helpers/login');
const { MovementScenario } = require('./helpers/movement-scenario');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestClientEngineFrames
{

    static SMOOTH_STEP_PATH = 'client/gameEngine/fps/smoothStep';
    static ROUND_PIXELS_PATH = 'client/general/engine/cameraRoundPixels';
    static FRAMES_COUNT = 30;
    static RECORD_FRAMES = (framesCount) => new Promise((resolve) => {
        let gameEngine = window.reldens.gameEngine;
        let recorded = {
            smoothStep: gameEngine.loop.smoothStep,
            roundPixels: window.reldens.getActiveScene().cameras.main.roundPixels,
            frames: []
        };
        let recordFrame = (time, delta) => {
            recorded.frames.push({
                time,
                delta,
                frameTime: gameEngine.frameTime,
                receivedTime: gameEngine.loop.now,
                receivedDelta: gameEngine.loop.delta
            });
            if(framesCount > recorded.frames.length){
                return;
            }
            gameEngine.events.off('prestep', recordFrame);
            resolve(recorded);
        };
        gameEngine.loop.resetDelta();
        gameEngine.events.on('prestep', recordFrame);
    });

    static async recordTownFrames(context)
    {
        await MovementScenario.enterReadyRoom(context, Login.TOWN_ROOM_NAME, false);
        return await context.page.evaluate(
            TestClientEngineFrames.RECORD_FRAMES,
            TestClientEngineFrames.FRAMES_COUNT
        );
    }

    static expectEvenFrames(recorded)
    {
        let frames = recorded.frames;
        expect(
            {smoothStep: recorded.smoothStep, roundPixels: recorded.roundPixels},
            'The averaged time is off and the camera is not rounded'
        ).toEqual({smoothStep: false, roundPixels: false});
        let firstFrame = [...frames].shift();
        expect(firstFrame.time, 'The first frame after a reset keeps the received time').toBe(firstFrame.receivedTime);
        expect(firstFrame.delta, 'The first frame after a reset keeps the received delta')
            .toBeCloseTo(firstFrame.receivedDelta, 4);
        expect(frames.map((frame) => frame.frameTime), 'The engine keeps the time of every step')
            .toEqual(frames.map((frame) => frame.time));
        expect(frames.slice(1).map((frame) => frame.delta), 'Every step gets the time passed since the previous one')
            .toEqual(frames.slice(1).map((frame, frameIndex) => frame.time - frames[frameIndex].time));
        expect(frames.filter((frame) => 0 > frame.delta), 'The time never goes back').toEqual([]);
    }

    static async runDefaultOptionsTest(context)
    {
        TestClientEngineFrames.expectEvenFrames(await TestClientEngineFrames.recordTownFrames(context));
    }

    static async runMissingOptionTest(context)
    {
        await E2eSeedAndRestoreApi.removeConfig(
            context.gameConfig,
            context.e2eGroup,
            TestClientEngineFrames.SMOOTH_STEP_PATH
        );
        TestClientEngineFrames.expectEvenFrames(await TestClientEngineFrames.recordTownFrames(context));
    }

    static async runChangedOptionsTest(context)
    {
        await E2eSeedAndRestoreApi.overrideConfigs(context.gameConfig, context.e2eGroup, {
            [TestClientEngineFrames.SMOOTH_STEP_PATH]: true,
            [TestClientEngineFrames.ROUND_PIXELS_PATH]: true
        });
        let recorded = await TestClientEngineFrames.recordTownFrames(context);
        expect(
            {smoothStep: recorded.smoothStep, roundPixels: recorded.roundPixels},
            'The averaged time is on and the camera draws on whole pixels'
        ).toEqual({smoothStep: true, roundPixels: true});
        expect(
            recorded.frames.map((frame) => [frame.time, frame.frameTime, frame.delta]),
            'Every step gets the received time and the averaged delta'
        ).toEqual(recorded.frames.map((frame) => [frame.receivedTime, frame.receivedTime, frame.receivedDelta]));
    }

    static run()
    {
        test.describe('Client Engine Frames', () => {
            test('the default engine options give every frame an even time and a camera not rounded', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestClientEngineFrames.runDefaultOptionsTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the averaged time option without its config row keeps the even time', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestClientEngineFrames.runMissingOptionTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the changed engine options give every frame the averaged time and a camera on whole pixels', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestClientEngineFrames.runChangedOptionsTest({page, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestClientEngineFrames.run();
