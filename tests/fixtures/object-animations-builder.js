/**
 *
 * Reldens - ObjectAnimationsBuilder
 *
 * Creates the object animations with the real client AnimationEngine, using a preloader that records the frames range
 * requested to the Phaser animations manager instead of reading a texture. The sprite context builds the stubs the
 * engine sprite creation uses: a game manager with the given config values, the room preload assets and the active
 * scene; a preloader with the loaded textures, the given frame numbers and the asset loader recording its loads and
 * its complete callbacks, which answers the bottom of a body as its depth and records the asked positions; and a scene
 * that finds the created animations by key and creates recording sprites
 * (CharacterSpriteBuilder ones, with their tints). The timing context adds what the client timing object uses: the room messages listeners, the sent
 * messages, the input check of the game DOM, and a preloader adding recording texts and graphics with a keyboard that
 * keeps its listeners.
 *
 */

const { projectRequire } = require('../project-require');
const { CharacterSpriteBuilder } = require('./character-sprite-builder');
const { AnimationEngine } = projectRequire('./lib/objects/client/animation-engine');
const { sc } = projectRequire('@reldens/utils');

class ObjectAnimationsBuilder
{

    static TILE_HEIGHT = 32;

    /**
     * @param {Object} objectProps
     * @param {Object} animations
     * @returns {Object<string, Object>}
     */
    static build(objectProps, animations)
    {
        let gameManager = {config: {getWithoutLogs: (path, defaultValue) => defaultValue}, createdAnimations: {}};
        let currentPreloader = {
            objectsAnimations: {},
            anims: {generateFrameNumbers: (assetKey, frameData) => frameData, create: (animationData) => animationData}
        };
        new AnimationEngine(gameManager, Object.assign({enabled: true}, objectProps, {animations}), currentPreloader);
        return currentPreloader.objectsAnimations;
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {string} assetKey
     * @returns {Object}
     */
    static createSprite(x, y, assetKey)
    {
        let sprite = CharacterSpriteBuilder.createSprite({x, y, assetKey, body: {height: 64}, tints: []});
        sprite.setInteractive = () => sprite;
        sprite.setTint = (color) => sprite.tints.push(color);
        sprite.clearTint = () => sprite.tints.push(false);
        return sprite;
    }

    /**
     * @param {Object} context
     * @param {string} assetKey
     * @param {Object} frameData
     * @returns {Array<Object>}
     */
    static requestFrames(context, assetKey, frameData)
    {
        context.frameRequests.push(Object.assign({assetKey}, frameData));
        return context.frameNumbers;
    }

    /**
     * @param {Object} context
     * @param {Object} animationData
     * @returns {Object}
     */
    static createAnimation(context, animationData)
    {
        let animation = Object.assign({destroyed: false}, animationData);
        animation.destroy = () => Object.assign(animation, {destroyed: true});
        context.createdAnimations.push(animation);
        return animation;
    }

    /**
     * @param {Object} context
     * @param {number} x
     * @param {number} y
     * @param {string} assetKey
     * @returns {Object}
     */
    static addSprite(context, x, y, assetKey)
    {
        let sprite = ObjectAnimationsBuilder.createSprite(x, y, assetKey);
        context.sprites.push(sprite);
        return sprite;
    }

    /**
     * @param {Array<Array<number>>} depthPositions
     * @param {number} x
     * @param {number} bodyBottom
     * @returns {number}
     */
    static recordDepthPosition(depthPositions, x, bodyBottom)
    {
        depthPositions.push([x, bodyBottom]);
        return bodyBottom;
    }

    /**
     * @param {Object} options
     * @returns {Object}
     */
    static createSpriteContext(options)
    {
        let context = {
            frameNumbers: sc.get(options, 'frameNumbers', []),
            frameRequests: [],
            createdAnimations: [],
            loadedSpritesheets: [],
            loadCallbacks: [],
            depthPositions: [],
            sprites: []
        };
        context.scene = {objectsAnimations: {}, physics: {add: {}}};
        context.scene.getAnimationByKey = (animationKey) => context.createdAnimations.find(
            animation => animationKey === animation.key
        ) || false;
        context.scene.physics.add.sprite = (x, y, assetKey) => ObjectAnimationsBuilder.addSprite(context, x, y, assetKey);
        let configValues = sc.get(options, 'configValues', {});
        context.gameManager = {
            config: {getWithoutLogs: (path, defaultValue) => sc.get(configValues, path, defaultValue)},
            createdAnimations: {},
            events: {emitSync: () => true},
            activeRoomEvents: {getActiveScene: () => context.scene, roomData: {preloadAssets: sc.get(options, 'preloadAssets', {})}}
        };
        context.preloader = {
            objectsAnimations: {},
            anims: {textureManager: {list: {}}},
            load: {},
            map: {tileHeight: ObjectAnimationsBuilder.TILE_HEIGHT},
            fetchCharacterDepth: (x, bodyBottom) => ObjectAnimationsBuilder.recordDepthPosition(
                context.depthPositions,
                x,
                bodyBottom
            )
        };
        for(let textureKey of sc.get(options, 'textureKeys', [])){
            context.preloader.anims.textureManager.list[textureKey] = true;
        }
        context.preloader.anims.generateFrameNumbers = (assetKey, data) => this.requestFrames(context, assetKey, data);
        context.preloader.anims.create = (animationData) => ObjectAnimationsBuilder.createAnimation(context, animationData);
        context.preloader.load.spritesheet = (key, file, params) => context.loadedSpritesheets.push({key, file, params});
        context.preloader.load.once = (eventName, callback) => context.loadCallbacks.push(callback);
        context.preloader.load.start = () => true;
        return context;
    }

    /**
     * @param {Object} context
     * @param {Object} textData
     * @returns {Object}
     */
    static addText(context, textData)
    {
        let text = Object.assign({origin: false, depth: false, interactive: false, destroyed: false, listeners: {}}, textData);
        text.setOrigin = (originX, originY) => Object.assign(text, {origin: [originX, originY]});
        text.setDepth = (depth) => Object.assign(text, {depth});
        text.setInteractive = (interactiveConfig) => Object.assign(text, {interactive: interactiveConfig});
        text.on = (eventName, callback) => {
            text.listeners[eventName] = callback;
            return text;
        };
        text.destroy = () => Object.assign(text, {destroyed: true});
        context.texts.push(text);
        return text;
    }

    /**
     * @returns {Object}
     */
    static createGraphics()
    {
        let graphics = {destroyed: false};
        for(let methodName of ['setDepth', 'clear', 'fillStyle', 'fillRect']){
            graphics[methodName] = () => graphics;
        }
        graphics.destroy = () => Object.assign(graphics, {destroyed: true});
        return graphics;
    }

    /**
     * @param {Object} options
     * @returns {Object}
     */
    static createTimingContext(options)
    {
        let context = ObjectAnimationsBuilder.createSpriteContext(options);
        Object.assign(context, {sentMessages: [], roomListeners: [], keyboardListeners: [], texts: [], isInsideInput: false});
        context.gameManager.gameDom = {insideInput: () => context.isInsideInput};
        context.gameManager.activeRoomEvents.room = {onMessage: (type, callback) => context.roomListeners.push(callback)};
        context.gameManager.activeRoomEvents.send = (message) => context.sentMessages.push(message);
        context.preloader.add = {
            text: (x, y, text, style) => ObjectAnimationsBuilder.addText(context, {x, y, text, style}),
            graphics: () => ObjectAnimationsBuilder.createGraphics()
        };
        context.preloader.input = {keyboard: {}};
        context.preloader.input.keyboard.on = (eventName, callback, callbackContext) => context.keyboardListeners.push(
            {eventName, callback, callbackContext}
        );
        context.preloader.input.keyboard.off = (eventName, callback, callbackContext) => {
            context.keyboardListeners = context.keyboardListeners.filter(
                (listener) => eventName !== listener.eventName
                    || callback !== listener.callback
                    || callbackContext !== listener.callbackContext
            );
        };
        return context;
    }

    static createEngine = (context, props) => new AnimationEngine(context.gameManager, props, context.preloader);

}

module.exports.ObjectAnimationsBuilder = ObjectAnimationsBuilder;
