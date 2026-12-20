// Remembers the folder that was chosen for the backups. Only Chrome and Edge,
// and not their older versions on a phone, let a page write to a folder. The
// choice is kept in IndexedDB, because a folder cannot be stored as text.
const STORE = "folders";
const KEY = "backup";
const MODE = { mode: "readwrite" };

export const canUseFolder = () => "showDirectoryPicker" in window;

const withStore = (mode, run) =>
  new Promise((resolve, reject) => {
    const opening = indexedDB.open("bajrang-backup", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
    };
  });

// The chosen folder, if it may still be used. After a restart the browser can
// ask for permission again, which it only does right after a click.
export async function getSavedFolder() {
  const folder = await withStore("readonly", (store) => store.get(KEY)).catch(
    () => null,
  );
  if (!folder) return null;
  const isAllowed =
    (await folder.queryPermission(MODE)) === "granted" ||
    (await folder.requestPermission(MODE)) === "granted";
  return isAllowed ? folder : null;
}

export async function chooseFolder() {
  const folder = await window.showDirectoryPicker({
    id: "bajrang-backup",
    startIn: "documents",
    ...MODE,
  });
  // Without storage the folder is asked for again next time.
  await withStore("readwrite", (store) => store.put(folder, KEY)).catch(() => {});
  return folder;
}

export const forgetFolder = () =>
  withStore("readwrite", (store) => store.delete(KEY)).catch(() => {});

// Writes the files to <chosen folder>/<rootName>/<backup folder>.
export async function writeBackup(chosen, rootName, { folder, files }) {
  const root =
    chosen.name.toLowerCase() === rootName
      ? chosen
      : await chosen.getDirectoryHandle(rootName, { create: true });
  const target = await root.getDirectoryHandle(folder, { create: true });
  try {
    for (const { name, content } of files) {
      const file = await target.getFileHandle(name, { create: true });
      const stream = await file.createWritable();
      await stream.write(content);
      await stream.close();
    }
  } catch (error) {
    // Half a backup must not look like a whole one.
    await root.removeEntry(folder, { recursive: true }).catch(() => {});
    throw error;
  }
}
