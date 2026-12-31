/**
 *
 * Reldens - Test Scene Empty Room Dispose
 *
 * Tests when a scene room without players is closed: on its dispose timeout, or with its last drop when there are still
 * drops on the ground on the timeout. A drop removed before the timeout never closes the room earlier.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { ScheduledTimeouts } = require('./fixtures/scheduled-timeouts');
const { RoomScene } = projectRequire('./lib/rooms/server/scene');
const { RoomsConst } = projectRequire('./lib/rooms/constants');
const { DropObject } = projectRequire('./lib/objects/server/object/type/drop-object');

class TestSceneEmptyRoomDispose extends BaseTest
{

    createDrop(id)
    {
        return new DropObject({
            id,
            client_key: 'drop-'+id,
            events: {},
            dataServer: {},
            config: {get: () => 32, getWithoutLogs: (path, defaultValue) => defaultValue}
        });
    }

    createRoom(roomProps = {})
    {
        let setup = {disposedCount: 0, drops: [this.createDrop(1), this.createDrop(2)]};
        let roomObjects = {};
        for(let drop of setup.drops){
            roomObjects[drop.client_key] = drop;
        }
        setup.room = Object.assign(new RoomScene(), {
            autoDispose: false,
            keepOpenWithDrops: true,
            disposeTimeoutMs: RoomsConst.DISPOSE_TIMEOUT,
            roomData: {},
            roomWorld: {},
            objectsManager: {roomObjects, removeObjectData: (roomObject) => delete roomObjects[roomObject.client_key]},
            deleteObjectSceneData: () => true,
            broadcast: () => true,
            disconnect: () => setup.disposedCount++
        }, roomProps);
        return setup;
    }

    async leaveEmpty(setup)
    {
        let scheduledTimeouts = new ScheduledTimeouts();
        await scheduledTimeouts.capture(() => setup.room.startDisposeTimeoutWhenEmpty());
        return scheduledTimeouts;
    }

    async testTheEmptyRoomWithDropsIsClosedWithItsLastDrop()
    {
        await this.test('an empty room with drops stays open after the dispose timeout and is closed with its last drop', async () => {
            let setup = this.createRoom();
            let delays = (await this.leaveEmpty(setup)).runAll();
            let disposedCounts = [setup.disposedCount];
            for(let drop of setup.drops){
                setup.room.removeObject(drop);
                disposedCounts.push(setup.disposedCount);
            }
            this.assert.deepStrictEqual([delays, disposedCounts], [[RoomsConst.DISPOSE_TIMEOUT], [0, 0, 1]]);
        });
    }

    async testTheLastDropRemovedBeforeTheTimeoutKeepsTheRoomOpen()
    {
        await this.test('the last drop removed before the dispose timeout keeps the room open until the timeout', async () => {
            let setup = this.createRoom();
            let scheduledTimeouts = await this.leaveEmpty(setup);
            setup.room.removeObject(setup.drops[0]);
            setup.room.removeObject(setup.drops[1]);
            let beforeTheTimeout = [setup.room.autoDispose, setup.disposedCount];
            scheduledTimeouts.runAll();
            this.assert.deepStrictEqual([beforeTheTimeout, setup.disposedCount], [[false, 0], 1]);
        });
    }

    async testAPlayerBackInTheRoomKeepsItOpenWithTheLastDropRemoved()
    {
        await this.test('a player back in the room after the timeout keeps it open when the last drop is removed', async () => {
            let setup = this.createRoom();
            (await this.leaveEmpty(setup)).runAll();
            setup.room.clients.push({sessionId: 'session-b'});
            setup.room.removeObject(setup.drops[0]);
            setup.room.removeObject(setup.drops[1]);
            this.assert.deepStrictEqual([setup.room.autoDispose, setup.disposedCount], [false, 0]);
        });
    }

    async testTheEmptyRoomWithDropsIsClosedOnTheTimeoutWithTheOptionOff()
    {
        await this.test('an empty room with drops is closed on the timeout with keepOpenWithDrops off', async () => {
            let setup = this.createRoom({keepOpenWithDrops: false});
            (await this.leaveEmpty(setup)).runAll();
            this.assert.strictEqual(setup.disposedCount, 1);
        });
    }

    async testTheRoomAutoDisposeIsHeldByTheDrops()
    {
        await this.test('a room with autoDispose is held by its drops and gets autoDispose back with the last one', async () => {
            let results = [];
            for(let keepOpenWithDrops of [true, false]){
                let setup = this.createRoom({keepOpenWithDrops, autoDispose: true, roomData: {autoDispose: true}});
                setup.room.disableAutoDispose();
                let withDrops = setup.room.autoDispose;
                setup.room.removeObject(setup.drops[0]);
                setup.room.removeObject(setup.drops[1]);
                results.push([withDrops, setup.room.autoDispose]);
            }
            this.assert.deepStrictEqual(results, [[false, true], [true, true]]);
        });
    }

}

module.exports.TestSceneEmptyRoomDispose = TestSceneEmptyRoomDispose;
