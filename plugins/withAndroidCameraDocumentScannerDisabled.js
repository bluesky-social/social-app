const {AndroidConfig, withGradleProperties} = require('expo/config-plugins')

/*
 * expo-camera links the ML Kit document scanner unless this property is
 * false, and its config plugin has no option for it. We never call
 * scanDocumentAsync. Barcode scanning is a separate property, which the
 * invite QR scanner needs.
 *
 * The prebuilt expo-camera AAR ignores this property, so expo-camera is in
 * expo.autolinking.android.buildFromSource in package.json.
 */
module.exports = function withAndroidCameraDocumentScannerDisabled(config) {
  return withGradleProperties(config, config => {
    config.modResults =
      AndroidConfig.BuildProperties.updateAndroidBuildProperty(
        config.modResults,
        'expo.camera.document-scanner-enabled',
        'false',
      )
    return config
  })
}
