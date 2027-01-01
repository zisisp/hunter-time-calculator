export function mergeChoices(names, device, cloud, lastSynced = {}, edited = []) {
  const merged = {}, toDevice = {}, toCloud = {};
  for (const name of names) {
    const changedHere = device[name] !== undefined && device[name] !== lastSynced[name]
      && (lastSynced[name] !== undefined || edited.includes(name));
    const value = changedHere ? device[name] : cloud[name] ?? device[name];
    if (value === undefined) continue;
    merged[name] = value;
    if (device[name] !== value) toDevice[name] = value;
    if (cloud[name] !== value) toCloud[name] = value;
  }
  return { merged, toDevice, toCloud };
}

export const isEmpty = (object) => Object.keys(object).length === 0;

export const hasUnsaved = (device, lastSynced = {}) =>
  Object.keys(device).some((name) => device[name] !== lastSynced[name]);
