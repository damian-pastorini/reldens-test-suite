/**
 *
 * Reldens - Test Objects Body States
 *
 * Tests what the client does with the sprite of an object when the state of its body changes: with the visibility option
 * on (the default one) a dead, disabled or relocated object is hidden and shown again when it is active, with it off it
 * is always visible, an object playing its own death stays visible until that animation ends, and any state that is not
 * the death one revives it, so it walks and plays its animations again. A bullet or an object without sprite is ignored.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { CharacterSpriteBuilder } = require('./fixtures/character-sprite-builder');
const { GameplayPlayerBuilder } = require('./fixtures/gameplay-player-builder');
const { ObjectsPlugin } = projectRequire('./lib/objects/client/plugin');
const { RoomStateEntitiesManager } = projectRequire('./lib/game/client/communication/room-state-entities-manager');
const { GameConst } = projectRequire('./lib/game/constants');

class TestObjectsBodyStates extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.enemyKey = 'enemy_forest_1';
        this.visibilityOptionPath = 'client/objects/animations/changeBodyVisibilityOnInactiveState';
        this.inactiveStates = [
            GameConst.STATUS.DEATH,
            GameConst.STATUS.DISABLED,
            GameConst.STATUS.AVOID_INTERPOLATION
        ];
    }

    async createEnemy(configValues, ownAnimations, bodyKey = this.enemyKey)
    {
        let enemy = {listeners: {}, updates: [], body: {inState: GameConst.STATUS.ACTIVE}};
        enemy.sprite = CharacterSpriteBuilder.createCharacter(ownAnimations);
        let scene = {objectsAnimationsData: {}, objectsAnimations: {[this.enemyKey]: {sceneSprite: enemy.sprite}}};
        let gameManager = {
            config: Object.assign(GameplayPlayerBuilder.createConfig(configValues), {client: {message: {listeners: {}}}}),
            activeRoomEvents: {getActiveScene: () => scene}
        };
        enemy.plugin = new ObjectsPlugin();
        await enemy.plugin.setup({events: {on: () => true, emit: async () => true}, gameManager});
        enemy.plugin.animationFactory = {updateObjectsAnimations: (key) => enemy.updates.push(key)};
        let originalCreateManager = RoomStateEntitiesManager.createManager;
        RoomStateEntitiesManager.createManager = () => ({
            listen: (body, propertyKey, callback) => Object.assign(enemy.listeners, {[propertyKey]: callback})
        });
        enemy.plugin.setOnChangeBodyCallback(enemy.body, bodyKey, {}, gameManager);
        RoomStateEntitiesManager.createManager = originalCreateManager;
        enemy.changeState = async (inState) => {
            await enemy.listeners.inState(inState);
            return enemy.sprite.visible;
        };
        return enemy;
    }

    async testAnInactiveObjectIsHiddenUntilItIsActive()
    {
        await this.test('a dead, disabled or relocated object is hidden until it is active, with the option on or not set', async () => {
            for(let configValues of [{}, {[this.visibilityOptionPath]: true}]){
                let enemy = await this.createEnemy(configValues, {});
                for(let inState of this.inactiveStates){
                    this.assert.deepStrictEqual(
                        [await enemy.changeState(inState), await enemy.changeState(GameConst.STATUS.ACTIVE)],
                        [false, true],
                        'State: '+inState
                    );
                }
            }
        });
    }

    async testTheOptionOffKeepsEveryObjectVisible()
    {
        await this.test('with the visibility option off an object is visible on every state', async () => {
            let enemy = await this.createEnemy({[this.visibilityOptionPath]: false}, {});
            for(let inState of this.inactiveStates){
                this.assert.strictEqual(await enemy.changeState(inState), true, 'State: '+inState);
            }
        });
    }

    async testAnObjectPlayingItsDeathStaysVisible()
    {
        await this.test('an object playing its own death stays visible on its dead state, it is hidden after a death without it', async () => {
            let enemy = await this.createEnemy({}, {journeyman_default_death: {}});
            enemy.sprite.characterAnimations.playDeath(['default_death'], () => enemy.sprite.setVisible(false));
            let playing = await enemy.changeState(GameConst.STATUS.DEATH);
            enemy.sprite.anims.complete();
            let ended = [enemy.sprite.visible, await enemy.changeState(GameConst.STATUS.DEATH)];
            this.assert.deepStrictEqual([playing, ended], [true, [false, false]]);
        });
    }

    async testARespawnedObjectPlaysItsAnimationsAgain()
    {
        await this.test('a dead object plays nothing until it respawns, then it stands and walks again', async () => {
            let enemy = await this.createEnemy({}, {journeyman_idle: {repeat: -1}, journeyman_fireball_hit: {}});
            let character = enemy.sprite.characterAnimations;
            character.playDeath(['default_death'], () => true);
            await enemy.changeState(GameConst.STATUS.DEATH);
            this.assert.deepStrictEqual(
                [character.playHit(['fireball_hit']), character.walk('journeyman_up', GameConst.UP), enemy.sprite.playedAnimations],
                [false, false, []]
            );
            await enemy.changeState(GameConst.STATUS.AVOID_INTERPOLATION);
            await enemy.changeState(GameConst.STATUS.ACTIVE);
            this.assert.deepStrictEqual(
                [character.walk('journeyman_up', GameConst.UP), enemy.sprite.playedAnimations, enemy.sprite.visible],
                [true, ['journeyman_idle', 'journeyman_up'], true]
            );
        });
    }

    async testABulletOrAnObjectWithoutSpriteIsIgnored()
    {
        await this.test('the state of a bullet or of an object without sprite never changes another sprite nor fails', async () => {
            for(let bodyKey of ['fireball_bullet_3', 'enemy_not_created']){
                let enemy = await this.createEnemy({}, {}, bodyKey);
                this.assert.deepStrictEqual(
                    [await enemy.changeState(GameConst.STATUS.DEATH), enemy.sprite.playedAnimations],
                    [true, []]
                );
            }
        });
    }

}

module.exports.TestObjectsBodyStates = TestObjectsBodyStates;
