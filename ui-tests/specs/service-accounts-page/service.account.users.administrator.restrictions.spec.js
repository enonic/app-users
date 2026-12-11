/**
 * Created on 10.12.2026
 */
const webDriverHelper = require('../../libs/WebDriverHelper');
const settingsUtils = require('../../libs/settings.utils');
const appConst = require('../../libs/app_const');
const assert = require('node:assert');
const userItemsBuilder = require('../../libs/users.items.builder');
const MenuSectionsRail = require('../../page_objects/menu.sections.rail');
const IdProvidersPage = require('../../page_objects/providers/id.providers.page');
const ServiceAccountsPage = require('../../page_objects/service-accounts/service.accounts.page');
const ServiceAccountDetails = require('../../page_objects/service-accounts/service.account.details');
const ServiceAccountEditorRolesStepDialog = require('../../page_objects/service-accounts/service-account-dialog/service.account.editor.roles.step.dialog');

describe("service.account.users.administrator.restrictions.spec - what 'Users Administrator' does not reach: an account holding it cannot grant itself 'Administrator', the role is greyed in the picker, and cannot create an ID provider, the section has no 'New' for it", function () {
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
    assert.ok(administrator.disabled, `'${ADMINISTRATOR}' should be disabled in the list`);
    assert.ok(!administrator.checked, `'${ADMINISTRATOR}' should be unticked`);
    assert.ok(
      usersAdministrator !== undefined && !usersAdministrator.disabled,
      `'${USERS_ADMINISTRATOR}' should be offered enabled`,
    );
    assert.ok(usersAdministrator.checked, `'${USERS_ADMINISTRATOR}' should be ticked`);
    // 4. A click on the greyed option changes nothing: it stays unticked.
    await combobox.clickOnOptionByDisplayName(ADMINISTRATOR);
    assert.ok(
      !(await combobox.isOptionChecked(ADMINISTRATOR)),
      `'${ADMINISTRATOR}' should stay unticked after the click`,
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

  // The toolbar is not greyed for 'Users Administrator' in this section - it is not there: the
  // 'Managed by administrators' banner stands in its place, so there is no 'New' to click.
  it("GIVEN the account is logged in WHEN 'ID Providers' section has been opened THEN 'New' button should not be available AND 'Managed by administrators' banner should be displayed", async () => {
    const section = appConst.EXTENSIONS.ID_PROVIDERS;
    let idProvidersPage = new IdProvidersPage();
    await settingsUtils.navigateToSettingsApp(SERVICE_ACCOUNT.id, SERVICE_ACCOUNT.password);
    // 1. Open the section by its rail item: it loads with the banner where the toolbar would be.
    await new MenuSectionsRail().clickOnSectionButton(section);
    await settingsUtils.waitForSectionScreenLoaded(section, { readOnly: true });
    await idProvidersPage.waitForLoadedInReadOnlyMode();
    await settingsUtils.saveScreenshot('users_administrator_id_providers');
    // 2. Verify the banner.
    assert.equal(await idProvidersPage.getReadOnlyBannerTitle(), appConst.ADMIN_ONLY.TITLE);
    assert.equal(await idProvidersPage.getReadOnlyBannerHelp(), appConst.ADMIN_ONLY.HELP);
    // 3. Verify that there is no toolbar and no 'New' in it.
    assert.ok(
      !(await idProvidersPage.isToolbarDisplayed()),
      "The toolbar should not be displayed for 'Users Administrator'",
    );
    assert.ok(
      !(await idProvidersPage.isNewButtonDisplayed()),
      "'New' button should not be displayed for 'Users Administrator'",
    );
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
