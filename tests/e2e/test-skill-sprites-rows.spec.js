/**
 *
 * Reldens - Test Skill Sprites Rows
 *
 * Tests the skills and level up sprites stored in their rows (exclusive group, the skills loaded again like on a
 * restart, the sheets without a file in the theme served from an existing one): an attack with its own cast (left and
 * right), attack (four directions) and hit (up and down) sprites plays each one in the direction of its target on both
 * clients, and never the default ones; the cast and the hit sprites follow the healed player while it walks, the cast
 * below it and the hit above it, and with "blockMovement" in the skill the cast sprite stays where it was cast while
 * the hit still follows the player; the level up sprite is the one of the reached level number, or the default one; and
 * the custom class of an animation runs once on its preload and once on its creation, with its sprite still playing.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { TeamSteps } = require('./helpers/team-steps');
const { WalkObserverSetup } = require('./helpers/walk-observer-setup');
const { CombatSkillCasting } = require('./helpers/combat-skill-casting');
const { CharacterAnimationsSteps } = require('./helpers/character-animations-steps');
const { DeathObserverSteps } = require('./helpers/death-observer-steps');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { GameplayE2eStateApi } = require('./helpers/gameplay-e2e-state-api');
const { ItemGrowthSteps } = require('./helpers/item-growth-steps');
const { PlayerLevelSteps } = require('./helpers/player-level-steps');
const { RoomMessagesRecorder } = require('./helpers/room-messages-recorder');
const { RoomMovementApi } = require('./helpers/room-movement-api');
const { SceneSpritesRecorder } = require('./helpers/scene-sprites-recorder');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
const { ActionsConst } = projectRequire('./lib/actions/constants');
const { GameConst } = projectRequire('./lib/game/constants');
const { sc } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestSkillSpritesRows
{

    static ATTACK_SHORT = 'attackShort';
    static HEAL = 'heal';
    static DIRECT_ATTACK = {criticalChance: 0, range: 0};
    static SHEET = 'e2e_direction';
    static SOURCE_SHEET = 'default_atk';
    static SHORT_CAST_MS = 400;
    static WALK_DISTANCES = [8, 7, 6];
    static LEVEL = 5;
    static DEFAULT_LEVEL_KEY = 'level_default';
    static ANIMATION_CLASS_KEY = 'e2eAnimationClass';

    static async runDirectionsTest(context)
    {
        let attackShort = TestSkillSpritesRows.ATTACK_SHORT;
        let sheet = TestSkillSpritesRows.SHEET;
        test.setTimeout(test.info().timeout + TimeConstants.forLongRun(TimeConstants.GAME_START, context.longRun));
        await CharacterAnimationsSteps.serveSheets(
            [context.page, context.secondPage],
            CharacterAnimationsSteps.SKILLS_SPRITES_PATH,
            Object.keys(CharacterAnimationsSteps.DIRECTIONS_FRAMES).map(direction => sheet+'_'+direction),
            TestSkillSpritesRows.SOURCE_SHEET
        );
        await CharacterAnimationsSteps.addSkillSprite(context, attackShort, 'cast', {'img': sheet, dir: 3});
        await CharacterAnimationsSteps.addSkillSprite(context, attackShort, 'atk', {'img': sheet, dir: 1});
        await CharacterAnimationsSteps.addSkillSprite(context, attackShort, 'hit', {'img': sheet, dir: 2});
        await CharacterAnimationsSteps.reloadSkills(context);
        let combat = await CombatSkillCasting.preparePlayerTarget(
            context.page,
            context.secondPage,
            context.gameConfig,
            context.longRun,
            context.e2eGroup
        );
        await CombatSkillCasting.changeSkill(combat, context.e2eGroup, attackShort, Object.assign(
            {castTime: TestSkillSpritesRows.SHORT_CAST_MS},
            TestSkillSpritesRows.DIRECT_ATTACK
        ));
        let casterSessionId = await DeathObserverSteps.fetchSessionId(context.page);
        for(let page of [context.page, context.secondPage]){
            await SceneSpritesRecorder.start(page);
        }
        await CombatSkillCasting.castSkill(context.page, combat, attackShort, 1);
        for(let page of [context.page, context.secondPage]){
            let direction = await CharacterAnimationsSteps.fetchDirection(
                page,
                await CharacterAnimationsSteps.fetchPlayerCharacter(page, casterSessionId),
                await CharacterAnimationsSteps.fetchPlayerCharacter(page, combat.targetPlayer.sessionId)
            );
            let textures = await SceneSpritesRecorder.waitForTextures(page, [
                attackShort+ActionsConst.ACTIONS.SUFFIX.CAST+'_'+direction.horizontal,
                attackShort+ActionsConst.ACTIONS.SUFFIX.ATTACK+'_'+direction.longest,
                attackShort+ActionsConst.ACTIONS.SUFFIX.HIT+'_'+direction.vertical
            ], combat.timeout);
            expect(
                textures.filter(textureKey => textureKey.startsWith('default_')),
                'The default sprites never play for a skill with its own ones'
            ).toEqual([]);
        }
        await context.screenshots.capture(context.secondPage, 'skill-sprites-by-direction');
    }

    static async fetchSkillAnimationFilter(context, skillKey, animationKey)
    {
        return {
            skill_id: await E2eSeedAndRestoreApi.fetchRowId(context.gameConfig, 'skillsSkill', {key: skillKey}),
            key: animationKey
        };
    }

    static async runFollowTest(context, customData, expectedFollowers)
    {
        let heal = TestSkillSpritesRows.HEAL;
        let healHitFilter = await TestSkillSpritesRows.fetchSkillAnimationFilter(context, heal, 'hit');
        let healHitRow = [...await E2eSeedAndRestoreApi.loadRows(context.gameConfig, 'skillsSkillAnimations', healHitFilter)].shift();
        test.setTimeout(test.info().timeout + TimeConstants.forLongRun(TimeConstants.GAME_START, context.longRun));
        await E2eSeedAndRestoreApi.updateWithPreserve(
            context.gameConfig,
            context.e2eGroup,
            'skillsSkillAnimations',
            healHitFilter,
            {animationData: sc.toJsonString(Object.assign(
                sc.toJson(healHitRow.animationData),
                {repeat: -1, destroyTime: TimeConstants.SERVER_RESPONSE}
            ))}
        );
        await E2eSeedAndRestoreApi.updateWithPreserve(
            context.gameConfig,
            context.e2eGroup,
            'skillsSkill',
            {key: heal},
            {castTime: TestSkillSpritesRows.SHORT_CAST_MS, customData: sc.toJsonString(customData)}
        );
        await CharacterAnimationsSteps.reloadSkills(context);
        let players = await TeamSteps.enterPlayers(context, 2);
        let walkContext = await WalkObserverSetup.placeWalkerAlone(context, players[0], players[1]);
        let combat = {gameConfig: context.gameConfig, roomName: Login.TOWN_ROOM_NAME, playerName: players[0].playerName};
        let caster = await GameplayE2eStateApi.fetchPlayer(context.gameConfig, combat.roomName, combat.playerName);
        await CombatSkillCasting.setPlayerStats(combat, {mp: caster.statsBase.mp});
        let targetTile = await RoomMovementApi.fetchClearLineTile(
            context.gameConfig,
            combat.roomName,
            combat.playerName,
            TestSkillSpritesRows.WALK_DISTANCES
        );
        expect(targetTile, 'A clear line of tiles starts on the caster').toBeTruthy();
        for(let player of players){
            await SceneSpritesRecorder.start(player.page);
            await CharacterAnimationsSteps.recordFrames(
                player.page,
                await CharacterAnimationsSteps.fetchPlayerCharacter(player.page, players[0].sessionId)
            );
        }
        await RoomMessagesRecorder.sendMessages(context.page, [
            {act: ActionsConst.ACTION, type: heal, target: {id: players[0].sessionId, type: GameConst.TYPE_PLAYER}},
            {act: GameConst.POINTER, column: targetTile[0], row: targetTile[1]}
        ]);
        await WalkObserverSetup.expectStillOnTile(walkContext, targetTile, 'The healed player ends on its target tile');
        for(let player of players){
            await SceneSpritesRecorder.waitForTextures(player.page, [
                heal+ActionsConst.ACTIONS.SUFFIX.CAST,
                heal+ActionsConst.ACTIONS.SUFFIX.HIT
            ], TimeConstants.SERVER_RESPONSE);
            let followers = new Set();
            for(let frame of await CharacterAnimationsSteps.fetchMovingFrames(player.page)){
                for(let follower of frame.followers){
                    followers.add(sc.toJsonString(follower));
                }
            }
            expect([...followers].sort(), 'The sprites that follow the walking player, on its position and depth').toEqual(
                expectedFollowers.map(follower => sc.toJsonString(follower)).sort()
            );
        }
        await context.screenshots.capture(context.secondPage, 'skill-sprites-after-the-walk');
    }

    static async runLevelTest(context)
    {
        let gameConfig = context.gameConfig;
        let classPathData = await PlayerLevelSteps.loadClassPathData(gameConfig);
        let levelRow = classPathData.levels.find(row => TestSkillSpritesRows.LEVEL === Number(row.key));
        expect(levelRow.id, 'The level row id is not the level number').not.toBe(TestSkillSpritesRows.LEVEL);
        await E2eSeedAndRestoreApi.createRow(gameConfig, context.e2eGroup, 'skillsClassLevelUpAnimations', {
            class_path_id: null,
            level_id: levelRow.id,
            animationData: sc.toJsonString({
                enabled: true,
                type: 'spritesheet',
                'img': TestSkillSpritesRows.SOURCE_SHEET,
                frameWidth: 64,
                frameHeight: 64,
                start: 0,
                end: 4,
                repeat: 0
            })
        });
        await CharacterAnimationsSteps.reloadSkills(context);
        await PlayerLevelSteps.setClassPathLevel(gameConfig, context.e2eGroup, TestSkillSpritesRows.LEVEL - 1, 0);
        await Login.loginRootPlayer(context.page, gameConfig, context.longRun);
        let levelKey = 'level_'+TestSkillSpritesRows.LEVEL;
        await SceneSpritesRecorder.start(context.page);
        for(let expectedTextures of [[levelKey], [levelKey, TestSkillSpritesRows.DEFAULT_LEVEL_KEY]]){
            await ItemGrowthSteps.addNextLevelExperience(gameConfig, Login.TOWN_ROOM_NAME);
            await expect.poll(
                async () => await context.page.evaluate(
                    () => window.e2eAddedTextures.filter(textureKey => textureKey.startsWith('level_'))
                ),
                {message: 'Each level up plays the sprite of its level', timeout: TimeConstants.SERVER_RESPONSE}
            ).toEqual(expectedTextures);
        }
        await context.screenshots.capture(context.page, 'level-up-sprite');
    }

    static async runCustomClassTest(context)
    {
        let attackShort = TestSkillSpritesRows.ATTACK_SHORT;
        let classKey = TestSkillSpritesRows.ANIMATION_CLASS_KEY;
        test.setTimeout(test.info().timeout + TimeConstants.forLongRun(TimeConstants.GAME_START, context.longRun));
        await CharacterAnimationsSteps.addSkillSprite(
            context,
            attackShort,
            'atk',
            {'img': TestSkillSpritesRows.SOURCE_SHEET},
            classKey
        );
        await CharacterAnimationsSteps.reloadSkills(context);
        await context.page.addInitScript((animationClassKey) => {
            window.e2eAnimationClassCalls = [];
            let recordCall = (methodKey) => ({data}) => window.e2eAnimationClassCalls.push([methodKey, data.skillKey, data.key]);
            let registerClass = () => {
                let clientConfig = window.reldens.config.client;
                clientConfig.customClasses = Object.assign({}, clientConfig.customClasses, {
                    skills: {animations: {[animationClassKey]: {
                        prepareAnimation: recordCall('prepareAnimation'),
                        createAnimation: recordCall('createAnimation')
                    }}}
                });
            };
            window.addEventListener('load', () => window.reldens.events.on('reldens.beforeCreateEngine', registerClass));
        }, classKey);
        let combat = await CombatSkillCasting.preparePlayerTarget(
            context.page,
            context.secondPage,
            context.gameConfig,
            context.longRun,
            context.e2eGroup
        );
        expect(
            await context.page.evaluate(() => window.e2eAnimationClassCalls),
            'The class of the animation runs on its preload and on its creation'
        ).toEqual([['prepareAnimation', attackShort, 'atk'], ['createAnimation', attackShort, 'atk']]);
        await CombatSkillCasting.changeSkill(
            combat,
            context.e2eGroup,
            attackShort,
            TestSkillSpritesRows.DIRECT_ATTACK
        );
        for(let page of [context.page, context.secondPage]){
            await SceneSpritesRecorder.start(page);
        }
        await CombatSkillCasting.castSkill(context.page, combat, attackShort, 1);
        for(let page of [context.page, context.secondPage]){
            await SceneSpritesRecorder.waitForTextures(
                page,
                [attackShort+ActionsConst.ACTIONS.SUFFIX.ATTACK],
                combat.timeout
            );
        }
    }

    static run()
    {
        let healCast = {textureKey: 'heal_cast', x: 0, y: 0, depth: -0.1};
        let healHit = {textureKey: 'heal_hit', x: 0, y: 0, depth: 1};
        test.describe('Skill Sprites Rows', () => {
            test('skill plays its own cast, attack and hit sprites in the direction of its target', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestSkillSpritesRows.runDirectionsTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('cast and hit sprites follow the walking player at their depth', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestSkillSpritesRows.runFollowTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun}, {}, [healCast, healHit]);
            });
            test('cast that blocks the movement stays where it was cast and its hit follows the player', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestSkillSpritesRows.runFollowTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun}, {blockMovement: true}, [healHit]);
            });
            test('level up plays the sprite of the reached level or the default one', async ({ page, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestSkillSpritesRows.runLevelTest({page, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('custom class of a skill animation runs and its sprite plays', async ({ page, secondPage, gameConfig, e2eGroup, longRun }) => {
                await TestSkillSpritesRows.runCustomClassTest({page, secondPage, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestSkillSpritesRows.run();
