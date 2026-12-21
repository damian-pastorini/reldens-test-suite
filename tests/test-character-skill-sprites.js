/**
 *
 * Reldens - Test Character Skill Sprites
 *
 * Tests the skills sprites played over a character: they move with it at its depth unless they are told to stay in their
 * place, and every one is destroyed at its destroyTime or when its animation completes, without touching the others.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { CharacterSpriteBuilder } = require('./fixtures/character-sprite-builder');
const { ScheduledTimeouts } = require('./fixtures/scheduled-timeouts');
const { CharacterSkillSprites } = projectRequire('./lib/actions/client/character-skill-sprites');

class TestCharacterSkillSprites extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.characterSkillSprites = new CharacterSkillSprites();
    }

    createScene()
    {
        let scene = {sprites: [], player: {players: {}}, objectsAnimations: {}, physics: {add: {}}};
        scene.physics.add.sprite = (x, y, textureKey) => {
            let sprite = CharacterSpriteBuilder.createSprite({x, y, textureKey});
            scene.sprites.push(sprite);
            return sprite;
        };
        return scene;
    }

    async testTheCharacterSpriteIsFoundByItsKey()
    {
        await this.test('the sprite of a player or an object is found by its key, a missing one answers false', async () => {
            let scene = this.createScene();
            let playerSprite = CharacterSpriteBuilder.createSprite();
            let objectSprite = CharacterSpriteBuilder.createSprite();
            scene.player.players['session-a'] = playerSprite;
            scene.objectsAnimations.enemy_forest_1 = {sceneSprite: objectSprite};
            scene.objectsAnimations.hidden_object = {};
            this.assert.deepStrictEqual(
                ['session-a', 'enemy_forest_1', 'hidden_object', 'missing', '', null].map((characterKey) => [
                    playerSprite === this.characterSkillSprites.fetchCharacterSprite(scene, characterKey),
                    objectSprite === this.characterSkillSprites.fetchCharacterSprite(scene, characterKey),
                    false === this.characterSkillSprites.fetchCharacterSprite(scene, characterKey)
                ]),
                [
                    [true, false, false],
                    [false, true, false],
                    [false, false, true],
                    [false, false, true],
                    [false, false, true],
                    [false, false, true]
                ]
            );
        });
    }

    async testASpriteIsPlayedOnItsPositionAndDestroyed()
    {
        await this.test('a skill sprite plays on its position and is destroyed at its destroyTime or when it completes', async () => {
            let scene = this.createScene();
            let timeouts = new ScheduledTimeouts();
            await timeouts.capture(() => {
                this.characterSkillSprites.play(scene, {key: 'fireball_atk', destroyTime: 1500}, {x: 10, y: 20}, 200000);
                this.characterSkillSprites.play(scene, {key: 'default_atk'}, {x: 30, y: 40}, 300000);
            });
            let [timed, completed] = scene.sprites;
            this.assert.deepStrictEqual(
                scene.sprites.map(sprite => [sprite.textureKey, sprite.x, sprite.y, sprite.depth, sprite.playedAnimations]),
                [['fireball_atk', 10, 20, 200000, ['fireball_atk']], ['default_atk', 30, 40, 300000, ['default_atk']]]
            );
            timed.anims.complete();
            completed.anims.complete();
            this.assert.deepStrictEqual([timed.destroyed, completed.destroyed], [false, true]);
            this.assert.deepStrictEqual([timeouts.runAll(), timed.destroyed], [[1500], true]);
        });
    }

    async testTheSpritesOverACharacterMoveWithItAtItsDepth()
    {
        await this.test('the sprites over a character are attached above or below it, the one told to stay in its place is not', async () => {
            let scene = this.createScene();
            let character = CharacterSpriteBuilder.createSprite({x: 50, y: 60, depth: 400});
            for(let sprite of [
                {animation: {key: 'heal_cast', depthByPlayer: 'above'}},
                {animation: {key: 'fireball_cast'}, followsCharacter: true},
                {animation: {key: 'ice_cast', depthByPlayer: 'above'}, followsCharacter: false},
                {animation: {key: 'fire_hit', blockMovement: true}}
            ]){
                this.characterSkillSprites.playOverCharacter(scene, sprite.animation, character, sprite.followsCharacter);
            }
            this.assert.deepStrictEqual(
                scene.sprites.map(sprite => [
                    sprite.textureKey,
                    sprite.x,
                    sprite.y,
                    sprite.depth,
                    'above' === sprite.depthByPlayer,
                    Object.values(character.moveSprites).includes(sprite)
                ]),
                [
                    ['heal_cast', 50, 60, 401, true, true],
                    ['fireball_cast', 50, 60, 399.9, false, true],
                    ['ice_cast', 50, 60, 401, true, false],
                    ['fire_hit', 50, 60, 399.9, false, true]
                ]
            );
        });
    }

    async testTwoSpritesOfTheSameSkillAreAttachedAndDetachedAlone()
    {
        await this.test('two sprites of the same skill over a character are attached together and each one is detached alone', async () => {
            let scene = this.createScene();
            let character = CharacterSpriteBuilder.createSprite();
            let first = this.characterSkillSprites.playOverCharacter(scene, {key: 'default_hit'}, character);
            let second = this.characterSkillSprites.playOverCharacter(scene, {key: 'default_hit'}, character);
            let attachedTogether = Object.values(character.moveSprites);
            first.anims.complete();
            let attachedAfter = Object.values(character.moveSprites);
            second.destroy();
            this.assert.deepStrictEqual(
                [attachedTogether.length, attachedAfter.length, attachedAfter.includes(second), Object.keys(character.moveSprites)],
                [2, 1, true, []]
            );
        });
    }

}

module.exports.TestCharacterSkillSprites = TestCharacterSkillSprites;
