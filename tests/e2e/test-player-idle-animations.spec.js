/**
 *
 * Reldens - Test Player Idle Animations
 *
 * Tests the idle animations of the players, added only to the players frames config (exclusive group, the walker alone
 * on the town return point with a clear line of tiles, the second player watching next to the town NPC, every frame of
 * the walker recorded on both clients by CharacterAnimationsSteps): with an idle for each direction the standing walker
 * plays one, every moving frame plays the walk, and the stopped walker plays the idle of its last direction; and with
 * one idle from another image the standing walker shows that image and every moving frame the one of its avatar; and the
 * walker of a class with no image (its request fails on both clients) shows the default player image with the same
 * animations.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { TeamSteps } = require('./helpers/team-steps');
const { WalkObserverSetup } = require('./helpers/walk-observer-setup');
const { CharacterAnimationsSteps } = require('./helpers/character-animations-steps');
const { PlayerLevelSteps } = require('./helpers/player-level-steps');
const { RoomMovementApi } = require('./helpers/room-movement-api');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
const { GameConst } = projectRequire('./lib/game/constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestPlayerIdleAnimations
{

    static IDLE_KEY = 'idle';
    static IDLE_SHEET = 'e2e-player-idle';
    static SOURCE_SHEET = 'sorcerer';
    static WALK_DISTANCES = [5, 4, 3];

    static async walkWithIdle(context, idleAnimations, standing)
    {
        test.setTimeout(
            test.info().timeout + TimeConstants.forLongRun(TimeConstants.GAME_START, context.longRun)
        );
        await CharacterAnimationsSteps.addPlayersAnimations(context, idleAnimations);
        let players = await TeamSteps.enterPlayers(context, 2);
        let walkContext = await WalkObserverSetup.placeWalkerAlone(context, players[0], players[1]);
        let start = await walkContext.fetchPlayer();
        let targetTile = await RoomMovementApi.fetchClearLineTile(
            context.gameConfig,
            Login.TOWN_ROOM_NAME,
            players[0].playerName,
            TestPlayerIdleAnimations.WALK_DISTANCES
        );
        expect(targetTile, 'A clear line of tiles starts on the walker').toBeTruthy();
        let clients = [];
        for(let player of players){
            let client = {
                page: player.page,
                character: await CharacterAnimationsSteps.fetchPlayerCharacter(player.page, players[0].sessionId)
            };
            await CharacterAnimationsSteps.expectCurrent(
                client.page,
                client.character,
                standing,
                'The walker plays its idle before it walks'
            );
            await CharacterAnimationsSteps.recordFrames(client.page, client.character);
            clients.push(client);
        }
        await WalkObserverSetup.walkPointerTo(players[0].page, walkContext, targetTile);
        return {
            clients,
            walkDirection: CharacterAnimationsSteps.lineDirection([start.currentCol, start.currentRow], targetTile)
        };
    }

    static async expectWalkThenIdle(walked, stopped)
    {
        for(let client of walked.clients){
            await CharacterAnimationsSteps.expectCurrent(
                client.page,
                client.character,
                stopped,
                'The stopped walker plays its idle'
            );
            let movingFrames = await CharacterAnimationsSteps.fetchMovingFrames(client.page);
            expect(
                [...new Set(movingFrames.map(frame => frame.stateKey+' '+frame.textureKey))],
                'Every moving frame plays the walk of the avatar'
            ).toEqual([walked.walkDirection+' '+client.character.prefix]);
        }
    }

    static async runDirectionsTest(context)
    {
        let idleKey = TestPlayerIdleAnimations.IDLE_KEY;
        let walked = await TestPlayerIdleAnimations.walkWithIdle(
            context,
            CharacterAnimationsSteps.buildDirections(idleKey),
            {stateKey: expect.stringMatching(new RegExp('^'+idleKey+'_')), isPlaying: true}
        );
        await TestPlayerIdleAnimations.expectWalkThenIdle(
            walked,
            {stateKey: idleKey+'_'+walked.walkDirection, isPlaying: true}
        );
        await context.screenshots.capture(context.secondPage, 'player-idle-after-the-walk');
    }

    static async runOtherImageTest(context)
    {
        let idleSheet = TestPlayerIdleAnimations.IDLE_SHEET;
        await CharacterAnimationsSteps.serveSheets(
            [context.page, context.secondPage],
            CharacterAnimationsSteps.PLAYERS_SPRITES_PATH,
            [idleSheet],
            TestPlayerIdleAnimations.SOURCE_SHEET
        );
        let idleState = {stateKey: TestPlayerIdleAnimations.IDLE_KEY, textureKey: idleSheet, isPlaying: true};
        await TestPlayerIdleAnimations.expectWalkThenIdle(
            await TestPlayerIdleAnimations.walkWithIdle(
                context,
                {[TestPlayerIdleAnimations.IDLE_KEY]: {'asset_key': idleSheet, start: 0, end: 2, frameRate: 4}},
                idleState
            ),
            idleState
        );
        await context.screenshots.capture(context.secondPage, 'player-idle-from-another-image');
    }

    static async runMissingClassImageTest(context)
    {
        let classKey = (await PlayerLevelSteps.loadClassPathData(context.gameConfig)).classPath.key;
        for(let page of [context.page, context.secondPage]){
            await page.route(
                '**/'+CharacterAnimationsSteps.PLAYERS_SPRITES_PATH+classKey+GameConst.FILES.EXTENSIONS.PNG+'*',
                (route) => route.abort()
            );
        }
        let idleKey = TestPlayerIdleAnimations.IDLE_KEY;
        let walked = await TestPlayerIdleAnimations.walkWithIdle(
            context,
            CharacterAnimationsSteps.buildDirections(idleKey),
            {stateKey: expect.stringMatching(new RegExp('^'+idleKey+'_')), textureKey: GameConst.IMAGE_PLAYER}
        );
        await TestPlayerIdleAnimations.expectWalkThenIdle(
            walked,
            {stateKey: idleKey+'_'+walked.walkDirection, textureKey: GameConst.IMAGE_PLAYER}
        );
        await context.screenshots.capture(context.secondPage, 'player-of-a-class-without-image');
    }

    static run()
    {
        test.describe('Player Idle Animations', () => {
            test('standing player plays the idle of its direction and the walk while it moves', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerIdleAnimations.runDirectionsTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('one idle from another image plays while the player stands', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerIdleAnimations.runOtherImageTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('player of a class without image uses the default player one with every animation', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerIdleAnimations.runMissingClassImageTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestPlayerIdleAnimations.run();
