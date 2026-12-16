/* Installed Claude implementation facts. Partial coverage is intentional;
 * metadata-only catalogs never imply downloadable original representations. */
(function(root){
  'use strict';
  function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;}
  const implemented=(evidence,extra={})=>({support:'implemented',coverage:'partial',evidence:[evidence],...extra});
  const features={
    'identity.session':implemented('CL-IDENTITY',{coverage:'not_applicable'}),
    'inventory.chats':implemented('CL-INVENTORY',{facets:{active_chats:'supported',archived_chats:'supported',owned_active_projects:'supported',shared_projects:'unknown',archived_projects:'unknown'}}),
    'inventory.projects':implemented('CL-INVENTORY',{facets:{owned_active_projects:'supported',shared_projects:'unknown',archived_projects:'unknown'}}),
    'inventory.archive':implemented('CL-INVENTORY'),
    'inventory.containers.gpts':{support:'unknown',coverage:'unknown'},
    'conversation.read':implemented('CL-CONVERSATION'),
    'conversation.current':implemented('CL-CURRENT'),
    'conversation.thinking.visible':implemented('CL-CONVERSATION'),
    'inventory.resources':implemented('CL-RESOURCE-INVENTORY'),
    'resources.originals':implemented('CL-RESOURCE-READ'),
    'resources.extracted':implemented('CL-RESOURCE-READ'),
    'resources.native_documents':implemented('CL-CONVERSATION-DOCUMENTS'),
    'configuration.account':implemented('CL-CONFIGURATION'),
    'configuration.workspace':implemented('CL-CONFIGURATION'),
    'configuration.projects':implemented('CL-CONFIGURATION'),
    'configuration.schedules':{support:'unknown',coverage:'unknown'},
    'configuration.skills':implemented('CL-SKILLS'),
    'monitor.chats':implemented('CL-MONITOR',{options:{scope:['workspace'],enrollment:['tracked','tracked_and_new','all']}}),
    'monitor.project_sources':{support:'not_implemented',coverage:'unknown',evidence:['CL-SOURCES-LIMIT']},
    'monitor.resources.metadata':implemented('CL-CATALOG-MONITOR'),
    'lifecycle.chat.deletion_observation':implemented('CL-CHAT-DELETION'),
    'lifecycle.chat.restoration_observation':{support:'not_implemented',coverage:'unknown',evidence:['CL-LIFECYCLE-LIMIT']},
    'lifecycle.resource.deletion_observation':{support:'not_implemented',coverage:'unknown',evidence:['CL-LIFECYCLE-LIMIT']}
  };
  const evidence={
    'CL-IDENTITY':{paths:['providers/claude/api.js','providers/claude/normalize.js','tests/claude-core.test.js'],note:'Authenticated account and active organization membership; reads reject organization or account changes.'},
    'CL-INVENTORY':{paths:['providers/claude/api.js','tests/claude-core.test.js','tests/claude-rev2-inventory.test.js'],note:'Active chats, conditionally verified archive filter and owned active projects; shared and archived projects remain unknown, and overall inventory is partial.'},
    'CL-CONVERSATION':{paths:['providers/claude/normalize.js','providers/claude/api.js','tests/claude-core.test.js','tests/claude-rev2-inventory.test.js'],note:'Verified active branch and exposed Thinking summaries; hidden thinking, Memory tool payloads and unresolved categories are excluded or marked partial.'},
    'CL-CURRENT':{paths:['providers/claude/api.js','providers/claude/normalize.js','tests/claude-current.test.js'],note:'Lightweight current read distinguishes pending, streaming and complete; route/account races are rejected and transient views do not become strict archival snapshots.'},
    'CL-RESOURCE-INVENTORY':{paths:['providers/claude/api.js','lib/resource-catalog.js','tests/claude-rev4-resources.test.js'],note:'Owned project sources, discovered chat files and bounded artifact catalogs; standalone artifacts and grouped components are metadata only; duplicate inventory issue 29 remains open.'},
    'CL-RESOURCE-READ':{paths:['providers/claude/api.js','providers/claude/normalize.js','tests/claude-rev4-resources.test.js'],note:'Verified image originals up to 8 MiB, attachment extracted text and project document text; exact placement, size, MIME and image signatures are checked where applicable.'},
    'CL-CONVERSATION-DOCUMENTS':{paths:['providers/claude/normalize.js','tests/claude-core.test.js','tests/structured-native-documents.test.js'],note:'Supported artifact representations recovered from conversation content; ambiguous edits retain verified content, and standalone native artifact download is not claimed.'},
    'CL-CONFIGURATION':{paths:['providers/claude/api.js','tests/claude-rev2-inventory.test.js','tests/workspace-snapshot.test.js'],note:'Account/workspace identity metadata and owned active project instructions; personalization, connected sources and schedules are not represented as available.'},
    'CL-SKILLS':{paths:['providers/claude/api.js','tests/claude-rev4-resources.test.js'],note:'Allowlisted skill metadata only; hooks, local directories and skill contents are not exported.'},
    'CL-MONITOR':{paths:['lib/background-monitor.js','lib/background-services.js','providers/claude/background-profile.js','tests/claude-background.test.js','tests/background-monitor.test.js'],note:'Durable polling and activity-assisted monitoring, workspace scope only, all three enrollment modes; no active-scope engine or project-source parity claim.'},
    'CL-SOURCES-LIMIT':{paths:['providers/claude/background-profile.js','lib/background-services.js'],note:'Manual resource capture and catalog scans do not implement opt-in project original source monitoring.'},
    'CL-CATALOG-MONITOR':{paths:['lib/catalog-jobs.js','lib/workspace-snapshot.js','tests/catalog-jobs.test.js'],note:'Manual partial metadata baseline and durable incremental catalog jobs with pinned Vault and explicit monitoring policy.'},
    'CL-CHAT-DELETION':{paths:['lib/network-activity.js','lib/background-services.js','providers/claude/background-profile.js','lib/background-monitor.js','tests/rev8-claude-deletion.test.js','tests/background-network-hints.test.js'],note:'Trusted observed deletion request plus verified scope and subsequent relevant inventory; ordinary listing omission cannot authorize local Trash.'},
    'CL-LIFECYCLE-LIMIT':{paths:['providers/claude/background-profile.js','providers/claude/storage-profile.js','lib/background-monitor.js'],note:'Provider restoration and file deletion observation are not implemented; localResourceTrash is false and maintenance source identity is unavailable.'}
  };
  root.CAEProviderCapabilityDeclarations ||= Object.create(null);
  root.CAEProviderCapabilityEvidence ||= Object.create(null);
  root.CAEProviderCapabilityDeclarations.claude=freeze({schema:'cae.provider-capabilities.v1',provider:'claude',features,native_document_types:{artifact:{presence:'observed',evidence:['CL-CONVERSATION-DOCUMENTS']}},native_document_acquisition:{artifact:{identify:'implemented',representation:'implemented',original:'not_implemented'}}});
  root.CAEProviderCapabilityEvidence.claude=freeze(evidence);
  if(typeof module!=='undefined'&&module.exports)module.exports={declaration:root.CAEProviderCapabilityDeclarations.claude,evidence:root.CAEProviderCapabilityEvidence.claude};
})(typeof globalThis==='object'?globalThis:this);
