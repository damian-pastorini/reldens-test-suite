/**
 *
 * Reldens - Test Character Animations
 *
 * Tests the animations of the own sprite of a character (player, enemy, NPC or object) on sprites that play, stop and
 * complete like the Phaser ones: which animation is found for a state, the idle, the states while walking with the walk
 * option on and off, the cast that repeats until the skill runs, the hit that never replaces another state, the death
 * until the revive, the states with destroyTime or an infinite repeat, and any other code taking the sprite over.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { CharacterSpriteBuilder } = require('./fixtures/character-sprite-builder');
const { ScheduledTimeouts } = require('./fixtures/scheduled-timeouts');
const { GameConst } = projectRequire('./lib/game/constants');

class TestCharacterAnimations extends BaseTest
{

    static WALK_LEFT = 'journeyman_left';
    static ATTACK = 'journeyman_fireball_atk';
    static CAST = 'journeyman_fireball_cast';
    static DEATH = 'journeyman_default_death';
    static IDLE = 'journeyman_idle';

    playFrom(sprite, callback)
    {
        CharacterSpriteBuilder.takePlayed(sprite);
        return [callback(sprite.characterAnimations), CharacterSpriteBuilder.takePlayed(sprite)];
    }

    async testTheAnimationOfAStateIsFoundByItsPriority()
    {
        await this.test('a state plays its direction first, its key without direction after and the default one last', async () => {
            let allAnimations = {
                journeyman_fireball_atk_left: {},
                journeyman_fireball_atk: {},
                journeyman_default_atk_left: {},
                journeyman_default_atk: {}
            };
            let playedKeys = [];
            for(let animationKey of Object.keys(allAnimations)){
                let sprite = CharacterSpriteBuilder.createCharacter(allAnimations);
                sprite.characterAnimations.playState(['fireball_atk', 'default_atk'], GameConst.LEFT);
                playedKeys.push([animationKey, ...CharacterSpriteBuilder.takePlayed(sprite)]);
                delete allAnimations[animationKey];
            }
            this.assert.deepStrictEqual(playedKeys, [
                ['journeyman_fireball_atk_left', 'journeyman_fireball_atk_left'],
                ['journeyman_fireball_atk', 'journeyman_fireball_atk'],
                ['journeyman_default_atk_left', 'journeyman_default_atk_left'],
                ['journeyman_default_atk', 'journeyman_default_atk']
            ]);
        });
    }

    async testEveryCharacterKeyIsLookedUp()
    {
        await this.test('an object finds its state by its key first and by its layer name and id after', async () => {
            let options = {characterKeys: ['enemy_forest_1', 'ground_5']};
            let byLayer = CharacterSpriteBuilder.createCharacter({ground_5_fireball_hit: {}}, options);
            let byKey = CharacterSpriteBuilder.createCharacter(
                {ground_5_fireball_hit: {}, enemy_forest_1_fireball_hit: {}},
                options
            );
            byLayer.characterAnimations.playHit(['fireball_hit', 'default_hit']);
            byKey.characterAnimations.playHit(['fireball_hit', 'default_hit']);
            this.assert.deepStrictEqual(
                [byLayer.playedAnimations, byKey.playedAnimations],
                [['ground_5_fireball_hit'], ['enemy_forest_1_fireball_hit']]
            );
        });
    }

    async testAMissingOrEmptyStateAnimationPlaysNothing()
    {
        await this.test('a state without animation, or with an animation without frames, plays nothing and keeps the walk', async () => {
            let sprite = CharacterSpriteBuilder.createCharacter({[TestCharacterAnimations.ATTACK]: {frames: []}});
            sprite.characterAnimations.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT);
            this.assert.deepStrictEqual(
                [
                    this.playFrom(sprite, character => character.playState(['fireball_atk'])),
                    this.playFrom(sprite, character => character.playState(['missing_atk'])),
                    this.playFrom(sprite, character => character.playState([])),
                    sprite.anims.isPlaying,
                    sprite.characterAnimations.direction
                ],
                [[false, []], [false, []], [false, []], true, GameConst.LEFT]
            );
        });
    }

    async testTheIdlePlaysByDirectionWhileStanding()
    {
        await this.test('a standing character plays the idle of its direction once, or the one without direction', async () => {
            let sprite = CharacterSpriteBuilder.createCharacter({journeyman_idle_left: {}, [TestCharacterAnimations.IDLE]: {}});
            sprite.characterAnimations.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT);
            this.assert.deepStrictEqual(
                [
                    this.playFrom(sprite, character => character.stand()),
                    this.playFrom(sprite, character => character.stand()),
                    this.playFrom(sprite, character => character.stand(GameConst.UP)),
                    this.playFrom(sprite, character => character.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT))
                ],
                [
                    [true, ['journeyman_idle_left']],
                    [true, []],
                    [true, [TestCharacterAnimations.IDLE]],
                    [true, [TestCharacterAnimations.WALK_LEFT]]
                ]
            );
        });
    }

    async testACharacterWithoutIdleKeepsItsStillImage()
    {
        await this.test('a standing character without idle answers false and plays nothing, the caller stops its walk', async () => {
            let sprite = CharacterSpriteBuilder.createCharacter({});
            sprite.characterAnimations.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT);
            this.assert.deepStrictEqual(
                [this.playFrom(sprite, character => character.stand()), sprite.characterAnimations.direction],
                [[false, []], GameConst.LEFT]
            );
        });
    }

    async testAStatePlaysToItsEndWhileTheCharacterWalks()
    {
        await this.test('a state plays to its end while the character walks and the last walk direction continues after it', async () => {
            let sprite = CharacterSpriteBuilder.createCharacter({[TestCharacterAnimations.ATTACK]: {}});
            this.assert.deepStrictEqual(
                [
                    this.playFrom(sprite, character => character.playState(['fireball_atk'], GameConst.RIGHT)),
                    this.playFrom(sprite, character => character.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT)),
                    this.playFrom(sprite, character => character.walk('journeyman_up', GameConst.UP)),
                    this.playFrom(sprite, () => sprite.anims.complete().anims.getName()),
                    sprite.characterAnimations.direction
                ],
                [
                    [true, [TestCharacterAnimations.ATTACK]],
                    [false, []],
                    [false, []],
                    ['journeyman_up', ['journeyman_up']],
                    GameConst.UP
                ]
            );
        });
    }

    async testACharacterStoppedDuringAStateStandsAfterIt()
    {
        await this.test('a character that stops walking during a state stands after it, with its idle or its still image', async () => {
            let playedAfter = [];
            for(let animations of [{}, {[TestCharacterAnimations.IDLE]: {}}]){
                let sprite = CharacterSpriteBuilder.createCharacter(
                    Object.assign({[TestCharacterAnimations.ATTACK]: {}}, animations)
                );
                sprite.characterAnimations.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT);
                sprite.characterAnimations.playState(['fireball_atk']);
                let standAnswer = sprite.characterAnimations.stand(GameConst.LEFT);
                playedAfter.push([standAnswer, this.playFrom(sprite, () => sprite.anims.complete() === sprite)]);
            }
            this.assert.deepStrictEqual(
                playedAfter,
                [[true, [true, ['still_left']]], [true, [true, [TestCharacterAnimations.IDLE]]]]
            );
        });
    }

    async testTheWalkInterruptsTheStateByConfiguration()
    {
        await this.test('with the walk option on the walk replaces the running state, whose end changes nothing after', async () => {
            let timeouts = new ScheduledTimeouts();
            let sprite = CharacterSpriteBuilder.createCharacter(
                {[TestCharacterAnimations.ATTACK]: {destroyTime: 900}},
                {walkInterrupts: true}
            );
            await timeouts.capture(() => {
                sprite.characterAnimations.playState(['fireball_atk']);
                this.assert.deepStrictEqual(
                    this.playFrom(sprite, character => character.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT)),
                    [true, [TestCharacterAnimations.WALK_LEFT]]
                );
            });
            this.assert.deepStrictEqual(
                [timeouts.runAll(), sprite.anims.getName(), sprite.anims.isPlaying],
                [[], TestCharacterAnimations.WALK_LEFT, true]
            );
        });
    }

    async testADestroyTimeEndsTheState()
    {
        await this.test('a state with destroyTime ends at that time and a state started again restarts it', async () => {
            let timeouts = new ScheduledTimeouts();
            let sprite = CharacterSpriteBuilder.createCharacter(
                {[TestCharacterAnimations.ATTACK]: {destroyTime: 900, repeat: -1}}
            );
            let delays = await timeouts.capture(() => {
                sprite.characterAnimations.playState(['fireball_atk']);
                sprite.characterAnimations.playState(['fireball_atk']);
                return timeouts.runAll();
            });
            this.assert.deepStrictEqual(
                [delays, sprite.playedAnimations, sprite.repeatOverrides, sprite.characterAnimations.stateKey],
                [[900], [TestCharacterAnimations.ATTACK, TestCharacterAnimations.ATTACK, 'still_down'], {}, '']
            );
        });
    }

    async testAnInfiniteStatePlaysOneTime()
    {
        await this.test('a state with an infinite repeat and no destroyTime plays one time, the cast keeps its repeat', async () => {
            let animations = {[TestCharacterAnimations.ATTACK]: {repeat: -1}, [TestCharacterAnimations.CAST]: {repeat: -1}};
            let attacking = CharacterSpriteBuilder.createCharacter(animations);
            let casting = CharacterSpriteBuilder.createCharacter(animations);
            attacking.characterAnimations.playState(['fireball_atk']);
            casting.characterAnimations.playState(['fireball_cast'], GameConst.DOWN, true);
            this.assert.deepStrictEqual(
                [attacking.repeatOverrides, casting.repeatOverrides],
                [{[TestCharacterAnimations.ATTACK]: 0}, {}]
            );
        });
    }

    async testTheCastEndsWhenTheSkillRuns()
    {
        await this.test('the cast ends when the skill runs: it goes to the attack or to the still image, and only once', async () => {
            let sprite = CharacterSpriteBuilder.createCharacter(
                {[TestCharacterAnimations.CAST]: {repeat: -1}, [TestCharacterAnimations.ATTACK]: {}}
            );
            let castState = ['fireball_cast'];
            sprite.characterAnimations.playState(castState, GameConst.UP, true);
            this.assert.deepStrictEqual(
                [
                    this.playFrom(sprite, character => character.endCast()),
                    this.playFrom(sprite, character => character.endCast()),
                    this.playFrom(sprite, character => character.playState(castState, GameConst.UP, true)),
                    this.playFrom(sprite, character => character.playState(['fireball_atk'], GameConst.UP)),
                    this.playFrom(sprite, character => character.endCast())
                ],
                [
                    [true, ['still_up']],
                    [false, []],
                    [true, [TestCharacterAnimations.CAST]],
                    [true, [TestCharacterAnimations.ATTACK]],
                    [false, []]
                ]
            );
        });
    }

    async testAHitNeverReplacesAnotherState()
    {
        await this.test('a hit plays over the walk and the idle, never over another state', async () => {
            let hitKey = 'journeyman_default_hit';
            let sprite = CharacterSpriteBuilder.createCharacter({[hitKey]: {}, [TestCharacterAnimations.ATTACK]: {}});
            let hitStates = ['fireball_hit', 'default_hit'];
            sprite.characterAnimations.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT);
            this.assert.deepStrictEqual(
                [
                    this.playFrom(sprite, character => character.playHit(hitStates)),
                    this.playFrom(sprite, character => character.playHit(hitStates)),
                    this.playFrom(sprite, () => sprite.anims.complete().anims.getName()),
                    this.playFrom(sprite, character => character.playState(['fireball_atk'])),
                    this.playFrom(sprite, character => character.playHit(hitStates))
                ],
                [
                    [true, [hitKey]],
                    [false, []],
                    [TestCharacterAnimations.WALK_LEFT, [TestCharacterAnimations.WALK_LEFT]],
                    [true, [TestCharacterAnimations.ATTACK]],
                    [false, []]
                ]
            );
        });
    }

    async testTheTurnWaitsTheWalkAndTheStates()
    {
        await this.test('a turn shows the new direction only while standing alive without any state', async () => {
            let sprite = CharacterSpriteBuilder.createCharacter({[TestCharacterAnimations.ATTACK]: {}});
            let turnRight = (character) => character.turnTo(GameConst.RIGHT);
            let turned = [this.playFrom(sprite, turnRight)];
            sprite.characterAnimations.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT);
            turned.push(this.playFrom(sprite, turnRight));
            sprite.characterAnimations.stand();
            sprite.characterAnimations.playState(['fireball_atk']);
            turned.push(this.playFrom(sprite, turnRight));
            sprite.characterAnimations.playDeath([], () => true);
            turned.push(this.playFrom(sprite, turnRight));
            this.assert.deepStrictEqual(
                [turned, sprite.characterAnimations.direction],
                [[[true, ['still_right']], [false, []], [false, []], [false, []]], GameConst.LEFT]
            );
        });
    }

    async testTheDeathPlaysOnceAndNothingElseUntilTheRevive()
    {
        await this.test('a dead character plays its death one time, calls its end and plays nothing else until it is revived', async () => {
            let ended = [];
            let sprite = CharacterSpriteBuilder.createCharacter(
                {[TestCharacterAnimations.DEATH]: {}, [TestCharacterAnimations.ATTACK]: {}, journeyman_default_hit: {}}
            );
            let character = sprite.characterAnimations;
            let deathStates = ['fireball_death', 'default_death'];
            character.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT);
            this.assert.deepStrictEqual(
                [
                    this.playFrom(sprite, () => character.playDeath(deathStates, () => ended.push('death'))),
                    character.isPlayingDeath(),
                    this.playFrom(sprite, () => character.playDeath(deathStates, () => ended.push('again'))),
                    this.playFrom(sprite, () => character.walk(TestCharacterAnimations.WALK_LEFT, GameConst.LEFT)),
                    this.playFrom(sprite, () => character.stand()),
                    this.playFrom(sprite, () => character.playState(['fireball_atk'])),
                    this.playFrom(sprite, () => character.playHit(['default_hit'])),
                    ended.length
                ],
                [[true, [TestCharacterAnimations.DEATH]], true, [true, []], [false, []], [true, []], [false, []], [false, []], 0]
            );
            sprite.anims.complete();
            this.assert.deepStrictEqual(
                [ended, character.isPlayingDeath(), CharacterSpriteBuilder.takePlayed(sprite)],
                [['death'], false, []]
            );
            this.assert.deepStrictEqual(
                [
                    this.playFrom(sprite, () => character.playDeath(deathStates, () => ended.push('late'))),
                    this.playFrom(sprite, () => character.revive()),
                    this.playFrom(sprite, () => character.revive()),
                    this.playFrom(sprite, () => character.playState(['fireball_atk'])),
                    ended
                ],
                [[false, []], [true, ['still_left']], [false, []], [true, [TestCharacterAnimations.ATTACK]], ['death']]
            );
        });
    }

    async testADeathWithoutAnimationAnswersFalse()
    {
        await this.test('a character without death animation answers false, is dead and never calls the death end', async () => {
            let ended = [];
            let sprite = CharacterSpriteBuilder.createCharacter({});
            let character = sprite.characterAnimations;
            this.assert.deepStrictEqual(
                [character.playDeath(['default_death'], () => ended.push('death')), character.isPlayingDeath(), character.isDead, ended],
                [false, false, true, []]
            );
        });
    }

    async testARevivedCharacterNeverRunsThePreviousDeathEnd()
    {
        await this.test('a character revived during its death never runs the end of that death', async () => {
            let timeouts = new ScheduledTimeouts();
            let ended = [];
            let sprite = CharacterSpriteBuilder.createCharacter({[TestCharacterAnimations.DEATH]: {destroyTime: 1500}});
            await timeouts.capture(() => {
                sprite.characterAnimations.playDeath(['default_death'], () => ended.push('death'));
                sprite.characterAnimations.revive();
            });
            this.assert.deepStrictEqual(
                [timeouts.runAll(), ended, sprite.playedAnimations],
                [[], [], [TestCharacterAnimations.DEATH, 'still_down']]
            );
        });
    }

    async testOtherCodePlayingOnTheSpriteReleasesTheState()
    {
        await this.test('an animation played or stopped by other code releases the state, the death end still runs', async () => {
            let ended = [];
            let playing = CharacterSpriteBuilder.createCharacter({[TestCharacterAnimations.ATTACK]: {}});
            playing.characterAnimations.playState(['fireball_atk']);
            playing.anims.play('custom_dance');
            let stopped = CharacterSpriteBuilder.createCharacter({[TestCharacterAnimations.ATTACK]: {}});
            stopped.characterAnimations.playState(['fireball_atk']);
            stopped.anims.stop();
            let dying = CharacterSpriteBuilder.createCharacter({[TestCharacterAnimations.DEATH]: {}});
            dying.characterAnimations.playDeath(['default_death'], () => ended.push('death'));
            dying.anims.stop();
            this.assert.deepStrictEqual(
                [
                    [playing.characterAnimations.stateKey, playing.anims.getName()],
                    [stopped.characterAnimations.stateKey, stopped.playedAnimations],
                    [ended, dying.characterAnimations.isDead]
                ],
                [['', 'custom_dance'], ['', [TestCharacterAnimations.ATTACK, CharacterSpriteBuilder.STOP]], [['death'], true]]
            );
        });
    }

    async testADestroyedSpriteEndsNoState()
    {
        await this.test('a sprite destroyed during a state leaves no timer and plays nothing after', async () => {
            let timeouts = new ScheduledTimeouts();
            let sprite = CharacterSpriteBuilder.createCharacter({[TestCharacterAnimations.ATTACK]: {destroyTime: 900}});
            await timeouts.capture(() => {
                sprite.characterAnimations.playState(['fireball_atk']);
                sprite.destroy();
            });
            this.assert.deepStrictEqual([timeouts.runAll(), sprite.playedAnimations], [[], [TestCharacterAnimations.ATTACK]]);
        });
    }

}

module.exports.TestCharacterAnimations = TestCharacterAnimations;
