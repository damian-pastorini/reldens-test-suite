/**
 *
 * Reldens - Test Enemy Cast Broadcast
 *
 * Tests the message every client of the room gets when an enemy starts casting a skill: the same one the players casts
 * send, once per cast, only for the enemy that casts, and never again once the enemy listeners are removed.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { EnemyObjectBuilder } = require('./fixtures/enemy-object-builder');
const { EnemyCastBroadcast } = projectRequire('./lib/objects/server/object/type/enemy-cast-broadcast');
const { ActionsConst } = projectRequire('./lib/actions/constants');
const { SkillConst, SkillsEvents } = projectRequire('@reldens/skills');
const { EventsManager } = projectRequire('@reldens/utils');

class TestEnemyCastBroadcast extends BaseTest
{

    createCaster(events, uid)
    {
        let caster = {broadcasts: []};
        caster.eventsPrefix = 'skills.ownerId.'+uid;
        caster.skill = {
            key: 'fireball',
            room: {broadcast: (type, message) => caster.broadcasts.push([type, message])},
            owner: {
                broadcastKey: uid,
                getPosition: () => ({x: 320, y: 480}),
                getSkillExtraData: (params) => ({
                    [ActionsConst.DATA_OWNER_KEY]: uid,
                    [ActionsConst.DATA_TARGET_KEY]: params.target.sessionId
                })
            }
        };
        caster.broadcast = new EnemyCastBroadcast({
            events,
            uid,
            eventsPrefix: caster.eventsPrefix,
            eventUniqueKeyFn: (suffix) => uid+'.'+suffix
        });
        caster.broadcast.setup();
        return caster;
    }

    async testTheCastStartIsSentOnceToTheWholeRoom()
    {
        await this.test('an enemy cast start is broadcast once to its room with its position, its skill and its target', async () => {
            let events = new EventsManager();
            let caster = this.createCaster(events, 'enemy_forest_1');
            let otherEnemy = this.createCaster(events, 'enemy_forest_2');
            await events.emit(caster.eventsPrefix+'.'+SkillsEvents.SKILL_BEFORE_CAST, caster.skill, {sessionId: 'session-a'});
            this.assert.deepStrictEqual(
                [caster.broadcasts, otherEnemy.broadcasts],
                [
                    [['*', {
                        act: SkillConst.ACTION_SKILL_BEFORE_CAST,
                        owner: 'enemy_forest_1',
                        data: {
                            skillKey: 'fireball',
                            x: 320,
                            y: 480,
                            extraData: {
                                [ActionsConst.DATA_OWNER_KEY]: 'enemy_forest_1',
                                [ActionsConst.DATA_TARGET_KEY]: 'session-a'
                            }
                        }
                    }]],
                    []
                ]
            );
        });
    }

    async testARemovedEnemySendsNothing()
    {
        await this.test('an enemy whose listeners were removed or a skill without room sends nothing', async () => {
            let events = new EventsManager();
            let caster = this.createCaster(events, 'enemy_forest_1');
            this.assert.strictEqual(
                caster.broadcast.broadcastSkillBeforeCast(Object.assign({}, caster.skill, {room: false}), {sessionId: 'session-a'}),
                false
            );
            events.offByMasterKey('enemy_forest_1');
            await events.emit(caster.eventsPrefix+'.'+SkillsEvents.SKILL_BEFORE_CAST, caster.skill, {sessionId: 'session-a'});
            this.assert.deepStrictEqual(caster.broadcasts, []);
        });
    }

    async testEveryEnemyListensItsOwnCasts()
    {
        await this.test('an enemy listens its own cast start with its own events prefix and key', async () => {
            let listened = [];
            let enemy = EnemyObjectBuilder.createEnemy({});
            enemy.castBroadcast.events = {onWithKey: (...listener) => listened.push(listener)};
            enemy.castBroadcast.setup();
            let [eventName, callback, uniqueKey, masterKey] = listened.pop();
            this.assert.deepStrictEqual(
                [
                    eventName,
                    typeof callback,
                    uniqueKey.startsWith(enemy.eventsPrefix+'.'),
                    uniqueKey.endsWith('.skillBeforeCastBroadcast'),
                    masterKey,
                    listened.length
                ],
                [enemy.eventsPrefix+'.'+SkillsEvents.SKILL_BEFORE_CAST, 'function', true, true, enemy.uid, 0]
            );
        });
    }

}

module.exports.TestEnemyCastBroadcast = TestEnemyCastBroadcast;
