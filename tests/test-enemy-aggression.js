/**
 *
 * Reldens - Test Enemy Aggression
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { EnemyAggression } = projectRequire('./lib/objects/server/object/type/enemy-aggression');

class TestEnemyAggression extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.respawnLayer = 'respawn-area-monsters-lvl-1-2';
        this.worldWidth = 10;
        this.respawnTile = {currentCol: 3, currentRow: 4};
        this.enemyPosition = [100, 100];
        this.interactionRadio = 170;
        this.respawnTileIndex = this.respawnTile.currentRow * this.worldWidth + this.respawnTile.currentCol;
        this.respawnAreas = {[this.respawnLayer]: {respawnTilesData: {[this.respawnTileIndex]: true}}};
        this.enemyRoom = this.createRoom();
    }

    createPlayerBody(position)
    {
        return {
            playerId: 'session-2',
            world: {respawnAreas: this.respawnAreas},
            position,
            worldWidth: this.worldWidth,
            positionToTiles: () => this.respawnTile
        };
    }

    createAggression(inBattlePlayers, interactionRadio, startedBattles)
    {
        return new EnemyAggression({
            isAggressive: true,
            uid: 'enemy_forest_1-1',
            getInBattlePlayers: () => inBattlePlayers,
            getRespawnLayer: () => this.respawnLayer,
            getInteractionRadio: () => interactionRadio,
            getObjectBody: () => ({position: this.enemyPosition, world: this.enemyRoom.roomWorld}),
            startBattle: (props) => startedBattles.push(props.bodyA.playerId)
        });
    }

    createRoom()
    {
        let room = {listeners: [], roomWorld: {}, state: {players: new Map()}};
        room.roomWorld.on = (eventName, listener) => room.listeners.push(listener);
        return room;
    }

    attachListener(aggression)
    {
        aggression.attachBehaviorEvent(this.enemyRoom);
        return this.enemyRoom.listeners.pop();
    }

    async testEnemyOnlyLooksForPlayersInItsOwnRoom()
    {
        await this.test('an aggressive enemy looks for players only in its own room, never in the other created rooms', async () => {
            let otherRoom = this.createRoom();
            let aggression = this.createAggression({}, this.interactionRadio, []);
            aggression.attachBehaviorEvent(otherRoom);
            aggression.attachBehaviorEvent(this.enemyRoom);
            this.assert.deepStrictEqual([otherRoom.listeners.length, aggression.postBroadPhaseListeners.length], [0, 1]);
        });
    }

    async testEnemyInBattleStartsNoOtherBattle()
    {
        await this.test('an aggressive enemy already in battle starts no battle with another player entering its area', async () => {
            let inBattlePlayers = {'session-1': true};
            let startedBattles = [];
            let listener = this.attachListener(this.createAggression(inBattlePlayers, this.interactionRadio, startedBattles));
            this.enemyRoom.state.players = new Map([['session-2', {physicalBody: this.createPlayerBody([110, 110])}]]);
            listener({target: {bodies: []}});
            this.assert.deepStrictEqual(startedBattles, []);
            delete inBattlePlayers['session-1'];
            listener({target: {bodies: []}});
            this.assert.deepStrictEqual(startedBattles, ['session-2']);
        });
    }

    async testEnemyReadsOnlyThePlayersOfItsRoom()
    {
        await this.test('an aggressive enemy reads the players list of its room, never the walls or a player without body', async () => {
            let startedBattles = [];
            let wallReads = [];
            let wall = {
                get playerId()
                {
                    wallReads.push('playerId');
                    return false;
                }
            };
            let removedBody = Object.assign(this.createPlayerBody([110, 110]), {playerId: 'session-3', world: null});
            this.enemyRoom.state.players = new Map([
                ['session-3', {physicalBody: removedBody}],
                ['session-4', {physicalBody: false}],
                ['session-2', {physicalBody: this.createPlayerBody([110, 110])}]
            ]);
            this.attachListener(this.createAggression({}, this.interactionRadio, startedBattles))({target: {bodies: [wall]}});
            this.assert.deepStrictEqual([startedBattles, wallReads], [['session-2'], []]);
        });
    }

    async testZeroRadioAggroesOnTheWholeRespawnArea()
    {
        await this.test('an aggressive enemy with interaction radio 0 starts the battle anywhere on its respawn area', async () => {
            let farPosition = [this.enemyPosition[0] + 10 * this.interactionRadio, this.enemyPosition[1]];
            this.enemyRoom.state.players = new Map([['session-2', {physicalBody: this.createPlayerBody(farPosition)}]]);
            let radioBattles = [];
            this.attachListener(this.createAggression({}, this.interactionRadio, radioBattles))({target: {bodies: []}});
            let zeroRadioBattles = [];
            this.attachListener(this.createAggression({}, 0, zeroRadioBattles))({target: {bodies: []}});
            this.assert.deepStrictEqual([radioBattles, zeroRadioBattles], [[], ['session-2']]);
        });
    }

}

module.exports.TestEnemyAggression = TestEnemyAggression;
