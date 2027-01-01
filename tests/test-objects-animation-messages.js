/**
 *
 * Reldens - Test Objects Animation Messages
 *
 * Tests the messages that play animations of the objects and the deaths: an animation message runs the one of its
 * object, the death sprite of the skill (or the default one, also by direction) plays on the dead position at the depth
 * of the dead character (or without it the one the scene gives to the bottom of its body, half a tile under its
 * position), retried until it is loaded, and the own sprite of the dead character plays its own death. A dead object without own death
 * keeps as it is until its body is inactive, with its own death it is hidden at the end only with the visibility option
 * on, and a dead player is always hidden: right away without own death and at its end with it.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { CharacterSpriteBuilder } = require('./fixtures/character-sprite-builder');
const { ObjectAnimationsBuilder } = require('./fixtures/object-animations-builder');
const { ObjectsPlugin } = projectRequire('./lib/objects/client/plugin');
const { ObjectBattleAnimation } = projectRequire('./lib/objects/client/object-battle-animation');
const { ObjectsConst } = projectRequire('./lib/objects/constants');
const { ActionsConst } = projectRequire('./lib/actions/constants');
const { ScheduledTimeouts } = require('./fixtures/scheduled-timeouts');

class TestObjectsAnimationMessages extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.doorKey = 'door_house_3';
        this.enemyKey = 'enemy_forest_1';
        this.attackKey = 'attackShort';
        this.deathMessage = {act: ActionsConst.BATTLE_ENDED, x: 320, y: 480, t: this.enemyKey, k: this.attackKey};
        this.retryProps = {missingSpritesTimeOut: 150, missingSpritesMaxRetries: 2};
        this.tileHeight = 32;
    }

    createAnimationScene(runAnimations)
    {
        let scene = {objectsAnimations: {}};
        scene.objectsAnimations[this.doorKey] = {runAnimation: () => runAnimations.push(this.doorKey)};
        return {activeRoomEvents: {getActiveScene: () => scene}};
    }

    createDeathScene(availableChecks, deathAnimations)
    {
        let deathScene = {
            sprites: [],
            clearedTargets: 0,
            player: {currentTarget: false, players: {}},
            physics: {add: {}},
            map: {tileHeight: this.tileHeight},
            depthPositions: []
        };
        deathScene.fetchCharacterDepth = (x, bodyBottom) => ObjectAnimationsBuilder.recordDepthPosition(
            deathScene.depthPositions,
            x,
            bodyBottom
        );
        deathScene.getAnimationByKey = () => availableChecks.shift();
        deathScene.physics.add.sprite = (x, y, key) => this.addDeathSprite(deathScene, x, y, key);
        deathScene.gameManager = {
            config: {client: {skills: {animations: deathAnimations}}},
            activeRoomEvents: {getActiveScene: () => deathScene},
            gameEngine: {clearTarget: () => deathScene.clearedTargets++, uiScene: {directionalAnimations: {}}}
        };
        return deathScene;
    }

    killCharacter(characterKey, ownAnimations, isVisibilityOn)
    {
        let deathScene = this.createDeathScene([true], {});
        let sprite = CharacterSpriteBuilder.createCharacter(ownAnimations, {spriteProps: {nameSprite: {visible: true}}});
        deathScene.player.players['session-a'] = sprite;
        deathScene.objectsAnimations = {[this.enemyKey]: {sceneSprite: sprite}};
        let message = Object.assign({}, this.deathMessage, {t: characterKey});
        let battleAnimation = new ObjectBattleAnimation({changeBodyVisibilityOnInactiveState: isVisibilityOn});
        battleAnimation.objectBattleEndAnimation(message, deathScene.gameManager);
        let visibleAtTheStart = sprite.visible;
        sprite.anims.complete();
        return [sprite.playedAnimations, visibleAtTheStart, sprite.visible, sprite.nameSprite.visible];
    }

    addDeathSprite(deathScene, x, y, key)
    {
        let sprite = {x, y, key, depth: 0, listeners: {}, played: false, destroyed: false};
        sprite.setDepth = (depth) => Object.assign(sprite, {depth});
        sprite.destroy = () => Object.assign(sprite, {destroyed: true});
        sprite.anims = {play: () => Object.assign(sprite, {played: true}).anims};
        sprite.anims.on = (eventName, callback) => Object.assign(sprite.listeners, {[eventName]: callback});
        deathScene.sprites.push(sprite);
        return sprite;
    }

    async testAnimationMessageRunsTheObjectAnimationAndIgnoresAnUnknownKey()
    {
        await this.test('the oa and anim messages run the object animation and an unknown key or act runs nothing', async () => {
            let runAnimations = [];
            let gameManager = this.createAnimationScene(runAnimations);
            let plugin = new ObjectsPlugin();
            let results = [
                plugin.startObjectAnimation({act: ObjectsConst.OBJECT_ANIMATION, key: this.doorKey}, gameManager),
                plugin.startObjectAnimation({act: ObjectsConst.TYPE_ANIMATION, key: this.doorKey}, gameManager),
                plugin.startObjectAnimation({act: ObjectsConst.OBJECT_ANIMATION, key: 'door_missing'}, gameManager),
                plugin.startObjectAnimation({act: ObjectsConst.OBJECT_INTERACTION, key: this.doorKey}, gameManager)
            ];
            this.assert.deepStrictEqual(results.map(result => false !== result), [true, true, false, false]);
            this.assert.deepStrictEqual(runAnimations, [this.doorKey, this.doorKey]);
        });
    }

    async testDeathAnimationPlaysOnTheDeadPositionAndIsDestroyedAtTheEnd()
    {
        await this.test('the death animation plays on the dead position and its sprite is destroyed at the end', async () => {
            let deathScene = this.createDeathScene([true], {});
            new ObjectBattleAnimation({}).objectBattleEndAnimation(this.deathMessage, deathScene.gameManager);
            let deathSprite = deathScene.sprites[0];
            this.assert.deepStrictEqual(
                [deathSprite.key, deathSprite.x, deathSprite.y, deathSprite.depth, deathSprite.played, deathSprite.destroyed],
                [
                    'default_death',
                    this.deathMessage.x,
                    this.deathMessage.y,
                    this.deathMessage.y + this.tileHeight / 2,
                    true,
                    false
                ]
            );
            deathSprite.listeners.animationcomplete();
            this.assert.strictEqual(deathSprite.destroyed, true);
        });
    }

    async testTheDeathSpriteIsDrawnAtTheDepthOfTheDeadCharacter()
    {
        await this.test('the death sprite is drawn at the depth of the dead player or object, or by its own position without them', async () => {
            let depths = ['session-a', this.enemyKey, 'enemy_already_removed'].map((characterKey) => {
                let deathScene = this.createDeathScene([true], {});
                deathScene.player.players['session-a'] = CharacterSpriteBuilder.createCharacter({}, {spriteProps: {depth: 571}});
                deathScene.objectsAnimations = {
                    [this.enemyKey]: {sceneSprite: CharacterSpriteBuilder.createCharacter({}, {spriteProps: {depth: 523}})}
                };
                new ObjectBattleAnimation({}).objectBattleEndAnimation(
                    Object.assign({}, this.deathMessage, {t: characterKey}),
                    deathScene.gameManager
                );
                return [deathScene.sprites[0].depth, deathScene.depthPositions];
            });
            let bodyBottom = this.deathMessage.y + this.tileHeight / 2;
            this.assert.deepStrictEqual(
                depths,
                [[571, []], [523, []], [bodyBottom, [[this.deathMessage.x, bodyBottom]]]]
            );
        });
    }

    async testDeathAnimationNotLoadedIsRetriedUntilAvailable()
    {
        await this.test('a death animation not loaded yet is retried every time out until available or the retries limit', async () => {
            let laterScene = this.createDeathScene([false, true], {});
            let missingScene = this.createDeathScene([false, false, false], {});
            let scheduledTimeouts = new ScheduledTimeouts();
            let scheduledDelays = await scheduledTimeouts.capture(() => {
                new ObjectBattleAnimation(this.retryProps).objectBattleEndAnimation(this.deathMessage, laterScene.gameManager);
                new ObjectBattleAnimation(this.retryProps).objectBattleEndAnimation(this.deathMessage, missingScene.gameManager);
                return scheduledTimeouts.runAll();
            });
            this.assert.deepStrictEqual(
                [laterScene.sprites.map(sprite => sprite.key), missingScene.sprites.length, scheduledDelays],
                [['default_death'], 0, [150, 150, 150]]
            );
        });
    }

    async testSkillDeathAnimationIsPlayedByItsKey()
    {
        await this.test('a killing skill with its own death animation plays it by its animation key', async () => {
            let skillDeathKey = this.attackKey+'_death';
            let deathScene = this.createDeathScene([true], {[skillDeathKey]: {skillKey: this.attackKey, key: 'death'}});
            new ObjectBattleAnimation({}).objectBattleEndAnimation(this.deathMessage, deathScene.gameManager);
            this.assert.deepStrictEqual(
                deathScene.sprites.map(sprite => [sprite.key, sprite.played]),
                [[skillDeathKey, true]]
            );
        });
    }

    async testDeathAnimationRetriesAreCountedPerDeath()
    {
        await this.test('death animation retries are counted per death, not for the whole session', async () => {
            let missingScene = this.createDeathScene([false, false, false], {});
            let laterScene = this.createDeathScene([false, true], {});
            let battleAnimation = new ObjectBattleAnimation(this.retryProps);
            let scheduledTimeouts = new ScheduledTimeouts();
            let scheduledDelays = await scheduledTimeouts.capture(() => {
                battleAnimation.objectBattleEndAnimation(this.deathMessage, missingScene.gameManager);
                let missingDelays = scheduledTimeouts.runAll();
                battleAnimation.objectBattleEndAnimation(this.deathMessage, laterScene.gameManager);
                return [missingDelays, scheduledTimeouts.runAll()];
            });
            this.assert.deepStrictEqual(
                [missingScene.sprites.length, laterScene.sprites.map(sprite => sprite.key), scheduledDelays],
                [0, ['default_death'], [[150, 150], [150]]]
            );
        });
    }

    async testTheOwnDeathOfAnObjectEndsHidden()
    {
        await this.test('an enemy plays its own death for the skill that killed it and is hidden at its end with the option on', async () => {
            let skillDeath = 'journeyman_'+this.attackKey+'_death';
            let defaultDeath = 'journeyman_default_death';
            this.assert.deepStrictEqual(
                [
                    this.killCharacter(this.enemyKey, {[skillDeath]: {}, [defaultDeath]: {}}, true),
                    this.killCharacter(this.enemyKey, {[defaultDeath]: {}}, true),
                    this.killCharacter(this.enemyKey, {[defaultDeath]: {}}, false),
                    this.killCharacter(this.enemyKey, {}, true)
                ],
                [
                    [[skillDeath], true, false, false],
                    [[defaultDeath], true, false, false],
                    [[defaultDeath], true, true, true],
                    [[], true, true, true]
                ]
            );
        });
    }

    async testADeadPlayerIsAlwaysHidden()
    {
        await this.test('a dead player is hidden right away, or at the end of its own death, with the option on or off', async () => {
            for(let isVisibilityOn of [true, false]){
                this.assert.deepStrictEqual(
                    [
                        this.killCharacter('session-a', {}, isVisibilityOn),
                        this.killCharacter('session-a', {journeyman_default_death: {}}, isVisibilityOn)
                    ],
                    [[[], false, false, false], [['journeyman_default_death'], true, false, false]]
                );
            }
        });
    }

    async testTheDeathSpritePlaysByDirection()
    {
        await this.test('a death sprite with directions plays the one the dead character was looking at, or down without it', async () => {
            let keys = [];
            for(let characterKey of [this.enemyKey, 'enemy_already_removed']){
                let deathScene = this.createDeathScene([true], {});
                let sprite = CharacterSpriteBuilder.createCharacter({}, {direction: 'left'});
                deathScene.objectsAnimations = {[this.enemyKey]: {sceneSprite: sprite}};
                deathScene.gameManager.gameEngine.uiScene.directionalAnimations = {default_death: 1};
                new ObjectBattleAnimation({}).objectBattleEndAnimation(
                    Object.assign({}, this.deathMessage, {t: characterKey}),
                    deathScene.gameManager
                );
                keys.push(...deathScene.sprites.map(deathSprite => deathSprite.key));
            }
            this.assert.deepStrictEqual(keys, ['default_death_left', 'default_death_right']);
        });
    }

    async testTheTargetBoxClosesOnlyForTheDeadTarget()
    {
        await this.test('the death of the current target closes its target box, the death of another one does not', async () => {
            let clearedTargets = [this.enemyKey, 'enemy_forest_2', false].map((targetId) => {
                let deathScene = this.createDeathScene([true], {});
                deathScene.player.currentTarget = targetId ? {id: targetId} : false;
                new ObjectBattleAnimation({}).objectBattleEndAnimation(this.deathMessage, deathScene.gameManager);
                return deathScene.clearedTargets;
            });
            this.assert.deepStrictEqual(clearedTargets, [1, 0, 0]);
        });
    }

}

module.exports.TestObjectsAnimationMessages = TestObjectsAnimationMessages;
