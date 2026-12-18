import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.yfactory.app",
  appName: "YFactory",
  // Must match build.outDir in vite.config.ts.
  webDir: "dist/public",
  backgroundColor: "#0a0a0c",
  server: {
    // https://localhost guarantees a Secure Context (Web Crypto / IndexedDB).
    androidScheme: "https",
    hostname: "localhost",
  },
  android: {
    backgroundColor: "#0a0a0c",
  },
  plugins: {
    App: {
      // Let NativeMotionPlugin own Android 14+ Predictive Back dynamically.
      disableBackButtonHandler: true,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0a0a0c",
    },
    FirebaseAuthentication: {
      skipNativeAuth: true,
      providers: ["google.com"],
    },
  },
};

export default config;
