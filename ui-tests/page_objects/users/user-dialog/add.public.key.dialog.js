/**
 * Created on 01.10.2026.
 *
 * 'New public key' form (features/user-editor/ui/AddPublicKeyForm), opened by 'Add' in the Public keys
 * block of the Credentials step. It is shown inside the user editor in place of the step, not over
 * it: a required Label input, a help text, an Upload button that opens the browser's file chooser (a
 * hidden input[type='file'] for .pem files), and in the footer Cancel and the primary Generate. Either
 * Generate or a successful Upload stages the key and closes the form, and the step comes back; a
 * failure is reported in the footer (role='alert').
 */
const SectionPage = require('../../section.page');
const appConst = require('../../../libs/app_const');
const { COMMON } = require('../../../libs/elements');

const DIALOG = "[data-component='AddPublicKeyForm'][data-state='open']";

const css = {
  container: DIALOG,
  title: `${DIALOG} [data-component='Dialog.Title']`,
  labelInput: `${DIALOG} input#public-key-label`,
  helpText: `${DIALOG} [data-component='ActionDialog.Body'] p.text-subtle`,
  fileInput: `${DIALOG} input[type='file']`,
  uploadButton: `${DIALOG} button[data-component='Button'][aria-label='Upload']`,
  generateButton: `${DIALOG} [data-component='ActionDialog.Footer'] button[aria-label='Generate']`,
  cancelButton: `${DIALOG} [data-component='ActionDialog.Footer'] button[aria-label='Cancel']`,
  closeButton: `${DIALOG} button[aria-label='Close']`,
  errorMessage: `${DIALOG} [data-component='ActionDialog.Footer'] p[role='alert']`,
};

class AddPublicKeyDialog extends SectionPage {
  // The same dialog serves the Users and the Service Accounts sections; pass the SECTION_ID.
  constructor(sectionId = appConst.SECTION_ID.SERVICE_ACCOUNTS) {
    super(sectionId);
  }

  get labelInput() {
    return css.labelInput;
  }

  get generateButton() {
    return css.generateButton;
  }

  get uploadButton() {
    return css.uploadButton;
  }

  async waitForLoaded(ms = appConst.TIMEOUT.MEDIUM) {
    try {
      await this.waitForElementDisplayed(css.container, ms);
      await this.waitForElementDisplayed(css.labelInput, ms);
    } catch (err) {
      await this.handleError('Add public key dialog was not loaded', 'err_add_key_dialog', err);
    }
  }

  // The form is gone and the step it was opened from is back in the editor.
  async waitForClosed(ms = appConst.TIMEOUT.MEDIUM) {
    try {
      await this.waitForElementNotDisplayed(css.container, ms);
      await this.waitForElementDisplayed(COMMON.STEP_PANEL, ms);
    } catch (err) {
      await this.handleError('Add public key dialog should be closed', 'err_add_key_closed', err);
    }
  }

  isDialogDisplayed() {
    return this.isElementDisplayed(css.container);
  }

  // 'New public key'
  async getTitle() {
    await this.waitForElementDisplayed(css.title);
    return await this.getText(css.title);
  }

  async getHelpText() {
    await this.waitForElementDisplayed(css.helpText);
    return await this.getText(css.helpText);
  }

  // Label

  async typeInLabelInput(label) {
    try {
      await this.waitForElementDisplayed(css.labelInput);
      await this.typeTextInInput(css.labelInput, label);
    } catch (err) {
      await this.handleError('Add public key dialog - Label input', 'err_key_label_input', err);
    }
  }

  getTextInLabelInput() {
    return this.getTextInInput(css.labelInput);
  }

  clearLabelInput() {
    return this.clearInputText(css.labelInput);
  }

  // Generate / Upload - both disabled until a label is typed

  isGenerateButtonEnabled() {
    return this.isElementEnabled(css.generateButton);
  }

  isUploadButtonEnabled() {
    return this.isElementEnabled(css.uploadButton);
  }

  async waitForGenerateButtonEnabled(ms = appConst.TIMEOUT.MEDIUM) {
    try {
      await this.waitForElementEnabled(css.generateButton, ms);
    } catch (err) {
      await this.handleError(
        'Add public key dialog - Generate button should be enabled',
        'err_generate_key_btn',
        err,
      );
    }
  }

  async waitForGenerateButtonDisabled(ms = appConst.TIMEOUT.MEDIUM) {
    try {
      await this.waitForElementDisabled(css.generateButton, ms);
    } catch (err) {
      await this.handleError(
        'Add public key dialog - Generate button should be disabled',
        'err_generate_key_btn',
        err,
      );
    }
  }

  // Generates a key pair in the browser: the public half is staged, the private half is downloaded,
  // and the dialog closes.
  async clickOnGenerateButton() {
    try {
      await this.waitForElementEnabled(css.generateButton);
      await this.clickOnElement(css.generateButton);
    } catch (err) {
      await this.handleError(
        'Add public key dialog - Generate button',
        'err_generate_key_btn',
        err,
      );
    }
  }

  // Uploads the .pem at the absolute path through the hidden file input (the Upload button itself
  // only opens the browser's chooser, which WebDriver cannot drive).
  //
  // ! The path is handed over as keystrokes, and the browser opens it itself: the runner drives a
  // ! chromedriver on this machine, so what the test can read the browser can read. `browser.uploadFile`,
  // ! which copied it to a remote node first, is gone in webdriverio 10, and its replacement
  // ! `setFiles` speaks BiDi only - this suite pins 'wdio:enforceWebDriverClassic'.
  //
  // ? addValue, not setValue: the input is display:none, and the clear setValue does first is
  // ? refused for an element that is not interactable. Send Keys is the one command the WebDriver
  // ? spec lets through for a file input whatever its state. There is nothing to clear anyway - the
  // ? dialog empties the input after every pick.
  async uploadPublicKey(filePath) {
    try {
      const fileInput = await this.findElement(css.fileInput);
      await fileInput.addValue(filePath);
      return await this.pause(300);
    } catch (err) {
      await this.handleError(
        `Add public key dialog - uploading '${filePath}'`,
        'err_upload_key',
        err,
      );
    }
  }

  // Cancel / Close

  async clickOnCancelButton() {
    try {
      await this.waitForElementDisplayed(css.cancelButton);
      await this.clickOnElement(css.cancelButton);
    } catch (err) {
      await this.handleError('Add public key dialog - Cancel button', 'err_add_key_cancel', err);
    }
  }

  async clickOnCloseButton() {
    try {
      await this.waitForElementDisplayed(css.closeButton);
      await this.clickOnElement(css.closeButton);
    } catch (err) {
      await this.handleError('Add public key dialog - Close button', 'err_add_key_close', err);
    }
  }

  // The footer's error, e.g. 'That file is not an RSA public key…' - or undefined.
  async getErrorMessage() {
    const errors = await this.getDisplayedElements(css.errorMessage);
    return errors.length === 0 ? undefined : await errors[0].getText();
  }

  // Waits for the footer to report it - a refused upload is read from the file and matched first, so
  // a check right after the file was handed over finds nothing yet.
  async waitForErrorMessage(expected, ms = appConst.TIMEOUT.MEDIUM) {
    try {
      await this.getBrowser().waitUntil(async () => (await this.getErrorMessage()) === expected, {
        timeout: ms,
        timeoutMsg: `the dialog should report '${expected}'`,
      });
    } catch (err) {
      await this.handleError(
        `Add public key dialog - the error '${expected}'`,
        'err_add_key_error',
        err,
      );
    }
  }

  // Flows

  // Type the label → Generate → the dialog closes.
  async generateKey(label) {
    await this.waitForLoaded();
    await this.typeInLabelInput(label);
    await this.clickOnGenerateButton();
    await this.waitForClosed();
  }

  // Type the label → upload the .pem → the dialog closes.
  async uploadKey(label, filePath) {
    await this.waitForLoaded();
    await this.typeInLabelInput(label);
    await this.uploadPublicKey(filePath);
    await this.waitForClosed();
  }
}

module.exports = AddPublicKeyDialog;
