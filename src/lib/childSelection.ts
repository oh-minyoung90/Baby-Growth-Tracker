// A form keeps the child chosen in its tab even if a second tab changes the device preference.
let active: { owner: string; id: string } | undefined

function key(owner: string) {
  return `mybabylog:child:${owner}`
}

export function preferredChild(owner: string) {
  if (active?.owner === owner) return active.id
  try {
    return localStorage.getItem(key(owner))
  } catch {
    return null
  }
}

export function bindChild(owner: string, id: string) {
  active = { owner, id }
}

export function clearBoundChild() {
  active = undefined
}

export function boundChild(owner: string) {
  return active?.owner === owner ? active.id : null
}

export function currentChildId() {
  if (!active) throw new Error('기록할 아이를 먼저 선택해 주세요')
  return active.id
}

export function setChildPreference(owner: string, id: string | null) {
  try {
    if (id) localStorage.setItem(key(owner), id)
    else localStorage.removeItem(key(owner))
  } catch {
    // The link still selects the child for this visit when storage is unavailable.
  }
}

export function openChildHome(owner: string, id: string) {
  setChildPreference(owner, id)
  // A fresh page also discards cached queries and any open form for the previous child.
  window.location.replace('/?child=' + encodeURIComponent(id))
}
