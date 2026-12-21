/**
 *
 * Reldens - Test Skills Animations Preloader
 *
 * Tests the client preload and creation of the skills, level up and class path animations: the custom class of a skill
 * animation found by its class key, the values copied to the created animations, the images by direction, and the
 * class paths without image using the default player one.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { GameplayPlayerBuilder } = require('./fixtures/gameplay-player-builder');
const { LoggerOutputCapture } = require('./fixtures/logger-output-capture');
const { PreloaderHandler } = projectRequire('./lib/actions/client/preloader-handler');
const { GameConst } = projectRequire('./lib/game/constants');
const { Logger } = projectRequire('@reldens/utils');

class TestSkillsAnimationsPreloader extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.customClassPath = 'client/customClasses/skills/animations/fireballAnimation';
        this.classesData = {'1': {key: 'journeyman'}, '2': {key: 'sorcerer'}};
    }

    createAnimationClass(calls)
    {
        return class
        {
            static prepareAnimation = (props) => calls.push(['prepare', props.data.key, props.pack instanceof PreloaderHandler]);
            static createAnimation = (props) => calls.push(['create', props.data.key, props.pack instanceof PreloaderHandler]);
        };
    }

    createScene(createdAvatars = [])
    {
        let scene = {directionalAnimations: {}, configuredFrameRate: 10, sheets: [], created: {}};
        scene.load = {spritesheet: (key, path) => scene.sheets.push([key, path])};
        scene.anims = {
            generateFrameNumbers: (imageKey) => [{key: imageKey, frame: 0}],
            create: (animationData) => scene.created[animationData.key] = Object.assign({}, animationData)
        };
        scene.createPlayerAnimations = (avatarKey) => createdAvatars.push(avatarKey);
        return scene;
    }

    createPreloader(skillsAnimations, levelsAnimations, configValues = {}, gameManagerProps = {})
    {
        return new PreloaderHandler({
            events: {},
            gameManager: Object.assign({
                config: GameplayPlayerBuilder.createConfig(Object.assign({
                    'client/skills/animations': skillsAnimations,
                    'client/levels/animations': levelsAnimations
                }, configValues)),
                initialGameData: {}
            }, gameManagerProps)
        });
    }

    createRow(key, animationData, props = {})
    {
        return Object.assign(
            {
                skillKey: 'fireball',
                key,
                classKey: null,
                animationData: Object.assign({enabled: true, type: 'spritesheet', img: 'fireball_'+key}, animationData)
            },
            props
        );
    }

    runAnimations(preloader)
    {
        let scene = this.createScene();
        for(let command of ['preload', 'create']){
            preloader.loopAnimationsAnd(preloader.levelsAnimConfig, command, scene);
            preloader.loopAnimationsAnd(preloader.skillsAnimConfig, command, scene);
        }
        return scene;
    }

    async testTheCustomClassOfASkillAnimationRuns()
    {
        await this.test('the class key of a skill animation runs its registered class after the preload and the creation', async () => {
            let calls = [];
            let scene = this.runAnimations(this.createPreloader(
                {fireball_atk: this.createRow('atk', {}, {classKey: 'fireballAnimation'})},
                {},
                {[this.customClassPath]: this.createAnimationClass(calls)}
            ));
            this.assert.deepStrictEqual(
                [calls, Object.keys(scene.created)],
                [[['prepare', 'atk', true], ['create', 'atk', true]], ['fireball_atk']]
            );
        });
    }

    async testAClassSetDirectlyInTheRowRuns()
    {
        await this.test('a class set directly as the class key by a plugin still runs', async () => {
            let calls = [];
            this.runAnimations(this.createPreloader(
                {fireball_atk: this.createRow('atk', {}, {classKey: this.createAnimationClass(calls)})},
                {}
            ));
            this.assert.deepStrictEqual(calls.map(call => call[0]), ['prepare', 'create']);
        });
    }

    async testAnUnknownClassKeyIsLoggedAndTheAnimationCreated()
    {
        await this.test('a class key without its class is logged once and the animation is created as any other', async () => {
            let scene = {};
            let loggedText = await LoggerOutputCapture.capture(Logger.logLevels.warning, async () => {
                scene = this.runAnimations(this.createPreloader(
                    {
                        fireball_atk: this.createRow('atk', {}, {classKey: 'missingAnimation'}),
                        fireball_hit: this.createRow('hit', {})
                    },
                    {}
                ));
            });
            this.assert.strictEqual(loggedText.split('missingAnimation').length, 2);
            this.assert.ok(loggedText.includes('fireball_atk'));
            this.assert.deepStrictEqual(Object.keys(scene.created), ['fireball_atk', 'fireball_hit']);
        });
    }

    async testTheClassPathKeyOfALevelAnimationIsNotACustomClass()
    {
        await this.test('the class path key of a level up animation is never read as a custom class nor logged', async () => {
            let calls = [];
            let scene = {};
            let levelRow = this.createRow('level_journeyman', {}, {skillKey: undefined, classKey: 'journeyman'});
            let loggedText = await LoggerOutputCapture.capture(Logger.logLevels.warning, async () => {
                scene = this.runAnimations(this.createPreloader(
                    {},
                    {level_journeyman: levelRow},
                    {'client/customClasses/skills/animations/journeyman': this.createAnimationClass(calls)}
                ));
            });
            this.assert.deepStrictEqual([calls, loggedText, Object.keys(scene.created)], [[], '', ['level_journeyman']]);
        });
    }

    async testTheAnimationValuesAreCopiedToTheCreatedAnimation()
    {
        await this.test('the destroyTime, the depth and the blockMovement are set on the created animation only when they are configured', async () => {
            let scene = this.runAnimations(this.createPreloader({
                fireball_cast: this.createRow('cast', {destroyTime: 900, depthByPlayer: 'above', blockMovement: true}),
                fireball_eff: this.createRow('eff', {blockMovement: false}),
                fireball_atk: this.createRow('atk', {})
            }, {}));
            let readValues = (animation) => ['destroyTime', 'depthByPlayer', 'blockMovement'].map(key => animation[key]);
            this.assert.deepStrictEqual(
                [readValues(scene.created.fireball_cast), readValues(scene.created.fireball_eff), readValues(scene.created.fireball_atk)],
                [[900, 'above', true], [undefined, undefined, false], [undefined, undefined, undefined]]
            );
        });
    }

    async testADirectionalAnimationLoadsAndCreatesItsDirections()
    {
        await this.test('an animation by direction loads and creates only its directions and is listed as directional', async () => {
            let scene = this.runAnimations(this.createPreloader({
                fireball_atk: this.createRow('atk', {dir: 1, blockMovement: true}),
                fireball_cast: this.createRow('cast', {dir: 2}),
                fireball_hit: this.createRow('hit', {dir: 3}),
                fireball_eff: this.createRow('eff', {dir: 0})
            }, {}));
            this.assert.deepStrictEqual(
                [
                    scene.directionalAnimations,
                    Object.keys(scene.created),
                    scene.created.fireball_atk_left.blockMovement,
                    scene.sheets.filter(sheet => 0 === sheet[0].indexOf('fireball_hit'))
                ],
                [
                    {fireball_atk: 1, fireball_cast: 2, fireball_hit: 3},
                    [
                        'fireball_atk_up',
                        'fireball_atk_down',
                        'fireball_atk_left',
                        'fireball_atk_right',
                        'fireball_cast_up',
                        'fireball_cast_down',
                        'fireball_hit_left',
                        'fireball_hit_right',
                        'fireball_eff'
                    ],
                    true,
                    [
                        ['fireball_hit_left', 'assets/custom/actions/sprites/fireball_hit_left.png'],
                        ['fireball_hit_right', 'assets/custom/actions/sprites/fireball_hit_right.png']
                    ]
                ]
            );
        });
    }

    async testADisabledAnimationCreatesNothing()
    {
        await this.test('a disabled skill animation loads and creates nothing and never runs its class', async () => {
            let calls = [];
            let scene = this.runAnimations(this.createPreloader(
                {default_cast: this.createRow('cast', {enabled: false}, {classKey: this.createAnimationClass(calls)})},
                {}
            ));
            this.assert.deepStrictEqual([scene.sheets, scene.created, calls], [[], {}, []]);
        });
    }

    async testAClassWithoutItsImageUsesTheDefaultPlayerOne()
    {
        await this.test('a class path without its own image is mapped to the default player one, the others to their own', async () => {
            let createdAvatars = [];
            let loggedText = await LoggerOutputCapture.capture(Logger.logLevels.info, async () => {
                let preloader = this.createPreloader({}, {}, {}, {
                    initialGameData: {classesData: this.classesData},
                    loadedAssets: {journeyman: 'journeyman'}
                });
                this.assert.deepStrictEqual(
                    preloader.createAvatarsAnimations(this.createScene(createdAvatars)),
                    {journeyman: 'journeyman', sorcerer: GameConst.IMAGE_PLAYER}
                );
            });
            this.assert.deepStrictEqual(createdAvatars, ['journeyman', GameConst.IMAGE_PLAYER]);
            this.assert.ok(loggedText.includes('sorcerer'), 'The message names the class without image: '+loggedText);
        });
    }

    async testTheMappedAvatarsAreKeptAndMissingClassesMapNothing()
    {
        await this.test('the avatars mapped before are kept and a game without classes data maps nothing', async () => {
            let mappedAvatars = {warlock: 'warlock'};
            let withClasses = this.createPreloader({}, {}, {}, {
                initialGameData: {classesData: {'1': {key: 'journeyman'}}},
                loadedAssets: {journeyman: 'journeyman'},
                mappedAvatars
            });
            withClasses.createAvatarsAnimations(this.createScene());
            this.assert.deepStrictEqual(mappedAvatars, {warlock: 'warlock', journeyman: 'journeyman'});
            this.assert.strictEqual(this.createPreloader({}, {}).createAvatarsAnimations(this.createScene()), false);
        });
    }

}

module.exports.TestSkillsAnimationsPreloader = TestSkillsAnimationsPreloader;
