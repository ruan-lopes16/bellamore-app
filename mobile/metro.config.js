const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// O código de @shared fica fora da pasta do Expo e usa as dependências do app.
config.watchFolders.push(path.resolve(__dirname, '../shared'));
config.resolver.nodeModulesPaths.push(path.resolve(__dirname, 'node_modules'));

module.exports = config;
