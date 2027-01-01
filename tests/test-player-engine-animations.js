/**
 *
 * Reldens - Test Player Engine Animations
 *
 * Tests the walk animation the player engine plays for a player state update: with basedOnPress on a sprite away from
 * its state plays the animation of the state direction, a sprite on the exact state position skips it, the size
 * offsets are applied to the state position compared with the sprite (with basedOnPress on a sprite placed on its
 * state skips the animation, with it off a walk right plays the right animation and a sprite on its state plays
 * nothing), and a dead or disabled player never plays one. The
 * position animation update without sprite, state or player id and the interpolation on with no entries return
 * without moving the sprite, and the update with the interpolation on only stores the entry of a shown player and the
 * time it was received. A stopped state stops the walk animation, unless the sprite is still on its way to the received
 * position. The camera follows the player on its exact position, on whole pixels only when its option is on. A player
 * with other animations plays its idle when it is added and when it stops, keeps walking under the animation of a skill
 * until it ends (or stops it with the walk option on), and the ones of its new skin after changing it. The depth of a
 * player is the one the scene gives to the bottom of its body when it is added and when it moves, whatever the size
 * offsets.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { PlayerEngine } = projectRequire('./lib/users/client/player-engine');
const { PlayersSkinSwitcher } = projectRequire('./lib/users/client/players-skin-switcher');
const { CharacterSpriteBuilder } = require('./fixtures/character-sprite-builder');
const { GameplayPlayerBuilder } = require('./fixtures/gameplay-player-builder');
const { ObjectAnimationsBuilder } = require('./fixtures/object-animations-builder');
const { GameConst } = projectRequire('./lib/game/constants');
const { sc } = projectRequire('@reldens/utils');

class TestPlayerEngineAnimations extends BaseTest
{

    static AVATAR_KEY = 'e2e-avatar';
    static MAPPED_AVATAR = 'journeyman';

    createEngine(configValues, animationsData = {})
    {
        let animations = CharacterSpriteBuilder.createAnimations(animationsData);
        let scene = {
            physics: {add: {}},
            clientInterpolation: false,
            interpolatePlayersPosition: {},
            depthPositions: [],
            getAnimationByKey: (animationKey) => sc.get(animations, animationKey, false),
            fetchCharacterDepth: (x, bodyBottom) => ObjectAnimationsBuilder.recordDepthPosition(
                scene.depthPositions,
                x,
                bodyBottom
            )
        };
        scene.physics.add.sprite = (x, y, textureKey) => {
            let sprite = ObjectAnimationsBuilder.createSprite(x, y, textureKey);
            sprite.setCollideWorldBounds = () => sprite;
            sprite.setTexture = (assetKey) => Object.assign(sprite, {assetKey});
            return sprite;
        };
        let engine = new PlayerEngine(GameplayPlayerBuilder.createPlayerEngineProps(
            scene,
            TestPlayerEngineAnimations.AVATAR_KEY,
            GameplayPlayerBuilder.createConfig(Object.assign({'client/players/animations/basedOnPress': true}, configValues)),
            {[TestPlayerEngineAnimations.AVATAR_KEY]: TestPlayerEngineAnimations.MAPPED_AVATAR, 'e2e-skin': 'warlock'}
        ));
        engine.events = {emitSync: () => true};
        return engine;
    }

    addPlayer(engine, direction)
    {
        return engine.addPlayer('session-a', {
            x: 100,
            y: 100,
            dir: direction,
            playerName: 'ImRoot',
            avatarKey: TestPlayerEngineAnimations.AVATAR_KEY,
            playedTime: 0,
            player_id: 1
        });
    }

    updateState(engine, sprite, playerState)
    {
        let state = Object.assign({x: 100, y: 100, dir: GameConst.RIGHT, mov: false}, playerState);
        engine.processPlayerPositionAnimationUpdate(sprite, state, 'session-a', state.x, state.y);
        return CharacterSpriteBuilder.takePlayed(sprite);
    }

    playAnimation(engine, spritePosition, playerState)
    {
        let sprite = this.addPlayer(engine, GameConst.DOWN);
        CharacterSpriteBuilder.takePlayed(sprite);
        sprite.x = spritePosition[0];
        sprite.y = spritePosition[1];
        engine.playPlayerAnimation(sprite, playerState, 'session-a');
        return CharacterSpriteBuilder.takePlayed(sprite);
    }

    async testASpriteAwayFromItsStatePlaysTheStateDirection()
    {
        await this.test('a sprite away from its state plays the walk animation of the state direction', async () => {
            this.assert.deepStrictEqual(
                this.playAnimation(this.createEngine({}), [90, 100], {x: 100, y: 100, dir: GameConst.RIGHT}),
                [TestPlayerEngineAnimations.MAPPED_AVATAR+'_'+GameConst.RIGHT]
            );
        });
    }

    async testASpriteOnItsExactStateSkipsTheAnimation()
    {
        await this.test('a sprite on its exact state position skips the walk animation', async () => {
            this.assert.deepStrictEqual(
                this.playAnimation(this.createEngine({}), [100, 100], {x: 100, y: 100, dir: GameConst.RIGHT}),
                []
            );
        });
    }

    async testTheSizeOffsetsAreAppliedToTheStatePosition()
    {
        await this.test('the size offsets are applied to the state position compared with the sprite', async () => {
            let offsets = {'client/players/size/topOffset': 20, 'client/players/size/leftOffset': 0};
            let pressEngine = this.createEngine(offsets);
            let positionEngine = this.createEngine(Object.assign({'client/players/animations/basedOnPress': false}, offsets));
            let rightState = {x: 100, y: 100, dir: GameConst.RIGHT};
            this.assert.deepStrictEqual(
                [
                    this.playAnimation(pressEngine, [100, 80], rightState),
                    this.playAnimation(positionEngine, [90, 80], rightState),
                    this.playAnimation(positionEngine, [100, 70], {x: 100, y: 100, dir: GameConst.DOWN}),
                    this.playAnimation(positionEngine, [100, 80], rightState)
                ],
                [
                    [],
                    [TestPlayerEngineAnimations.MAPPED_AVATAR+'_'+GameConst.RIGHT],
                    [TestPlayerEngineAnimations.MAPPED_AVATAR+'_'+GameConst.DOWN],
                    []
                ]
            );
        });
    }

    async testTheDepthIsTheBottomOfThePlayerBody()
    {
        await this.test('the depth of a player is the scene one for the bottom of its body, added and moved, with any offsets', async () => {
            let depths = [{top: 20, left: 0}, {top: 32, left: 8}].map((offsets) => {
                let engine = this.createEngine({
                    'client/players/size/topOffset': offsets.top,
                    'client/players/size/leftOffset': offsets.left,
                    'client/players/physicalBody/height': 25
                });
                let sprite = this.addPlayer(engine, GameConst.DOWN);
                let addedDepth = sprite.depth;
                engine.updatePlayer('session-a', {state: {x: 130, y: 140, dir: GameConst.DOWN, mov: true}});
                return [addedDepth, sprite.depth, engine.scene.depthPositions];
            });
            let expected = [112.5, 152.5, [[100, 112.5], [130, 152.5]]];
            this.assert.deepStrictEqual(depths, [expected, expected]);
        });
    }

    async testADeadOrDisabledPlayerPlaysNoAnimation()
    {
        await this.test('a dead or disabled player plays no walk animation', async () => {
            for(let inState of [GameConst.STATUS.DEATH, GameConst.STATUS.DISABLED]){
                this.assert.deepStrictEqual(
                    this.playAnimation(this.createEngine({}), [90, 100], {x: 100, y: 100, dir: GameConst.RIGHT, inState}),
                    []
                );
            }
        });
    }

    async testTheAnimationUpdateWithoutSpriteStateOrIdReturns()
    {
        await this.test('the position animation update without sprite, state or player id returns without moving', async () => {
            let engine = this.createEngine({});
            engine.scene = {clientInterpolation: false, interpolatePlayersPosition: {}};
            let sprite = {x: 90, y: 100};
            let state = {x: 100, y: 100, dir: GameConst.RIGHT};
            engine.processPlayerPositionAnimationUpdate(undefined, state, 'session-a', 100, 100);
            engine.processPlayerPositionAnimationUpdate(sprite, undefined, 'session-a', 100, 100);
            engine.processPlayerPositionAnimationUpdate(sprite, state, '', 100, 100);
            this.assert.deepStrictEqual([sprite.x, sprite.y], [90, 100]);
        });
    }

    async testTheInterpolationWithoutEntriesReturnsWithoutMoving()
    {
        await this.test('the interpolation on with no entries returns without moving the sprite', async () => {
            let engine = this.createEngine({});
            engine.scene = {clientInterpolation: true, interpolatePlayersPosition: {}};
            let sprite = {x: 90, y: 100};
            engine.processPlayerPositionAnimationUpdate(sprite, {x: 100, y: 100}, 'session-a', 100, 100);
            this.assert.deepStrictEqual([sprite.x, sprite.y], [90, 100]);
        });
    }

    async testTheUpdateStoresTheEntryWithoutMovingTheSprite()
    {
        await this.test('the update stores the interpolation entry of a shown player only and never moves its sprite', async () => {
            let engine = this.createEngine({});
            engine.scene = {clientInterpolation: true, interpolatePlayersPosition: {}, lastPositionsTime: 0};
            let sprite = {x: 90, y: 100};
            let player = {state: {x: 100, y: 100, dir: GameConst.RIGHT, mov: true}};
            engine.players = {'session-a': sprite};
            engine.updatePlayer('session-b', player);
            this.assert.deepStrictEqual(
                [engine.scene.interpolatePlayersPosition, engine.scene.lastPositionsTime],
                [{}, 0]
            );
            let updateTime = performance.now();
            engine.updatePlayer('session-a', player);
            this.assert.deepStrictEqual(
                [engine.scene.interpolatePlayersPosition['session-a'], sprite.x, sprite.y],
                [player.state, 90, 100]
            );
            this.assert.ok(updateTime <= engine.scene.lastPositionsTime, 'The received position time is stored');
        });
    }

    async testTheCameraRoundsThePixelsOnlyWithItsOption()
    {
        await this.test('the camera rounds the pixels only with its option on', async () => {
            let roundPixelsPath = 'client/general/engine/cameraRoundPixels';
            this.assert.deepStrictEqual(
                [{}, {[roundPixelsPath]: true}, {[roundPixelsPath]: false}].map((configValues) => {
                    return this.createEngine(configValues).cameraRoundPixels;
                }),
                [false, true, false]
            );
        });
    }

    async testTheStopWaitsUntilTheSpriteArrives()
    {
        await this.test('a stopped state stops the walk animation only when the sprite arrived to its position', async () => {
            let engine = this.createEngine({});
            let stopCases = [
                {state: {mov: true}, target: undefined, expected: [[], undefined]},
                {state: {mov: true}, target: {isReached: true}, expected: [[], undefined]},
                {state: {mov: false}, target: {isReached: false}, expected: [[], undefined]},
                {state: {mov: false}, target: {isReached: true}, expected: [[CharacterSpriteBuilder.STOP], false]},
                {state: {mov: false}, target: undefined, expected: [[CharacterSpriteBuilder.STOP], false]}
            ];
            for(let stopCase of stopCases){
                let sprite = CharacterSpriteBuilder.createCharacter({}, {spriteProps: {interpolationTarget: stopCase.target}});
                engine.stopPlayerAnimation(sprite, stopCase.state);
                this.assert.deepStrictEqual([sprite.playedAnimations, sprite.mov], stopCase.expected);
            }
        });
    }

    async testAPlayerWithIdlePlaysItWhenAddedAndWhenItStops()
    {
        await this.test('a player with idle plays the one of its direction once when it is added and every time it stops', async () => {
            let engine = this.createEngine({}, {journeyman_idle_left: {repeat: -1}, journeyman_idle: {repeat: -1}});
            let sprite = this.addPlayer(engine, GameConst.LEFT);
            this.assert.deepStrictEqual(
                CharacterSpriteBuilder.takePlayed(sprite),
                ['journeyman_left', CharacterSpriteBuilder.STOP, 'journeyman_idle_left']
            );
            this.assert.strictEqual(this.addPlayer(engine, GameConst.RIGHT), sprite);
            this.assert.deepStrictEqual(
                [
                    this.updateState(engine, sprite, {dir: GameConst.LEFT}),
                    this.updateState(engine, sprite, {x: 105, mov: true}),
                    this.updateState(engine, sprite, {x: 110, mov: true}),
                    this.updateState(engine, sprite, {x: 110}),
                    this.updateState(engine, sprite, {x: 110}),
                    this.updateState(engine, sprite, {x: 105, dir: GameConst.LEFT, mov: true}),
                    this.updateState(engine, sprite, {x: 105, dir: GameConst.LEFT})
                ],
                [[], ['journeyman_right'], [], ['journeyman_idle'], [], ['journeyman_left'], ['journeyman_idle_left']]
            );
        });
    }

    async testAPlayerWithoutIdleKeepsItsStillImage()
    {
        await this.test('a player without idle is added on the still image of its direction and stops its walk as always', async () => {
            let engine = this.createEngine({});
            let sprite = this.addPlayer(engine, GameConst.LEFT);
            this.assert.deepStrictEqual(
                [
                    CharacterSpriteBuilder.takePlayed(sprite),
                    this.updateState(engine, sprite, {x: 105, mov: true}),
                    this.updateState(engine, sprite, {x: 105})
                ],
                [['journeyman_left', CharacterSpriteBuilder.STOP], ['journeyman_right'], [CharacterSpriteBuilder.STOP]]
            );
        });
    }

    async testASkillAnimationPlaysToItsEndOverTheWalk()
    {
        await this.test('a skill animation plays to its end while the player walks, the walk option on stops it', async () => {
            let walkOptionPath = 'client/general/animations/walkInterruptsCharacterAnimations';
            let played = [false, true].map((walkInterrupts) => {
                let engine = this.createEngine({[walkOptionPath]: walkInterrupts}, {journeyman_fireball_atk: {}});
                let sprite = this.addPlayer(engine, GameConst.DOWN);
                CharacterSpriteBuilder.takePlayed(sprite);
                sprite.characterAnimations.playState(['fireball_atk', 'default_atk']);
                let steps = [this.updateState(engine, sprite, {x: 105, mov: true}), this.updateState(engine, sprite, {x: 110, mov: true})];
                sprite.anims.complete();
                return [steps, CharacterSpriteBuilder.takePlayed(sprite), this.updateState(engine, sprite, {x: 110})];
            });
            this.assert.deepStrictEqual(
                played,
                [
                    [[['journeyman_fireball_atk'], []], ['journeyman_right'], [CharacterSpriteBuilder.STOP]],
                    [[['journeyman_fireball_atk', 'journeyman_right'], []], [], [CharacterSpriteBuilder.STOP]]
                ]
            );
        });
    }

    async testTheStillImageAndTheStatesFollowTheSkin()
    {
        await this.test('a skin change shows the new skin on the same direction and plays its own animations from then', async () => {
            let animations = {journeyman_fireball_cast: {}, warlock_fireball_cast_left: {}, warlock_fireball_cast: {}};
            let engine = this.createEngine({}, animations);
            let sprite = this.addPlayer(engine, GameConst.LEFT);
            CharacterSpriteBuilder.takePlayed(sprite);
            new PlayersSkinSwitcher({gameManager: engine.gameManager}).switchSkin(engine, 'session-a', 'e2e-skin');
            sprite.characterAnimations.playState(['fireball_cast', 'default_cast'], GameConst.LEFT, true);
            sprite.characterAnimations.endCast();
            this.assert.deepStrictEqual(
                [sprite.assetKey, CharacterSpriteBuilder.takePlayed(sprite)],
                [
                    'warlock',
                    [
                        'warlock_left',
                        CharacterSpriteBuilder.STOP,
                        'warlock_fireball_cast_left',
                        'warlock_left',
                        CharacterSpriteBuilder.STOP
                    ]
                ]
            );
        });
    }

}

module.exports.TestPlayerEngineAnimations = TestPlayerEngineAnimations;
