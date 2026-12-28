/**
 *
 * Reldens - SkillsReceiverBuilder
 *
 * Builds the real client ReceiverWrapper over a scene with one player ("session-a"), a second player ("session-b") and
 * an enemy ("enemy_forest_1"), each one with its real CharacterAnimations over the given own animations, and the players
 * size offsets of the scene player at 0 (the players sprites are drawn at their position minus those offsets), the enemy
 * object animation on the position of its sprite (an object without positionFix). The skills
 * animations are given by key: each one is a row of the skills animations config, unless it is a direction of another
 * one, and the directional ones are listed apart like the preloader does. The sprites created by the scene are kept in
 * order, and the events, the level contents and the appended skills are recorded.
 *
 */

const { projectRequire } = require('../project-require');
const { CharacterSpriteBuilder } = require('./character-sprite-builder');
const { ReceiverWrapper } = projectRequire('./lib/actions/client/receiver-wrapper');
const { ActionsConst } = projectRequire('./lib/actions/constants');
const { SkillConst } = projectRequire('@reldens/skills');
const { sc } = projectRequire('@reldens/utils');

class SkillsReceiverBuilder
{

    static PLAYER = 'session-a';
    static OTHER_PLAYER = 'session-b';
    static ENEMY = 'enemy_forest_1';

    /**
     * @param {Object} [options]
     * @returns {Object}
     */
    static create(options = {})
    {
        let setup = {events: [], contents: {}, appendedSkills: [], sprites: []};
        let characters = this.createCharacters(sc.get(options, 'characterAnimations', {}));
        let skillsAnimations = CharacterSpriteBuilder.createAnimations(sc.get(options, 'skillsAnimations', {}));
        setup.scene = this.createScene(setup, characters, skillsAnimations);
        let gameManager = {
            config: {client: {
                skills: {animations: this.createRows(sc.get(options, 'skillsRows', Object.keys(skillsAnimations)))},
                levels: {animations: this.createRows(sc.get(options, 'levelsRows', []))}
            }},
            playerData: {avatarKey: CharacterSpriteBuilder.CHARACTER_KEY},
            skills: {skills: {}},
            gameEngine: {uiScene: {directionalAnimations: sc.get(options, 'directionalAnimations', {})}},
            services: {translator: {t: (snippetKey) => snippetKey}},
            gameDom: {updateContent: (selector, content) => Object.assign(setup.contents, {[selector]: content})},
            getActiveScene: () => setup.scene,
            getCurrentPlayer: () => setup.scene.player,
            getFeature: () => ({uiManager: {appendSkills: (skills) => setup.appendedSkills.push(skills)}})
        };
        setup.receiver = new ReceiverWrapper({
            owner: {getPosition: () => ({x: 0, y: 0})},
            events: {emitSync: (eventName, message) => setup.events.push([eventName, message.act])},
            roomEvents: {gameManager, room: {name: 'reldens-forest'}}
        });
        return Object.assign(setup, characters);
    }

    /**
     * @param {Object<string, Object>} characterAnimations
     * @returns {Object<string, Object>}
     */
    static createCharacters(characterAnimations)
    {
        return {
            player: CharacterSpriteBuilder.createCharacter(
                characterAnimations,
                {spriteProps: {x: 100, y: 100, depth: 10, playerId: this.PLAYER}}
            ),
            otherPlayer: CharacterSpriteBuilder.createCharacter(
                characterAnimations,
                {spriteProps: {x: 100, y: 10, depth: 20, playerId: this.OTHER_PLAYER}}
            ),
            enemy: CharacterSpriteBuilder.createCharacter(
                characterAnimations,
                {characterKeys: [this.ENEMY, 'ground_5'], spriteProps: {x: 10, y: 100, depth: 30}}
            )
        };
    }

    /**
     * @param {Object} setup
     * @param {Object<string, Object>} characters
     * @param {Object<string, Object>} skillsAnimations
     * @returns {Object}
     */
    static createScene(setup, characters, skillsAnimations)
    {
        let scene = {
            player: {
                playerId: this.PLAYER,
                players: {[this.PLAYER]: characters.player, [this.OTHER_PLAYER]: characters.otherPlayer},
                leftOff: 0,
                topOff: 0
            },
            objectsAnimations: {[this.ENEMY]: {sceneSprite: characters.enemy, x: characters.enemy.x, y: characters.enemy.y}},
            getAnimationByKey: (animationKey) => sc.get(skillsAnimations, animationKey, false),
            physics: {add: {}}
        };
        scene.physics.add.sprite = (x, y, textureKey) => {
            let sprite = CharacterSpriteBuilder.createSprite({x, y, textureKey});
            setup.sprites.push(sprite);
            return sprite;
        };
        return scene;
    }

    /**
     * @param {Array<string>} animationsKeys
     * @returns {Object<string, Object>}
     */
    static createRows(animationsKeys)
    {
        return Object.fromEntries(animationsKeys.map(animationKey => [animationKey, {key: animationKey}]));
    }

    /**
     * @param {string} act
     * @param {string} skillKey
     * @param {string} owner
     * @param {string} target
     * @returns {Object}
     */
    static createCast(act, skillKey, owner, target)
    {
        let typeOf = (characterKey) => this.ENEMY === characterKey
            ? ActionsConst.DATA_TYPE_VALUE_ENEMY
            : ActionsConst.DATA_TYPE_VALUE_PLAYER;
        return {
            act,
            owner,
            data: {
                skillKey,
                extraData: {
                    [ActionsConst.DATA_OWNER_TYPE]: typeOf(owner),
                    [ActionsConst.DATA_OWNER_KEY]: owner,
                    [ActionsConst.DATA_TARGET_TYPE]: typeOf(target),
                    [ActionsConst.DATA_TARGET_KEY]: target
                }
            }
        };
    }

    static createCastStart = (skillKey, owner, target) => SkillsReceiverBuilder.createCast(
        SkillConst.ACTION_SKILL_BEFORE_CAST,
        skillKey,
        owner,
        target
    );

    static createCastEnd = (skillKey, owner, target) => SkillsReceiverBuilder.createCast(
        SkillConst.ACTION_SKILL_AFTER_CAST,
        skillKey,
        owner,
        target
    );

    /**
     * @param {Object} setup
     * @returns {Array<Array<string|number>>}
     */
    static readSprites(setup)
    {
        return setup.sprites.map(sprite => [sprite.textureKey, sprite.x, sprite.y]);
    }

    /**
     * @param {Object} character
     * @returns {Array<string>}
     */
    static readAttached(character)
    {
        return Object.values(character.moveSprites).map(sprite => sprite.textureKey);
    }

}

module.exports.SkillsReceiverBuilder = SkillsReceiverBuilder;
