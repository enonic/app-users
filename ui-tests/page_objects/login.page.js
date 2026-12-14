const Page = require('./page');
const appConst = require('../libs/app_const');

class LoginPage extends Page {
  get usernameInput() {
    return `input[id^='username-input']`;
  }

  get passwordInput() {
    return `input[id^='password-input']`;
  }

  get loginButton() {
    return `button[id^='login-button']`;
  }

  // Located by its text: the message has no id of its own.
  get loginFailedMessage() {
    return `//*[text()='Login failed!']`;
  }

  // The message a refused login leaves under the form.
  async waitForLoginFailedMessage(ms = appConst.TIMEOUT.MEDIUM) {
    try {
      await this.waitForElementDisplayed(this.loginFailedMessage, ms);
    } catch (err) {
      await this.handleError(
        "Login page - 'Login failed!' should be displayed",
        'err_login_failed_message',
        err,
      );
    }
  }

  async typeUserName(userName) {
    let usernameInput = await this.findElement(this.usernameInput);
    return await usernameInput.addValue(userName);
  }

  async clickOnLoginButton() {
    await this.clickOnElement(this.loginButton);
  }

  async waitForPageLoaded() {
    return await this.waitForElementDisplayed(this.usernameInput);
  }

  getTitle() {
    return this.browser.getTitle();
  }

  async doLogin(userName, password) {
    let name = userName ? userName : 'su';
    let pass = password ? password : 'password';
    let usernameInput = await this.findElement(this.usernameInput);
    let passwordInput = await this.findElement(this.passwordInput);
    await usernameInput.waitForDisplayed(1000);
    await usernameInput.addValue(name);
    await passwordInput.addValue(pass);
    return await this.clickOnLoginButton();
  }

  async isLoaded() {
    let usernameInput = await this.findElement(this.usernameInput);
    return await usernameInput.isDisplayed();
  }
}

module.exports = LoginPage;
