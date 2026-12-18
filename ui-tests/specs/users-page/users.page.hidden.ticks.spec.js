/**
 * Created on 16.12.2026
 */
const webDriverHelper = require('../../libs/WebDriverHelper');
const settingsUtils = require('../../libs/settings.utils');
const appConst = require('../../libs/app_const');
const assert = require('node:assert');
const UsersPage = require('../../page_objects/users/users.page');
const ConfirmationDialog = require('../../page_objects/confirmation.dialog');
const userItemsBuilder = require('../../libs/users.items.builder');

describe('users.page.hidden.ticks.spec - Users page: a ticked user the search hides keeps its tick, comes back ticked once the search is cleared, and is deleted with the ticked user the list still shows', function () {
  this.timeout(appConst.SUITE_TIMEOUT);
  if (typeof browser === 'undefined') {
    webDriverHelper.setupBrowser();
  }
  const PROVIDER_NAME = userItemsBuilder.generateRandomName('provider');
  // One random suffix for both users: a search for one name then never matches the other.
  const SUFFIX = userItemsBuilder.generateRandomNumber();
  const USER_A_NAME = `usera${SUFFIX}`;
  const USER_B_NAME = `userb${SUFFIX}`;
  // What the create*ViaApi() calls return, with the keys the deletes at the end need.
  let ID_PROVIDER;
  let USER_A;
  let USER_B;

  it('GIVEN the suite starts THEN an ID provider AND two users in it should be created via the API', async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.USERS);
    ID_PROVIDER = await settingsUtils.createIdProviderViaApi(
      userItemsBuilder.buildIdProvider(PROVIDER_NAME, 'description'),
    );
    USER_A = await settingsUtils.createUserViaApi(
      userItemsBuilder.buildUser({ displayName: USER_A_NAME, idProvider: PROVIDER_NAME }),
    );
    USER_B = await settingsUtils.createUserViaApi(
      userItemsBuilder.buildUser({ displayName: USER_B_NAME, idProvider: PROVIDER_NAME }),
    );
  });

  // The search runs on the server here, so the page the list holds no longer has the hidden user:
  // the section keeps the ticked ones beside it, and the tick with them.
  it('GIVEN both users have been ticked WHEN the search has hidden one of them AND has been cleared THEN both users should be ticked', async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.USERS);
    let usersPage = new UsersPage();
    await usersPage.waitForRowByDisplayNameDisplayed(USER_A_NAME);
    await usersPage.waitForRowByDisplayNameDisplayed(USER_B_NAME);
    // 1. Tick both users.
    await usersPage.clickOnCheckboxByDisplayName(USER_A_NAME);
    await usersPage.clickOnCheckboxByDisplayName(USER_B_NAME);
    assert.ok(await usersPage.isRowChecked(USER_A.key), `'${USER_A_NAME}' should be ticked`);
    assert.ok(await usersPage.isRowChecked(USER_B.key), `'${USER_B_NAME}' should be ticked`);
    // 2. Search for the second user: the first one leaves the list, the second stays ticked.
    await usersPage.addSearchTerm(USER_B_NAME);
    await usersPage.waitForRowByDisplayNameNotDisplayed(USER_A_NAME);
    assert.deepEqual(await usersPage.getUserDisplayNames(), [USER_B_NAME]);
    assert.ok(
      await usersPage.isRowChecked(USER_B.key),
      `'${USER_B_NAME}' should stay ticked while the search is in force`,
    );
    await usersPage.waitForDeleteButtonEnabled();
    await settingsUtils.saveScreenshot('users_hidden_tick_search');
    // 3. 'Clear the filter': the hidden user is listed again, with its tick.
    await usersPage.clickOnClearSearchButton();
    await usersPage.waitForRowByDisplayNameDisplayed(USER_A_NAME);
    await settingsUtils.saveScreenshot('users_hidden_tick_cleared');
    assert.ok(
      await usersPage.isRowChecked(USER_A.key),
      `'${USER_A_NAME}' should be ticked again once the search is cleared`,
    );
    assert.ok(await usersPage.isRowChecked(USER_B.key), `'${USER_B_NAME}' should still be ticked`);
  });

  // Delete reaches every tick, the hidden one too. The confirmation lists the user the list shows
  // first, then the hidden one, and asks for the count of both.
  it("GIVEN both users have been ticked AND the search has hidden one of them WHEN Delete has been clicked AND the count has been typed back THEN both users should be deleted AND 'Nothing matches the search' should be shown", async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.USERS);
    let usersPage = new UsersPage();
    let confirmationDialog = new ConfirmationDialog(appConst.SECTION_ID.USERS);
    await usersPage.waitForRowByDisplayNameDisplayed(USER_A_NAME);
    await usersPage.waitForRowByDisplayNameDisplayed(USER_B_NAME);
    // 1. Tick both users, then search for the second: the first one is hidden.
    await usersPage.clickOnCheckboxByDisplayName(USER_A_NAME);
    await usersPage.clickOnCheckboxByDisplayName(USER_B_NAME);
    await usersPage.addSearchTerm(USER_B_NAME);
    await usersPage.waitForRowByDisplayNameNotDisplayed(USER_A_NAME);
    // 2. Delete: the confirmation lists the visible user, then the hidden one, and wants '2'.
    await usersPage.clickOnDeleteButton();
    await confirmationDialog.waitForDialogOpened();
    await settingsUtils.saveScreenshot('users_hidden_tick_delete_confirmation');
    assert.deepEqual(
      await confirmationDialog.getTargetDisplayNames(),
      [USER_B_NAME, USER_A_NAME],
      'The confirmation should list the visible user, then the hidden one',
    );
    assert.equal(await confirmationDialog.getExpectedValue(), '2');
    // 3. Confirm: the notification message counts both.
    await confirmationDialog.confirmDelete('2');
    await usersPage.waitForExpectedNotificationMessage(appConst.principalsDeletedMessage(2));
    // Deleted here, so the API deletes at the end have nothing to do.
    USER_A = undefined;
    USER_B = undefined;
    // 4. The term is still in force and matches nothing now: the list says so.
    await usersPage.waitForRowByDisplayNameNotDisplayed(USER_B_NAME);
    assert.equal(
      await usersPage.getListMessage(),
      appConst.LIST_MESSAGE.NOTHING_MATCHES,
      "The list should read 'Nothing matches the search'",
    );
    // 5. 'Clear the filter': the hidden user is gone as well.
    await usersPage.clickOnClearSearchButton();
    await usersPage.waitForRowByDisplayNameNotDisplayed(USER_A_NAME);
    await usersPage.waitForRowByDisplayNameNotDisplayed(USER_B_NAME);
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
  // The users go first: a provider that still holds a user cannot be deleted. Both are deleted in
  // the browser, which unsets them, so their deletes here only run when the test did not get that
  // far.
  after(async () => {
    for (const user of [USER_A, USER_B]) {
      if (user !== undefined) {
        await settingsUtils.deletePrincipalsViaApi(user).catch((err) => {
          console.log(`'${user.displayName}' was not cleaned up: ` + err);
        });
      }
    }
    if (ID_PROVIDER !== undefined) {
      await settingsUtils.deleteIdProviderViaApi(ID_PROVIDER).catch((err) => {
        console.log('The ID provider was not cleaned up: ' + err);
      });
    }
  });
});
