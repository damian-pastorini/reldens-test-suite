/**
 *
 * Reldens - Test Animations Data Loader
 *
 * Tests the skills and level up animations the server sends to the clients: the class key and the blockMovement of the
 * skills rows, and the level up rows listed by the level reached and the class path instead of by the level row id.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { LoggerOutputCapture } = require('./fixtures/logger-output-capture');
const { DataLoader } = projectRequire('./lib/actions/server/data-loader');
const { Logger } = projectRequire('@reldens/utils');

class TestAnimationsDataLoader extends BaseTest
{

    createDataServer(rows)
    {
        return {getEntity: () => ({loadAllWithRelations: async () => rows})};
    }

    createLevelRow(id, level, classPath)
    {
        return {
            id,
            animationData: '{"enabled":true,"img":"heal_cast"}',
            related_skills_levels: level,
            related_skills_class_path: classPath
        };
    }

    async testTheSkillsRowsKeepTheirClassKeyAndBlockMovement()
    {
        await this.test('a skill animation keeps its class key and takes the blockMovement of its skill over its own', async () => {
            let createRow = (key, skillCustomData, animationData, classKey) => ({
                skill_id: 3,
                key,
                classKey,
                animationData,
                related_skills_skill: {key: 'fireball', customData: skillCustomData}
            });
            let animations = await DataLoader.appendSkillsAnimations({client: {skills: {animations: {}}}}, this.createDataServer([
                createRow('cast', '{"blockMovement":true}', '{"blockMovement":false,"destroyTime":900}', 'fireballAnimation'),
                createRow('atk', '{"blockMovement":false}', '{}', null),
                createRow('hit', null, '{"blockMovement":true}', null),
                createRow('eff', 'wrong', null, null)
            ]));
            this.assert.deepStrictEqual(
                Object.keys(animations).map(key => [
                    key,
                    animations[key].skillKey,
                    animations[key].key,
                    animations[key].classKey,
                    animations[key].animationData
                ]),
                [
                    ['fireball_cast', 'fireball', 'cast', 'fireballAnimation', {blockMovement: true, destroyTime: 900}],
                    ['fireball_atk', 'fireball', 'atk', null, {blockMovement: false}],
                    ['fireball_hit', 'fireball', 'hit', null, {blockMovement: true}],
                    ['fireball_eff', 'fireball', 'eff', null, {}]
                ]
            );
        });
    }

    async testNoSkillsRowsKeepTheConfiguredAnimations()
    {
        await this.test('without skills animations rows the animations of the config are kept', async () => {
            let animations = {default_hit: {key: 'default_hit'}};
            this.assert.strictEqual(
                await DataLoader.appendSkillsAnimations({client: {skills: {animations}}}, this.createDataServer([])),
                animations
            );
        });
    }

    async testTheLevelsRowsAreListedByTheLevelReached()
    {
        await this.test('the level up animations are listed by the class path and the level number, not by the level row id', async () => {
            let level = {id: 47, key: 2};
            let classPath = {id: 1, key: 'journeyman'};
            let animations = await DataLoader.appendLevelsAnimations({client: {}}, this.createDataServer([
                this.createLevelRow(1, null, null),
                this.createLevelRow(2, level, null),
                this.createLevelRow(3, null, classPath),
                this.createLevelRow(4, level, classPath)
            ]));
            this.assert.deepStrictEqual(
                Object.keys(animations).map(key => [key, animations[key].key, animations[key].levelId, animations[key].classKey]),
                [
                    ['level_default', 'level_default', null, null],
                    ['level_2', 'level_2', 47, null],
                    ['level_journeyman', 'level_journeyman', null, 'journeyman'],
                    ['level_journeyman_2', 'level_journeyman_2', 47, 'journeyman']
                ]
            );
        });
    }

    async testARepeatedLevelRowIsLoggedAndTheLastOneIsUsed()
    {
        await this.test('two rows for the same level and class path are logged and the last one is used', async () => {
            let animations = {};
            let loggedText = await LoggerOutputCapture.capture(Logger.logLevels.warning, async () => {
                animations = await DataLoader.appendLevelsAnimations({client: {}}, this.createDataServer([
                    this.createLevelRow(1, {id: 47, key: 2}, null),
                    this.createLevelRow(2, {id: 58, key: 2}, null),
                    this.createLevelRow(3, {id: 59, key: 3}, null)
                ]));
            });
            this.assert.deepStrictEqual(
                [animations.level_2.levelId, loggedText.split('defined twice').length, loggedText.includes('row ID: 2')],
                [58, 2, true]
            );
        });
    }

    async testNoLevelsRowsKeepTheConfiguredAnimations()
    {
        await this.test('without level up rows the animations of the config are kept, and an empty list is created', async () => {
            let animations = {level_default: {key: 'level_default'}};
            this.assert.deepStrictEqual(
                [
                    await DataLoader.appendLevelsAnimations({client: {levels: {animations}}}, this.createDataServer([])),
                    await DataLoader.appendLevelsAnimations({client: {}}, this.createDataServer([]))
                ],
                [animations, {}]
            );
        });
    }

}

module.exports.TestAnimationsDataLoader = TestAnimationsDataLoader;
