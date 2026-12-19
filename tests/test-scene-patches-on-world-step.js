/**
 *
 * Reldens - Test Scene Patches On World Step
 *
 * Tests the state patches sent after the world steps: the room patch rate is turned off and one patch is sent every
 * patch rate divided by the step time (rounded, one step at least), nothing changes with patchOnWorldStep off or with a
 * null or zero room rate, and a rate set later in the room holds the patches until it is turned off again. It also tests
 * the source of the movement options (patchRate, patchOnWorldStep, stepTimeCorrection and stopOnWallSurface): the room
 * custom data, then the world config, then the defaults, with false, zero and null values kept.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { RoomScene } = projectRequire('./lib/rooms/server/scene');
const { WorldConfig } = projectRequire('./lib/rooms/server/world-config');
const { ConfigProcessor } = projectRequire('./lib/config/processor');

class TestScenePatchesOnWorldStep extends BaseTest
{

    createRoom(patchRate, timeStep, patchOnWorldStep = true)
    {
        let room = Object.create(RoomScene.prototype, {patchRate: {value: patchRate, writable: true}});
        Object.assign(room, {
            patchesCount: 0,
            worldConfig: {patchOnWorldStep},
            roomWorld: {timeStep},
            broadcastPatch: () => room.patchesCount++
        });
        return room;
    }

    countPatchesByStep(room, patchCallbacks, stepsCount)
    {
        let patchesByStep = [];
        for(let stepIndex = 0; stepIndex < stepsCount; stepIndex++){
            patchCallbacks.map((patchCallback) => patchCallback());
            patchesByStep.push(room.patchesCount);
        }
        return patchesByStep;
    }

    async testOnePatchIsSentEveryPatchRateSteps()
    {
        await this.test('one patch is sent every patch rate in world steps, one step at least, with the room timer off', async () => {
            let rateCases = [
                {patchRate: 50, timeStep: 0.04, patchesByStep: [1, 2, 3, 4, 5, 6]},
                {patchRate: 80, timeStep: 0.04, patchesByStep: [0, 1, 1, 2, 2, 3]},
                {patchRate: 120, timeStep: 0.04, patchesByStep: [0, 0, 1, 1, 1, 2]},
                {patchRate: 10, timeStep: 0.04, patchesByStep: [1, 2, 3, 4, 5, 6]},
                {patchRate: 60, timeStep: 0.02, patchesByStep: [0, 0, 1, 1, 1, 2]}
            ];
            for(let rateCase of rateCases){
                let room = this.createRoom(rateCase.patchRate, rateCase.timeStep);
                let patchCallbacks = room.createPatchCallbacks();
                this.assert.deepStrictEqual(
                    [room.patchRate, this.countPatchesByStep(room, patchCallbacks, 6)],
                    [0, rateCase.patchesByStep],
                    'Patches for the rate '+rateCase.patchRate+' and the step '+rateCase.timeStep
                );
            }
        });
    }

    async testTheRoomRateIsKeptWithoutPatchesOnTheSteps()
    {
        await this.test('the room rate is kept with patchOnWorldStep off and with no automatic patches', async () => {
            let keptCases = [
                {patchRate: 50, patchOnWorldStep: false},
                {patchRate: null, patchOnWorldStep: true},
                {patchRate: 0, patchOnWorldStep: true}
            ];
            for(let keptCase of keptCases){
                let room = this.createRoom(keptCase.patchRate, 0.04, keptCase.patchOnWorldStep);
                this.assert.deepStrictEqual([room.createPatchCallbacks(), room.patchRate], [[], keptCase.patchRate]);
            }
        });
    }

    async testARateSetLaterHoldsThePatches()
    {
        await this.test('a rate set later in the room holds the patches until it is turned off again', async () => {
            for(let laterRate of [null, 100]){
                let room = this.createRoom(50, 0.04);
                let patchCallbacks = room.createPatchCallbacks();
                let sentPatches = this.countPatchesByStep(room, patchCallbacks, 2);
                room.patchRate = laterRate;
                let heldPatches = this.countPatchesByStep(room, patchCallbacks, 2);
                room.patchRate = 0;
                this.assert.deepStrictEqual(
                    [sentPatches, heldPatches, this.countPatchesByStep(room, patchCallbacks, 2)],
                    [[1, 2], [2, 2], [3, 4]]
                );
            }
        });
    }

    fetchMovementOptions(globalWorldConfig, customData)
    {
        let room = {customData};
        WorldConfig.mapWorldConfigValues(room, Object.assign(new ConfigProcessor(), {
            avoidLog: true,
            server: {rooms: {world: globalWorldConfig}}
        }));
        return [
            room.worldConfig.patchRate,
            room.worldConfig.patchOnWorldStep,
            room.worldConfig.stepTimeCorrection,
            room.worldConfig.stopOnWallSurface
        ];
    }

    async testTheMovementOptionsComeFromTheRoomThenTheWorldConfig()
    {
        await this.test('the movement options come from the room custom data, then the world config, then the defaults', async () => {
            let worldOff = {patchRate: 40, patchOnWorldStep: false, stepTimeCorrection: false, stopOnWallSurface: false};
            let roomOn = {patchRate: 30, patchOnWorldStep: true, stepTimeCorrection: true, stopOnWallSurface: true};
            let roomOff = {patchRate: 0, patchOnWorldStep: false, stepTimeCorrection: false, stopOnWallSurface: false};
            this.assert.deepStrictEqual(
                [
                    this.fetchMovementOptions({}, {}),
                    this.fetchMovementOptions(worldOff, {}),
                    this.fetchMovementOptions(worldOff, roomOn),
                    this.fetchMovementOptions(roomOn, roomOff),
                    this.fetchMovementOptions(worldOff, {stopOnWallSurface: true})
                ],
                [
                    [null, true, true, true],
                    [40, false, false, false],
                    [30, true, true, true],
                    [0, false, false, false],
                    [40, false, false, true]
                ]
            );
        });
    }

}

module.exports.TestScenePatchesOnWorldStep = TestScenePatchesOnWorldStep;
