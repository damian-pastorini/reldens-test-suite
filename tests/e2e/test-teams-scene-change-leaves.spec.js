/**
 *
 * Reldens - Test Teams Scene Change Leaves
 *
 * Tests a team of three on one server whose member B changes the scene to the forest with its join held
 * (TeamSceneJoinGate) while another member leaves the team: the member A leaving, or the owner removing A, keeps the
 * team with its owner and B, B joins it once its join is released and both boxes list each other (the member changing
 * the scene still counts as a team member); and the owner removing B while it changes the scene is accepted (B counts
 * as a team member), the team keeps the owner and A and B gets its team box closed on its join. The scene change record
 * of a held member whose client closes before its join (page reload) expires (ISSUE #561, its TeamsConst.SYNC
 * ARRIVAL_TIMEOUT_MS timer captured and fired by TeamArrivalTimerProbe): a team of two ends, the owner gets its box
 * closed and the member logging in again never rejoins; a team of three keeps the owner and the other member and its
 * update drops the member from both boxes; and the leave of that member goes to the other servers (TeamsProbe fake
 * server C). A join within the time keeps the team (the held joins released above and the rejoin after a disconnect
 * in test-teams-scene-change.spec.js). The two members of a team closing the game at the same moment (the member
 * leaving while the disbanded line of the owner leave is saved, that save held) leave nobody in the town, and the
 * player entering it before the empty room time ends (server/rooms/disposeTimeout) sees only itself and keeps playing
 * once that time passed.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { TeamSteps } = require('./helpers/team-steps');
const { TeamSceneJoinGate } = require('./helpers/team-scene-join-gate');
const { RoomMessagesRecorder } = require('./helpers/room-messages-recorder');
const { Navigation } = require('./helpers/navigation');
const { Login } = require('./helpers/login');
const { CharacterCreation } = require('./helpers/character-creation');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { LoginServerApi } = require('./helpers/login-server-api');
const { SecurityApi } = require('./helpers/security-api');
const { TimeConstants } = require('./helpers/time-constants');
const { Selectors } = require('./selectors');
const { TeamsConst } = projectRequire('./lib/teams/constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestTeamsSceneChangeLeaves
{

    static DISPOSE_TIMEOUT_MS = 20000;
    static CHAT_SAVE_CALLS_PATH = '/api/e2e/live-objects/room-method-failures?callsKey=entity.chat&methodKey=create';

    static async enterWithHeldMember(context, playersCount = 3)
    {
        let {gameConfig} = context;
        test.setTimeout(TimeConstants.forLongRun(TimeConstants.GAME_START * (playersCount + 4), context.longRun));
        let [owner, ...members] = await TeamSteps.enterPlayers(context, playersCount);
        await TeamSteps.formTeam(gameConfig, owner, members);
        let stayers = members.slice(0, -1);
        let held = members[members.length - 1];
        held.userSuffix = TeamSteps.USER_SUFFIXES[playersCount - 1];
        return {owner, leaver: stayers[0], stayers, held, joinGate: await TeamSceneJoinGate.holdForestJoin(gameConfig, owner, held, stayers)};
    }

    static async runExpiredTeamOfTwoTest(context)
    {
        let {gameConfig, longRun} = context;
        let {owner, held, joinGate} = await TestTeamsSceneChangeLeaves.enterWithHeldMember(context, 2);
        await TeamSceneJoinGate.expireHeldRecord(gameConfig, held, joinGate);
        await TeamSteps.expectTeams(gameConfig, [], 'The expired scene change record of the member ends the team of two, like a logout');
        await expect(owner.page.locator('#box-'+TeamsConst.KEY+owner.playerId), 'The owner gets its team box closed')
            .toHaveCount(0, {timeout: TimeConstants.SERVER_RESPONSE});
        await Login.loginRootPlayer(held.page, gameConfig, longRun, held.userSuffix);
        await Navigation.waitForRoom(held.page, Login.FOREST_ROOM_NAME, TimeConstants.ROOM_TRANSITION);
        await TeamSteps.expectTeams(gameConfig, [], 'The member logging in after the expiry never rejoins the team');
        await expect(held.page.locator('#box-'+TeamsConst.KEY+owner.playerId), 'The member logging in again has no team box').toHaveCount(0);
    }

    static async runExpiredTeamOfThreeTest(context)
    {
        let {owner, stayers, held, joinGate} = await TestTeamsSceneChangeLeaves.enterWithHeldMember(context, 3);
        await TeamSceneJoinGate.expireHeldRecord(context.gameConfig, held, joinGate);
        await TeamSteps.expectTeams(
            context.gameConfig,
            [[owner.playerId, TeamSteps.sortedIds([owner, ...stayers])]],
            'The expired scene change record of a member of a team of three keeps the owner and the other member'
        );
        for(let player of [owner, ...stayers]){
            await expect(player.page.locator('#box-'+TeamsConst.KEY+owner.playerId+' .team-player-'+held.playerId), 'The team update drops it')
                .toHaveCount(0, {timeout: TimeConstants.SERVER_RESPONSE});
        }
    }

    static async runExpiredLeaveSentTest(context)
    {
        let {gameConfig} = context;
        let {owner, held, joinGate} = await TestTeamsSceneChangeLeaves.enterWithHeldMember(context, 2);
        await TeamSteps.setupFakeServers(context, 'teams', owner.playerId);
        await TeamSceneJoinGate.expireHeldRecord(gameConfig, held, joinGate);
        await expect.poll(
            async () => (await TeamSteps.fetchFakeServersState(gameConfig, owner.playerId, 'teams')).servers.c.requests.filter(
                sentRequest => TeamsConst.SYNC.LEAVE+':'+held.playerId === sentRequest.action+':'+sentRequest.playerId
            ).length,
            {message: 'The other servers get the leave of the expired member', timeout: TimeConstants.SERVER_RESPONSE}
        ).toBe(1);
        await TeamSteps.expectTeams(
            gameConfig,
            [[owner.playerId, TeamSteps.sortedIds([owner, ...TeamSteps.FAKE_MEMBERS])]],
            'The team keeps the owner and the members of the other servers'
        );
    }

    static async expectBoxesListEachOther(owner, member)
    {
        await TeamSteps.expectMemberBox(member, owner);
        await expect(owner.page.locator('#box-'+TeamsConst.KEY+owner.playerId+' .team-player-'+member.playerId), 'The owner box lists the member')
            .toHaveCount(1, {timeout: TimeConstants.SERVER_RESPONSE});
    }

    static async runMemberLeavesWhileOtherChangesSceneTest(context, isRemovedByOwner)
    {
        let {owner, leaver, held, joinGate} = await TestTeamsSceneChangeLeaves.enterWithHeldMember(context);
        await RoomMessagesRecorder.sendMessage(
            isRemovedByOwner ? owner.page : leaver.page,
            isRemovedByOwner ? {act: TeamsConst.ACTIONS.TEAM_REMOVE, remove: String(leaver.playerId)} : {act: TeamsConst.ACTIONS.TEAM_LEAVE}
        );
        await TeamSceneJoinGate.releaseForestJoin(
            joinGate,
            held,
            context.gameConfig,
            [[owner.playerId, TeamSteps.sortedIds([owner, held])]],
            'A member leaving while another one changes the scene keeps the team with the owner and the member that changes the scene'
        );
        await TestTeamsSceneChangeLeaves.expectBoxesListEachOther(owner, held);
    }

    static async runOwnerRemovesMemberChangingSceneTest(context)
    {
        let {owner, leaver, held, joinGate} = await TestTeamsSceneChangeLeaves.enterWithHeldMember(context);
        await RoomMessagesRecorder.sendMessage(owner.page, {act: TeamsConst.ACTIONS.TEAM_REMOVE, remove: String(held.playerId)});
        await TeamSceneJoinGate.releaseForestJoin(
            joinGate,
            held,
            context.gameConfig,
            [[owner.playerId, TeamSteps.sortedIds([owner, leaver])]],
            'The owner removing a member that changes the scene is accepted, the team keeps the owner and the other member'
        );
        await expect(held.page.locator('#box-'+TeamsConst.KEY+owner.playerId), 'The removed member gets its team box closed on its join')
            .toHaveCount(0, {timeout: TimeConstants.SERVER_RESPONSE});
        await expect(owner.page.locator('#box-'+TeamsConst.KEY+owner.playerId+' .team-player-'+held.playerId), 'The owner box drops it')
            .toHaveCount(0, {timeout: TimeConstants.SERVER_RESPONSE});
    }

    static async expectSessionsClosed(gameConfig, username)
    {
        await expect.poll(
            async () => await LoginServerApi.fetchActiveSessionsCount(gameConfig, username),
            {message: 'The server ended the sessions of '+username, timeout: TimeConstants.SERVER_RESPONSE}
        ).toBe(0);
    }

    static async runMembersClosingTogetherTest(context)
    {
        let gameConfig = context.gameConfig;
        let roomName = Login.TOWN_ROOM_NAME;
        test.setTimeout(TimeConstants.forLongRun(TimeConstants.GAME_START * 7, context.longRun));
        await E2eSeedAndRestoreApi.overrideConfig(
            gameConfig,
            context.e2eGroup,
            'server/rooms/disposeTimeout',
            TestTeamsSceneChangeLeaves.DISPOSE_TIMEOUT_MS
        );
        let players = await TeamSteps.enterPlayers(context, 2);
        await TeamSteps.formTeam(gameConfig, players[0], [players[1]]);
        let nextPage = (await Login.openClientPage(context.page, gameConfig)).clientPage;
        await Login.loginToSelection(
            nextPage,
            gameConfig.e2eUsername3,
            gameConfig.e2ePassword3 || gameConfig.e2ePassword,
            context.longRun
        );
        let held = await SecurityApi.request(gameConfig, 'POST', '/api/e2e/live-objects/entity-method-override', {
            group: context.e2eGroup,
            entityKey: 'chat',
            methodKey: 'create',
            holdsCount: 1
        });
        expect(held.holdsCount, 'The save of the next team line is held: '+held.error).toBe(1);
        await players[0].page.close();
        await expect.poll(
            async () => (await SecurityApi.request(gameConfig, 'GET', TestTeamsSceneChangeLeaves.CHAT_SAVE_CALLS_PATH)).held,
            {message: 'The owner is leaving while its disbanded line is saved', timeout: TimeConstants.SERVER_RESPONSE}
        ).toBe(1);
        let closedMs = Date.now();
        await players[1].page.close();
        await TestTeamsSceneChangeLeaves.expectSessionsClosed(gameConfig, gameConfig.e2eUsername2);
        let released = await SecurityApi.request(gameConfig, 'POST', '/api/e2e/live-objects/held-calls-release', {});
        expect(released.released, 'The owner leave goes on once the member left').toBe(1);
        await TestTeamsSceneChangeLeaves.expectSessionsClosed(gameConfig, gameConfig.e2eUsername);
        await CharacterCreation.startSelectedPlayer(nextPage, gameConfig.e2ePlayerName3, context.longRun);
        await Navigation.waitForRoom(nextPage, roomName, TimeConstants.ROOM_TRANSITION);
        expect(Date.now() - closedMs, 'The next player enters before the empty town time ends')
            .toBeLessThan(TestTeamsSceneChangeLeaves.DISPOSE_TIMEOUT_MS);
        await nextPage.waitForTimeout(TeamSteps.SETTLE_MS);
        let shownPlayers = await nextPage.evaluate(
            () => Object.keys(window.reldens.getCurrentPlayer().players).map(
                sessionId => window.reldens.getCurrentPlayer().players[sessionId].playerName
            )
        );
        await nextPage.waitForTimeout(TestTeamsSceneChangeLeaves.DISPOSE_TIMEOUT_MS);
        expect(
            {shownPlayers, isSessionEnded: await nextPage.locator(Selectors.reloadModal.container).isVisible()},
            'The player entering after them sees only itself and keeps playing'
        ).toEqual({shownPlayers: [gameConfig.e2ePlayerName3], isSessionEnded: false});
    }

    static run()
    {
        test.describe('Teams Scene Change Leaves', () => {
            test('two team members closing the game together leave nobody in the room and it stays open for the next player', async ({ page, secondPage, gameConfig, e2eGroup, longRun }) => {
                await TestTeamsSceneChangeLeaves.runMembersClosingTogetherTest({page, secondPage, gameConfig, e2eGroup, longRun});
            });
            test('a member leaving while another member changes the scene keeps the team with the member that changes the scene', async ({ page, secondPage, gameConfig, e2eGroup, longRun }) => {
                await TestTeamsSceneChangeLeaves.runMemberLeavesWhileOtherChangesSceneTest({page, secondPage, gameConfig, e2eGroup, longRun}, false);
            });
            test('the owner removing a member while another member changes the scene keeps the team with the member that changes the scene', async ({ page, secondPage, gameConfig, e2eGroup, longRun }) => {
                await TestTeamsSceneChangeLeaves.runMemberLeavesWhileOtherChangesSceneTest({page, secondPage, gameConfig, e2eGroup, longRun}, true);
            });
            test('the owner removing a member that changes the scene is accepted and that member gets its team box closed on its join', async ({ page, secondPage, gameConfig, e2eGroup, longRun }) => {
                await TestTeamsSceneChangeLeaves.runOwnerRemovesMemberChangingSceneTest({page, secondPage, gameConfig, e2eGroup, longRun});
            });
            test('an expired scene change record ends a team of two, closes the owner box and a later login never rejoins', async ({ page, secondPage, gameConfig, e2eGroup, longRun }) => {
                await TestTeamsSceneChangeLeaves.runExpiredTeamOfTwoTest({page, secondPage, gameConfig, e2eGroup, longRun});
            });
            test('an expired scene change record keeps a team of three going and its update drops the member', async ({ page, secondPage, gameConfig, e2eGroup, longRun }) => {
                await TestTeamsSceneChangeLeaves.runExpiredTeamOfThreeTest({page, secondPage, gameConfig, e2eGroup, longRun});
            });
            test('an expired scene change record sends the leave of that member to the other servers', async ({ page, secondPage, gameConfig, e2eGroup, longRun }) => {
                await TestTeamsSceneChangeLeaves.runExpiredLeaveSentTest({page, secondPage, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestTeamsSceneChangeLeaves.run();
