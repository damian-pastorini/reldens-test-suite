/**
 *
 * Reldens - Room Wandering Reach
 *
 * Where the living objects of a live scene room can get by themselves, so the placement helpers put the players and the
 * objects of a test on tiles no other object can reach while everything in the room is alive. An object with random
 * movement never leaves the square of its "maxTiles" around its original tile, so its reach is that square grown by
 * half its body (the same bounds shape of a body, to be checked together with the bodies of the room), whatever tile
 * it stands on now. An aggressive enemy starts a battle only with a player on a tile of its respawn layer closer than
 * its "interactionRadio" (any distance when it is 0), so a tile is in its sight when that happens from any tile of its
 * square. The objects the test uses are not counted, it places and moves them: the ones with their random movement
 * stopped (no "movementTimer") and the ones of the ignored bodies (an enemy about to be placed).
 * Some spots have no tile out of reach (an NPC standing where another one always walks), there only the objects that
 * can get to that spot or see it are held: their random movement stopped on their original tile (or where they stand
 * when another body is on it) and their aggression off, every other object of the room stays alive. Every test gets new
 * rooms, so the next one has them alive again.
 *
 */

const { projectRequire } = require('../../project-require');
const { RoomObjectsState } = require('./room-objects-state');
const { Logger, sc } = projectRequire('@reldens/utils');

class RoomWanderingReach
{

    static fetchWanderingObjects(room, ignoredBodies)
    {
        return RoomObjectsState.fetchObjectsWithState(room).filter(
            roomObject => !ignoredBodies.includes(roomObject.objectBody)
                && false !== sc.get(sc.get(roomObject, 'randomMovementBehavior', {}), 'movementTimer', false)
        );
    }

    static fetchObjectReach(room, roomObject, sightDistance)
    {
        let objectBody = roomObject.objectBody;
        objectBody.updateCurrentPoints();
        let bounds = objectBody.getAABB();
        let border = [
            (bounds.upperBound[0] - bounds.lowerBound[0]) / 2 + sightDistance,
            (bounds.upperBound[1] - bounds.lowerBound[1]) / 2 + sightDistance
        ];
        let mapJson = room.roomWorld.mapJson;
        let maxTiles = roomObject.randomMovementBehavior.maxTiles;
        return {
            lowerBound: [
                (objectBody.originalCol + 0.5 - maxTiles) * mapJson.tilewidth - border[0],
                (objectBody.originalRow + 0.5 - maxTiles) * mapJson.tileheight - border[1]
            ],
            upperBound: [
                (objectBody.originalCol + 0.5 + maxTiles) * mapJson.tilewidth + border[0],
                (objectBody.originalRow + 0.5 + maxTiles) * mapJson.tileheight + border[1]
            ]
        };
    }

    static fetchReachBounds(room, ignoredBodies)
    {
        let reachBounds = [];
        for(let roomObject of RoomWanderingReach.fetchWanderingObjects(room, ignoredBodies)){
            reachBounds.push(RoomWanderingReach.fetchObjectReach(room, roomObject, 0));
        }
        return reachBounds;
    }

    static isInSightOfEnemy(room, enemyObject, column, row)
    {
        let mapJson = room.roomWorld.mapJson;
        let respawnArea = sc.get(room.roomWorld.respawnAreas, enemyObject.respawnLayer, {});
        if(!sc.hasOwn(sc.get(respawnArea, 'respawnTilesData', {}), row * mapJson.width + column)){
            return false;
        }
        let objectBody = enemyObject.objectBody;
        objectBody.updateCurrentPoints();
        let maxTiles = enemyObject.randomMovementBehavior.maxTiles;
        return 0 === enemyObject.interactionRadio || enemyObject.interactionRadio >= Math.hypot(
            Math.max(Math.abs(column - objectBody.originalCol) - maxTiles, 0) * mapJson.tilewidth,
            Math.max(Math.abs(row - objectBody.originalRow) - maxTiles, 0) * mapJson.tileheight
        );
    }

    static isInSight(room, column, row, ignoredBodies)
    {
        return RoomWanderingReach.fetchWanderingObjects(room, ignoredBodies).some(
            roomObject => true === roomObject.isAggressive
                && RoomWanderingReach.isInSightOfEnemy(room, roomObject, column, row)
        );
    }

    static mapAreaRect(room, body, tilesRadius)
    {
        let bodyBounds = body.getAABB();
        let mapJson = room.roomWorld.mapJson;
        return {
            left: bodyBounds.lowerBound[0] - tilesRadius * mapJson.tilewidth,
            right: bodyBounds.upperBound[0] + tilesRadius * mapJson.tilewidth,
            top: bodyBounds.lowerBound[1] - tilesRadius * mapJson.tileheight,
            bottom: bodyBounds.upperBound[1] + tilesRadius * mapJson.tileheight
        };
    }

    static isBodyReachable(room, body, ignoredBodies)
    {
        let bodyTile = body.positionToTiles(body.position[0], body.position[1]);
        if(RoomWanderingReach.isInSight(room, bodyTile.currentCol, bodyTile.currentRow, ignoredBodies)){
            return true;
        }
        return RoomObjectsState.isRectOverBodies(
            RoomWanderingReach.mapAreaRect(room, body, 0),
            RoomWanderingReach.fetchReachBounds(room, ignoredBodies)
        );
    }

    static holdObject(room, roomObject)
    {
        let mapJson = room.roomWorld.mapJson;
        let objectBody = roomObject.objectBody;
        RoomObjectsState.stopRandomMovement(roomObject);
        if(roomObject.aggression){
            roomObject.aggression.startBattle = () => false;
        }
        let originalTile = {
            left: objectBody.originalCol * mapJson.tilewidth,
            right: (objectBody.originalCol + 1) * mapJson.tilewidth,
            top: objectBody.originalRow * mapJson.tileheight,
            bottom: (objectBody.originalRow + 1) * mapJson.tileheight
        };
        let otherBodies = room.roomWorld.bodies.filter(
            body => objectBody !== body && !body.isWall && false !== body.collisionResponse
        );
        if(!RoomObjectsState.isRectOverBodies(originalTile, otherBodies.map(body => body.getAABB()))){
            RoomObjectsState.placeObjectBody(objectBody, {
                x: originalTile.left + mapJson.tilewidth / 2,
                y: originalTile.top + mapJson.tileheight / 2
            });
        }
    }

    static holdObjectsAround(room, body, tilesRadius, ignoredBodies)
    {
        let areaRect = RoomWanderingReach.mapAreaRect(room, body, tilesRadius);
        let heldKeys = [];
        for(let roomObject of RoomWanderingReach.fetchWanderingObjects(room, ignoredBodies)){
            let sightDistance = 0;
            if(true === roomObject.isAggressive){
                sightDistance = roomObject.interactionRadio || Number.MAX_SAFE_INTEGER;
            }
            let reachBounds = RoomWanderingReach.fetchObjectReach(room, roomObject, sightDistance);
            if(!RoomObjectsState.isRectOverBodies(areaRect, [reachBounds])){
                continue;
            }
            RoomWanderingReach.holdObject(room, roomObject);
            heldKeys.push(roomObject.key);
        }
        Logger.info(
            '[room-wandering-reach] Held around '+RoomObjectsState.describeBody(body)+' in '+room.roomName+': '
            +sc.toJsonString(heldKeys)
        );
        return heldKeys;
    }

}

module.exports.RoomWanderingReach = RoomWanderingReach;
