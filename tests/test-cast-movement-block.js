/**
 *
 * Reldens - Test Cast Movement Block
 *
 * Tests the player movement while it casts a skill with blockMovement in its custom data, with the real cast listeners
 * and a real body: the cast stops a player already walking, the held keys and the path steps do not move it, and both
 * continue when the cast ends. Any other skill never stops the player.
 *
 */

const { projectRequire } = require('./project-require');
const { RandomMovementBaseTest } = require('./fixtures/random-movement-base-test');
const { LoggerOutputCapture } = require('./fixtures/logger-output-capture');
const { EventListeners } = projectRequire('./lib/actions/server/event-listeners');
const { GameConst } = projectRequire('./lib/game/constants');
const { SkillsEvents } = projectRequire('@reldens/skills');
const { Logger } = projectRequire('@reldens/utils');

class TestCastMovementBlock extends RandomMovementBaseTest
{

    async createCaster(customData)
    {
        let listeners = {};
        let emitted = [];
        let classPath = {
            getOwnerEventKey: () => 'player-1',
            getOwnerUniqueEventKey: (suffix) => 'player-1'+suffix,
            listenEvent: (eventName, callback) => Object.assign(listeners, {[eventName]: callback})
        };
        let events = {emit: async (eventName) => emitted.push(eventName)};
        await EventListeners.attachCastMovementEvents({classPath, events, actionsPlugin: {}});
        let physicalBody = this.bodyBuilder.buildWithShape(1);
        physicalBody.movementSpeed = 180;
        physicalBody.updateCurrentPoints();
        let skill = {customData, owner: {physicalBody}};
        return {
            physicalBody,
            emitted,
            startCast: async () => await listeners[SkillsEvents.SKILL_BEFORE_CAST](skill),
            endCast: async () => await listeners[SkillsEvents.SKILL_AFTER_CAST](skill)
        };
    }

    walk(physicalBody, direction)
    {
        physicalBody.initMove(direction);
        return [...physicalBody.velocity];
    }

    async testTheCastStopsTheWalkAndTheHeldKeyContinuesAfterIt()
    {
        await this.test('a cast that blocks the movement stops a walking player and its held key walks again after the cast', async () => {
            let caster = await this.createCaster('{"blockMovement":true}');
            let walking = this.walk(caster.physicalBody, GameConst.RIGHT);
            await caster.startCast();
            let castStart = [...caster.physicalBody.velocity];
            let heldKey = this.walk(caster.physicalBody, GameConst.RIGHT);
            let otherKey = this.walk(caster.physicalBody, GameConst.UP);
            await caster.endCast();
            this.assert.deepStrictEqual(
                [walking, castStart, heldKey, otherKey, this.walk(caster.physicalBody, GameConst.RIGHT)],
                [[180, 0], [0, 0], [0, 0], [0, 0], [180, 0]]
            );
            this.assert.deepStrictEqual(caster.emitted, ['reldens.actionsPrepareEventsListeners']);
        });
    }

    async testTheCastHoldsThePathToAPoint()
    {
        await this.test('a player walking to a point waits during the cast and continues the same path after it', async () => {
            let caster = await this.createCaster('{"blockMovement":true}');
            let body = caster.physicalBody;
            body.moveToPoint({column: this.originalTile + 3, row: this.originalTile});
            body.speedToNext();
            body.speedToNext();
            let walking = [...body.velocity];
            let remainingPath = body.autoMoving.length;
            await caster.startCast();
            for(let step = 0; step < 2 * body.speedToNextMaxRetries; step++){
                body.speedToNext();
            }
            let casting = [[...body.velocity], body.autoMoving.length];
            await caster.endCast();
            body.speedToNext();
            this.assert.deepStrictEqual(
                [walking, casting, [...body.velocity], body.autoMoving.length],
                [[180, 0], [[0, 0], remainingPath], [180, 0], remainingPath]
            );
        });
    }

    async testTheCastKeepsTheFallOfAGravityRoom()
    {
        await this.test('in a room with gravity the cast stops only the walk and the player keeps falling', async () => {
            let caster = await this.createCaster('{"blockMovement":true}');
            caster.physicalBody.world.applyGravity = true;
            caster.physicalBody.velocity = [180, 90];
            await caster.startCast();
            this.assert.deepStrictEqual([...caster.physicalBody.velocity], [0, 90]);
        });
    }

    async testOtherSkillsNeverStopThePlayer()
    {
        await this.test('a skill without blockMovement, with it off or with wrong custom data never stops the player', async () => {
            for(let customData of ['{"blockMovement":false}', '{}', '', null, undefined, 'wrong', '{"other":true}']){
                let caster = await this.createCaster(customData);
                this.walk(caster.physicalBody, GameConst.RIGHT);
                await caster.startCast();
                this.assert.deepStrictEqual(
                    [[...caster.physicalBody.velocity], caster.physicalBody.isBlocked],
                    [[180, 0], undefined],
                    'Custom data: '+customData
                );
                await caster.endCast();
                this.assert.strictEqual(caster.physicalBody.isBlocked, undefined);
            }
        });
    }

    async testAnOwnerWithoutBodyIsIgnored()
    {
        await this.test('a cast of an owner without body changes nothing and never fails', async () => {
            let listeners = {};
            await EventListeners.attachCastMovementEvents({
                classPath: {
                    getOwnerEventKey: () => 'player-1',
                    getOwnerUniqueEventKey: (suffix) => suffix,
                    listenEvent: (eventName, callback) => Object.assign(listeners, {[eventName]: callback})
                },
                events: {emit: async () => true},
                actionsPlugin: {}
            });
            let owner = {};
            for(let eventName of Object.keys(listeners)){
                await listeners[eventName]({customData: '{"blockMovement":true}', owner});
            }
            this.assert.deepStrictEqual([Object.keys(listeners).length, owner], [2, {}]);
        });
    }

    async testMissingPropertiesAttachNothing()
    {
        await this.test('the listeners without class path, events or plugin are not attached and it is logged', async () => {
            let listened = [];
            let classPath = {listenEvent: (eventName) => listened.push(eventName), getOwnerEventKey: () => 'player-1'};
            let loggedText = await LoggerOutputCapture.capture(Logger.logLevels.critical, async () => {
                await EventListeners.attachCastMovementEvents({events: {}, actionsPlugin: {}});
                await EventListeners.attachCastMovementEvents({classPath, actionsPlugin: {}});
                await EventListeners.attachCastMovementEvents({classPath, events: {}});
            });
            this.assert.deepStrictEqual([listened, loggedText.split('EventListeners:').length], [[], 4]);
        });
    }

}

module.exports.TestCastMovementBlock = TestCastMovementBlock;
