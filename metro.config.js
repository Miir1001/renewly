// Adds Sentry's debug IDs to the JavaScript bundle so crash reports can be matched to source maps.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
