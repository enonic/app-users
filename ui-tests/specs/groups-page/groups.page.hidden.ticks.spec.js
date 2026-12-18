/**
 * Created on 16.12.2026
 */
const webDriverHelper = require('../../libs/WebDriverHelper');
const settingsUtils = require('../../libs/settings.utils');
const appConst = require('../../libs/app_const');
const assert = require('node:assert');
const GroupsPage = require('../../page_objects/groups/groups.page');
const ConfirmationDialog = require('../../page_objects/confirmation.dialog');
const userItemsBuilder = require('../../libs/users.items.builder');

describe('groups.page.hidden.ticks.spec - Groups page: a ticked group the search hides keeps its tick, comes back ticked once the search is cleared, and is deleted with the ticked group the list still shows', function () {
  this.timeout(appConst.SUITE_TIMEOUT);
  if (typeof browser === 'undefined') {
    webDriverHelper.setupBrowser();
  }
  // One random suffix for both groups: a search for one name then never matches the other.
  const SUFFIX = userItemsBuilder.generateRandomNumber();
  const GROUP_A_NAME = `groupa${SUFFIX}`;
  const GROUP_B_NAME = `groupb${SUFFIX}`;
  // What the create*ViaApi() calls return, with the keys the deletes at the end need.
  let GROUP_A;
  let GROUP_B;

  it('GIVEN the suite starts THEN two groups in the system ID provider should be created via the API', async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.GROUPS);
    GROUP_A = await settingsUtils.createGroupViaApi(
      userItemsBuilder.buildGroup({ displayName: GROUP_A_NAME }),
    );
    GROUP_B = await settingsUtils.createGroupViaApi(
      userItemsBuilder.buildGroup({ displayName: GROUP_B_NAME }),
    );
  });

  // The search hides a row without unticking it: the list is whole in the browser, so the hidden
  // group is still there to come back.
  it('GIVEN both groups have been ticked WHEN the search has hidden one of them AND has been cleared THEN both groups should be ticked', async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.GROUPS);
    let groupsPage = new GroupsPage();
    await groupsPage.waitForRowByDisplayNameDisplayed(GROUP_A_NAME);
    await groupsPage.waitForRowByDisplayNameDisplayed(GROUP_B_NAME);
    // 1. Tick both groups.
    await groupsPage.clickOnCheckboxByDisplayName(GROUP_A_NAME);
    await groupsPage.clickOnCheckboxByDisplayName(GROUP_B_NAME);
    assert.ok(await groupsPage.isRowChecked(GROUP_A.key), `'${GROUP_A_NAME}' should be ticked`);
    assert.ok(await groupsPage.isRowChecked(GROUP_B.key), `'${GROUP_B_NAME}' should be ticked`);
    // 2. Search for the second group: the first one leaves the list, the second stays ticked.
    await groupsPage.addSearchTerm(GROUP_B_NAME);
    await groupsPage.waitForRowByDisplayNameNotDisplayed(GROUP_A_NAME);
    assert.deepEqual(await groupsPage.getGroupDisplayNames(), [GROUP_B_NAME]);
    assert.ok(
      await groupsPage.isRowChecked(GROUP_B.key),
      `'${GROUP_B_NAME}' should stay ticked while the search is in force`,
    );
    await groupsPage.waitForDeleteButtonEnabled();
    await settingsUtils.saveScreenshot('groups_hidden_tick_search');
    // 3. 'Clear the filter': the hidden group is listed again, with its tick.
    await groupsPage.clickOnClearSearchButton();
    await groupsPage.waitForRowByDisplayNameDisplayed(GROUP_A_NAME);
    await settingsUtils.saveScreenshot('groups_hidden_tick_cleared');
    assert.ok(
      await groupsPage.isRowChecked(GROUP_A.key),
      `'${GROUP_A_NAME}' should be ticked again once the search is cleared`,
    );
    assert.ok(
      await groupsPage.isRowChecked(GROUP_B.key),
      `'${GROUP_B_NAME}' should still be ticked`,
    );
  });

  // Delete reaches every tick, the hidden one too. The confirmation lists the group the list shows
  // first, then the hidden one, and asks for the count of both.
  it("GIVEN both groups have been ticked AND the search has hidden one of them WHEN Delete has been clicked AND the count has been typed back THEN both groups should be deleted AND 'Nothing matches the search' should be shown", async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.GROUPS);
    let groupsPage = new GroupsPage();
    let confirmationDialog = new ConfirmationDialog(appConst.SECTION_ID.GROUPS);
    await groupsPage.waitForRowByDisplayNameDisplayed(GROUP_A_NAME);
    await groupsPage.waitForRowByDisplayNameDisplayed(GROUP_B_NAME);
    // 1. Tick both groups, then search for the second: the first one is hidden.
    await groupsPage.clickOnCheckboxByDisplayName(GROUP_A_NAME);
    await groupsPage.clickOnCheckboxByDisplayName(GROUP_B_NAME);
    await groupsPage.addSearchTerm(GROUP_B_NAME);
    await groupsPage.waitForRowByDisplayNameNotDisplayed(GROUP_A_NAME);
    // 2. Delete: the confirmation lists the visible group, then the hidden one, and wants '2'.
    await groupsPage.clickOnDeleteButton();
    await confirmationDialog.waitForDialogOpened();
    await settingsUtils.saveScreenshot('groups_hidden_tick_delete_confirmation');
    assert.deepEqual(
      await confirmationDialog.getTargetDisplayNames(),
      [GROUP_B_NAME, GROUP_A_NAME],
      'The confirmation should list the visible group, then the hidden one',
    );
    assert.equal(await confirmationDialog.getExpectedValue(), '2');
    // 3. Confirm: the notification message counts both.
    await confirmationDialog.confirmDelete('2');
    await groupsPage.waitForExpectedNotificationMessage(appConst.principalsDeletedMessage(2));
    // Deleted here, so the API deletes at the end have nothing to do.
    GROUP_A = undefined;
    GROUP_B = undefined;
    // 4. The term is still in force and matches nothing now: the list says so.
    await groupsPage.waitForRowByDisplayNameNotDisplayed(GROUP_B_NAME);
    assert.equal(
      await groupsPage.getListMessage(),
      appConst.LIST_MESSAGE.NOTHING_MATCHES,
      "The list should read 'Nothing matches the search'",
    );
    // 5. 'Clear the filter': the hidden group is gone as well.
    await groupsPage.clickOnClearSearchButton();
    await groupsPage.waitForRowByDisplayNameNotDisplayed(GROUP_A_NAME);
    await groupsPage.waitForRowByDisplayNameNotDisplayed(GROUP_B_NAME);
  });

  beforeEach(async () => {
    await settingsUtils.navigateToSettingsApp();
  });
  afterEach(() => settingsUtils.doCloseAllWindowTabsAndNavigateToHome());
  before(async () => {
    if (typeof browser !== 'undefined') {
      await settingsUtils
        .getBrowser()
        .setWindowSize(appConst.BROWSER_WIDTH, appConst.BROWSER_HEIGHT);
    }
    return console.log('specification starting: ' + this.title);
  });
  // Both groups are deleted in the browser, which unsets them, so their deletes here only run when
  // the test did not get that far.
  after(async () => {
    for (const group of [GROUP_A, GROUP_B]) {
      if (group !== undefined) {
        await settingsUtils.deleteGroupViaApi(group).catch((err) => {
          console.log(`'${group.displayName}' was not cleaned up: ` + err);
        });
      }
    }
  });
});
