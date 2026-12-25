// No legacy workspace registration or index APIs on this port.
export function createWriter({providerId,validAccount},coordinator=globalThis.CAEWriterCoordinator) {
  if (!/^[a-z][a-z0-9_-]{0,62}$/.test(providerId) || typeof providerId!=='string' ||
      typeof validAccount!=='function') throw Error('INVALID_PROVIDER')
  const storage=Object.freeze({providerId,validAccount,claimDir:'.cae/writers/'+providerId})
  const {deadline,rootIdentity}=coordinator.browser
  async function parentDirectory(dir,path,create=false) {
    const parts=path.split('/')
    if(parts[0]!=='.cae'||parts.some(n=>!n||n==='.'||n==='..'||n.includes('\\')))throw Error('INVALID_PATH')
    for(const name of parts.slice(0,-1))dir=await dir.getDirectoryHandle(name,{create})
    return {dir,filename:parts.at(-1)}
  }
  const {withArtifactGuard,acquireLock}=coordinator.create({
    storage,deadline,rootIdentity,parentDirectory,registrationClaimDir:storage.claimDir,
    isMissing:e=>e?.name==='NotFoundError',localAccountKey:id=>JSON.stringify([providerId,id]),
    assertAllowed:()=>{throw Error('UNSUPPORTED_WORKSPACE_WRITER')}
  })
  return Object.freeze({storage,physicalRootIdentity:rootIdentity,withArtifactGuard,acquireLock})
}
