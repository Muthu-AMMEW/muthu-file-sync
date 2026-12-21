// MuthuFileSync — Version metadata (mirrors FreeFileSync/Source/version/version.h)

export const APP_NAME = 'MuthuFileSync';
export const APP_DISPLAY_NAME = 'Muthu File Sync';
export const APP_VERSION = '1.0.0';
export const BASE_FFS_VERSION = '14.14';
export const FFS_VERSION_SEPARATOR = '.';

export function getVersionInfo() {
  return {
    appName: APP_NAME,
    appDisplayName: APP_DISPLAY_NAME,
    appVersion: APP_VERSION,
    baseFfsVersion: BASE_FFS_VERSION,
    displayVersion: `${APP_VERSION} (FFS ${BASE_FFS_VERSION})`,
  };
}
