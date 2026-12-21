/**
 *
 * Reldens - CharacterSpriteBuilder
 *
 * Creates sprites with the animations behaviour of the Phaser ones: play stops the running animation and emits its
 * "animationstop", it ignores the same running animation only when asked, stop always emits the event of the current
 * animation, and the test completes the running one with anims.complete(). The played keys and the stops are recorded
 * in order in playedAnimations, and the repeat sent on a play in repeatOverrides. A character is one of those sprites
 * with the real CharacterAnimations over the given animations, its still image is recorded as "still_<direction>".
 *
 */

const { projectRequire } = require('../project-require');
const { CharacterAnimations } = projectRequire('./lib/game/client/engine/character-animations');
const { GameConst } = projectRequire('./lib/game/constants');
const { sc } = projectRequire('@reldens/utils');

class CharacterSpriteBuilder
{

    static CHARACTER_KEY = 'journeyman';
    static STOP = 'stop';

    /**
     * @param {Object} [props]
     * @returns {Object}
     */
    static createSprite(props = {})
    {
        let sprite = Object.assign(
            {x: 0, y: 0, depth: 0, visible: true, destroyed: false, moveSprites: {}},
            {listeners: {}, playedAnimations: [], repeatOverrides: {}},
            props
        );
        sprite.on = (eventName, callback) => {
            sprite.listeners[eventName] = [...sc.get(sprite.listeners, eventName, []), callback];
            return sprite;
        };
        sprite.emit = (eventName, ...eventData) => {
            for(let callback of sc.get(sprite.listeners, eventName, [])){
                callback(...eventData);
            }
        };
        sprite.setDepth = (depth) => Object.assign(sprite, {depth});
        sprite.setVisible = (visible) => Object.assign(sprite, {visible});
        sprite.destroy = () => {
            sprite.destroyed = true;
            sprite.emit('destroy');
        };
        sprite.anims = this.createAnimationState(sprite);
        return sprite;
    }

    /**
     * @param {Object} sprite
     * @returns {Object}
     */
    static createAnimationState(sprite)
    {
        let animationState = {currentKey: '', isPlaying: false};
        animationState.getName = () => animationState.currentKey;
        animationState.end = (eventName) => {
            animationState.isPlaying = false;
            if('' !== animationState.currentKey){
                sprite.emit(eventName, {key: animationState.currentKey});
            }
            return sprite;
        };
        animationState.complete = () => animationState.end('animationcomplete');
        animationState.stop = () => {
            sprite.playedAnimations.push(CharacterSpriteBuilder.STOP);
            return animationState.end('animationstop');
        };
        animationState.play = (animation, ignoreIfPlaying = false) => {
            let animationKey = sc.get(animation, 'key', animation);
            if(animationState.isPlaying && ignoreIfPlaying && animationKey === animationState.currentKey){
                return sprite;
            }
            if(animationState.isPlaying){
                animationState.end('animationstop');
            }
            Object.assign(animationState, {currentKey: animationKey, isPlaying: true});
            sprite.playedAnimations.push(animationKey);
            if(sc.hasOwn(animation, 'repeat')){
                sprite.repeatOverrides[animationKey] = animation.repeat;
            }
            return sprite;
        };
        return animationState;
    }

    /**
     * @param {Object<string, Object>} animationsData
     * @returns {Object<string, Object>}
     */
    static createAnimations(animationsData)
    {
        let animations = {};
        for(let animationKey of Object.keys(animationsData)){
            animations[animationKey] = Object.assign(
                {key: animationKey, frames: [0, 1], repeat: 0},
                animationsData[animationKey]
            );
        }
        return animations;
    }

    /**
     * @param {Object<string, Object>} animationsData
     * @param {Object} [options]
     * @returns {Object}
     */
    static createCharacter(animationsData, options = {})
    {
        let animations = this.createAnimations(animationsData);
        let sprite = this.createSprite(sc.get(options, 'spriteProps', {}));
        sprite.characterAnimations = new CharacterAnimations({
            sprite,
            direction: sc.get(options, 'direction', GameConst.DOWN),
            walkInterrupts: sc.get(options, 'walkInterrupts', false),
            fetchCharacterKeys: () => sc.get(options, 'characterKeys', [CharacterSpriteBuilder.CHARACTER_KEY]),
            fetchAnimation: (animationKey) => sc.get(animations, animationKey, false),
            playStill: (direction) => sprite.playedAnimations.push('still_'+direction)
        });
        sprite.characterAnimations.listenSprite();
        return sprite;
    }

    /**
     * @param {Object} sprite
     * @returns {Array<string>}
     */
    static takePlayed(sprite)
    {
        return sprite.playedAnimations.splice(0);
    }

}

module.exports.CharacterSpriteBuilder = CharacterSpriteBuilder;
