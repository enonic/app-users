/**
 * Created on 10.12.2026
 */
const webDriverHelper = require('../../libs/WebDriverHelper');
const settingsUtils = require('../../libs/settings.utils');
const appConst = require('../../libs/app_const');
const assert = require('node:assert');
const userItemsBuilder = require('../../libs/users.items.builder');
const LoginPage = require('../../page_objects/login.page');
const ServiceAccountsPage = require('../../page_objects/service-accounts/service.accounts.page');
const ServiceAccountDetails = require('../../page_objects/service-accounts/service.account.details');
const ServiceAccountEditorCredentialsStepDialog = require('../../page_objects/service-accounts/service-account-dialog/service.account.editor.credentials.step.dialog');
const ServiceAccountEditorRolesStepDialog = require('../../page_objects/service-accounts/service-account-dialog/service.account.editor.roles.step.dialog');
const ServiceAccountEditorGroupsStepDialog = require('../../page_objects/service-accounts/service-account-dialog/service.account.editor.groups.step.dialog');
const ServiceAccountEditorSummaryStepDialog = require('../../page_objects/service-accounts/service-account-dialog/service.account.editor.summary.step.dialog');

describe("service.account.disabled.sign.in.spec - an account created with 'Disable sign-in' ticked: the Summary step reads it back, its login is refused, and it is let in once an administrator has unticked the checkbox", function () {
  this.timeout(appConst.SUITE_TIMEOUT);
  if (typeof browser === 'undefined') {
    webDriverHelper.setupBrowser();
  }

  const SIGN_IN_DISABLED = 'Sign-in disabled';
  // 'Administration Console Login' is what lets the account onto the XP home page at all, so the
  // refusal below can only come from the checkbox.
  const ROLES = [appConst.SYSTEM_ROLES.ADMIN_CONSOLE, appConst.SYSTEM_ROLES.USERS_ADMINISTRATOR];
  const NEW_ACCOUNT = userItemsBuilder.buildServiceAccount({
    displayName: userItemsBuilder.generateRandomName('account'),
    password: appConst.PASSWORD.MEDIUM,
    roles: ROLES,
  });
  // Set once Create has landed: the later tests and the clean-up have nothing to work on before it.
  let SERVICE_ACCOUNT;

  it("GIVEN 'Disable sign-in' has been ticked on the Credentials step WHEN the Summary step is reached THEN 'Sign-in disabled' should be read back AND the created account should show Sign-in 'Disabled'", async () => {
    let serviceAccountsPage = new ServiceAccountsPage();
    let serviceAccountDetails = new ServiceAccountDetails();
    let credentialsStep = new ServiceAccountEditorCredentialsStepDialog();
    let rolesStep = new ServiceAccountEditorRolesStepDialog();
    let groupsStep = new ServiceAccountEditorGroupsStepDialog();
    let summaryStep = new ServiceAccountEditorSummaryStepDialog();
    // 1. SU opens the editor and fills General: the editor is left on Credentials.
    await settingsUtils.navigateToSettingsApp(
      'su',
      'password',
      appConst.EXTENSIONS.SERVICE_ACCOUNTS,
    );
    await settingsUtils.openNewServiceAccountEditorOnCredentials(NEW_ACCOUNT);
    // 2. A password, so that the login below is refused for the checkbox and not for a missing one.
    await credentialsStep.setPassword(NEW_ACCOUNT.password);
    // 3. 'Disable sign-in' is unticked for a new account; tick it.
    assert.ok(
      !(await credentialsStep.isDisableSignInChecked()),
      "'Disable sign-in' should be unticked for a new account",
    );
    await credentialsStep.clickOnDisableSignInCheckbox();
    assert.ok(
      await credentialsStep.isDisableSignInChecked(),
      "'Disable sign-in' should be ticked after the click",
    );
    await settingsUtils.saveScreenshot('service_account_disable_sign_in_ticked');
    await credentialsStep.clickOnNextButton();
    // 4. Roles, then Groups with nothing picked.
    await rolesStep.waitForLoaded();
    await rolesStep.addRoles(ROLES);
    await rolesStep.clickOnNextButton();
    await groupsStep.waitForLoaded();
    await groupsStep.clickOnNextButton();
    // 5. Summary: the Credentials row carries a line per answer, 'Sign-in disabled' among them.
    await summaryStep.waitForLoaded();
    await settingsUtils.saveScreenshot('service_account_disable_sign_in_summary');
    const credentials = await summaryStep.getCredentials();
    assert.ok(
      credentials !== undefined && credentials.split('\n').includes(SIGN_IN_DISABLED),
      `'${SIGN_IN_DISABLED}' should be read back in the Credentials row, got '${credentials}'`,
    );
    // 6. Create: the account is listed, and its details say the same.
    await summaryStep.clickOnCreateButtonAndWaitForClosed(appConst.TIMEOUT.LONG);
    await serviceAccountsPage.waitForExpectedNotificationMessage(
      appConst.serviceAccountCreatedMessage(NEW_ACCOUNT.displayName),
    );
    SERVICE_ACCOUNT = Object.assign({}, NEW_ACCOUNT, {
      key: ServiceAccountsPage.serviceAccountKey(NEW_ACCOUNT.id),
    });
    await serviceAccountsPage.clickOnRowByDisplayName(NEW_ACCOUNT.displayName);
    await serviceAccountDetails.waitForTitle(NEW_ACCOUNT.displayName);
    await serviceAccountDetails.waitForSignIn(ServiceAccountDetails.SIGN_IN.DISABLED);
  });

  it("GIVEN the account with 'Disable sign-in' ticked exists WHEN its name and password have been submitted on the login page THEN 'Login failed!' should be displayed", async () => {
    let loginPage = new LoginPage();
    // 1. SU out: the login page is shown.
    await settingsUtils.doLogout();
    await loginPage.waitForPageLoaded();
    // 2. The right name and the right password - refused all the same.
    await loginPage.doLogin(NEW_ACCOUNT.id, NEW_ACCOUNT.password);
    await loginPage.waitForLoginFailedMessage();
    await settingsUtils.saveScreenshot('service_account_disabled_login_failed');
    assert.ok(await loginPage.isLoaded(), 'The login page should stay in place');
  });

  it("GIVEN SU has opened the account's credentials WHEN 'Disable sign-in' has been unticked and saved THEN the details should show Sign-in 'Enabled'", async () => {
    let serviceAccountsPage = new ServiceAccountsPage();
    let serviceAccountDetails = new ServiceAccountDetails();
    let credentialsStep = new ServiceAccountEditorCredentialsStepDialog();
    // 1. The refused login left its values in the form, so the page is loaded anew before SU logs in.
    await settingsUtils.doLogout();
    await settingsUtils.navigateToSettingsApp(
      'su',
      'password',
      appConst.EXTENSIONS.SERVICE_ACCOUNTS,
    );
    await serviceAccountsPage.clickOnRowByDisplayName(NEW_ACCOUNT.displayName);
    await serviceAccountDetails.waitForTitle(NEW_ACCOUNT.displayName);
    // 2. 'Edit credentials': the step opens with the checkbox ticked and nothing to save.
    await serviceAccountDetails.clickOnEditCredentialsButton();
    await credentialsStep.waitForLoaded();
    assert.ok(
      await credentialsStep.isDisableSignInChecked(),
      "'Disable sign-in' should be ticked for the account created with it",
    );
    await credentialsStep.waitForSaveButtonDisabled();
    // 3. Untick it and save.
    await credentialsStep.clickOnDisableSignInCheckbox();
    assert.ok(
      !(await credentialsStep.isDisableSignInChecked()),
      "'Disable sign-in' should be unticked after the click",
    );
    await credentialsStep.waitForSaveButtonEnabled();
    await credentialsStep.clickOnSaveButtonAndWaitForClosed(appConst.TIMEOUT.LONG);
    await serviceAccountsPage.waitForExpectedNotificationMessage(
      appConst.serviceAccountUpdatedMessage(NEW_ACCOUNT.displayName),
    );
    // 4. The details follow the save.
    await serviceAccountDetails.waitForSignIn(ServiceAccountDetails.SIGN_IN.ENABLED);
    await settingsUtils.saveScreenshot('service_account_sign_in_enabled');
  });

  it("GIVEN 'Disable sign-in' has been unticked by SU WHEN the account's name and password have been submitted on the login page THEN the account should be logged in", async () => {
    let loginPage = new LoginPage();
    await settingsUtils.doLogout();
    await loginPage.waitForPageLoaded();
    // doLogin() returns once the XP home page shows its Settings link, which only a login that was
    // let through gets to.
    await settingsUtils.doLogin(NEW_ACCOUNT.id, NEW_ACCOUNT.password);
    await settingsUtils.saveScreenshot('service_account_enabled_logged_in');
    assert.ok(
      !(await loginPage.isElementDisplayed(loginPage.usernameInput)),
      'The login page should be gone',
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
  // Whoever the last test left logged in, the account is deleted by SU.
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
