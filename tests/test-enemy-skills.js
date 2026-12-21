/**
 *
 * Reldens - Test Enemy Skills
 *
 * Tests the skills of an enemy: the default skill and the "objects_skills" rows loaded in the actions, keys and targets
 * the battle picks from, the rows without skill or with an unknown one logged and skipped, the setup actions event sent
 * once after the rows, and the message every client of the room gets when an enemy starts casting a skill: the same one
 * the players casts send, once per cast, only for the enemy that casts, and never again once the enemy listeners are
 * removed. The skills class of the list is Object, so every created skill is the data it was created with.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { EnemyObjectBuilder } = require('./fixtures/enemy-object-builder');
const { LoggerOutputCapture } = require('./fixtures/logger-output-capture');
const { EnemySkills } = projectRequire('./lib/objects/server/object/type/enemy-skills');
const { ActionsConst } = projectRequire('./lib/actions/constants');
const { SkillConst, SkillsEvents } = projectRequire('@reldens/skills');
const { EventsManager } = projectRequire('@reldens/utils');

class TestEnemySkills extends BaseTest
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
        caster.enemySkills = new EnemySkills({enemyObject: {
            events,
            uid,
            eventsPrefix: caster.eventsPrefix,
            eventUniqueKey: (suffix) => uid+'.'+suffix
        }});
        caster.enemySkills.listenCastStart();
        return caster;
    }

    createSkillsOwner(objectSkills, defaultSkillKey = '')
    {
        let owner = {
            id: 6,
            uid: 'enemy_forest_1',
            eventsPrefix: 'skills.ownerId.enemy_forest_1',
            defaultSkillKey,
            defaultSkillTarget: 'player',
            defaultAffectedProperty: 'stats/hp',
            actionsKeys: [],
            actions: {},
            actionsTargets: {},
            emitted: []
        };
        owner.events = {emit: async (eventName, props) => owner.emitted.push([eventName, props])};
        owner.dataServer = {getEntity: (entityName) => ({
            loadByWithRelations: async (field, value, relations) => {
                owner.loadedBy = [entityName, field, value, relations];
                return objectSkills;
            }
        })};
        owner.config = {skills: {skillsList: {
            attackShort: {class: Object, data: {key: 'attackShort', range: 50}},
            fireball: {class: Object, data: {key: 'fireball', label: 'Fireball'}}
        }}};
        return owner;
    }

    async testTheDefaultSkillIsAdded()
    {
        await this.test('the default skill is added with its target, an empty or unknown default adds nothing', async () => {
            let owner = this.createSkillsOwner([], 'attackShort');
            new EnemySkills({enemyObject: owner}).setupDefaultAction();
            let emptyOwner = this.createSkillsOwner([]);
            new EnemySkills({enemyObject: emptyOwner}).setupDefaultAction();
            let unknownOwner = this.createSkillsOwner([], 'unknownSkill');
            new EnemySkills({enemyObject: unknownOwner}).setupDefaultAction();
            let addedSkill = owner.actions.attackShort;
            this.assert.deepStrictEqual(
                [
                    owner.actionsKeys,
                    owner.actionsTargets,
                    owner === addedSkill.owner,
                    owner.events === addedSkill.events,
                    [addedSkill.ownerIdProperty, addedSkill.eventsPrefix, addedSkill.affectedProperty],
                    [addedSkill.key, addedSkill.range, addedSkill.label],
                    [emptyOwner.actionsKeys, emptyOwner.actions, unknownOwner.actionsKeys, unknownOwner.actions]
                ],
                [
                    ['attackShort'],
                    {attackShort: 'player'},
                    true,
                    true,
                    ['uid', 'skills.ownerId.enemy_forest_1', 'stats/hp'],
                    ['attackShort', 50, 'attackShort'],
                    [[], {}, [], {}]
                ]
            );
        });
    }

    async testTheObjectSkillsRowsAreLoaded()
    {
        await this.test('the object skills rows are added with their targets, the invalid ones logged and skipped, and the setup event sent once', async () => {
            let owner = this.createSkillsOwner([
                {target: 'player', related_skills_skill: {key: 'fireball'}},
                {target: 'object', related_skills_skill: false},
                {target: 'player', related_skills_skill: {key: 'unknownSkill'}},
                {target: 'object', related_skills_skill: {key: 'attackShort'}}
            ]);
            let enemySkills = new EnemySkills({enemyObject: owner});
            let loggedCalls = [];
            await LoggerOutputCapture.recordCalls(['error'], loggedCalls, async () => enemySkills.setupActions());
            this.assert.deepStrictEqual(
                [
                    owner.loadedBy,
                    owner.actionsKeys,
                    owner.actionsTargets,
                    owner.actions.fireball.label,
                    loggedCalls.map(loggedCall => loggedCall[0]),
                    owner.emitted.length,
                    owner.emitted[0][0],
                    owner === owner.emitted[0][1].enemyObject
                ],
                [
                    ['objectsSkills', 'object_id', 6, ['related_skills_skill']],
                    ['fireball', 'attackShort'],
                    {fireball: 'player', attackShort: 'object'},
                    'Fireball',
                    ['Object skill not found.', 'Could not add a "unknownSkill" skill to object id: 6'],
                    1,
                    'reldens.setupActions',
                    true
                ]
            );
        });
    }

    async testNoObjectSkillsRowsSendsNoEvent()
    {
        await this.test('an enemy without object skills rows adds nothing and sends no setup event', async () => {
            let owner = this.createSkillsOwner(false);
            await new EnemySkills({enemyObject: owner}).setupActions();
            this.assert.deepStrictEqual([owner.actionsKeys, owner.actions, owner.emitted], [[], {}, []]);
        });
    }

    async testTheCastStartIsSentOnceToTheWholeRoom()
    {
        await this.test('an enemy cast start is broadcast once to its room with its position, its skill and its target', async () => {
            let events = new EventsManager();
            let caster = this.createCaster(events, 'enemy_forest_1');
            let otherEnemy = this.createCaster(events, 'enemy_forest_2');
            await events.emit(caster.eventsPrefix+'.'+SkillsEvents.SKILL_BEFORE_CAST, caster.skill, {sessionId: 'session-a'});
            let expectedExtraData = {
                [ActionsConst.DATA_OWNER_KEY]: 'enemy_forest_1',
                [ActionsConst.DATA_TARGET_KEY]: 'session-a'
            };
            let expectedMessage = {
                act: SkillConst.ACTION_SKILL_BEFORE_CAST,
                owner: 'enemy_forest_1',
                data: {skillKey: 'fireball', x: 320, y: 480, extraData: expectedExtraData}
            };
            this.assert.deepStrictEqual([caster.broadcasts, otherEnemy.broadcasts], [[['*', expectedMessage]], []]);
        });
    }

    async testARemovedEnemySendsNothing()
    {
        await this.test('an enemy whose listeners were removed or a skill without room sends nothing', async () => {
            let events = new EventsManager();
            let caster = this.createCaster(events, 'enemy_forest_1');
            this.assert.strictEqual(
                caster.enemySkills.broadcastSkillBeforeCast(
                    Object.assign({}, caster.skill, {room: false}),
                    {sessionId: 'session-a'}
                ),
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
            enemy.events = {onWithKey: (...listener) => listened.push(listener)};
            enemy.enemySkills.listenCastStart();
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

module.exports.TestEnemySkills = TestEnemySkills;
