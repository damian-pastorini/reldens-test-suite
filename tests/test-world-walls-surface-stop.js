/**
 *
 * Reldens - Test World Walls Surface Stop
 *
 * Tests the players walking by keys against the walls of a real physics world (WallsWorldBaseTest map), with a body
 * whose surface falls on a whole pixel and with one whose surface falls on half a pixel: with the direction held the
 * state position never goes back and ends on the last pixel outside the wall, stopped. With stopOnWallSurface off the
 * step enters the wall. The wall contact begins once while the key is held and ends when it is released, with the body
 * resting on its state position, out of the wall for both sizes (two bodies that only touch each other are still in
 * contact for the physics engine). A diagonal walk slides along the wall, a body inside a wall walks out of it, and the
 * walls the body does not collide with, the rooms with gravity and the bodies on a path are not limited. A player pushed
 * against a wall by another one is moved only by the physics engine, the same as with stopOnWallSurface off, and both
 * end beside each other and out of the wall on any step the push ends; a pushed player that also walks to the wall stays
 * on its surface.
 *
 */

const { projectRequire } = require('./project-require');
const { WallsWorldBaseTest } = require('./fixtures/walls-world-base-test');
const { CollisionsManager } = projectRequire('./lib/world/server/collisions-manager');
const { GameConst } = projectRequire('./lib/game/constants');
const { sc } = projectRequire('@reldens/utils');

class TestWorldWallsSurfaceStop extends WallsWorldBaseTest
{

    constructor(config)
    {
        super(config);
        this.wholePixelSize = 20;
        this.halfPixelSize = 25;
        this.heldSteps = 40;
        this.minimumWallDepth = 0.1;
    }

    async createHeldWalk(walkerSize, start, directions, worldConfig = {})
    {
        this.walkerSize = walkerSize;
        let heldWalk = {states: [], positions: [], world: await this.createWorld(worldConfig)};
        heldWalk.world.allowSimultaneous = 1 < directions.length;
        heldWalk.body = this.createWalker(heldWalk.world, {start, directions}, 0);
        this.holdDirections(heldWalk, directions, this.heldSteps);
        return heldWalk;
    }

    holdDirections(heldWalk, directions, stepsCount)
    {
        this.stepWorld(heldWalk.world, () => {
            heldWalk.states.push([
                heldWalk.body.bodyState.x,
                heldWalk.body.bodyState.y,
                heldWalk.body.bodyState.mov
            ]);
            heldWalk.positions.push([heldWalk.body.position[0], heldWalk.body.position[1]]);
            this.moveDirections(heldWalk.body, directions);
        }, stepsCount);
    }

    countBackSteps(states, axis, sign)
    {
        return states.slice(1).filter((state, stateIndex) => 0 > (state[axis] - states[stateIndex][axis]) * sign).length;
    }

    async testAHeldDirectionEndsBesideTheWallAndNeverGoesBack()
    {
        await this.test('a held direction ends on the last pixel outside the wall and its position never goes back', async () => {
            let walks = [
                {direction: GameConst.RIGHT, start: [16, 80], axis: 0, sign: 1, whole: [54, 80, false], half: [51, 80, false]},
                {direction: GameConst.LEFT, start: [144, 80], axis: 0, sign: -1, whole: [106, 80, false], half: [109, 80, false]},
                {direction: GameConst.DOWN, start: [128, 80], axis: 1, sign: 1, whole: [128, 150, false], half: [128, 147, false]},
                {direction: GameConst.UP, start: [128, 80], axis: 1, sign: -1, whole: [128, 12, false], half: [128, 14, false]}
            ];
            for(let walk of walks){
                let wholeStates = (await this.createHeldWalk(this.wholePixelSize, walk.start, [walk.direction])).states;
                let halfStates = (await this.createHeldWalk(this.halfPixelSize, walk.start, [walk.direction])).states;
                this.assert.deepStrictEqual(
                    [
                        this.countBackSteps(wholeStates, walk.axis, walk.sign),
                        wholeStates[wholeStates.length - 1],
                        this.countBackSteps(halfStates, walk.axis, walk.sign),
                        halfStates[halfStates.length - 1]
                    ],
                    [0, walk.whole, 0, walk.half],
                    'Walk '+walk.direction+' of both bodies: '+sc.toJsonString([wholeStates, halfStates])
                );
            }
        });
    }

    async testTheStepEntersTheWallWithTheOptionOffOrWithGravity()
    {
        await this.test('with stopOnWallSurface off or on a world with gravity the step enters the wall', async () => {
            let surfacePosition = this.columnWallEdges[0] - this.wholePixelSize / 2;
            let deepestPositions = [];
            for(let worldConfig of [{}, {stopOnWallSurface: false}, {applyGravity: true, gravity: [0, 0]}]){
                let heldWalk = await this.createHeldWalk(this.wholePixelSize, [16, 80], [GameConst.RIGHT], worldConfig);
                deepestPositions.push(Math.max(...heldWalk.positions.map((position) => position[0])));
            }
            this.assert.deepStrictEqual(
                deepestPositions.map((position) => position > surfacePosition + this.minimumWallDepth),
                [false, true, true],
                'Deepest positions with the default options, the option off and gravity: '+sc.toJsonString(deepestPositions)
            );
        });
    }

    async testTheContactLastsWhileTheKeyIsHeld()
    {
        await this.test('the wall contact begins once while the key is held and ends on its release', async () => {
            for(let walkerSize of [this.wholePixelSize, this.halfPixelSize]){
                let heldWalk = await this.createHeldWalk(walkerSize, [16, 80], []);
                let wallEvents = [];
                new CollisionsManager({
                    roomWorld: heldWalk.world,
                    events: {emit: (eventName) => -1 !== eventName.indexOf('HitWall') && wallEvents.push(eventName)}
                });
                this.holdDirections(heldWalk, [GameConst.RIGHT], this.heldSteps);
                this.assert.deepStrictEqual(wallEvents, ['reldens.playerHitWallBegin']);
                this.assert.deepStrictEqual(heldWalk.body.wallsContact, [1, 0]);
                heldWalk.body.stopMove();
                this.stepWorld(heldWalk.world, false, 3);
                this.assert.deepStrictEqual(
                    wallEvents,
                    ['reldens.playerHitWallBegin', 'reldens.startPlayerHitWallEnd', 'reldens.endPlayerHitWallEnd']
                );
                this.assert.deepStrictEqual(
                    [Math.round(heldWalk.body.position[0]), heldWalk.body.wallsContact],
                    [heldWalk.body.bodyState.x, [0, 0]]
                );
                this.assert.ok(
                    this.columnWallEdges[0] - walkerSize / 2 > heldWalk.body.position[0],
                    'The body rests out of the wall: '+heldWalk.body.position[0]
                );
            }
        });
    }

    async testAPlayerPushedAgainstAWallEndsBesideTheOtherPlayer()
    {
        await this.test('a player pushed against a wall ends beside the wall and beside the player pushing it', async () => {
            let surfacePosition = this.columnWallEdges[0] - this.halfPixelSize / 2;
            for(let heldSteps = 1; heldSteps <= this.heldSteps; heldSteps++){
                let pushedWalk = await this.createPushedWalk([], heldSteps);
                pushedWalk.body.stopMove();
                this.stepWorld(pushedWalk.world, false, this.heldSteps);
                let restPositions = [pushedWalk.body.position[0], pushedWalk.pushedBody.position[0]];
                this.assert.deepStrictEqual(
                    [this.halfPixelSize <= restPositions[1] - restPositions[0], restPositions[1] <= surfacePosition],
                    [true, true],
                    'Rest positions after '+heldSteps+' held steps: '+sc.toJsonString(restPositions)
                );
            }
        });
    }

    async createPushedWalk(pushedDirections, heldSteps, worldConfig = {})
    {
        let pushedWalk = await this.createHeldWalk(this.halfPixelSize, [16, 80], [], worldConfig);
        new CollisionsManager({roomWorld: pushedWalk.world, events: {emit: () => true}});
        pushedWalk.pushedBody = this.createWalker(pushedWalk.world, {start: [48, 80], directions: pushedDirections}, 1);
        pushedWalk.steps = [];
        this.stepWorld(pushedWalk.world, () => {
            pushedWalk.steps.push([pushedWalk.body.position[0], pushedWalk.pushedBody.position[0]]);
            this.moveDirections(pushedWalk.body, [GameConst.RIGHT]);
            this.moveDirections(pushedWalk.pushedBody, pushedDirections);
        }, heldSteps);
        return pushedWalk;
    }

    async testAPushedPlayerIsNotStoppedOnTheWallSurface()
    {
        await this.test('a player pushed against a wall is moved only by the physics engine', async () => {
            let pushedWalk = await this.createPushedWalk([], this.heldSteps);
            this.assert.deepStrictEqual(
                pushedWalk.steps,
                (await this.createPushedWalk([], this.heldSteps, {stopOnWallSurface: false})).steps
            );
            this.assert.deepStrictEqual(pushedWalk.pushedBody.wallsContact, [0, 0]);
        });
    }

    async testAPushedPlayerWalkingToTheWallStaysOnItsSurface()
    {
        await this.test('a player walking to a wall stays on its surface while another one pushes it', async () => {
            let pushedWalk = await this.createPushedWalk([GameConst.RIGHT], this.heldSteps);
            let surfacePosition = this.columnWallEdges[0] - this.halfPixelSize / 2;
            this.assert.deepStrictEqual(
                [
                    pushedWalk.steps.filter((step) => step[1] > surfacePosition + this.minimumWallDepth),
                    pushedWalk.steps.filter((step) => step[0] >= step[1]),
                    pushedWalk.pushedBody.bodyState.x
                ],
                [[], [], Math.floor(surfacePosition)],
                'Positions of both players: '+sc.toJsonString(pushedWalk.steps)
            );
        });
    }

    async testADiagonalWalkSlidesAlongTheWall()
    {
        await this.test('a diagonal walk against a wall slides along it on the same pixel', async () => {
            let states = (await this.createHeldWalk(
                this.halfPixelSize,
                [40, 40],
                [GameConst.RIGHT, GameConst.DOWN],
                {groupWallsVertically: true}
            )).states;
            let slideStates = states.filter((state) => 51 === state[0]);
            this.assert.strictEqual(this.countBackSteps(states, 1, 1), 0);
            this.assert.ok(
                3 < slideStates.length && slideStates[0][1] < slideStates[slideStates.length - 1][1],
                'The body slides down beside the wall: '+sc.toJsonString(states)
            );
        });
    }

    async testABodyInsideAWallWalksOut()
    {
        await this.test('a body inside a wall walks out of it', async () => {
            let heldWalk = await this.createHeldWalk(this.wholePixelSize, [60, 80], [GameConst.LEFT]);
            this.assert.strictEqual(this.countBackSteps(heldWalk.states, 0, -1), 0);
            this.assert.deepStrictEqual(heldWalk.states.pop(), [12, 80, false]);
        });
    }

    async testTheWallsTheBodyDoesNotCollideWithAreCrossed()
    {
        await this.test('a body without collisions with the walls crosses them', async () => {
            let withoutCollisions = [
                (body) => body.shapes[0].collisionMask = 0,
                (body) => body.shapes[0].collisionResponse = false,
                (body) => body.collisionResponse = false
            ];
            for(let disableCollisions of withoutCollisions){
                let heldWalk = await this.createHeldWalk(this.wholePixelSize, [16, 80], []);
                disableCollisions(heldWalk.body);
                this.holdDirections(heldWalk, [GameConst.RIGHT], 15);
                this.assert.ok(this.columnWallEdges[1] < heldWalk.body.position[0], 'The body crossed the column wall');
            }
        });
    }

    async testABodyOnAPathIsNotLimited()
    {
        await this.test('a body on a path keeps no walls contact and arrives', async () => {
            this.walkerSize = this.wholePixelSize;
            let world = await this.createWorld({});
            let body = this.createWalker(
                world,
                {start: [16, this.walkerRow], directions: [], pointTo: {column: 4, row: 2}},
                0
            );
            let contacts = [];
            this.stepWorld(world, () => contacts.push(...body.wallsContact), this.aroundPathSteps);
            this.assert.deepStrictEqual(contacts.filter((contact) => 0 !== contact), []);
            this.assert.deepStrictEqual([body.currentCol, body.currentRow], [4, 2]);
        });
    }

}

module.exports.TestWorldWallsSurfaceStop = TestWorldWallsSurfaceStop;
