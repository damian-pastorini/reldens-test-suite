/**
 *
 * Reldens - Test Admin Maps Wizard Inputs
 *
 * Tests the generator data the maps wizard page builds from its comma separated inputs: the Auto Merge Layers By Keys,
 * Collision Layers For Paths and Map Names texts are sent as lists of trimmed keys (an empty text as an empty list),
 * never as one text the generator would loop letter by letter, and a list written in the generator data fills the
 * input back as the same comma separated text.
 *
 */

const { BaseE2eTest } = require('./base-e2e-test');
const { AdminPanelSession } = require('./helpers/admin-panel-session');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestAdminMapsWizardInputs
{

    static STRATEGY = 'multiple-by-loader';
    static LIST_INPUTS = [
        {selector: '#autoMergeLayersByKeys-common', property: 'autoMergeLayersByKeys'},
        {selector: '#collisionLayersForPaths-common', property: 'collisionLayersForPaths'},
        {selector: '#mapNames-3', property: 'mapNames'}
    ];
    static TYPED_TEXT = 'respawn-area, change-points';
    static SENT_LIST = ['respawn-area', 'change-points'];
    static CHANGE_INPUT = (args) => {
        let input = document.querySelector(args.selector);
        input.value = args.value;
        input.dispatchEvent(new Event('change'));
        return JSON.parse(document.querySelector('#generatorData').value)[args.property];
    };
    static WRITE_GENERATOR_DATA = (args) => {
        let generatorData = document.querySelector('#generatorData');
        generatorData.value = JSON.stringify(Object.assign(JSON.parse(generatorData.value), {[args.property]: args.list}));
        generatorData.dispatchEvent(new Event('input'));
        return document.querySelector(args.selector).value;
    };

    static async runListInputsTest(page, screenshots, gameConfig, longRun)
    {
        await AdminPanelSession.loginAsAdmin(page, gameConfig, longRun);
        await page.goto(AdminPanelSession.adminPath(gameConfig)+'/maps-wizard');
        await page.locator('input[name="mapsWizardAction"][value="'+TestAdminMapsWizardInputs.STRATEGY+'"]').check();
        for(let listInput of TestAdminMapsWizardInputs.LIST_INPUTS){
            let sentLists = [];
            for(let value of [TestAdminMapsWizardInputs.TYPED_TEXT, '']){
                let changeArgs = Object.assign({value}, listInput);
                sentLists.push(await page.evaluate(TestAdminMapsWizardInputs.CHANGE_INPUT, changeArgs));
            }
            let filledText = await page.evaluate(
                TestAdminMapsWizardInputs.WRITE_GENERATOR_DATA,
                Object.assign({list: TestAdminMapsWizardInputs.SENT_LIST}, listInput)
            );
            expect(
                [sentLists, filledText],
                listInput.property+' is sent as a list of trimmed keys and a written list fills its input back'
            ).toEqual([[TestAdminMapsWizardInputs.SENT_LIST, []], TestAdminMapsWizardInputs.SENT_LIST.join(',')]);
        }
        await screenshots.capture(page, 'maps-wizard-list-inputs');
    }

    static run()
    {
        test.describe('Admin Maps Wizard Inputs', () => {
            test(
                'maps wizard sends every comma separated input as a list of keys',
                async ({ page, screenshots, gameConfig, longRun }) => {
                    await TestAdminMapsWizardInputs.runListInputsTest(page, screenshots, gameConfig, longRun);
                }
            );
        });
    }

}

TestAdminMapsWizardInputs.run();
