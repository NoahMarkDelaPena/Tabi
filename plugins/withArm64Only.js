const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins');

/**
 * Build and ship native code for arm64-v8a only.
 *
 * An APK is universal by default, so every native library goes in four times:
 * arm64-v8a, armeabi-v7a, x86 and x86_64.
 *
 * It takes both halves of this to work. `reactNativeArchitectures` in
 * gradle.properties decides what React Native actually *compiles* — on its own
 * the abiFilters below only changed what was packaged, which is why the first
 * attempt did nothing. `abiFilters` still earns its place: it also drops the
 * prebuilt .so files that arrive inside dependency AARs, which the property
 * does not touch.
 *
 * arm64-v8a is every Android phone sold since about 2017. What this drops is
 * emulators (x86) and 32-bit handsets. Take the plugin out of app.json if you
 * ever need one of those.
 */
function withArchitectures(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === 'property' && item.key === 'reactNativeArchitectures'),
    );
    cfg.modResults.push({
      type: 'property',
      key: 'reactNativeArchitectures',
      value: 'arm64-v8a',
    });
    return cfg;
  });
}

function withAbiFilter(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withArm64Only: build.gradle is not groovy, so the ABI filter was skipped.');
    }
    if (cfg.modResults.contents.includes('TABI_ABI_FILTER')) return cfg;

    const before = cfg.modResults.contents;
    cfg.modResults.contents = before.replace(
      /defaultConfig\s*{/,
      `defaultConfig {
        // TABI_ABI_FILTER — see plugins/withArm64Only.js
        ndk {
            abiFilters "arm64-v8a"
        }`,
    );
    if (cfg.modResults.contents === before) {
      throw new Error('withArm64Only: no defaultConfig block to put the ABI filter in.');
    }
    return cfg;
  });
}

module.exports = (config) => withAbiFilter(withArchitectures(config));
