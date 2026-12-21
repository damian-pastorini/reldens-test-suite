/**
 *
 * Reldens - Character Animations Steps
 *
 * The steps of the specs that give the characters their own animations from data only: the players ones added to the
 * players frames config of the running server (sent to the clients on the login), the ones of the respawned objects
 * stored in their animations rows and the ones of a single object in its client params, and the skill and level up
 * sprites stored in their rows, with the rooms or the skills loaded again like on a restart. The sheets that are not in
 * the default theme are served from an existing one, so no file is added.
 * A character is the sprite of a player (found by its session id) or of an object (found by its key), with the prefix of
 * its animations keys: the recorder keeps every animation the sprite starts, and the states of a character are the keys
 * started without the prefix and without the walk directions. The frames recorder keeps, on every drawn frame, the
 * animation and the position of the character with the distance and the depth of each sprite attached to it, and its
 * moving frames are the ones out of the first and the last positions, since the frame that places the character on its
 * last position is also the one that stops it. The direction from a character to another is the one of their longest distance on that same client, and the one of a walk
 * on a clear line is the axis where its tiles change.
 *
 */

const { projectRequire } = require('../../project-require');
const { expect } = require('@playwright/test');
const { SecurityApi } = require('./security-api');
const { E2eSeedAndRestoreApi } = require('./e2e-seed-and-restore-api');
const { TimeConstants } = require('./time-constants');
const { GameConst } = projectRequire('./lib/game/constants');
const { sc } = projectRequire('@reldens/utils');

class CharacterAnimationsSteps
{

    static PLAYERS_FRAMES_PATH = 'client/players/animations/defaultFrames/';
    static SKILLS_SPRITES_PATH = 'assets/custom/actions/sprites/';
    static PLAYERS_SPRITES_PATH = 'assets/custom/sprites/';
    static DIRECTIONS_FRAMES = {
        [GameConst.LEFT]: {start: 3, end: 5},
        [GameConst.RIGHT]: {start: 6, end: 8},
        [GameConst.UP]: {start: 9, end: 11},
        [GameConst.DOWN]: {start: 0, end: 2}
    };

    static buildDirections(stateKey, properties = {})
    {
        let animations = {};
        for(let direction of Object.keys(CharacterAnimationsSteps.DIRECTIONS_FRAMES)){
            animations[stateKey+'_'+direction] = Object.assign(
                {},
                CharacterAnimationsSteps.DIRECTIONS_FRAMES[direction],
                properties
            );
        }
        return animations;
    }

    static async addPlayersAnimations(context, animations)
    {
        await E2eSeedAndRestoreApi.overrideConfigs(
            context.gameConfig,
            context.e2eGroup,
            animations,
            CharacterAnimationsSteps.PLAYERS_FRAMES_PATH
        );
    }

    static async fetchObjectRow(context, roomName, objectKey)
    {
        let objectRow = [...await E2eSeedAndRestoreApi.loadRows(context.gameConfig, 'objects', {
            client_key: objectKey,
            room_id: await E2eSeedAndRestoreApi.fetchRowId(context.gameConfig, 'rooms', {name: roomName})
        })].shift();
        expect(objectRow, 'The object '+objectKey+' must be stored in '+roomName).toBeTruthy();
        return objectRow;
    }

    static layerPrefix(objectRow)
    {
        return objectRow.layer_name+'_'+objectRow.id;
    }

    static async addObjectAnimations(context, objectRow, animationsPrefix, animations)
    {
        for(let stateKey of Object.keys(animations)){
            await E2eSeedAndRestoreApi.createRow(context.gameConfig, context.e2eGroup, 'objectsAnimations', {
                object_id: objectRow.id,
                animationKey: animationsPrefix+'_'+stateKey,
                animationData: sc.toJsonString(animations[stateKey])
            });
        }
    }

    static async changeClientParams(context, objectRow, clientParams)
    {
        await E2eSeedAndRestoreApi.updateWithPreserve(
            context.gameConfig,
            context.e2eGroup,
            'objects',
            {id: objectRow.id},
            {client_params: sc.toJsonString(Object.assign(sc.toJson(objectRow.client_params), clientParams))}
        );
    }

    static async reloadRooms(context, roomsNames)
    {
        await SecurityApi.request(context.gameConfig, 'POST', '/api/e2e/data/reload-rooms', {
            group: context.e2eGroup,
            roomsNames
        });
    }

    static async addSkillSprite(context, skillKey, stateKey, animationData, classKey = null)
    {
        await E2eSeedAndRestoreApi.createRow(context.gameConfig, context.e2eGroup, 'skillsSkillAnimations', {
            skill_id: await E2eSeedAndRestoreApi.fetchRowId(context.gameConfig, 'skillsSkill', {key: skillKey}),
            key: stateKey,
            classKey,
            animationData: sc.toJsonString(Object.assign(
                {enabled: true, type: 'spritesheet', frameWidth: 64, frameHeight: 64, start: 0, end: 3, repeat: 0},
                animationData
            ))
        });
    }

    static async reloadSkills(context)
    {
        await SecurityApi.request(
            context.gameConfig,
            'POST',
            '/api/e2e/data/reload-skills',
            {group: context.e2eGroup}
        );
    }

    static async serveSheets(pages, sheetsPath, sheetsKeys, sourceKey)
    {
        for(let page of pages){
            for(let sheetKey of sheetsKeys){
                let sheetPath = sheetsPath+sheetKey+GameConst.FILES.EXTENSIONS.PNG;
                await page.route('**/'+sheetPath+'*', (route) => route.continue({
                    url: route.request().url().replace(sheetPath, sheetsPath+sourceKey+GameConst.FILES.EXTENSIONS.PNG)
                }));
            }
        }
    }

    static async findSprite(page, characterKey)
    {
        return await page.evaluateHandle(
            (key) => window.reldens.getCurrentPlayer().players[key]
                || window.reldens.getActiveScene().objectsAnimations[key].sceneSprite,
            characterKey
        );
    }

    static async fetchPlayerCharacter(page, sessionId)
    {
        return {
            key: sessionId,
            prefix: await (await CharacterAnimationsSteps.findSprite(page, sessionId)).evaluate(
                (sprite) => window.reldens.mappedAvatars[sprite.avatarKey]
            )
        };
    }

    static async record(page, characters)
    {
        await page.evaluate(() => {
            window.e2eStartedAnimations = [];
        });
        for(let character of characters){
            await (await CharacterAnimationsSteps.findSprite(page, character.key)).evaluate((sprite, characterKey) => {
                sprite.on('animationstart', (animation) => window.e2eStartedAnimations.push({
                    characterKey,
                    animationKey: animation.key,
                    visible: sprite.visible
                }));
            }, character.key);
        }
    }

    static async fetchStarted(page, character)
    {
        return (await page.evaluate(() => window.e2eStartedAnimations)).filter(
            started => character.key === started.characterKey && started.animationKey.startsWith(character.prefix+'_')
        ).map(started => ({
            stateKey: started.animationKey.substring(character.prefix.length + 1),
            visible: started.visible
        }));
    }

    static async fetchStates(page, character)
    {
        return (await CharacterAnimationsSteps.fetchStarted(page, character)).map(started => started.stateKey).filter(
            stateKey => !sc.hasOwn(CharacterAnimationsSteps.DIRECTIONS_FRAMES, stateKey)
        );
    }

    static async expectStates(page, character, expectedStates, message, timeout = TimeConstants.SCENE_LOAD)
    {
        await expect.poll(
            async () => await CharacterAnimationsSteps.fetchStates(page, character),
            {message, timeout}
        ).toEqual(expectedStates);
    }

    static async fetchCurrent(page, character)
    {
        return await (await CharacterAnimationsSteps.findSprite(page, character.key)).evaluate((sprite, prefix) => ({
            stateKey: sprite.anims.getName().replace(prefix+'_', ''),
            isPlaying: sprite.anims.isPlaying,
            visible: sprite.visible,
            textureKey: sprite.texture.key,
            x: sprite.x,
            y: sprite.y
        }), character.prefix);
    }

    static async expectCurrent(page, character, expectedValues, message, timeout = TimeConstants.SCENE_LOAD)
    {
        await expect.poll(
            async () => await CharacterAnimationsSteps.fetchCurrent(page, character),
            {message, timeout}
        ).toMatchObject(expectedValues);
    }

    static async fetchDirection(page, originCharacter, targetCharacter)
    {
        let origin = await CharacterAnimationsSteps.fetchCurrent(page, originCharacter);
        let target = await CharacterAnimationsSteps.fetchCurrent(page, targetCharacter);
        let distance = {x: target.x - origin.x, y: target.y - origin.y};
        let direction = {
            vertical: 0 <= distance.y ? GameConst.DOWN : GameConst.UP,
            horizontal: 0 <= distance.x ? GameConst.RIGHT : GameConst.LEFT
        };
        direction.longest = Math.abs(distance.x) >= Math.abs(distance.y) ? direction.horizontal : direction.vertical;
        return direction;
    }

    static lineDirection(fromTile, toTile)
    {
        let direction = toTile[1] > fromTile[1] ? GameConst.DOWN : GameConst.UP;
        if(fromTile[0] !== toTile[0]){
            direction = toTile[0] > fromTile[0] ? GameConst.RIGHT : GameConst.LEFT;
        }
        return direction;
    }

    static async recordFrames(page, character)
    {
        await (await CharacterAnimationsSteps.findSprite(page, character.key)).evaluate((sprite, prefix) => {
            window.e2eCharacterFrames = [];
            sprite.scene.sys.events.on('postupdate', () => window.e2eCharacterFrames.push({
                stateKey: sprite.anims.getName().replace(prefix+'_', ''),
                textureKey: sprite.texture.key,
                x: sprite.x,
                y: sprite.y,
                followers: Object.values(sprite.moveSprites).map(follower => ({
                    textureKey: follower.texture.key,
                    x: follower.x - sprite.x,
                    y: follower.y - sprite.y,
                    depth: Math.round((follower.depth - sprite.depth) * 10) / 10
                }))
            }));
        }, character.prefix);
    }

    static async fetchMovingFrames(page)
    {
        let frames = await page.evaluate(() => window.e2eCharacterFrames);
        let stopFrames = [frames.at(0), frames.at(-1)];
        let movingFrames = frames.filter(
            frame => stopFrames.every(stopFrame => frame.x !== stopFrame.x || frame.y !== stopFrame.y)
        );
        expect(movingFrames.length, 'The character moves on the client').toBeGreaterThan(0);
        return movingFrames;
    }

}

module.exports.CharacterAnimationsSteps = CharacterAnimationsSteps;
