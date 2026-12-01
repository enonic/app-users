/**
 * Created on 01.12.2026
 */
const webDriverHelper = require('../../libs/WebDriverHelper');
const settingsUtils = require('../../libs/settings.utils');
const appConst = require('../../libs/app_const');
const assert = require('node:assert');
const userItemsBuilder = require('../../libs/users.items.builder');
const UsersPage = require('../../page_objects/users/users.page');
const UserDetails = require('../../page_objects/users/user.details');
const IdProvidersPage = require('../../page_objects/providers/id.providers.page');
const IdProviderDetails = require('../../page_objects/providers/id.provider.details');
const IdProviderEditorGeneralStepDialog = require('../../page_objects/providers/provider-dialog/provider.editor.general.step.dialog');
const AdfsIdProviderConfigDialog = require('../../page_objects/providers/provider-dialog/adfs.provider.config.dialog');

describe('user.locked.by.mixed.idprovider.spec - a user made in an ID provider bound to no application gets locked once an application in MIXED mode is bound to the provider', function () {
  this.timeout(appConst.SUITE_TIMEOUT);
  if (typeof browser === 'undefined') {
    webDriverHelper.setupBrowser();
  }
  // Its descriptor declares `mode: MIXED`: the users are the remote system's, the groups stay in XP.
  const ADFS_APPLICATION = AdfsIdProviderConfigDialog.APPLICATION;
  const PROVIDER_NAME = userItemsBuilder.generateRandomName('provider');
  const USER_NAME = userItemsBuilder.generateRandomName('user');
  const ID_PROVIDER = userItemsBuilder.buildIdProvider({
    displayName: PROVIDER_NAME,
    description: 'bound to an application after its user is made',
  });
  const USER = userItemsBuilder.buildUser({
    displayName: USER_NAME,
    idProvider: PROVIDER_NAME,
    email: userItemsBuilder.generateEmail(USER_NAME),
  });

  it('WHEN an ID provider has been created with no application THEN its mode should be Local', async () => {
    // 1. Create the ID provider in the editor, the Application selector left empty.
    await settingsUtils.createIdProvider(ID_PROVIDER);
    let idProvidersPage = new IdProvidersPage();
    let idProviderDetails = new IdProviderDetails();
    // 2. Select it: bound to nothing, so the users and the groups are XP's.
    await idProvidersPage.clickOnRowByDisplayName(PROVIDER_NAME);
    await idProviderDetails.waitForTitle(PROVIDER_NAME);
    assert.equal(await idProviderDetails.getApplication(), IdProviderDetails.APPLICATION_NOT_SET);
    assert.equal(await idProviderDetails.getMode(), IdProviderDetails.MODE.LOCAL);
    // The row comes from the client; the next test reads the providers from an index not yet caught up.
    await settingsUtils.waitForIdProviderListed(ID_PROVIDER.id);
  });

  it('GIVEN the ID provider is bound to no application WHEN a user has been created in it AND selected THEN the user should be editable: no Editing field AND Edit buttons enabled', async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.USERS);
    // 1. Create the user in the editor: a provider bound to nothing takes new users.
    await settingsUtils.createUser(USER);
    let usersPage = new UsersPage();
    let userDetails = new UserDetails();
    // 2. Select the user: nothing locks it.
    await usersPage.clickOnRowByDisplayName(USER_NAME);
    await userDetails.waitForTitle(USER_NAME);
    assert.equal(await userDetails.getIdProvider(), PROVIDER_NAME);
    assert.strictEqual(
      await userDetails.getEditing(),
      undefined,
      'A user of a Local provider should carry no Editing field',
    );
    assert.ok(await userDetails.isEditButtonEnabled(), "'Edit' should be enabled");
    assert.ok(
      await userDetails.isEditCredentialsButtonEnabled(),
      "'Edit credentials' should be enabled",
    );
  });

  it("GIVEN the ID provider is selected AND 'Edit' has been clicked WHEN 'Test ADFS ID Provider' has been selected AND saved THEN the details should show the application AND the Mixed mode", async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.ID_PROVIDERS);
    let idProvidersPage = new IdProvidersPage();
    let idProviderDetails = new IdProviderDetails();
    let generalStep = new IdProviderEditorGeneralStepDialog();
    // 1. Select the provider and open its editor: no application is bound, Save is disabled.
    await idProvidersPage.clickOnRowByDisplayName(PROVIDER_NAME);
    await idProviderDetails.waitForTitle(PROVIDER_NAME);
    await idProviderDetails.clickOnEditButton();
    await generalStep.waitForLoaded();
    await generalStep.waitForSaveButtonDisabled();
    // 2. Bind the application: Save gets enabled. Its configuration is left as it is - the red icon
    //    does not hold the save back.
    await generalStep.selectApplication(ADFS_APPLICATION);
    await generalStep.waitForApplicationRowDisplayed();
    assert.equal(await generalStep.getSelectedApplication(), ADFS_APPLICATION);
    await generalStep.waitForSaveButtonEnabled();
    await settingsUtils.saveScreenshot('idprovider-mixed-application-selected');
    // 3. Save: the dialog closes, the notification message confirms.
    // Writing a provider with an application bound takes longer than the default wait.
    await generalStep.clickOnSaveButtonAndWaitForClosed(2 * appConst.TIMEOUT.LONG);
    await idProvidersPage.waitForExpectedNotificationMessage(
      appConst.idProviderUpdatedMessage(PROVIDER_NAME),
    );
    // 4. The details name the application, and the mode is the one its descriptor declares.
    await idProviderDetails.waitForApplication(ADFS_APPLICATION);
    assert.equal(await idProviderDetails.getMode(), IdProviderDetails.MODE.MIXED);
  });

  it("GIVEN the application in MIXED mode is bound to the ID provider WHEN the user has been selected THEN 'Locked (Managed by external ID provider)' should be shown in the Editing field AND Edit buttons should be disabled", async () => {
    await settingsUtils.navigateToExtension(appConst.EXTENSIONS.USERS);
    let usersPage = new UsersPage();
    let userDetails = new UserDetails();
    // 1. Select the user made before the application was bound.
    await usersPage.clickOnRowByDisplayName(USER_NAME);
    await userDetails.waitForTitle(USER_NAME);
    // 2. The Editing field says who owns the user now.
    await userDetails.waitForEditing(UserDetails.EDITING.EXTERNAL);
    await settingsUtils.saveScreenshot('user-locked-by-mixed-idprovider');
    assert.equal(await userDetails.getIdProvider(), PROVIDER_NAME);
    // 3. The user's own fields and its credentials are the remote system's: both buttons stay, disabled.
    assert.ok(await userDetails.isEditButtonDisplayed(), "'Edit' should stay in the panel");
    assert.ok(!(await userDetails.isEditButtonEnabled()), "'Edit' should be disabled");
    assert.ok(
      !(await userDetails.isEditCredentialsButtonEnabled()),
      "'Edit credentials' should be disabled",
    );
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

  // The user goes first: a provider that still holds a user is not deleted.
  after(async () => {
    await settingsUtils.navigateToSettingsApp();
    await settingsUtils
      .deletePrincipalsViaApi(`user:${ID_PROVIDER.id}:${USER.id}`)
      .catch((err) => console.log(`The user '${USER_NAME}' was not cleaned up: ` + err));
    await settingsUtils
      .deleteIdProviderViaApi(ID_PROVIDER)
      .catch((err) => console.log(`The ID provider '${PROVIDER_NAME}' was not cleaned up: ` + err));
  });
});
