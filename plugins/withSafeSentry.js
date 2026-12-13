const { withSentry } = require('@sentry/react-native/plugin/build/withSentry');

/**
 * Wraps @sentry/react-native's Expo config plugin so EAS builds do not fail
 * when SENTRY_AUTH_TOKEN / SENTRY_ORG / SENTRY_PROJECT are not yet configured.
 * Once all three environment variables are provided, source map auto-upload
 * activates automatically.
 */
function withSafeSentry(config, props = {}) {
  const organization = props.organization || process.env.SENTRY_ORG || undefined;
  const project = props.project || process.env.SENTRY_PROJECT || undefined;
  const hasUploadCreds = Boolean(process.env.SENTRY_AUTH_TOKEN && organization && project);

  return withSentry(config, {
    ...props,
    ...(organization ? { organization } : {}),
    ...(project ? { project } : {}),
    disableAutoUpload: !hasUploadCreds,
  });
}

module.exports = withSafeSentry;
