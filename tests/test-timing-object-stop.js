/**
 *
 * Reldens - Test Timing Object Stop
 *
 * Reproduces a timing started right after the player stops walking, on a real world: the state position of a walking
 * player keeps its decimals, the first world step after the stop rounds that state to a whole pixel while the body does
 * not move, and that rounding must not count as a move of the player for the cancelOnMove rule.
 *
 */

const { projectRequire } = require('./project-require');
const { WallsWorldBaseTest } = require('./fixtures/walls-world-base-test');
const { TimingObjectBuilder } = require('./fixtures/timing-object-builder');
const { GameConst } = projectRequire('./lib/game/constants');

class TestTimingObjectStop extends WallsWorldBaseTest
{

    async testATimingStartedRightAfterAStopIsNotCancelled()
    {
        await this.test('a timing started right after the player stops walking is not cancelled by the stop', async () => {
            let world = await this.createWorld({}, []);
            let body = this.createWalker(world, {start: [48, 48], directions: [GameConst.RIGHT]}, 0);
            world.step(world.timeStep);
            let walkingStateX = body.bodyState.x;
            body.stopMove();
            let timingBuilder = new TimingObjectBuilder();
            let timingSetup = timingBuilder.createTimingSetup({cancelOnMove: true});
            timingSetup.playerSchema.state = body.bodyState;
            await timingBuilder.startCapturedTiming(timingSetup);
            let stoppedBodyX = body.position[0];
            world.step(world.timeStep);
            timingBuilder.runTimingCheck(timingSetup);
            let sentActions = [...timingSetup.client.sentActions];
            timingSetup.timingObject.stopTiming();
            world.removeBody(body);
            this.assert.deepStrictEqual(
                [Number.isInteger(walkingStateX), stoppedBodyX === body.position[0], Number.isInteger(body.bodyState.x)],
                [false, true, true]
            );
            this.assert.deepStrictEqual(sentActions, ['timingStart']);
        });
    }

}

module.exports.TestTimingObjectStop = TestTimingObjectStop;
