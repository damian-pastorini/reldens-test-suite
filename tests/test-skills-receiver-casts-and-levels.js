/**
 *
 * Reldens - Test Skills Receiver Casts And Levels
 *
 * Tests the cast start, the cast end and the level up messages on the client: the sprite over the character, the own
 * sprite animation of players and enemies, the turn to the target, and the level up animation chosen by the level.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { SkillsReceiverBuilder } = require('./fixtures/skills-receiver-builder');
const { LoggerOutputCapture } = require('./fixtures/logger-output-capture');
const { ActionsConst } = projectRequire('./lib/actions/constants');
const { SkillConst } = projectRequire('@reldens/skills');
const { Logger } = projectRequire('@reldens/utils');

class TestSkillsReceiverCastsAndLevels extends BaseTest
{

    startCast(options, skillKey, owner = SkillsReceiverBuilder.PLAYER, target = SkillsReceiverBuilder.ENEMY)
    {
        let setup = SkillsReceiverBuilder.create(options);
        setup.receiver.processMessage(SkillsReceiverBuilder.createCastStart(skillKey, owner, target));
        return setup;
    }

    reachLevel(level, options)
    {
        let setup = SkillsReceiverBuilder.create(options);
        setup.receiver.processMessage({
            act: SkillConst.ACTION_LEVEL_UP,
            data: {[ActionsConst.MESSAGE.DATA.LEVEL]: level, [ActionsConst.MESSAGE.DATA.EXPERIENCE]: 100}
        });
        return setup;
    }

    async testTheCastIsPlayedOverPlayersAndEnemies()
    {
        await this.test('the cast of a player or an enemy plays its sprite over the caster and the cast of its own sprite', async () => {
            let options = {
                skillsAnimations: {fireball_cast: {depthByPlayer: 'above'}, default_cast: {}},
                characterAnimations: {journeyman_fireball_cast_left: {repeat: -1}, ground_5_default_cast: {}}
            };
            let byPlayer = this.startCast(options, 'fireball');
            let byEnemy = this.startCast(options, 'ice', SkillsReceiverBuilder.ENEMY, SkillsReceiverBuilder.PLAYER);
            this.assert.deepStrictEqual(
                [
                    [SkillsReceiverBuilder.readSprites(byPlayer), SkillsReceiverBuilder.readAttached(byPlayer.player)],
                    [byPlayer.sprites[0].depth, byPlayer.player.playedAnimations, byPlayer.player.characterAnimations.isCasting],
                    [SkillsReceiverBuilder.readSprites(byEnemy), SkillsReceiverBuilder.readAttached(byEnemy.enemy)],
                    [byEnemy.enemy.playedAnimations, byEnemy.enemy.characterAnimations.direction]
                ],
                [
                    [[['fireball_cast', 100, 100]], ['fireball_cast']],
                    [11, ['journeyman_fireball_cast_left'], true],
                    [[['default_cast', 10, 100]], ['default_cast']],
                    [['ground_5_default_cast'], 'right']
                ]
            );
        });
    }

    async testACastBlockingTheMovementStaysInItsPlace()
    {
        await this.test('the sprite of a cast that blocks the movement is not moved with the caster', async () => {
            let setup = this.startCast({skillsAnimations: {fireball_cast: {blockMovement: true}}}, 'fireball');
            this.assert.deepStrictEqual(
                [SkillsReceiverBuilder.readSprites(setup), SkillsReceiverBuilder.readAttached(setup.player)],
                [[['fireball_cast', 100, 100]], []]
            );
        });
    }

    async testTheCastIsPlayedByDirection()
    {
        await this.test('a cast by direction plays the one to its target, and on itself the direction the caster looks at', async () => {
            let options = {
                skillsAnimations: {heal_cast_left: {}, heal_cast_up: {}, heal_cast_down: {}},
                skillsRows: ['heal_cast'],
                directionalAnimations: {heal_cast: 1}
            };
            this.assert.deepStrictEqual(
                [SkillsReceiverBuilder.ENEMY, SkillsReceiverBuilder.OTHER_PLAYER, SkillsReceiverBuilder.PLAYER].map(
                    target => this.startCast(options, 'heal', SkillsReceiverBuilder.PLAYER, target).sprites[0].textureKey
                ),
                ['heal_cast_left', 'heal_cast_up', 'heal_cast_down']
            );
        });
    }

    async testAMissingCastIsReportedOnlyWhenTheSkillHasItsOwn()
    {
        await this.test('a missing caster or cast animation plays nothing, only the missing one of a configured skill is logged', async () => {
            let setups = [];
            let loggedText = await LoggerOutputCapture.capture(Logger.logLevels.error, async () => {
                setups.push(this.startCast({}, 'ice'));
                setups.push(this.startCast({skillsAnimations: {fireball_cast: {}}}, 'fireball', 'left-session'));
                setups.push(this.startCast({skillsRows: ['fireball_cast']}, 'fireball'));
            });
            this.assert.deepStrictEqual(
                setups.map(setup => [setup.sprites, setup.player.playedAnimations]),
                [[[], []], [[], []], [[], []]]
            );
            this.assert.strictEqual(loggedText.split('Animation sprite not found').length, 2);
            this.assert.ok(loggedText.includes('fireball_cast'));
        });
    }

    async testTheCastEndPlaysTheShotOrStandsLookingAtTheTarget()
    {
        await this.test('the cast end plays the own bullet animation, or ends the cast and turns the player to its target', async () => {
            let playedByCase = [{}, {journeyman_fireball_bullet: {}}, {journeyman_default_bullet_left: {}}].map((bulletAnimations) => {
                let setup = this.startCast(
                    {characterAnimations: Object.assign({journeyman_fireball_cast: {repeat: -1}}, bulletAnimations)},
                    'fireball'
                );
                setup.receiver.processMessage(
                    SkillsReceiverBuilder.createCastEnd('fireball', SkillsReceiverBuilder.PLAYER, SkillsReceiverBuilder.ENEMY)
                );
                return setup.player.playedAnimations;
            });
            this.assert.deepStrictEqual(playedByCase, [
                ['journeyman_fireball_cast', 'still_left', 'still_left'],
                ['journeyman_fireball_cast', 'journeyman_fireball_bullet'],
                ['journeyman_fireball_cast', 'journeyman_default_bullet_left']
            ]);
        });
    }

    async testOnlyAStandingPlayerTurnsToItsTarget()
    {
        await this.test('only a standing player turns to its target at the cast end, a walking one, an enemy or no target do not', async () => {
            let castEnds = [
                {owner: SkillsReceiverBuilder.PLAYER, target: SkillsReceiverBuilder.ENEMY, isWalking: false},
                {owner: SkillsReceiverBuilder.PLAYER, target: SkillsReceiverBuilder.ENEMY, isWalking: true},
                {owner: SkillsReceiverBuilder.PLAYER, target: 'missing_enemy', isWalking: false},
                {owner: SkillsReceiverBuilder.ENEMY, target: SkillsReceiverBuilder.PLAYER, isWalking: false},
                {owner: 'left-session', target: SkillsReceiverBuilder.PLAYER, isWalking: false}
            ];
            let turned = [];
            for(let castEnd of castEnds){
                let setup = SkillsReceiverBuilder.create({});
                if(castEnd.isWalking){
                    setup.player.characterAnimations.walk('journeyman_up', 'up');
                }
                setup.receiver.processMessage(SkillsReceiverBuilder.createCastEnd('attackBullet', castEnd.owner, castEnd.target));
                turned.push([setup.player.playedAnimations, setup.enemy.playedAnimations]);
            }
            this.assert.deepStrictEqual(turned, [[['still_left'], []], [['journeyman_up'], []], [[], []], [[], []], [[], []]]);
        });
    }

    async testACastEndWithoutExtraDataPlaysNothing()
    {
        await this.test('a cast end message without extra data plays nothing', async () => {
            let setup = SkillsReceiverBuilder.create({});
            setup.receiver.processMessage({act: SkillConst.ACTION_SKILL_AFTER_CAST, data: {skillKey: 'fireball'}});
            this.assert.deepStrictEqual([setup.player.playedAnimations, setup.sprites], [[], []]);
        });
    }

    async testTheLevelUpIsChosenByTheLevelReached()
    {
        await this.test('the level up plays the class and level one, then the class, the level and the default ones', async () => {
            let levelsRows = ['level_journeyman_3', 'level_journeyman', 'level_3', 'level_default'];
            let playedKeys = [];
            while(0 < levelsRows.length){
                let setup = this.reachLevel(3, {
                    levelsRows: [...levelsRows, 'level_1', 'level_journeyman_1', 'level_warrior_3', 'level_warrior'],
                    skillsAnimations: {level_journeyman_3: {}, level_journeyman: {}, level_3: {}, level_default: {}},
                    skillsRows: []
                });
                playedKeys.push(...SkillsReceiverBuilder.readSprites(setup));
                levelsRows.shift();
            }
            this.assert.deepStrictEqual(playedKeys, [
                ['level_journeyman_3', 100, 100],
                ['level_journeyman', 100, 100],
                ['level_3', 100, 100],
                ['level_default', 100, 100]
            ]);
        });
    }

    async testTheLevelUpWithoutAnimationsStillUpdatesTheLevel()
    {
        await this.test('a level up without any animation updates the level and plays nothing', async () => {
            let setup = this.reachLevel(2, {levelsRows: ['level_warrior', 'level_3']});
            this.assert.deepStrictEqual(
                [setup.sprites, setup.player.playedAnimations, Object.keys(setup.contents).length],
                [[], [], 2]
            );
        });
    }

    async testTheOwnSpritePlaysItsLevelUp()
    {
        await this.test('the own sprite of the player plays the level up of that level or its default one', async () => {
            let characterAnimations = {journeyman_level_2: {}, journeyman_level_default: {}};
            this.assert.deepStrictEqual(
                [2, 3].map(level => this.reachLevel(level, {characterAnimations}).player.playedAnimations),
                [['journeyman_level_2'], ['journeyman_level_default']]
            );
        });
    }

}

module.exports.TestSkillsReceiverCastsAndLevels = TestSkillsReceiverCastsAndLevels;
