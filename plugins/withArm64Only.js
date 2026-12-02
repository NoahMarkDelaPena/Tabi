const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Build native code for arm64-v8a only.
 *
 * An APK is universal by default, so every native library ships four times:
 * arm64-v8a, armeabi-v7a, x86 and x86_64. React Native, Hermes, SQLite and the
 * ML Kit text models are all native, so that is most of the download.
 *
 * arm64-v8a is every Android phone sold since about 2017. What this drops is
 * emulators (x86) and 32-bit handsets (armeabi-v7a). For an app you install on
 * your own phone that is a trade worth making; if you ever need an emulator
 * build, take this plugin out of app.json.
 */
module.exports = function withArm64Only(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') return cfg;
    if (cfg.modResults.contents.includes('TABI_ABI_FILTER')) return cfg;

    // Put it inside defaultConfig, which every Android build block has.
    cfg.modResults.contents = cfg.modResults.contents.replace(
      /defaultConfig\s*{/,
      `defaultConfig {
        // TABI_ABI_FILTER — see plugins/withArm64Only.js
        ndk {
            abiFilters "arm64-v8a"
        }`,
    );
    return cfg;
  });
};
