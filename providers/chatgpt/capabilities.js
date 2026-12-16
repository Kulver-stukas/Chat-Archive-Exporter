/* Installed ChatGPT implementation facts. Account readiness and user policy
 * are resolved separately. Evidence describes bounded code/test coverage. */
(function(root){
  'use strict';
  function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;}
  const implemented=(evidence,extra={})=>({support:'implemented',coverage:'partial',evidence:[evidence],...extra});
  const features={
    'identity.session':implemented('CG-IDENTITY',{coverage:'not_applicable'}),
    'inventory.chats':implemented('CG-INVENTORY',{facets:{active_chats:'supported',archived_chats:'supported',owned_active_projects:'supported',shared_projects:'unknown',archived_projects:'unknown'}}),
    'inventory.projects':implemented('CG-INVENTORY'),
    'inventory.archive':implemented('CG-INVENTORY'),
    'inventory.containers.gpts':implemented('CG-CONFIGURATION'),
    'conversation.read':implemented('CG-CONVERSATION'),
    'conversation.current':implemented('CG-CURRENT'),
    'conversation.thinking.visible':implemented('CG-CONVERSATION'),
    'inventory.resources':implemented('CG-RESOURCES'),
    'resources.originals':implemented('CG-ORIGINALS'),
    'resources.extracted':{support:'not_implemented',coverage:'unknown',evidence:['CG-EXTRACTED-LIMIT']},
    'resources.native_documents':implemented('CG-NATIVE-DOCUMENTS'),
    'configuration.account':implemented('CG-CONFIGURATION'),
    'configuration.workspace':implemented('CG-CONFIGURATION'),
    'configuration.projects':implemented('CG-CONFIGURATION'),
    'configuration.schedules':implemented('CG-SCHEDULES'),
    'configuration.skills':implemented('CG-CONFIGURATION'),
    'monitor.chats':implemented('CG-MONITOR',{options:{scope:['active','workspace'],enrollment:['tracked','tracked_and_new','all']}}),
    'monitor.project_sources':implemented('CG-SOURCES'),
    'monitor.resources.metadata':implemented('CG-LIBRARY-MONITOR'),
    'lifecycle.chat.deletion_observation':implemented('CG-CHAT-LIFECYCLE'),
    'lifecycle.chat.restoration_observation':implemented('CG-CHAT-LIFECYCLE'),
    'lifecycle.resource.deletion_observation':implemented('CG-FILE-LIFECYCLE')
  };
  const evidence={
    'CG-IDENTITY':{paths:['providers/chatgpt/descriptor.js','providers/chatgpt/api.js','tests/provider-contracts.test.js','tests/content-context.test.js'],note:'Authenticated observed account identity; host matching alone is not verification.'},
    'CG-INVENTORY':{paths:['providers/chatgpt/api.js','lib/legacy-background-inventory.js','tests/sync-api.test.js','tests/taxonomy-inventory.test.js'],note:'Main, archived and known project conversations with pagination guards; shared and archived project exhaustiveness is not claimed.'},
    'CG-CONVERSATION':{paths:['providers/chatgpt/api.js','providers/chatgpt/normalize.js','tests/normalize.test.js','tests/export-selection.test.js'],note:'Selected conversation branch and exposed content categories; unresolved content and hidden reasoning are not implied.'},
    'CG-CURRENT':{paths:['providers/chatgpt/api.js','tests/current-read-api.test.js','tests/current-live-hotfix.test.js'],note:'Current route, active branch and account are verified; pending or streaming content is explicitly transient.'},
    'CG-RESOURCES':{paths:['providers/chatgpt/api.js','providers/chatgpt/library-inventory.js','tests/library-inventory.test.js','tests/library-page-api.test.js'],note:'Library and discovered conversation resource metadata; operation coverage remains distinct from static support.'},
    'CG-ORIGINALS':{paths:['providers/chatgpt/api.js','providers/chatgpt/original-policy.js','lib/source-transfer.js','tests/attachment-api.test.js','tests/attachment-selection.test.js'],note:'Verified original locators with selected resource identity; representation availability and access are checked per request.'},
    'CG-EXTRACTED-LIMIT':{paths:['providers/chatgpt/descriptor.js','providers/chatgpt/api.js'],note:'No typed resourceRead hook exposing a separate extracted-text representation is registered for this adapter.'},
    'CG-NATIVE-DOCUMENTS':{paths:['providers/chatgpt/normalize.js','tests/inline-documents-rc3.test.js','tests/structured-native-documents.test.js'],note:'Supported native writing, canvas and research representations obtained within conversations; no exhaustive standalone native-document inventory claim.'},
    'CG-CONFIGURATION':{paths:['providers/chatgpt/api.js','providers/chatgpt/config-inventory.js','providers/chatgpt/configuration-profile.js','tests/configuration-api.test.js','tests/configuration-inventory.test.js'],note:'Allowlisted personalization, project settings and observed configuration metadata; GPT ownership and skill contents are not inferred; Memory is excluded.'},
    'CG-SCHEDULES':{paths:['providers/chatgpt/api.js','providers/chatgpt/config-inventory.js','tests/schedules-api.test.js','tests/schedules-inventory.test.js'],note:'Read-only schedule inventory with per-bucket coverage; no execution or modification.'},
    'CG-MONITOR':{paths:['lib/sync.js','lib/sync-policy.js','lib/background-services.js','tests/sync-controller.test.js','tests/sync-policy.test.js'],note:'Existing durable ChatGPT monitoring engine, both scopes and all three enrollment modes; common-engine migration is not claimed.'},
    'CG-SOURCES':{paths:['lib/sync.js','providers/chatgpt/api.js','tests/source-queue.test.js','tests/sync-config-hotfix.test.js'],note:'Opt-in project source checking in the existing engine with verified source inventories and writer guards.'},
    'CG-LIBRARY-MONITOR':{paths:['lib/library-jobs.js','lib/legacy-library-scan.js','tests/library-job-lifecycle.test.js','tests/library-job-safety.test.js'],note:'Manual metadata baseline and incremental Library monitoring; originals require separate explicit work.'},
    'CG-CHAT-LIFECYCLE':{paths:['providers/chatgpt/api.js','lib/sync.js','tests/rc6-chat-lifecycle.test.js','tests/lifecycle-safety.test.js'],note:'Scoped provider lifecycle checks and guarded restoration/deletion policy; HTTP failures and listing omission are not positive provider deletion flags.'},
    'CG-FILE-LIFECYCLE':{paths:['lib/library-jobs.js','lib/library-policy.js','lib/sync.js','tests/rc6-file-lifecycle.test.js','tests/library-job-lifecycle.test.js'],note:'Scoped file lifecycle policy with complete relevant reference inventories and protected local copies; reported image deletion regression remains open as issue 28.'}
  };
  root.CAEProviderCapabilityDeclarations ||= Object.create(null);
  root.CAEProviderCapabilityEvidence ||= Object.create(null);
  root.CAEProviderCapabilityDeclarations.chatgpt=freeze({schema:'cae.provider-capabilities.v1',provider:'chatgpt',features,native_document_types:{canvas:{presence:'observed',evidence:['CG-NATIVE-DOCUMENTS']}, writing_block:{presence:'observed',evidence:['CG-NATIVE-DOCUMENTS']}, research_report:{presence:'observed',evidence:['CG-NATIVE-DOCUMENTS']}},native_document_acquisition:{canvas:{identify:'implemented',representation:'implemented',original:'not_implemented'}, writing_block:{identify:'implemented',representation:'implemented',original:'not_implemented'}, research_report:{identify:'implemented',representation:'implemented',original:'not_implemented'}}});
  root.CAEProviderCapabilityEvidence.chatgpt=freeze(evidence);
  if(typeof module!=='undefined'&&module.exports)module.exports={declaration:root.CAEProviderCapabilityDeclarations.chatgpt,evidence:root.CAEProviderCapabilityEvidence.chatgpt};
})(typeof globalThis==='object'?globalThis:this);
