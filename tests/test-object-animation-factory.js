/**
 *
 * Reldens - Test Object Animation Factory
 *
 * Tests the animations of the NPCs, enemies and any other object on the client: the walk and stop animations by their
 * priority, the single body change event, the dead objects created hidden only with the visibility option on, the
 * animation speed of each object, the direction taken from its body, the idle of its direction when it is created and
 * when it stops, the animation of a skill that plays to its end while the object moves, and the positionFix kept by the
 * picture of a walking object, whose depth comes from that picture.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { CharacterSpriteBuilder } = require('./fixtures/character-sprite-builder');
const { ObjectAnimationsBuilder } = require('./fixtures/object-animations-builder');
const { ObjectAnimationFactory } = projectRequire('./lib/objects/client/object-animation-factory');
const { GameConst } = projectRequire('./lib/game/constants');
const { ObjectsConst } = projectRequire('./lib/objects/constants');

class TestObjectAnimationFactory extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.roomName = 'reldens-forest';
        this.objectKey = 'enemy_forest_1';
        this.initialPosition = {x: 100, y: 120};
        this.currentPosition = {x: 300, y: 340};
        this.npcKey = 'people_town_1';
        this.stoppedNpcBody = {x: 320, y: 400, dir: 'down', mov: false, inState: GameConst.STATUS.ACTIVE};
    }

    createActiveRoomEvents(inState)
    {
        let bodies = new Map();
        bodies.set(this.objectKey, Object.assign({inState}, this.currentPosition));
        return {roomName: this.roomName, room: {state: {bodies}}};
    }

    prepareJoiningSprite(inState)
    {
        let factory = new ObjectAnimationFactory({});
        let animProps = Object.assign({key: this.objectKey}, this.initialPosition);
        let existentBody = factory.fetchExistentBody({key: this.roomName}, this.createActiveRoomEvents(inState), animProps);
        factory.updateAnimationPosition(existentBody, animProps);
        let sprite = {visible: true};
        factory.updateAnimationVisibility(existentBody, sprite);
        return {position: {x: animProps.x, y: animProps.y}, visible: sprite.visible};
    }

    createAnimationsScene(animationsKeys, objectAnimation)
    {
        let entries = {};
        for(let animationKey of animationsKeys){
            entries[animationKey] = {key: animationKey};
        }
        return {anims: {anims: {entries}}, objectsAnimations: {[this.npcKey]: objectAnimation}};
    }

    createMovingNpcAnimation(autoStart)
    {
        return {
            key: this.npcKey,
            layerName: 'ground',
            id: 5,
            autoStart,
            updateObjectAndSpritePositions: () => true,
            updateObjectDepth: () => 0,
            sceneSprite: CharacterSpriteBuilder.createCharacter({}, {characterKeys: [this.npcKey, 'ground_5']})
        };
    }

    stopNpcWithAutoStart(autoStart)
    {
        let npcAnimation = this.createMovingNpcAnimation(autoStart);
        let stopped = {playedAnimations: npcAnimation.sceneSprite.playedAnimations};
        stopped.result = new ObjectAnimationFactory({emit: () => true}).updateObjectsAnimations(
            this.npcKey,
            this.stoppedNpcBody,
            this.createAnimationsScene([this.npcKey+'_down', this.npcKey], npcAnimation)
        );
        return stopped;
    }

    async createObjectInRoom(body, objectProps, animationsKeys, isVisibilityOn = true)
    {
        let context = ObjectAnimationsBuilder.createSpriteContext({textureKeys: [this.npcKey], frameNumbers: [0, 1]});
        Object.assign(context.gameManager.activeRoomEvents, {
            roomName: this.roomName,
            room: {state: {bodies: new Map([[this.npcKey, body]])}}
        });
        Object.assign(context.preloader, {key: this.roomName, gameManager: context.gameManager, configuredFrameRate: 10});
        Object.assign(context.preloader.anims, this.createAnimationsScene(animationsKeys).anims);
        context.scene.anims = context.preloader.anims;
        let animations = {};
        for(let animationKey of animationsKeys){
            animations[animationKey] = {start: 0, end: 1};
        }
        context.factory = new ObjectAnimationFactory({emit: () => true}, isVisibilityOn);
        context.animation = await context.factory.createAnimationFromAnimData(
            Object.assign({enabled: true, key: this.npcKey, id: 5, layerName: 'ground', x: 10, y: 20, animations}, objectProps),
            context.preloader
        );
        context.update = (bodyChanges) => {
            context.factory.updateObjectsAnimations(this.npcKey, Object.assign(body, bodyChanges), context.scene);
            return CharacterSpriteBuilder.takePlayed(context.animation.sceneSprite);
        };
        return context;
    }

    async testMovingObjectPlaysItsDirectionAnimationByPriority()
    {
        await this.test('a moving object plays its key direction, then its layer and id direction, then its key animation', async () => {
            let factory = new ObjectAnimationFactory({});
            let objectAnimation = {key: this.npcKey, layerName: 'ground', id: 5};
            let body = {dir: 'down'};
            let keyDirection = this.npcKey+'_down';
            let layerDirection = 'ground_5_down';
            this.assert.deepStrictEqual(
                [
                    factory.fetchAvailableAnimationKey(this.createAnimationsScene([keyDirection, layerDirection, this.npcKey]), objectAnimation, body).key,
                    factory.fetchAvailableAnimationKey(this.createAnimationsScene([layerDirection, this.npcKey]), objectAnimation, body).key,
                    factory.fetchAvailableAnimationKey(this.createAnimationsScene([this.npcKey]), objectAnimation, body).key,
                    factory.fetchAvailableAnimationKey(this.createAnimationsScene([]), objectAnimation, body)
                ],
                [keyDirection, layerDirection, this.npcKey, '']
            );
        });
    }

    async testStoppedObjectPlaysItsAutoStartAnimation()
    {
        await this.test('a stopped object plays its key, its dynamic direction or its named animation by autoStart', async () => {
            this.assert.deepStrictEqual(
                [
                    this.stopNpcWithAutoStart(true),
                    this.stopNpcWithAutoStart(ObjectsConst.DYNAMIC_ANIMATION),
                    this.stopNpcWithAutoStart(this.npcKey+'_idle')
                ],
                [
                    {result: true, playedAnimations: [this.npcKey+'_down', 'stop', this.npcKey]},
                    {result: true, playedAnimations: [this.npcKey+'_down', 'stop', this.npcKey+'_down']},
                    {result: true, playedAnimations: [this.npcKey+'_down', 'stop', this.npcKey+'_idle']}
                ]
            );
        });
    }

    async testStoppedObjectWithoutAutoStartStopsItsAnimation()
    {
        await this.test('a stopped object without autoStart stops its animation and plays nothing else', async () => {
            this.assert.deepStrictEqual(
                this.stopNpcWithAutoStart(false),
                {result: false, playedAnimations: [this.npcKey+'_down', 'stop']}
            );
        });
    }

    async testTheMovedObjectNotifiesItsBodyChangeOnce()
    {
        await this.test('a moved object animation emits its body change once with its body and key (ISSUE #592)', async () => {
            let emitted = [];
            let factory = new ObjectAnimationFactory({emit: (eventKey, eventData) => emitted.push([eventKey, eventData])});
            let animationsScene = this.createAnimationsScene([this.npcKey], this.createMovingNpcAnimation(false));
            factory.updateObjectsAnimations(this.npcKey, this.stoppedNpcBody, animationsScene);
            factory.updateObjectsAnimations('missing_object_1', this.stoppedNpcBody, animationsScene);
            this.assert.deepStrictEqual(emitted, [['reldens.objectBodyChanged', {body: this.stoppedNpcBody, key: this.npcKey}]]);
        });
    }

    async testJoiningClientHidesTheDeadOrDisabledObjects()
    {
        await this.test('a joining client creates the sprite of a dead or disabled object hidden on its current body', async () => {
            this.assert.deepStrictEqual(
                [
                    this.prepareJoiningSprite(GameConst.STATUS.DEATH),
                    this.prepareJoiningSprite(GameConst.STATUS.DISABLED),
                    this.prepareJoiningSprite(GameConst.STATUS.ACTIVE)
                ],
                [
                    {position: this.currentPosition, visible: false},
                    {position: this.currentPosition, visible: false},
                    {position: this.currentPosition, visible: true}
                ]
            );
        });
    }

    async testTheVisibilityOptionOffShowsTheDeadObjects()
    {
        await this.test('a dead or disabled object is created hidden only with the visibility option on', async () => {
            let visibilities = [];
            for(let inState of [GameConst.STATUS.DEATH, GameConst.STATUS.DISABLED, GameConst.STATUS.ACTIVE]){
                for(let isVisibilityOn of [true, false]){
                    let body = Object.assign({inState}, this.currentPosition);
                    let context = await this.createObjectInRoom(body, {}, [], isVisibilityOn);
                    visibilities.push(context.animation.sceneSprite.visible);
                }
            }
            this.assert.deepStrictEqual(visibilities, [false, true, false, true, true, true]);
        });
    }

    async testEveryObjectKeepsItsOwnAnimationSpeed()
    {
        await this.test('an object plays its animations with its own frame rate, or with the configured one without it', async () => {
            let frameRates = [];
            for(let objectProps of [{frameRate: 4}, {}]){
                let context = await this.createObjectInRoom(this.stoppedNpcBody, objectProps, [this.npcKey+'_down']);
                frameRates.push(context.createdAnimations.map(animation => [animation.key, animation.frameRate]));
            }
            this.assert.deepStrictEqual(
                frameRates,
                [
                    [[this.npcKey+'_down', 4], [this.npcKey, 4]],
                    [[this.npcKey+'_down', 10], [this.npcKey, 10]]
                ]
            );
        });
    }

    async testTheIdlePlaysOnTheDirectionOfTheBody()
    {
        await this.test('an object with idle plays the one of its body direction when it is created and when it stops', async () => {
            let idleKeys = [this.npcKey+'_idle_up', this.npcKey+'_idle_down', this.npcKey+'_down', this.npcKey+'_up'];
            let body = {x: 320, y: 400, dir: GameConst.UP, mov: false, inState: GameConst.STATUS.ACTIVE};
            let context = await this.createObjectInRoom(body, {autoStart: true}, idleKeys);
            this.assert.deepStrictEqual(
                CharacterSpriteBuilder.takePlayed(context.animation.sceneSprite),
                [this.npcKey+'_idle_up']
            );
            this.assert.deepStrictEqual(
                [
                    context.update({}),
                    context.update({y: 405, dir: GameConst.DOWN, mov: true}),
                    context.update({y: 410}),
                    context.update({mov: false}),
                    context.update({dir: GameConst.UP})
                ],
                [[], [this.npcKey+'_down'], [], [this.npcKey+'_idle_down'], [this.npcKey+'_idle_up']]
            );
        });
    }

    async testABodyWithoutDirectionLooksDown()
    {
        await this.test('an object without body or direction looks down, and its idle by layer name and id is found', async () => {
            for(let body of [{x: 320, y: 400, mov: false, inState: GameConst.STATUS.ACTIVE}, undefined]){
                let context = await this.createObjectInRoom(body, {}, ['ground_5_idle_down', 'ground_5_idle_up']);
                this.assert.deepStrictEqual(context.animation.sceneSprite.playedAnimations, ['ground_5_idle_down']);
            }
        });
    }

    async testASkillAnimationPlaysToItsEndWhileTheObjectMoves()
    {
        await this.test('a skill animation of an object plays to its end while it moves and its walk or still image follows', async () => {
            let keys = [this.npcKey+'_down', this.npcKey+'_right', this.npcKey+'_attackShort_atk_down'];
            let context = await this.createObjectInRoom(Object.assign({}, this.stoppedNpcBody), {}, keys);
            let sprite = context.animation.sceneSprite;
            let playAttack = () => sprite.characterAnimations.playState(['attackShort_atk'], GameConst.DOWN);
            playAttack();
            this.assert.deepStrictEqual(
                [context.update({x: 325, dir: GameConst.RIGHT, mov: true}), context.update({x: 330})],
                [[this.npcKey+'_attackShort_atk_down'], []]
            );
            sprite.anims.complete();
            this.assert.deepStrictEqual(CharacterSpriteBuilder.takePlayed(sprite), [this.npcKey+'_right']);
            playAttack();
            context.update({mov: false});
            sprite.anims.complete();
            this.assert.deepStrictEqual(
                CharacterSpriteBuilder.takePlayed(sprite),
                [this.npcKey+'_down', CharacterSpriteBuilder.STOP]
            );
        });
    }

    async testAWalkingObjectKeepsItsPositionFix()
    {
        await this.test('a walking object keeps its picture moved by its positionFix with the sprites over it, its position is the one of its body and its depth the one of its picture', async () => {
            let body = {x: 100, y: 496, dir: GameConst.DOWN, mov: false, inState: GameConst.STATUS.ACTIVE};
            let fixed = await this.createObjectInRoom(body, {positionFix: {y: -29}}, [this.npcKey+'_down']);
            let plain = await this.createObjectInRoom(Object.assign({}, body), {}, [this.npcKey+'_down']);
            let moved = [fixed, plain].map((context) => {
                let sprite = context.animation.sceneSprite;
                let hitSprite = CharacterSpriteBuilder.createSprite({});
                context.animation.moveSprites.hit_1 = hitSprite;
                sprite.height = 72;
                let created = [sprite.x, sprite.y];
                context.update({y: 616, mov: true});
                return [
                    created,
                    [sprite.x, sprite.y],
                    [hitSprite.x, hitSprite.y],
                    [context.animation.x, context.animation.y],
                    sprite.depth
                ];
            });
            this.assert.deepStrictEqual(moved, [
                [[100, 467], [100, 587], [100, 587], [100, 616], 659],
                [[100, 496], [100, 616], [100, 616], [100, 616], 688]
            ]);
        });
    }

}

module.exports.TestObjectAnimationFactory = TestObjectAnimationFactory;
