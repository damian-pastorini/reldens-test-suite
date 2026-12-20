/**
 *
 * Reldens - Test World Position Precision
 *
 * Tests the state positions of the bodies of a real physics world (WallsWorldBaseTest map), with their damping off so
 * every step moves the same distance: while a body walks its state has the worldPositionPrecision decimals on the axes
 * it moves on (two by default, none with the option on zero or on a world with gravity), and it is a whole pixel on
 * the axis it does not move on, once it stops (its body is not moved by it and walks on from there), against a wall
 * and at the end of a pointer path. The objects bodies follow the same rule.
 *
 */

const { projectRequire } = require('./project-require');
const { WallsWorldBaseTest } = require('./fixtures/walls-world-base-test');
const { GameConst } = projectRequire('./lib/game/constants');
const { WorldConst } = projectRequire('./lib/world/constants');
const { sc } = projectRequire('@reldens/utils');
const { Body } = projectRequire('p2');

class TestWorldPositionPrecision extends WallsWorldBaseTest
{

    async createStepWalk(worldConfig, start, directions)
    {
        let world = await this.createWorld(worldConfig);
        world.allowSimultaneous = 1 < directions.length;
        let body = this.createWalker(world, {start, directions}, 0);
        body.damping = 0;
        return {world, body, directions};
    }

    fetchStates(stepWalk, stepsCount)
    {
        let states = [];
        this.stepWorld(stepWalk.world, () => {
            states.push([stepWalk.body.bodyState.x, stepWalk.body.bodyState.y, stepWalk.body.bodyState.mov]);
            this.moveDirections(stepWalk.body, stepWalk.directions);
        }, stepsCount);
        return states;
    }

    async testTheWalkingPositionsHaveThePrecisionDecimals()
    {
        await this.test('the positions of a walking body have the precision decimals', async () => {
            let precisionCases = [
                {worldConfig: {}, states: [[21.09, 45.09, true], [26.18, 50.18, true], [31.27, 55.27, true]]},
                {
                    worldConfig: {worldPositionPrecision: 1},
                    states: [[21.1, 45.1, true], [26.2, 50.2, true], [31.3, 55.3, true]]
                },
                {
                    worldConfig: {worldPositionPrecision: 0},
                    states: [[21, 45, true], [26, 50, true], [31, 55, true]]
                }
            ];
            for(let precisionCase of precisionCases){
                let diagonalWalk = await this.createStepWalk(
                    precisionCase.worldConfig,
                    [16, 40],
                    [GameConst.RIGHT, GameConst.DOWN]
                );
                this.assert.deepStrictEqual(
                    this.fetchStates(diagonalWalk, precisionCase.states.length),
                    precisionCase.states,
                    'World config: '+sc.toJsonString(precisionCase.worldConfig)
                );
            }
        });
    }

    async testTheGravityPositionsAreWholePixels()
    {
        await this.test('the positions of a body walking on a world with gravity are whole pixels', async () => {
            let gravityWalk = await this.createStepWalk(
                {applyGravity: true, gravity: [0, 0]},
                [16, 80],
                [GameConst.RIGHT]
            );
            this.assert.deepStrictEqual(
                this.fetchStates(gravityWalk, 3),
                [[18, 80, true], [20, 80, true], [22, 80, true]]
            );
        });
    }

    async testThePositionsAgainstAWallAreWholePixels()
    {
        await this.test('a walk against a wall has decimals until the wall and a whole pixel on it', async () => {
            let walks = [
                {direction: GameConst.RIGHT, start: [16, 80], positions: [23.2, 30.4, 37.6, 44.8, 52, 54, 54]},
                {direction: GameConst.LEFT, start: [144, 80], positions: [136.8, 129.6, 122.4, 115.2, 108, 106, 106]}
            ];
            for(let walk of walks){
                let wallWalk = await this.createStepWalk({}, walk.start, [walk.direction]);
                this.assert.deepStrictEqual(
                    this.fetchStates(wallWalk, walk.positions.length).map((state) => [state[0], state[1]]),
                    walk.positions.map((position) => [position, 80]),
                    'Walk '+walk.direction
                );
            }
        });
    }

    async testAStoppedBodyRestsOnAWholePixel()
    {
        await this.test('a stopped body rests on a whole pixel and walks on from its own position', async () => {
            let stoppedWalk = await this.createStepWalk({}, [16, 80], [GameConst.RIGHT]);
            this.fetchStates(stoppedWalk, 4);
            stoppedWalk.body.stopMove();
            stoppedWalk.directions = [];
            this.assert.deepStrictEqual(this.fetchStates(stoppedWalk, 2), [[45, 80, false], [45, 80, false]]);
            this.assert.strictEqual(sc.roundToPrecision(stoppedWalk.body.position[0], 2), 44.8);
            this.moveDirections(stoppedWalk.body, [GameConst.LEFT]);
            this.assert.deepStrictEqual(this.fetchStates(stoppedWalk, 1), [[37.6, 80, true]]);
        });
    }

    async testAPointerPathEndsOnAWholePixel()
    {
        await this.test('a body on a pointer path has decimals on its way and ends on a whole pixel', async () => {
            let pathWalk = await this.createStepWalk({}, [16, this.walkerRow], []);
            pathWalk.body.moveToPoint({column: 4, row: 2});
            let states = this.fetchStates(pathWalk, this.aroundPathSteps);
            this.assert.notDeepStrictEqual(states.filter((state) => state[2] && !Number.isInteger(state[0])), []);
            this.assert.deepStrictEqual(
                states.pop(),
                [Math.round(pathWalk.body.position[0]), Math.round(pathWalk.body.position[1]), false]
            );
            this.assert.deepStrictEqual([pathWalk.body.currentCol, pathWalk.body.currentRow], [4, 2]);
        });
    }

    async testTheObjectsBodiesHaveThePrecisionDecimals()
    {
        await this.test('an object body has decimals while it moves and rests on a whole pixel', async () => {
            let world = await this.createWorld({});
            let body = world.createCollisionBody(
                this.walkerSize,
                this.walkerSize,
                16,
                80,
                Body.DYNAMIC,
                WorldConst.COLLISIONS.OBJECT,
                1,
                true,
                true,
                'moving-object'
            );
            body.damping = 0;
            world.addBody(body);
            this.moveDirections(body, [GameConst.RIGHT]);
            let objectWalk = {world, body, directions: [GameConst.RIGHT]};
            this.assert.deepStrictEqual(this.fetchStates(objectWalk, 2), [[23.2, 80, true], [30.4, 80, true]]);
            body.stopMove();
            objectWalk.directions = [];
            this.assert.deepStrictEqual(this.fetchStates(objectWalk, 1), [[30, 80, false]]);
        });
    }

}

module.exports.TestWorldPositionPrecision = TestWorldPositionPrecision;
