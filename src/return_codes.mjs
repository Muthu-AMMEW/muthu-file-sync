// MuthuFileSync — Exit codes & task result constants
// Mirrors FreeFileSync/Source/return_codes.h

export const FfsExitCode = Object.freeze({
  success: 0,
  warning: 1,
  error: 2,
  cancelled: 3,
  exception: 4,
});

export function raiseExitCode(current, proposed) {
  return current < proposed ? proposed : current;
}

export const TaskResult = Object.freeze({
  success: 'success',
  warning: 'warning',
  error: 'error',
  cancelled: 'cancelled',
});

export function getSyncResultLabel(syncResult) {
  switch (syncResult) {
    case TaskResult.success:   return 'Completed successfully';
    case TaskResult.warning:   return 'Completed with warnings';
    case TaskResult.error:     return 'Completed with errors';
    case TaskResult.cancelled: return 'Stopped';
    default:                   return 'Unknown status';
  }
}

export function taskResultToExitCode(syncResult) {
  switch (syncResult) {
    case TaskResult.success:   return FfsExitCode.success;
    case TaskResult.warning:   return FfsExitCode.warning;
    case TaskResult.error:     return FfsExitCode.error;
    case TaskResult.cancelled: return FfsExitCode.cancelled;
    default:                   return FfsExitCode.exception;
  }
}
