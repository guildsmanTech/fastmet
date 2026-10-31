// Raises Gradle/Kotlin JVM memory so KSP (expo-updates) doesn't run out of Metaspace.
const { withGradleProperties } = require("expo/config-plugins");

const PROPERTIES = {
  "org.gradle.jvmargs":
    "-Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8",
  "kotlin.daemon.jvmargs": "-Xmx2048m -XX:MaxMetaspaceSize=1024m",
};

module.exports = (config) =>
  withGradleProperties(config, (cfg) => {
    for (const [key, value] of Object.entries(PROPERTIES)) {
      cfg.modResults = cfg.modResults.filter(
        (item) => !(item.type === "property" && item.key === key),
      );
      cfg.modResults.push({ type: "property", key, value });
    }
    return cfg;
  });
