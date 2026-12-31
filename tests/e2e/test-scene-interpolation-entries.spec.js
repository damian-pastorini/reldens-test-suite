/**
 *
 * Reldens - Test Scene Interpolation Entries
 *
 * Tests the live scene objects interpolation (SceneDynamic.processObjectsPositionInterpolation) with crafted entries
 * (exclusive group, the town moving objects paused, every crafted sprite and entry removed after its step): a bullet
 * sprite 0.49 pixels away from its moving entry is on its position (the positions are rounded) and the entry ends
 * without moving it, a bullet sprite 0.5 pixels away keeps its entry and steps with the Linear interpolation, and an
 * object animation whose key has "bullet" in it (it has no bullet sprite) is moved by the object path. With the default
 * interpolation time, on five crafted frames per received position, an object advances the same distance on every frame
 * (moving or already stopped by the server) and stops its animation only once, when it arrives; a position received on
 * the way restarts that time; an object farther than the maximum distance is placed in one frame and one already on
 * its position ends its entry without any update.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { MovementScenario } = require('./helpers/movement-scenario');
const { InterpolationFramesRecorder } = require('./helpers/interpolation-frames-recorder');
const { InterpolatedFrameExpectation } = require('./helpers/interpolated-frame-expectation');
const { GameConst } = projectRequire('./lib/game/constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestSceneInterpolationEntries
{

    static START = {x: 100, y: 100};
    static ALMOST_ON_POSITION = {x: 100.49, y: 100};
    static HALF_PIXEL_AWAY = {x: 100.5, y: 100};
    static OBJECT_TARGET = {x: 140, y: 100};
    static PROBE_ENTRIES = (crafted) => {
        let scene = window.reldens.getActiveScene();
        let objectsPlugin = window.reldens.getFeature('objects');
        let runEntry = (key, entity, entry, isBulletSprite) => {
            if(isBulletSprite){
                objectsPlugin.bullets[key] = entity;
            }
            if(!isBulletSprite){
                scene.objectsAnimations[key] = entity;
            }
            scene.interpolateObjectsPositions[key] = Object.assign({mov: true}, entry);
            scene.processObjectsPositionInterpolation();
            let result = {position: {x: entity.x, y: entity.y}, isEntryKept: key in scene.interpolateObjectsPositions};
            delete objectsPlugin.bullets[key];
            delete scene.objectsAnimations[key];
            delete scene.interpolateObjectsPositions[key];
            return result;
        };
        let craftAnimation = () => ({
            x: crafted.start.x,
            y: crafted.start.y,
            key: 'e2e-bullet-object',
            autoStart: false,
            sceneSprite: {anims: {play: () => true, stop: () => true}},
            updateObjectDepth: () => 0,
            updateObjectAndSpritePositions: function(x, y){
                this.x = x;
                this.y = y;
            }
        });
        return {
            interpolationSpeed: scene.interpolationSpeed,
            almostOnPosition: runEntry('e2e-rounding-bullet-a', {...crafted.start}, crafted.almostOnPosition, true),
            halfPixelAway: runEntry('e2e-rounding-bullet-b', {...crafted.start}, crafted.halfPixelAway, true),
            bulletKeyObject: runEntry('e2e-bullet-object', craftAnimation(), crafted.objectTarget, false)
        };
    };

    static PROBE_TIMED_OBJECT = (crafted) => {
        let scene = window.reldens.getActiveScene();
        let objectKey = 'e2e-timed-object';
        let realEntries = scene.interpolateObjectsPositions;
        let realTimes = [scene.lastPositionsTime, scene.interpolationFrameTime, scene.interpolationFrameDelta];
        scene.interpolateObjectsPositions = {};
        scene.interpolationFrameTime = crafted.startTime;
        scene.interpolationFrameDelta = scene.interpolationTime / crafted.framesPerUpdate;
        let runUpdates = (updates) => {
            let stopCalls = [];
            let animation = {
                x: crafted.start.x,
                y: crafted.start.y,
                key: objectKey,
                autoStart: false,
                sceneSprite: {
                    anims: {play: () => true, stop: () => stopCalls.push(objectKey)},
                    characterAnimations: {stand: () => false}
                },
                updateObjectDepth: () => 0,
                updateObjectAndSpritePositions: function(x, y){
                    this.x = x;
                    this.y = y;
                }
            };
            let frames = [];
            scene.objectsAnimations[objectKey] = animation;
            for(let update of updates){
                scene.lastPositionsTime = scene.interpolationFrameTime;
                scene.interpolateObjectsPositions[objectKey] = {
                    x: crafted.start.x + (update.isFarther ? scene.interpolationMaxDistance : 0) + update.distance,
                    y: crafted.start.y,
                    mov: update.mov
                };
                for(let frameIndex = 0; frameIndex < update.frames; frameIndex++){
                    scene.interpolationFrameTime += scene.interpolationFrameDelta;
                    scene.processObjectsPositionInterpolation();
                    frames.push([animation.x, objectKey in scene.interpolateObjectsPositions, stopCalls.length]);
                }
            }
            delete scene.objectsAnimations[objectKey];
            delete scene.interpolateObjectsPositions[objectKey];
            return frames;
        };
        let results = {
            interpolationTime: scene.interpolationTime,
            interpolationMaxDistance: scene.interpolationMaxDistance,
            cases: crafted.cases.map(runUpdates)
        };
        scene.interpolateObjectsPositions = realEntries;
        scene.lastPositionsTime = realTimes[0];
        scene.interpolationFrameTime = realTimes[1];
        scene.interpolationFrameDelta = realTimes[2];
        return results;
    };

    static async runTimedObjectTest(context)
    {
        let pageErrors = InterpolationFramesRecorder.trackPageErrors(context.page);
        await MovementScenario.start(context.page, context.gameConfig, context.longRun);
        let start = TestSceneInterpolationEntries.START;
        let maxDistance = GameConst.INTERPOLATION.MAX_DISTANCE;
        let framesPerUpdate = 5;
        let walkUpdate = {distance: 40, mov: true, frames: framesPerUpdate};
        let stopUpdate = {distance: 40, mov: false, frames: 1};
        let results = await context.page.evaluate(TestSceneInterpolationEntries.PROBE_TIMED_OBJECT, {
            start,
            startTime: 1000,
            framesPerUpdate,
            cases: [
                [walkUpdate, stopUpdate, stopUpdate],
                [{distance: 40, mov: false, frames: framesPerUpdate}],
                [{distance: 40, mov: true, frames: 2}, {distance: 56, mov: true, frames: framesPerUpdate}],
                [{distance: 0, mov: true, frames: 1, isFarther: true}],
                [{distance: 1, mov: true, frames: 1, isFarther: true}],
                [{distance: 0, mov: false, frames: 1}]
            ]
        });
        expect(
            [results.interpolationTime, results.interpolationMaxDistance],
            'The scene reads the default interpolation time and maximum distance'
        ).toEqual([GameConst.INTERPOLATION.TIME, maxDistance]);
        let walkFrames = [[108, true, 0], [116, true, 0], [124, true, 0], [132, true, 0], [140, false, 0]];
        expect(
            results.cases[0],
            'A walking object advances the same distance on every frame, and its stop on the same position is played once'
        ).toEqual([...walkFrames, [140, false, 1], [140, false, 1]]);
        expect(results.cases[1], 'A stopped object advances the same and only stops its animation when it arrives').toEqual(
            [...walkFrames.slice(0, 4), [140, false, 1]]
        );
        expect(results.cases[2], 'A position received on the way is reached in the interpolation time from there').toEqual(
            [...walkFrames.slice(0, 2), ...walkFrames.map(frame => [frame[0] + 16, frame[1], frame[2]])]
        );
        let firstStep = InterpolatedFrameExpectation.interpolatedPosition(
            start,
            {x: start.x + maxDistance, y: start.y},
            1 / framesPerUpdate,
            InterpolatedFrameExpectation.TIMED_PRECISION
        );
        expect(results.cases[3], 'An object at the maximum distance is moved').toEqual([[firstStep.x, true, 0]]);
        expect(results.cases[4], 'An object farther than the maximum distance is placed in one frame').toEqual(
            [[start.x + maxDistance + 1, false, 0]]
        );
        expect(results.cases[5], 'An object already on its position ends its entry without any update').toEqual(
            [[start.x, false, 0]]
        );
        expect(pageErrors, 'The client never throws on the crafted timed entries').toEqual([]);
    }

    static async runEntriesTest(context)
    {
        let pageErrors = InterpolationFramesRecorder.trackPageErrors(context.page);
        await MovementScenario.start(context.page, context.gameConfig, context.longRun);
        let results = await context.page.evaluate(TestSceneInterpolationEntries.PROBE_ENTRIES, {
            start: TestSceneInterpolationEntries.START,
            almostOnPosition: TestSceneInterpolationEntries.ALMOST_ON_POSITION,
            halfPixelAway: TestSceneInterpolationEntries.HALF_PIXEL_AWAY,
            objectTarget: TestSceneInterpolationEntries.OBJECT_TARGET
        });
        let precision = InterpolatedFrameExpectation.OBJECT_PRECISION;
        expect(results.almostOnPosition, 'A sprite 0.49 pixels away ends its entry without moving').toEqual({
            position: TestSceneInterpolationEntries.START,
            isEntryKept: false
        });
        expect(results.halfPixelAway, 'A sprite 0.5 pixels away keeps its entry and steps with the interpolation').toEqual({
            position: InterpolatedFrameExpectation.interpolatedPosition(
                TestSceneInterpolationEntries.START,
                TestSceneInterpolationEntries.HALF_PIXEL_AWAY,
                results.interpolationSpeed,
                precision
            ),
            isEntryKept: true
        });
        expect(results.bulletKeyObject, 'An object animation with bullet in its key is moved by the object path').toEqual({
            position: InterpolatedFrameExpectation.interpolatedPosition(
                TestSceneInterpolationEntries.START,
                TestSceneInterpolationEntries.OBJECT_TARGET,
                results.interpolationSpeed,
                precision
            ),
            isEntryKept: true
        });
        expect(pageErrors, 'The client never throws on the crafted entries').toEqual([]);
    }

    static run()
    {
        test.describe('Scene Interpolation Entries', () => {
            test('the rounded entry boundary and an object key with bullet follow their interpolation paths', async ({ page, gameConfig, longRun }) => {
                await TestSceneInterpolationEntries.runEntriesTest({page, gameConfig, longRun});
            });
            test('an object reaches its received positions at a constant speed in the interpolation time', async ({ page, gameConfig, longRun }) => {
                await TestSceneInterpolationEntries.runTimedObjectTest({page, gameConfig, longRun});
            });
        });
    }

}

TestSceneInterpolationEntries.run();
