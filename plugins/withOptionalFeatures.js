// Marks implied hardware features as optional so Play doesn't filter out devices.
// - screen.portrait: implied by orientation "portrait"
// - wifi: implied by ACCESS_WIFI_STATE (from @react-native-community/netinfo)
const { withAndroidManifest } = require("expo/config-plugins");

const OPTIONAL_FEATURES = [
  "android.hardware.screen.portrait",
  "android.hardware.wifi",
];

module.exports = (config) =>
  withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$["xmlns:tools"] =
      manifest.$["xmlns:tools"] || "http://schemas.android.com/tools";

    const features = (manifest["uses-feature"] || []).filter(
      (f) => !OPTIONAL_FEATURES.includes(f.$?.["android:name"]),
    );
    for (const name of OPTIONAL_FEATURES) {
      features.push({
        $: {
          "android:name": name,
          "android:required": "false",
          "tools:replace": "android:required",
        },
      });
    }
    manifest["uses-feature"] = features;
    return cfg;
  });
