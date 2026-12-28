/* Load the same provider composition as the browser entrypoints in VM fixtures. */
'use strict';
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const files=['contracts/capability-catalog.js','contracts/capabilities.js','contracts/provider.js','providers/chatgpt/capabilities.js','providers/claude/capabilities.js','providers/chatgpt/descriptor.js','providers/claude/descriptor.js','providers/registry.js'];
function boot(context){
  // Browser globals used by caller/deadline composition on Chrome 116.
  if(!context.AbortController)context.AbortController=AbortController;
  if(!context.TextEncoder)context.TextEncoder=TextEncoder;
  if(!context.Uint8Array)context.Uint8Array=Uint8Array;
  if(!vm.isContext(context))vm.createContext(context);
  if(!context.ChatArchiveProviders)for(const file of files)vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context,{filename:file});
  for(const file of ["lib/content-runtime.js", "contracts/resources.js", "contracts/storage-writer.js", "contracts/storage-status.js", "contracts/vault-layout.js", "lib/writer-coordinator.js", "providers/chatgpt/storage-profile.js", "providers/chatgpt/job-profile.js", "providers/claude/job-profile.js", "contracts/background.js", "providers/chatgpt/activity-profile.js", "providers/claude/activity-profile.js", "lib/tab-activity.js", "lib/vault-access.js", "lib/background-host.js", "lib/archive-job-runtime.js", "lib/journal-maintenance.js", "lib/archive-job-diagnostics.js", "lib/archive-storage-port.js","lib/vault-v2-dialogue.js","lib/dialogue-storage.js", "lib/catalog-jobs.js", "lib/archive-jobs.js", "lib/trash-index.js", "lib/background-monitor.js", "lib/background-activity.js", "providers/chatgpt/background-profile.js", "providers/claude/background-profile.js", "lib/background-services.js", "lib/activity-hub.js", "lib/network-activity.js", "lib/legacy-background-inventory.js", "lib/legacy-library-scan.js", "lib/job-transport.js", "lib/configuration-document.js", "providers/chatgpt/configuration-profile.js", "providers/chatgpt/project-metadata.js", "lib/configuration-reader.js", "lib/configuration-writer.js", "lib/markdown-primitives.js", "providers/chatgpt/markdown-profile.js", "lib/hash.js", "contracts/artifact-observation.js", "lib/conversation-observation.js", "lib/csd-artifact.js", "lib/csd-markup.js", "lib/structured-document.js", "lib/csd-core.js", "lib/csd-preview.js", "lib/conversation-package.js", "lib/markdown.js", "providers/chatgpt/normalize.js", "lib/normalize.js", "providers/chatgpt/config-inventory.js", "providers/chatgpt/library-inventory.js", "providers/chatgpt/http.js", "providers/chatgpt/original-policy.js"])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context,{filename:file});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','lib/capability-runtime.js'),'utf8'),context,{filename:'lib/capability-runtime.js'});
  return context;
}
module.exports={boot,files};
