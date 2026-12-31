"""Single policy for the test and Store distributions."""
RETIRED = frozenset("""
contracts/vault-schema-v2.js
lib/config-inventory.js
lib/library-inventory.js
lib/meta.js
lib/archive-jobs.js
lib/catalog-jobs.js
lib/dialogue-storage.js
lib/journal-maintenance.js
lib/legacy-background-inventory.js
lib/legacy-library-scan.js
lib/legacy-retirement-review.js
lib/library-jobs.js
lib/library-store.js
lib/library-vault.js
lib/sync-spool.js
lib/sync.js
lib/trash-index.js
lib/trash-jobs.js
lib/vault-import-v1.js
lib/vault-integrity.js
lib/vault-maintenance.js
lib/vault-onboarding.js
lib/vault-transfer.js
lib/vault-v2-dialogue.js
lib/vault.js
ui/snapshot-vault.js
ui/trash-controller.js
lib/workspace-snapshot.js
providers/chatgpt/legacy-v1.js
ui/migration-flow.js
ui/journal-maintenance.js
""".split())

def distribution(root, files):
    return [p for p in files if p.relative_to(root).as_posix() not in RETIRED]

# Source retains historical regression paths for direct Node fixtures.
# Only these reviewed files may contain conditional sections.
SECTIONS = {'lib/archive-storage-port.js': 2, 'ui/page-views.js': 2, 'offscreen.js': 2, 'lib/manual-jobs.js': 33, 'lib/working-vault.js': 5}

SECTIONS.update({'panel.js': 71, 'ui/provider-shell.js': 29, 'panel.html': 19, 'options.html': 17, 'popup.html': 11, 'ui/worker-ui.js': 8})

def runtime_bytes(path, data):
    # Release validator requires these two filenames. Neither is an entry point.
    if path in ("popup.js","lib/api.js"):
        return b"// Retired. No runtime entry point.\n"
    if path not in SECTIONS:
        return data
    if path.endswith('.html'):
        begin, end = b'<!-- @historical-begin -->', b'<!-- @historical-end -->'
        chunks = data.split(begin)
        if len(chunks)-1 != SECTIONS[path] or end in chunks[0] or any(c.count(end)!=1 for c in chunks[1:]):
            raise ValueError('Invalid historical HTML sections ' + path)
        return chunks[0] + b''.join(c.split(end)[1] for c in chunks[1:])
    keep, inside, count = [], False, 0
    for row in data.splitlines(keepends=True):
        if row.strip() == b'// @historical-begin':
            if inside:
                raise ValueError('Nested historical section ' + path)
            inside = True
        elif row.strip() == b'// @historical-end':
            if not inside:
                raise ValueError('Unmatched historical section ' + path)
            inside = False
            count += 1
        elif not inside:
            keep.append(row)
    if inside or count != SECTIONS[path]:
        raise ValueError('Unexpected historical sections ' + path)
    return b''.join(keep)

# Check the expanded artifacts, independently of directory discovery.
def audit(files):
    def need(value, detail):
        if not value:
            raise ValueError('Retirement check: ' + detail)

    need(not RETIRED.intersection(files), 'retired module present')
    need(all(files[p]==b"// Retired. No runtime entry point.\n" for p in ("popup.js","lib/api.js")), "inactive release filenames")
    code = {p: data.decode() for p, data in files.items() if p.endswith(('.js','.html'))}
    worker = code['worker.js']
    checks = {
        'R01': all(page in code for page in ('popup.html','panel.html','options.html')),
        'R02': 'CAE_WORKING_VAULT' in worker and 'lib/working-access.js' in worker,
        'R03': 'vault-v2' not in code['lib/vault-v3-runtime.js'] and
               all(k not in code['lib/manual-jobs.js'] for k in ['.openStore(', 'stepMigration(', 'migrationPlan', 'plan.entries', 'MIGRATION_MONITORING', 'Legacy import accepted', 'CAEDialogueStorage','acquireVaultGuard(']),
        'R04': 'lib/working-monitor.js' in worker and 'lib/workspace-snapshot.js' not in worker,
        'R05': 'lib/sync.js' not in worker and 'restoreWorkspaceDirectory' not in code['offscreen.js'],
        'R06': 'lib/working-catalog.js' in worker and 'lib/library-jobs.js' not in worker,
        'R07': 'liveConfig' in code['lib/working-vault.js'] and 'captureConfig(' not in code['lib/working-vault.js'],
        'R08': 'trashChange' in code['lib/working-vault.js'] and 'CAE_TRASH_SUBMIT' not in worker,
        'R09': all('migrationWizard' not in t and 'vaultOnboardingNotice' not in t for k,t in code.items() if k.endswith('.html')),
        'R10': 'readWorkspaceIndex' not in code['lib/working-vault.js'] and 'cae-v2-source' not in code['ui/tools-service.js'],
        'R11': all('data-vault-generation="3"' in code[p] and 'lib/working-access.js' in code[p] for p in ('panel.html','options.html','popup.html')),
        'R12': 'lib/working-host.js' in worker and not any(x in code['lib/working-host.js'] for x in ['CAE_TRASH_SUBMIT','CAE_SNAPSHOT_SUBMIT','CAE_VAULT_READY','CAE_LIBRARY_JOB_ARCHIVE'])
    }
    for key, ok in checks.items():
        need(ok, key)
    need(not any('@historical-' in s for s in code.values()), 'historical section')
    for path in RETIRED:
        need(not any(path in text for text in [worker]+[s for k,s in code.items() if k.endswith('.html')]),path)
    for page in ('popup.html','panel.html','options.html'):
        for control in ('pickFolder','headerReconnect','folderControls','snapshotFull','reviewWriterClaims','libraryGrantVault',
                        'toolsJournal','toolsReconciliation','toolsIntegrity','toolsMaintenance','deleteTrashSelected','configurationOffline'):
            need(('id="'+control+'"') not in code[page],page+' '+control)
        for anchor in ('vaultSettings','librarySection','configurationSection','toolsConnection','trashSection'):
            need(code[page].count('id="'+anchor+'"') == 1, page+' '+anchor)
    for old in ('restoreWorkspaceDirectory','ChatArchiveLibraryStore','CAEUITrashController','CAEPortablePreferences','selectFolder(','grantVaultAccess('):
        need(old not in code['panel.js'],old)
    for old in ('ChatArchiveLibraryStore','ChatArchiveTrashJobs','ChatArchiveSyncSpool','CAEWorkspaceSnapshot',
                'restoreWorkspaceDirectory','CAE_UI_WORKSPACE_HISTORY','CAE_UI_CHAT_CACHE'):
        need(old not in code['ui/worker-ui.js'],old)
    need(not any(name in code['lib/archive-storage-port.js'] for name in
                 ('CAEVaultV2Dialogue', 'get dialogueBackend()', 'vaultV2:', 'canAppendPartial:', 'snapshotMetadata:')), 'absent storage backend')
    policy = code['lib/manual-queue.js']
    need(worker.count("'lib/manual-queue.js'") == 1 and
         worker.index("'lib/manual-queue.js'") < worker.index("'lib/manual-jobs.js'"), 'manual policy binding')
    need(all(t not in policy for t in ['chrome.', 'document.', 'indexedDB', 'fetch(', 'chatgpt', 'claude']), 'manual policy dependencies')
    need(all(t not in code['lib/manual-jobs.js'] for t in ['root.ChatArchiveVault,', 'root.ChatArchiveVault;', 'V.writerStage', 'ChatArchiveSync?.wake', 'shareLatest']), 'old manual writer')
    need('manual.list(' in code['lib/working-host.js'] and 'manualJobPicker' in code['ui/working-jobs.js'], 'manual queue controls')
    for page in ('popup.html', 'panel.html', 'options.html'):
        need(code[page].count('src="ui/working-jobs.js"') == 1, 'shared queue UI ' + page)
    for page in ('panel.html','options.html','popup.html'):
        scripts = ['contracts/pages.js','lib/page-controller.js','ui/workspace-state.js','ui/workspace-pages.js','ui/page-views.js','ui/workspace-controller.js','ui/tools-service.js','ui/provider-shell.js','panel.js']
        offsets = []
        for script in scripts:
            tag = 'src="' + script + '"'
            need(code[page].count(tag) == 1, page+' missing or repeated '+script)
            offsets.append(code[page].index(tag))
        need(offsets == sorted(offsets), page+' order')
    for path in ('panel.js','ui/provider-shell.js'):
        need('CAEPageViews.chats(' in code[path] and 'CAEPageViews.current(' in code[path],path+' views')
        need(all(x not in code[path] for x in ['CAE_GET_CURRENT_CHAT','CAE_LIST', 'CAE_OBSERVE_CONVERSATION', 'chrome.tabs.connect(', 'ChatArchiveManualStore']),path+' boundary')
    need(all(k not in worker+code['lib/working-host.js'] for k in ['bindingWires','compatibility(', 'CAE_SYNC_PAUSE','CAE_BACKGROUND_PAUSE','CAE_MANUAL_QUICK','CAE_MANUAL_SUBMIT']), 'obsolete command alias')
    views = [code[f] for f in ('ui/workspace-pages.js','ui/workspace-state.js','contracts/pages.js','ui/page-views.js','ui/message-list.js','ui/tree.js')]
    widget = code['ui/widget.js'].partition('function mountWidget(port){')[2]
    need(widget, 'widget view')
    for view in views+[widget]:
        need(all(x not in view for x in ['chrome.', 'indexedDB', 'fetch(', 'CAEProviderJobProfiles', 'ChatArchiveProviders', 'ChatArchiveSyncPolicy','CAEWorkingMonitor','ChatArchiveManualStore','CAE_WORKING_VAULT','CAE_ARCHIVE_JOB','cae.manual-status']), 'view dependency')
    for f in ('ui/archive-views.js','ui/workspace-controller.js','ui/tools-service.js'):
        need(all(x not in code[f] for x in ['CAE_WORKING_VAULT','CAE_WORKING_BATCH_STATUS','ChatArchiveSyncPolicy','ChatArchiveManualStore','cae-v2-source']),f+' control boundary')
    need('document.' not in code['lib/page-controller.js'], 'DOM in page controller')
    print('PASS C4 UI contracts, module order and known dependency checks')
    print('PASS X-88 shared manual queue policy and single service controls on three surfaces')
    print('PASS R01-R12 static distribution checks (not field acceptance)')
