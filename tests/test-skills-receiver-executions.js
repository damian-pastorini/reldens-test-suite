/**
 *
 * Reldens - Test Skills Receiver Executions
 *
 * Tests the attack, effect and hit messages of the skills on the client: the skill sprite of every one of them and the
 * animation of the own sprite of the attacker and the target, by skill, by default and by direction, with the missing
 * characters and animations.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { SkillsReceiverBuilder } = require('./fixtures/skills-receiver-builder');
const { ActionsConst } = projectRequire('./lib/actions/constants');

class TestSkillsReceiverExecutions extends BaseTest
{

    static ALL_STATES = {
        fireball_atk: {},
        fireball_eff: {},
        fireball_hit: {},
        default_atk: {},
        default_eff: {},
        default_hit: {}
    };

    sendExecution(act, options, owner = SkillsReceiverBuilder.PLAYER, target = SkillsReceiverBuilder.ENEMY)
    {
        let setup = SkillsReceiverBuilder.create(options);
        setup.receiver.processMessage({act, owner, target});
        return setup;
    }

    async testEverySkillPlaysItsOwnAttackAndEffect()
    {
        await this.test('a skill plays its own attack or effect on its owner and its own hit on the target, others play the default ones', async () => {
            let played = ['fireball_atk', 'fireball_eff', 'ice_atk', 'ice_eff'].map((act) => SkillsReceiverBuilder.readSprites(
                this.sendExecution(act, {skillsAnimations: TestSkillsReceiverExecutions.ALL_STATES})
            ));
            this.assert.deepStrictEqual(played, [
                [['fireball_atk', 100, 100], ['fireball_hit', 10, 100]],
                [['fireball_eff', 100, 100], ['fireball_hit', 10, 100]],
                [['default_atk', 100, 100], ['default_hit', 10, 100]],
                [['default_eff', 100, 100], ['default_hit', 10, 100]]
            ]);
        });
    }

    async testTheAttackIsOverEverythingAndTheHitMovesWithItsTarget()
    {
        await this.test('the attack sprite is over the scene and the hit sprite moves with its target at its depth, also when the cast blocks the movement', async () => {
            let setup = this.sendExecution('fireball_atk', {
                skillsAnimations: {
                    fireball_atk: {blockMovement: true},
                    fireball_hit: {depthByPlayer: 'above', blockMovement: true}
                }
            });
            let [attackSprite, hitSprite] = setup.sprites;
            this.assert.deepStrictEqual(
                [
                    attackSprite.depth,
                    hitSprite.depth,
                    SkillsReceiverBuilder.readAttached(setup.player),
                    SkillsReceiverBuilder.readAttached(setup.enemy)
                ],
                [ActionsConst.SKILL_SPRITES_DEPTH.EXECUTION, 31, [], ['fireball_hit']]
            );
            hitSprite.anims.complete();
            this.assert.deepStrictEqual(SkillsReceiverBuilder.readAttached(setup.enemy), []);
        });
    }

    async testTheCharactersPlayTheirOwnAnimationOfTheSkill()
    {
        await this.test('the attacker looks at its target and plays its own attack, the target plays its own hit', async () => {
            let own = {
                journeyman_fireball_atk_left: {},
                journeyman_default_atk: {},
                enemy_forest_1_fireball_hit: {},
                ground_5_default_hit: {}
            };
            let fireball = this.sendExecution('fireball_atk', {characterAnimations: own});
            let ice = this.sendExecution('ice_atk', {characterAnimations: own});
            let effect = this.sendExecution('ice_eff', {characterAnimations: own});
            this.assert.deepStrictEqual(
                [fireball, ice, effect].map(setup => [
                    setup.player.playedAnimations,
                    setup.player.characterAnimations.direction,
                    setup.enemy.playedAnimations,
                    setup.sprites.length
                ]),
                [
                    [['journeyman_fireball_atk_left'], 'left', ['enemy_forest_1_fireball_hit'], 0],
                    [['journeyman_default_atk'], 'left', ['ground_5_default_hit'], 0],
                    [[], 'down', ['ground_5_default_hit'], 0]
                ]
            );
        });
    }

    async testAnEnemyPlaysItsOwnAttackOnAPlayer()
    {
        await this.test('an enemy attacking a player plays its own attack and the player plays its own hit', async () => {
            let setup = this.sendExecution(
                'attackShort_atk',
                {
                    skillsAnimations: {default_atk: {}, default_hit: {}},
                    characterAnimations: {enemy_forest_1_attackShort_atk: {}, journeyman_attackShort_hit: {}}
                },
                SkillsReceiverBuilder.ENEMY,
                SkillsReceiverBuilder.PLAYER
            );
            this.assert.deepStrictEqual(
                [setup.enemy.playedAnimations, setup.player.playedAnimations, SkillsReceiverBuilder.readSprites(setup)],
                [
                    ['enemy_forest_1_attackShort_atk'],
                    ['journeyman_attackShort_hit'],
                    [['default_atk', 10, 100], ['default_hit', 100, 100]]
                ]
            );
        });
    }

    async testTheSkillsAnimationsArePlayedByDirection()
    {
        await this.test('the attack and the hit by direction play the one from the owner to the target', async () => {
            let options = {
                skillsAnimations: {
                    fireball_atk_left: {},
                    fireball_atk_up: {},
                    fireball_hit_left: {},
                    fireball_hit_right: {}
                },
                skillsRows: ['fireball_atk', 'fireball_hit'],
                directionalAnimations: {fireball_atk: 1, fireball_hit: 3}
            };
            this.assert.deepStrictEqual(
                [SkillsReceiverBuilder.ENEMY, SkillsReceiverBuilder.OTHER_PLAYER].map(target => SkillsReceiverBuilder.readSprites(
                    this.sendExecution('fireball_atk', options, SkillsReceiverBuilder.PLAYER, target)
                )),
                [
                    [['fireball_atk_left', 100, 100], ['fireball_hit_left', 10, 100]],
                    [['fireball_atk_up', 100, 100], ['fireball_hit_right', 100, 10]]
                ]
            );
        });
    }

    async testAnEffectOnItselfUsesItsCurrentDirection()
    {
        await this.test('an effect on its own owner plays by the direction the owner looks at', async () => {
            let setup = SkillsReceiverBuilder.create({
                skillsAnimations: {heal_eff_up: {}, heal_eff_right: {}},
                skillsRows: ['heal_eff'],
                directionalAnimations: {heal_eff: 1},
                characterAnimations: {journeyman_heal_eff_up: {}, journeyman_heal_eff_right: {}}
            });
            setup.player.characterAnimations.walk('journeyman_up', 'up');
            setup.receiver.processMessage({
                act: 'heal_eff',
                owner: SkillsReceiverBuilder.PLAYER,
                target: SkillsReceiverBuilder.PLAYER
            });
            this.assert.deepStrictEqual(
                [SkillsReceiverBuilder.readSprites(setup), setup.player.playedAnimations],
                [[['heal_eff_up', 100, 100]], ['journeyman_up', 'journeyman_heal_eff_up']]
            );
        });
    }

    async testAMissingOwnerOrTargetPlaysOnlyTheOtherOne()
    {
        await this.test('an attack without its owner plays only the hit, without its target only the attack, without both nothing', async () => {
            let options = {
                skillsAnimations: TestSkillsReceiverExecutions.ALL_STATES,
                characterAnimations: {journeyman_fireball_atk: {}, enemy_forest_1_fireball_hit: {}}
            };
            let withoutOwner = this.sendExecution('fireball_atk', options, 'left-session');
            let withoutTarget = this.sendExecution('fireball_atk', options, SkillsReceiverBuilder.PLAYER, 'missing_enemy');
            let withoutBoth = this.sendExecution('fireball_atk', options, 'left-session', 'missing_enemy');
            this.assert.deepStrictEqual(
                [withoutOwner, withoutTarget, withoutBoth].map(setup => [
                    SkillsReceiverBuilder.readSprites(setup),
                    setup.player.playedAnimations,
                    setup.enemy.playedAnimations
                ]),
                [
                    [[['fireball_hit', 10, 100]], [], ['enemy_forest_1_fireball_hit']],
                    [[['fireball_atk', 100, 100]], ['journeyman_fireball_atk'], []],
                    [[], [], []]
                ]
            );
        });
    }

    async testAHitMessageIsDrawnOnItsTargetOrOnItsPosition()
    {
        await this.test('a hit message is drawn over its target and moves with it, without target on the position of the hit', async () => {
            let options = {skillsAnimations: {fireball_hit: {}, default_hit: {}}, characterAnimations: {ground_5_default_hit: {}}};
            let onTarget = SkillsReceiverBuilder.create(options);
            onTarget.receiver.processMessage({
                act: 'fireball_hit',
                x: 5,
                y: 7,
                owner: SkillsReceiverBuilder.PLAYER,
                target: SkillsReceiverBuilder.ENEMY
            });
            let onWall = SkillsReceiverBuilder.create(options);
            onWall.receiver.processMessage({act: 'ice_hit', x: 5, y: 7, owner: SkillsReceiverBuilder.PLAYER});
            this.assert.deepStrictEqual(
                [
                    [SkillsReceiverBuilder.readSprites(onTarget), SkillsReceiverBuilder.readAttached(onTarget.enemy)],
                    onTarget.enemy.playedAnimations,
                    [SkillsReceiverBuilder.readSprites(onWall), onWall.sprites.map(sprite => sprite.depth)],
                    [onWall.enemy.playedAnimations, onWall.player.playedAnimations]
                ],
                [
                    [[['fireball_hit', 10, 100]], ['fireball_hit']],
                    ['ground_5_default_hit'],
                    [[['default_hit', 5, 7]], [ActionsConst.SKILL_SPRITES_DEPTH.HIT_POINT]],
                    [[], []]
                ]
            );
        });
    }

    async testTheAttackEndsTheOwnCast()
    {
        await this.test('the attack ends the cast of the own sprite also when it has no attack animation', async () => {
            let setup = SkillsReceiverBuilder.create({characterAnimations: {journeyman_fireball_cast: {repeat: -1}}});
            setup.receiver.processMessage(
                SkillsReceiverBuilder.createCastStart('fireball', SkillsReceiverBuilder.PLAYER, SkillsReceiverBuilder.ENEMY)
            );
            setup.receiver.processMessage({
                act: 'fireball_atk',
                owner: SkillsReceiverBuilder.PLAYER,
                target: SkillsReceiverBuilder.ENEMY
            });
            this.assert.deepStrictEqual(setup.player.playedAnimations, ['journeyman_fireball_cast', 'still_left']);
        });
    }

    async testTheAttackEventIsEmittedOncePerExecution()
    {
        await this.test('the player attack event is emitted once per attack or effect and never by a hit or another message', async () => {
            let setup = SkillsReceiverBuilder.create({skillsAnimations: TestSkillsReceiverExecutions.ALL_STATES});
            for(let act of ['fireball_atk', 'heal_eff', 'fireball_hit', 'bend']){
                setup.receiver.processMessage({
                    act,
                    x: 1,
                    y: 1,
                    owner: SkillsReceiverBuilder.PLAYER,
                    target: SkillsReceiverBuilder.ENEMY
                });
            }
            this.assert.deepStrictEqual(
                setup.events,
                [['reldens.playerAttack', 'fireball_atk'], ['reldens.playerAttack', 'heal_eff']]
            );
        });
    }

    async testAMessageBeforeTheSceneIsReadyPlaysNothing()
    {
        await this.test('a skill message before the scene or its player exist plays nothing', async () => {
            for(let scene of [false, {player: false}]){
                let setup = SkillsReceiverBuilder.create({skillsAnimations: TestSkillsReceiverExecutions.ALL_STATES});
                setup.scene = scene;
                this.assert.strictEqual(setup.receiver.processMessage({act: 'fireball_atk'}), false);
                this.assert.deepStrictEqual([setup.sprites, setup.events], [[], []]);
            }
        });
    }

}

module.exports.TestSkillsReceiverExecutions = TestSkillsReceiverExecutions;
