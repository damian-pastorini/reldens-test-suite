/**
 *
 * Reldens - Test Scene Patches On World Step
 *
 * Tests the state patches sent after the world steps: the room patch rate is turned off and one patch is sent every
 * patch rate divided by the step time (rounded, one step at least), nothing changes with patchOnWorldStep off or with a
 * null or zero room rate, and a rate set later in the room holds the patches until it is turned off again. The time
 * between patches is set in the world config only when they are sent after fixed steps with their time corrected. It
 * also tests the source of the movement options (patchRate, patchOnWorldStep, stepTimeCorrection, stopOnWallSurface and
 * worldPositionPrecision): the room custom data, then the world config, then the defaults, with false, zero and null
 * values kept, and the positions of a room with gravity on whole pixels unless the room sets its own precision.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { RoomScene } = projectRequire('./lib/rooms/server/scene');
const { WorldConfig } = projectRequire('./lib/rooms/server/world-config');
const { ConfigProcessor } = projectRequire('./lib/config/processor');

class TestScenePatchesOnWorldStep extends BaseTest
{

    createRoom(patchRate, timeStep, patchOnWorldStep = true, stepOptions = {})
    {
        let room = Object.create(RoomScene.prototype, {patchRate: {value: patchRate, writable: true}});
        Object.assign(room, {
            patchesCount: 0,
            worldConfig: {patchOnWorldStep},
            roomWorld: Object.assign({timeStep}, stepOptions),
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

    async testThePatchTimeIsSetWithCorrectedFixedSteps()
    {
        await this.test('the time between patches is set when they follow corrected fixed steps', async () => {
            let correctedSteps = {useFixedWorldStep: true, stepTimeCorrection: true};
            let timeCases = [
                {patchRate: 50, timeStep: 0.04, patchTime: 40},
                {patchRate: 80, timeStep: 0.04, patchTime: 80},
                {patchRate: 120, timeStep: 0.04, patchTime: 120},
                {patchRate: 10, timeStep: 0.04, patchTime: 40},
                {patchRate: 60, timeStep: 0.02, patchTime: 60}
            ];
            for(let timeCase of timeCases){
                let room = this.createRoom(timeCase.patchRate, timeCase.timeStep, true, correctedSteps);
                room.createPatchCallbacks();
                this.assert.deepStrictEqual(
                    room.worldConfig,
                    {patchOnWorldStep: true, patchTime: timeCase.patchTime},
                    'Patch time for the rate '+timeCase.patchRate+' and the step '+timeCase.timeStep
                );
            }
        });
    }

    async testThePatchTimeIsNotSetWhenItCanChange()
    {
        await this.test('the time between patches is not set when it can change', async () => {
            let unsetCases = [
                {patchRate: 50, patchOnWorldStep: true, useFixedWorldStep: false, stepTimeCorrection: true},
                {patchRate: 50, patchOnWorldStep: true, useFixedWorldStep: true, stepTimeCorrection: false},
                {patchRate: 50, patchOnWorldStep: true, useFixedWorldStep: false, stepTimeCorrection: false},
                {patchRate: 50, patchOnWorldStep: false, useFixedWorldStep: true, stepTimeCorrection: true},
                {patchRate: null, patchOnWorldStep: true, useFixedWorldStep: true, stepTimeCorrection: true},
                {patchRate: 0, patchOnWorldStep: true, useFixedWorldStep: true, stepTimeCorrection: true}
            ];
            for(let unsetCase of unsetCases){
                let room = this.createRoom(
                    unsetCase.patchRate,
                    0.04,
                    unsetCase.patchOnWorldStep,
                    {useFixedWorldStep: unsetCase.useFixedWorldStep, stepTimeCorrection: unsetCase.stepTimeCorrection}
                );
                room.createPatchCallbacks();
                this.assert.deepStrictEqual(room.worldConfig, {patchOnWorldStep: unsetCase.patchOnWorldStep});
            }
        });
    }

    createWorldConfig(globalWorldConfig, customData)
    {
        let room = {customData};
        WorldConfig.mapWorldConfigValues(room, Object.assign(new ConfigProcessor(), {
            avoidLog: true,
            server: {rooms: {world: globalWorldConfig}}
        }));
        return room.worldConfig;
    }

    fetchMovementOptions(globalWorldConfig, customData)
    {
        let worldConfig = this.createWorldConfig(globalWorldConfig, customData);
        return [
            worldConfig.patchRate,
            worldConfig.patchOnWorldStep,
            worldConfig.stepTimeCorrection,
            worldConfig.stopOnWallSurface,
            worldConfig.worldPositionPrecision
        ];
    }

    async testTheMovementOptionsComeFromTheRoomThenTheWorldConfig()
    {
        await this.test('the movement options come from the room custom data, then the world config, then the defaults', async () => {
            let optionsOff = {patchOnWorldStep: false, stepTimeCorrection: false, stopOnWallSurface: false};
            let optionsOn = {patchOnWorldStep: true, stepTimeCorrection: true, stopOnWallSurface: true};
            let worldOff = Object.assign({patchRate: 40, worldPositionPrecision: 3}, optionsOff);
            let roomOn = Object.assign({patchRate: 30, worldPositionPrecision: 1}, optionsOn);
            let roomOff = Object.assign({patchRate: 0, worldPositionPrecision: 0}, optionsOff);
            this.assert.deepStrictEqual(
                [
                    this.fetchMovementOptions({}, {}),
                    this.fetchMovementOptions(worldOff, {}),
                    this.fetchMovementOptions(worldOff, roomOn),
                    this.fetchMovementOptions(roomOn, roomOff),
                    this.fetchMovementOptions(worldOff, {stopOnWallSurface: true})
                ],
                [
                    [null, true, true, true, 2],
                    [40, false, false, false, 3],
                    [30, true, true, true, 1],
                    [0, false, false, false, 0],
                    [40, false, false, true, 3]
                ]
            );
        });
    }

    async testTheGravityPositionsAreWholePixelsUnlessTheRoomSetsThem()
    {
        await this.test('the positions with gravity are whole pixels unless the room sets them', async () => {
            let precisionCases = [
                {world: {applyGravity: true}, room: {}, precision: 0},
                {world: {applyGravity: true, worldPositionPrecision: 3}, room: {}, precision: 0},
                {world: {worldPositionPrecision: 3}, room: {applyGravity: true}, precision: 0},
                {world: {applyGravity: true}, room: {worldPositionPrecision: 3}, precision: 3},
                {world: {applyGravity: true}, room: {applyGravity: false}, precision: 2}
            ];
            this.assert.deepStrictEqual(
                precisionCases.map((precisionCase) => {
                    return this.createWorldConfig(precisionCase.world, precisionCase.room).worldPositionPrecision;
                }),
                precisionCases.map((precisionCase) => precisionCase.precision)
            );
        });
    }

}

module.exports.TestScenePatchesOnWorldStep = TestScenePatchesOnWorldStep;
