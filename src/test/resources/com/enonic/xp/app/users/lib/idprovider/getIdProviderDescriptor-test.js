var t = require('/lib/xp/testing');
var idProvider = require('/lib/idprovider');

function descriptor() {
  return idProvider.getIdProviderDescriptor({ application: 'com.enonic.app.adfs' });
}

exports.getMixed = function () {
  t.assertJsonEquals({ mode: 'MIXED', hasConfig: true }, descriptor());
};

exports.getLocal = function () {
  t.assertJsonEquals({ mode: 'LOCAL', hasConfig: true }, descriptor());
};

exports.getExternal = function () {
  t.assertJsonEquals({ mode: 'EXTERNAL', hasConfig: true }, descriptor());
};

// A descriptor that declares no mode still answers, without the key: the caller reads that as LOCAL,
// which no descriptor at all must never be mistaken for.
exports.getWithoutMode = function () {
  var result = descriptor();

  t.assertJsonEquals({ hasConfig: true }, result);
  t.assertTrue(result.mode === undefined);
};

exports.getWithoutConfig = function () {
  t.assertJsonEquals({ mode: 'MIXED', hasConfig: false }, descriptor());
};

exports.getMissing = function () {
  t.assertNull(descriptor());
};
