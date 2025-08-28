// Load configuration from environment or config file
const path = require('path');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const webpack = require('webpack');

// Environment variable overrides
const config = {
  disableHotReload: process.env.DISABLE_HOT_RELOAD === 'true',
};

module.exports = {
  webpack: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      cesium: path.resolve(__dirname, 'node_modules/cesium/Build/Cesium/Cesium.js'),
    },
    plugins: {
      add: [
        new CopyWebpackPlugin({
          patterns: [
            {
              from: path.join(path.dirname(require.resolve('cesium/package.json')), 'Build', 'Cesium', 'Workers'),
              to: 'cesium/Workers',
            },
            {
              from: path.join(path.dirname(require.resolve('cesium/package.json')), 'Build', 'Cesium', 'ThirdParty'),
              to: 'cesium/ThirdParty',
            },
            {
              from: path.join(path.dirname(require.resolve('cesium/package.json')), 'Build', 'Cesium', 'Assets'),
              to: 'cesium/Assets',
            },
            {
              from: path.join(path.dirname(require.resolve('cesium/package.json')), 'Build', 'Cesium', 'Widgets'),
              to: 'cesium/Widgets',
            },
          ],
        }),
        new webpack.DefinePlugin({
          CESIUM_BASE_URL: JSON.stringify('/cesium/'),
        }),
      ],
    },
    configure: (webpackConfig) => {
      
      // Add Cesium fallbacks
      webpackConfig.resolve.fallback = {
        ...webpackConfig.resolve.fallback,
        url: require.resolve('url'),
        http: require.resolve('stream-http'),
        https: require.resolve('https-browserify'),
        zlib: require.resolve('browserify-zlib'),
        buffer: require.resolve('buffer'),
      };
      
      // Disable hot reload completely if environment variable is set
      if (config.disableHotReload) {
        // Remove hot reload related plugins
        webpackConfig.plugins = webpackConfig.plugins.filter(plugin => {
          return !(plugin.constructor.name === 'HotModuleReplacementPlugin');
        });
        
        // Disable watch mode
        webpackConfig.watch = false;
        webpackConfig.watchOptions = {
          ignored: /.*/, // Ignore all files
        };
      } else {
        // Add ignored patterns to reduce watched directories
        webpackConfig.watchOptions = {
          ...webpackConfig.watchOptions,
          ignored: [
            '**/node_modules/**',
            '**/.git/**',
            '**/build/**',
            '**/dist/**',
            '**/coverage/**',
            '**/public/**',
          ],
        };
      }
      
      return webpackConfig;
    },
  },
};