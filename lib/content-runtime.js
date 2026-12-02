// An open tab can outlive the extension instance that injected its scripts.
globalThis.ChatArchiveContentRuntime = function withLiveRuntime(install) {
  'use strict';
  try {
    const runtime = globalThis.chrome?.runtime;
    if (!runtime?.id) return;
    const version = runtime.getManifest()?.version;
    if (version) install(runtime, version);
  } catch (error) {
    if (error?.message !== 'Extension context invalidated.') throw error;
  }
};
