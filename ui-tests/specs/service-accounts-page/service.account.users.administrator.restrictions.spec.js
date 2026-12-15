/**
 * Created on 10.12.2026
 */
const webDriverHelper = require('../../libs/WebDriverHelper');
const settingsUtils = require('../../libs/settings.utils');
const appConst = require('../../libs/app_const');
const assert = require('node:assert');
const userItemsBuilder = require('../../libs/users.items.builder');
const ServiceAccountsPage = require('../../page_objects/service-accounts/service.accounts.page');
const ServiceAccountDetails = require('../../page_objects/service-accounts/service.account.details');
const ServiceAccountEditorRolesStepDialog = require('../../page_objects/service-accounts/service-account-dialog/service.account.editor.roles.step.dialog');

describe("service.account.users.administrator.restrictions.spec - what 'Users Administrator' does not reach: an account holding it cannot grant itself 'Administrator', the role is greyed in the picker and a click on it stages nothing", function () {
  this.timeout(appConst.SUITE_TIMEOUT);
  if (typeof browser === 'undefined') {
    webDriverHelper.setupBrowser();
  }

  const ADMINISTRATOR = appConst.SYSTEM_ROLES.ADMINISTRATOR;
  const USERS_ADMINISTRATOR = appConst.SYSTEM_ROLES.USERS_ADMINISTRATOR;
  const ROLES = [appConst.SYSTEM_ROLES.ADMIN_CONSOLE, USERS_ADMINISTRATOR];
  // Matches 'Administrator' and the roles named after it, so the greyed option is seen beside ones
  // that are not.
  const ROLES_FILTER = 'administr';
  const NEW_ACCOUNT = userItemsBuilder.buildServiceAccount({
    displayName: userItemsBuilder.generateRandomName('account'),
    password: appConst.PASSWORD.MEDIUM,
    roles: ROLES,
  });
  let SERVICE_ACCOUNT;

  it("GIVEN SU is logged in WHEN a service account with 'Users Administrator' has been created via the API THEN SU should be logged out", async () => {
    await settingsUtils.doLogin('su', 'password');
    SERVICE_ACCOUNT = await settingsUtils.createServiceAccountViaApi(NEW_ACCOUNT);
    assert.equal(SERVICE_ACCOUNT.key, ServiceAccountsPage.serviceAccountKey(NEW_ACCOUNT.id));
    await settingsUtils.doLogout();
  });

  it("GIVEN the account is logged in AND 'Edit roles' of its own details is opened WHEN the roles have been filtered THEN 'Administrator' should be disabled in the list AND a click on it should stage nothing", async () => {
    let serviceAccountsPage = new ServiceAccountsPage();
    let serviceAccountDetails = new ServiceAccountDetails();
    let rolesStep = new ServiceAccountEditorRolesStepDialog();
    // 1. Log in as the account and open its own details.
    await settingsUtils.navigateToSettingsApp(
      SERVICE_ACCOUNT.id,
      SERVICE_ACCOUNT.password,
      appConst.EXTENSIONS.SERVICE_ACCOUNTS,
    );
    await serviceAccountsPage.clickOnRowByDisplayName(SERVICE_ACCOUNT.displayName);
    await serviceAccountDetails.waitForTitle(SERVICE_ACCOUNT.displayName);
    await serviceAccountDetails.waitForRole(USERS_ADMINISTRATOR);
    // 2. 'Edit roles': the step opens on the two roles the account holds, nothing to save.
    await serviceAccountDetails.clickOnEditRolesButton();
    await rolesStep.waitForLoaded();
    await rolesStep.waitForRoleSelected(USERS_ADMINISTRATOR);
    await rolesStep.waitForSaveButtonDisabled();
    // 3. Filter the roles: 'Administrator' is offered, greyed and unticked; the role the account
    //    holds is ticked and can be clicked.
    const combobox = rolesStep.combobox;
    await rolesStep.typeInRolesFilterInput(ROLES_FILTER);
    await combobox.waitForOptionDisplayed(ADMINISTRATOR);
    await settingsUtils.saveScreenshot('users_administrator_roles_picker');
    let options = await combobox.getOptions();
    const administrator = options.find(({ displayName }) => displayName === ADMINISTRATOR);
    const usersAdministrator = options.find(
      ({ displayName }) => displayName === USERS_ADMINISTRATOR,
    );
    assert.ok(
      administrator !== undefined && administrator.disabled,
      `'${ADMINISTRATOR}' should be offered disabled`,
    );
    assert.ok(!administrator.checked, `'${ADMINISTRATOR}' should be unticked`);
    assert.ok(
      usersAdministrator !== undefined && !usersAdministrator.disabled,
      `'${USERS_ADMINISTRATOR}' should be offered enabled`,
    );
    assert.ok(usersAdministrator.checked, `'${USERS_ADMINISTRATOR}' should be ticked`);
    // 4. A click on the greyed option changes nothing: it stays unticked.
    await combobox.clickOnOptionByDisplayName(ADMINISTRATOR);
    await combobox.waitForOptionChecked(ADMINISTRATOR, false);
    // The picker offers Apply only while a tick is staged, so its absence is what shows that the
    // click staged nothing.
    assert.ok(
      !(await combobox.isApplyButtonDisplayed()),
      `Apply should not be offered: the click on '${ADMINISTRATOR}' staged nothing`,
    );
    // 5. Close the popup: the picked roles are the two the step opened with, and there is still
    //    nothing to save.
    await combobox.clickOnDropdownHandle();
    await combobox.waitForPopupClosed();
    assert.deepEqual((await rolesStep.getSelectedRoles()).toSorted(), ROLES.toSorted());
    await rolesStep.waitForSaveButtonDisabled();
    // 6. Cancel: nothing changed, so the dialog closes without asking, and the details are as they
    //    were.
    await rolesStep.clickOnCancelButton();
    await rolesStep.waitForClosed();
    assert.deepEqual((await serviceAccountDetails.getRoles()).toSorted(), ROLES.toSorted());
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
  // The account is still logged in when the tests end; it is deleted by SU.
  after(async () => {
    if (SERVICE_ACCOUNT === undefined) {
      return;
    }
    await settingsUtils.doLogout();
    await settingsUtils.doLogin('su', 'password');
    await settingsUtils.deletePrincipalsViaApi(SERVICE_ACCOUNT).catch((err) => {
      console.log(`'${SERVICE_ACCOUNT.displayName}' was not cleaned up: ` + err);
    });
  });
});
