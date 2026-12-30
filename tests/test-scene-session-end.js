/**
 *
 * Reldens - Test Scene Session End
 *
 * Tests the end of a scene session by its session ID (RoomScene.disconnectBySessionId): the ended session is removed
 * with its player and closed, a failed save keeps it, a server change closes it with the server change code, an
 * outdated session (its account logged in again on another server) ends without saving its player data, also when its
 * client leaves while the end waits for the remove listeners (ISSUE #526), a leave whose player removal throws still
 * removes its active session (ISSUE #535), two players leaving at the same moment never dispose the room another player
 * joined after them and dispose the room that stays empty only once, and a session without player in the room is only
 * closed.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { ActiveSessionsBuilder } = require('./fixtures/active-sessions-builder');
const { ScheduledTimeouts } = require('./fixtures/scheduled-timeouts');
const { SyncServerDriver } = projectRequire('./lib/sync/server/colyseus/sync-server-driver');
const { GameConst } = projectRequire('./lib/game/constants');

class TestSceneSessionEnd extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.disposeTimeoutMs = 30;
        this.userModel = ActiveSessionsBuilder.createUserModel(1, 'root', 'ImRoot');
        this.consentedCode = SyncServerDriver.CloseCode.CONSENTED;
    }

    prepareSceneDisconnection(setup, savedState)
    {
        setup.removedPlayers = [];
        setup.sceneRoom.events = {emit: async () => true};
        setup.sceneRoom.playerBySessionIdFromState = (sessionId) => 'old-scene' === sessionId ? {sessionId} : null;
        setup.sceneRoom.savePlayedTime = async () => true;
        setup.sceneRoom.savePlayerStats = async () => true;
        setup.sceneRoom.movementInterval = {};
        setup.sceneRoom.savePlayerState = async () => savedState;
        setup.sceneRoom.removePlayer = async (sessionId) => setup.removedPlayers.push(sessionId);
        return ActiveSessionsBuilder.joinRoom(setup, setup.sceneRoom, 'old-scene', this.userModel);
    }

    async testTheEndedSceneSessionIsRemovedFromTheActivePlayers()
    {
        await this.test('the ended scene session is removed with its player and closed, a failed save keeps the session', async () => {
            let expectedBySavedState = [
                [true, ['old-scene'], [], [['old-scene', this.consentedCode]]],
                [false, [], ['old-scene'], []]
            ];
            for(let savedState of [true, false]){
                let setup = ActiveSessionsBuilder.createSetup();
                let oldSceneClient = this.prepareSceneDisconnection(setup, savedState);
                this.assert.deepStrictEqual(
                    [
                        await setup.sceneRoom.disconnectBySessionId('old-scene', oldSceneClient, this.userModel),
                        setup.removedPlayers,
                        ActiveSessionsBuilder.fetchUserSessions(setup, 1),
                        setup.closedSessions
                    ],
                    expectedBySavedState[savedState ? 0 : 1],
                    'Saved state: '+savedState
                );
            }
        });
    }

    async testTheSceneSessionEndedByAServerChangeIsClosedWithItsCode()
    {
        await this.test('a scene session ended by a server change is closed with the server change code', async () => {
            let setup = ActiveSessionsBuilder.createSetup();
            let oldSceneClient = this.prepareSceneDisconnection(setup, true);
            await setup.sceneRoom.disconnectBySessionId('old-scene', oldSceneClient, this.userModel, true);
            this.assert.deepStrictEqual(
                [setup.removedPlayers, setup.closedSessions],
                [['old-scene'], [['old-scene', GameConst.DISCONNECTION.SERVER_CHANGE_CLOSE_CODE]]]
            );
        });
    }

    async testAnOutdatedSceneSessionEndsWithoutSavingItsPlayerData()
    {
        await this.test('an outdated scene session is removed and closed without saving its player data', async () => {
            let setup = ActiveSessionsBuilder.createSetup();
            let oldSceneClient = this.prepareSceneDisconnection(setup, true);
            let savedData = [];
            setup.sceneRoom.savePlayedTime = async () => savedData.push('playedTime');
            setup.sceneRoom.savePlayerStats = async () => savedData.push('stats');
            setup.sceneRoom.savePlayerState = async () => savedData.push('state');
            this.assert.deepStrictEqual(
                [
                    await setup.sceneRoom.disconnectBySessionId('old-scene', oldSceneClient, this.userModel, false, true),
                    savedData,
                    setup.removedPlayers,
                    setup.closedSessions
                ],
                [true, [], ['old-scene'], [['old-scene', this.consentedCode]]]
            );
        });
    }

    async testAnOutdatedClientLeavingDuringItsEndSavesNothing()
    {
        await this.test('an outdated scene session whose client leaves while its end waits for the remove listeners saves nothing (ISSUE #526)', async () => {
            let setup = ActiveSessionsBuilder.createSetup();
            let oldSceneClient = this.prepareSceneDisconnection(setup, true);
            let scenePlayer = {sessionId: 'old-scene', player_id: '1', isOutdatedSession: false};
            let savedData = [];
            let removedFlags = [];
            Object.assign(setup.sceneRoom, {
                playerBySessionIdFromState: () => scenePlayer,
                savePlayedTime: async () => savedData.push('playedTime'),
                savePlayerStats: async () => savedData.push('stats'),
                savePlayerState: async () => savedData.push('state'),
                playersLastStateTimers: {},
                startDisposeTimeoutWhenEmpty: () => false
            });
            setup.sceneRoom.removePlayer = async (sessionId, isOutdatedSession) => {
                removedFlags.push(isOutdatedSession);
                return 1 === removedFlags.length ? await setup.sceneRoom.onLeave(oldSceneClient, false) : true;
            };
            await setup.sceneRoom.disconnectBySessionId('old-scene', oldSceneClient, this.userModel, false, true);
            this.assert.deepStrictEqual([savedData, removedFlags, scenePlayer.isOutdatedSession], [[], [true, true], true]);
        });
    }

    async testALeaveWhoseRemovalThrowsStillRemovesItsActiveSession()
    {
        await this.test('a leave whose player removal throws or succeeds removes its active session (ISSUE #535)', async () => {
            let results = [];
            for(let isRemoveThrowing of [true, false]){
                let setup = ActiveSessionsBuilder.createSetup();
                let oldSceneClient = this.prepareSceneDisconnection(setup, true);
                Object.assign(setup.sceneRoom, {
                    playerBySessionIdFromState: () => ({sessionId: 'old-scene', player_id: '1', userId: 1, isOutdatedSession: false}),
                    playersLastStateTimers: {},
                    startDisposeTimeoutWhenEmpty: () => false,
                    removePlayer: async () => isRemoveThrowing ? Promise.reject(new Error('Player not found.')) : {sessionId: 'old-scene'}
                });
                await setup.sceneRoom.onLeave(oldSceneClient, false);
                results.push(ActiveSessionsBuilder.fetchUserSessions(setup, 1));
            }
            this.assert.deepStrictEqual(results, [[], []]);
        });
    }

    async leaveTogether(isRoomJoinedAfter)
    {
        let setup = ActiveSessionsBuilder.createSetup();
        let firstClient = this.prepareSceneDisconnection(setup, true);
        let secondUser = ActiveSessionsBuilder.createUserModel(2, 'root2', 'ImRoot2');
        let secondClient = ActiveSessionsBuilder.joinRoom(setup, setup.sceneRoom, 'second-scene', secondUser);
        let disposedWithClients = [];
        Object.assign(setup.sceneRoom, {
            clients: [],
            disposeTimeoutMs: this.disposeTimeoutMs,
            disposeTimeoutTimer: false,
            validateRoomData: false,
            playersLastStateTimers: {},
            playerBySessionIdFromState: (sessionId) => ({sessionId, player_id: sessionId}),
            createPlayerOnScene: async () => true,
            disconnect: () => disposedWithClients.push(setup.sceneRoom.clients.length)
        });
        setup.sceneRoom.loginManager.isGuestUser = () => false;
        let scheduledTimeouts = new ScheduledTimeouts();
        await scheduledTimeouts.capture(async () => {
            let firstLeave = setup.sceneRoom.onLeave(firstClient, true);
            await setup.sceneRoom.onLeave(secondClient, true);
            await firstLeave;
            if(isRoomJoinedAfter){
                let thirdUser = ActiveSessionsBuilder.createUserModel(3, 'root3', 'ImRoot3');
                let thirdClient = ActiveSessionsBuilder.createClient(setup, 'third-scene');
                setup.sceneRoom.clients.push(thirdClient);
                await setup.sceneRoom.onJoin(thirdClient, {}, thirdUser);
            }
        });
        return {pendingDelays: scheduledTimeouts.runAll(), disposedWithClients};
    }

    async testTwoPlayersLeavingTogetherNeverDisposeTheRoomJoinedAfter()
    {
        await this.test('two players leaving together never dispose the room another player joined after them', async () => {
            this.assert.deepStrictEqual(await this.leaveTogether(true), {pendingDelays: [], disposedWithClients: []});
        });
    }

    async testTwoPlayersLeavingTogetherDisposeTheEmptyRoomOnce()
    {
        await this.test('two players leaving together dispose the room that stays empty only once', async () => {
            this.assert.deepStrictEqual(
                await this.leaveTogether(false),
                {pendingDelays: [this.disposeTimeoutMs], disposedWithClients: [0]}
            );
        });
    }

    async testAMissingScenePlayerIsNotDisconnected()
    {
        await this.test('a scene session without player in the room is only closed, no player is removed', async () => {
            let setup = ActiveSessionsBuilder.createSetup();
            this.prepareSceneDisconnection(setup, true);
            let otherClient = ActiveSessionsBuilder.joinRoom(setup, setup.sceneRoom, 'other-scene', this.userModel);
            this.assert.strictEqual(
                await setup.sceneRoom.disconnectBySessionId('other-scene', otherClient, this.userModel),
                true
            );
            this.assert.deepStrictEqual(setup.removedPlayers, []);
            this.assert.deepStrictEqual(
                [ActiveSessionsBuilder.fetchUserSessions(setup, 1), setup.closedSessions],
                [['old-scene'], [['other-scene', this.consentedCode]]]
            );
        });
    }

}

module.exports.TestSceneSessionEnd = TestSceneSessionEnd;
