// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

config.transformer.getTransformOptions = async () => ({
  transform: {
    // Inline requires are very useful for deferring loading of large dependencies/components.
    // For example, we use it in app.tsx to conditionally load Reactotron.
    // However, this comes with some gotchas.
    // Read more here: https://reactnative.dev/docs/optimizing-javascript-loading
    // And here: https://github.com/expo/expo/issues/27279#issuecomment-1971610698
    inlineRequires: true,
  },
});

// This is a temporary fix that helps fixing an issue with axios/apisauce.
// See the following issues in Github for more details:
// https://github.com/infinitered/apisauce/issues/331
// https://github.com/axios/axios/issues/6899
// The solution was taken from the following issue:
// https://github.com/facebook/metro/issues/1272
config.resolver.unstable_conditionNames = ['require', 'default', 'browser'];

const path = require('path');

// This helps support certain popular third-party libraries
// such as Firebase that use the extension cjs.
config.resolver.sourceExts.push('cjs');

// HDrezka Air: перенаправляем отключённые нативные пакеты (Firebase и Background Downloader)
// на лёгкие no-op заглушки в src/air/shims/ для сохранения совместимости с upstream Lumen.
const AIR_SHIMS = {
  '@react-native-firebase/firestore': path.resolve(__dirname, 'src/air/shims/firebaseFirestore.ts'),
  '@kesha-antonov/react-native-background-downloader': path.resolve(
    __dirname,
    'src/air/shims/backgroundDownloader.ts'
  ),
};

const upstreamResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (Object.prototype.hasOwnProperty.call(AIR_SHIMS, moduleName)) {
    return {
      filePath: AIR_SHIMS[moduleName],
      type: 'sourceFile',
    };
  }

  if (upstreamResolveRequest) {
    return upstreamResolveRequest(context, moduleName, platform);
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
