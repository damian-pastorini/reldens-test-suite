/**
 *
 * Reldens - Room Enemies Reset
 *
 * Runs the respawn restore on every respawn-managed object in the live scene rooms (or only in the given rooms, the
 * rooms of the parallel spec group that requested the reset), dead or alive, immediately, without
 * waiting for the seeded respawn_time: each one is stopped, gets its initial stats, a respawn tile and the active state.
 * Enemies killed, hurt or moved by one test would otherwise be missing, start the next test without their full life or
 * stuck where the last fight left them, which makes combat specs fail for lack of a target or of time instead of for a
 * real defect.
 * The restored rooms are also left still and peaceful, so a test is never changed by an object it does not test: every
 * object with random movement (NPCs, traders and enemies) stands on its original tile, the aggressive enemies never
 * start a battle by themselves, the pending battle turns and the late activation of the earlier test are cancelled, and
 * every respawn object has its own respawn tile (spread over the area tiles in the objects order, skipping the tiles
 * over another body) instead of a random one, so the same object always appears on the same tile. The held objects stay
 * active and visible, an enemy still fights back when a player attacks or touches it, and a battle started from the
 * server runs as usual. The same restore runs on every room created after the server start (a room a test enters later,
 * a room disposed and created again, the rooms of every numbered instance). Only the specs that test the movement or
 * the aggression switch them on, for the objects they test: RoomMovementApi.switchRandomMovement and
 * RoomObjectsApi.releaseEnemyAggression, both held again by the next players reset.
 *
 */

const { projectRequire } = require('../../project-require');
const { RoomObjectsState } = require('./room-objects-state');
const { RoomMovementState } = require('./room-movement-state');
const { RoomAggressionPlacement } = require('./room-aggression-placement');
const { RoomPlayerPlacement } = require('./room-player-placement');
const { Logger, sc } = projectRequire('@reldens/utils');

class RoomEnemiesReset
{

    static async restoreAll(roomsManager, roomsNames = false)
    {
        if(!roomsManager || !roomsManager.createdInstances){
            return 0;
        }
        let restoredCount = 0;
        for(let room of RoomObjectsState.fetchRooms(roomsManager, roomsNames)){
            restoredCount += await RoomEnemiesReset.restoreRoom(room);
        }
        Logger.info('[room-enemies-reset] Restored '+restoredCount+' respawn objects to active with their full stats.');
        return restoredCount;
    }

    static async restoreRoom(room)
    {
        if(!room || !room.roomWorld){
            return 0;
        }
        RoomEnemiesReset.holdMovingObjects(room);
        let respawnAreas = room.roomWorld.respawnAreas || {};
        RoomEnemiesReset.pinRespawnTiles(room, Object.keys(respawnAreas).map(layerName => respawnAreas[layerName]));
        let restoredCount = 0;
        for(let layerName of Object.keys(respawnAreas)){
            restoredCount += await RoomEnemiesReset.restoreRespawnArea(respawnAreas[layerName], room);
        }
        return restoredCount;
    }

    static restoreCreatedRooms(serverManager)
    {
        serverManager.events.on('reldens.sceneRoomOnCreate', async (room) => {
            await RoomEnemiesReset.restoreRoom(room);
        });
        Logger.info('[room-enemies-reset] The objects of every created room are restored and held.');
    }

    static holdMovingObjects(room)
    {
        for(let roomObject of RoomObjectsState.fetchObjectsWithState(room)){
            if(!RoomObjectsState.stopRandomMovement(roomObject)){
                continue;
            }
            let objectBody = roomObject.objectBody.updateCurrentPoints();
            RoomMovementState.placeObjectOnTile(room, roomObject.key, objectBody.originalCol, objectBody.originalRow);
        }
    }

    static pinRespawnTiles(room, respawnAreas)
    {
        let areasObjects = respawnAreas.map(respawnArea => Object.keys(respawnArea.instancesCreated).flatMap(
            areaId => respawnArea.instancesCreated[areaId]
        ));
        let respawnBodies = areasObjects.flat().map(areaObject => areaObject.objectBody);
        let bodiesBounds = room.roomWorld.bodies.filter(
            body => !body.isWall && !respawnBodies.includes(body)
        ).map(body => body.getAABB());
        for(let areaOrder = 0; areaOrder < respawnAreas.length; areaOrder++){
            if(!sc.hasOwn(respawnAreas[areaOrder], 'getRandomTile')){
                RoomEnemiesReset.pinAreaTiles(room, respawnAreas[areaOrder], areasObjects[areaOrder], bodiesBounds);
            }
        }
    }

    static pinAreaTiles(room, respawnArea, areaObjects, bodiesBounds)
    {
        let tilesByObject = {};
        for(let order = 0; order < areaObjects.length; order++){
            let tileIndex = RoomEnemiesReset.findFreeTileIndex(
                room,
                respawnArea,
                Math.floor(order * respawnArea.respawnTiles.length / areaObjects.length),
                bodiesBounds
            );
            if(false === tileIndex){
                Logger.error(
                    '[room-enemies-reset] No free tile for every '+respawnArea.layer.name+' object in '+room.roomName+'.'
                );
                return false;
            }
            let tileData = respawnArea.respawnTilesData[tileIndex];
            let tileBounds = RoomPlayerPlacement.tileBounds(room, [tileData.column, tileData.row]);
            bodiesBounds.push({
                lowerBound: [tileBounds.left, tileBounds.top],
                upperBound: [tileBounds.right, tileBounds.bottom]
            });
            tilesByObject[areaObjects[order].objectIndex] = tileIndex;
        }
        respawnArea.usedTiles = [];
        for(let areaObject of areaObjects){
            areaObject.randomTileIndex = tilesByObject[areaObject.objectIndex];
            respawnArea.usedTiles[areaObject.randomTileIndex] = areaObject.objectIndex;
        }
        respawnArea.getRandomTile = (objectIndex) => {
            let randomTileIndex = tilesByObject[objectIndex];
            respawnArea.removeObjectPreviousUsedTile(objectIndex);
            respawnArea.usedTiles[randomTileIndex] = objectIndex;
            return {randomTileIndex, tileData: respawnArea.respawnTilesData[randomTileIndex]};
        };
        return true;
    }

    static findFreeTileIndex(room, respawnArea, startOrder, bodiesBounds)
    {
        let tilesCount = respawnArea.respawnTiles.length;
        for(let offset = 0; offset < tilesCount; offset++){
            let tileIndex = respawnArea.respawnTiles[(startOrder + offset) % tilesCount];
            let tileData = respawnArea.respawnTilesData[tileIndex];
            if(RoomAggressionPlacement.isFreeTile(room, tileData.column, tileData.row, bodiesBounds)){
                return tileIndex;
            }
        }
        return false;
    }

    static async restoreRespawnArea(respawnArea, room)
    {
        if(!respawnArea || !respawnArea.instancesCreated){
            return 0;
        }
        let restoredCount = 0;
        for(let areaId of Object.keys(respawnArea.instancesCreated)){
            restoredCount += await RoomEnemiesReset.restoreInstances(respawnArea.instancesCreated[areaId], room);
        }
        return restoredCount;
    }

    static async restoreInstances(instances, room)
    {
        if(!instances || !instances.length){
            return 0;
        }
        let restoredCount = 0;
        for(let objInstance of instances){
            let restored = await RoomEnemiesReset.restoreInstance(objInstance, room);
            if(restored){
                restoredCount++;
            }
        }
        return restoredCount;
    }

    static async restoreInstance(objInstance, room)
    {
        if(!objInstance || !objInstance.respawnBehavior){
            return false;
        }
        clearTimeout(objInstance.respawnTimer);
        clearTimeout(objInstance.respawnStateTimer);
        clearTimeout(objInstance.objectBody?.moveToOriginalPointTimer);
        objInstance.objectBody?.resetAuto();
        objInstance.objectBody?.stopFull();
        RoomObjectsState.stopRandomMovement(objInstance);
        if(objInstance.battle){
            for(let playerId of Object.keys(objInstance.battle.battleTurnTimers.timers)){
                objInstance.battle.battleTurnTimers.clear(playerId);
            }
            objInstance.battle.inBattleWithPlayers = {};
            objInstance.aggression.startBattle = () => false;
        }
        try {
            await objInstance.respawnBehavior.restore(room);
            objInstance.respawnBehavior.setActive(room);
            clearTimeout(objInstance.respawnStateTimer);
        } catch (error) {
            Logger.warning('[room-enemies-reset] Could not restore object: '+error.message);
            return false;
        }
        return true;
    }

}

module.exports.RoomEnemiesReset = RoomEnemiesReset;
